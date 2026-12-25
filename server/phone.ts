// The user's phone (docs/phone.md). The server goes on listening to this computer only. Tailscale, if the user turns it on, takes
// what the user's own devices ask at this computer's name in their private network, and passes it on to us. So a request
// from the phone has that name in its Host, and in a header Tailscale sets itself, the account it is signed in to.
//
//   GET  /api/phone    how far it is: Tailscale missing, not connected, off, on
//   POST /api/phone    let the phone in, or not any more
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import type { PhoneState } from '../shared/phone.ts';
import { isLocalHost } from './localHost.ts';
import { withKey } from './terminal/key.ts';
import { DIR } from './town/saved.ts';

const WAIT = 20_000; // ms for a command of Tailscale's
const PLACES = ['/Applications/Tailscale.app/Contents/MacOS/Tailscale', '/opt/homebrew/bin/tailscale', '/usr/local/bin/tailscale', '/usr/bin/tailscale', 'C:\\Program Files\\Tailscale\\tailscale.exe'];

type Saved = { name: string; login: string; key: string }; // of this computer, of its user, and what the phone has to show
type Said = { ok: boolean; text: string }; //                 what a command answered
export type Run = (args: string[]) => Promise<Said | undefined>; // undefined: there is no Tailscale
type Status = { BackendState?: string; Self?: { DNSName?: string; UserID?: number }; User?: Record<string, { LoginName?: string }> };
type Serves = { TCP?: Record<string, unknown>; Web?: Record<string, { Handlers?: Record<string, { Proxy?: string }> }> };

export class Phone {
  private readonly port: number;
  private readonly file: string;
  private readonly run: Run;
  private saved: Saved | undefined;
  private readonly lines = new Set<Duplex>(); // open now, to a phone

  constructor(port: number, dir = DIR, run: Run = tailscale) {
    this.port = port; this.file = path.join(dir, 'phone.json'); this.run = run;
    try {
      const s = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Saved;
      if (s.name && s.login && s.key?.length >= 32) this.saved = s;
    } catch { /* it was never let in */ }
  }

  get key(): string | undefined { return this.saved?.key; }

  // Who asks: a page on this computer, the user's phone, or nobody we answer.
  who(req: http.IncomingMessage): 'here' | 'phone' | undefined {
    const { host } = req.headers;
    if (isLocalHost(host)) return 'here';
    const s = this.saved;
    // "Funnel" would let in the whole internet: never from there.
    if (!s || host?.toLowerCase() !== this.host(s) || req.headers['tailscale-user-login'] !== s.login || req.headers['tailscale-funnel-request']) return undefined;
    if (!this.lines.has(req.socket)) { this.lines.add(req.socket); req.socket.once('close', () => this.lines.delete(req.socket)); }
    return 'phone';
  }

  async state(folder: string, problem = ''): Promise<PhoneState> {
    const now = await this.look(), s = this.saved, more = problem ? { problem } : {};
    if (typeof now === 'string') return { step: now, ...more };
    if (!s || s.name !== now.name || s.login !== now.login) return { step: 'off', ...more };
    return { step: 'on', link: withKey(`http://${this.host(s)}/?project=${encodeURIComponent(folder)}`, s.key), ...more };
  }

  async turn(on: boolean, folder: string): Promise<PhoneState> {
    if (!on) {
      const said = this.saved && await this.run(['serve', `--http=${this.port}`, 'off']);
      this.saved = undefined; // whatever Tailscale said: nobody gets in with the old key
      fs.rmSync(this.file, { force: true });
      for (const line of this.lines) line.destroy();
      return this.state(folder, said && !said.ok ? `Your phone is locked out here, but Tailscale still passes it on: ${said.text}` : '');
    }
    const now = await this.look();
    if (typeof now === 'string') return { step: now };
    const target = `http://127.0.0.1:${this.port}`, other = await this.taken(now.name, target);
    if (other) return this.state(folder, other);
    const said = await this.run(['serve', '--bg', `--http=${this.port}`, target]);
    if (!said?.ok) return this.state(folder, said?.text || 'Tailscale did not answer');
    this.saved = { ...now, key: crypto.randomBytes(32).toString('base64url') };
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.rmSync(this.file, { force: true });
    fs.writeFileSync(this.file, JSON.stringify(this.saved), { mode: 0o600 }); // only this user can read it
    return this.state(folder);
  }

  private host(s: Saved): string { return `${s.name}:${this.port}`; }

  // This computer's name in the private network and whose it is, or what is missing.
  private async look(): Promise<{ name: string; login: string } | 'install' | 'signed-out'> {
    const said = await this.run(['status', '--json']);
    if (!said) return 'install';
    try {
      const { BackendState: state, Self: self, User: users } = JSON.parse(said.text) as Status, name = self?.DNSName?.replace(/\.$/, '').toLowerCase(), login = users?.[String(self?.UserID)]?.LoginName;
      if (state === 'Running' && name && login) return { name, login };
    } catch { /* it is not running */ }
    return 'signed-out';
  }

  // The user may pass on something else there already: that stays.
  private async taken(name: string, target: string): Promise<string | undefined> {
    const said = await this.run(['serve', 'status', '--json']);
    let now: Serves = {};
    try { now = JSON.parse(said?.text || '{}') as Serves; } catch { /* nothing */ }
    if (!now.TCP?.[String(this.port)] || now.Web?.[`${name}:${this.port}`]?.Handlers?.['/']?.Proxy === target) return undefined;
    return `Tailscale already passes on something else at ${this.port}. Start Tiny Foremen on another port, or turn that off first.`;
  }
}

const tailscale: Run = async args => {
  const inPath = (process.env.PATH ?? '').split(path.delimiter).filter(f => path.isAbsolute(f)).map(f => path.join(f, process.platform === 'win32' ? 'tailscale.exe' : 'tailscale'));
  const program = [...inPath, ...PLACES].find(f => fs.statSync(f, { throwIfNoEntry: false })?.isFile());
  if (!program) return undefined;
  // The Mac app is its own command, if it is told so.
  return new Promise(done => execFile(program, args, { timeout: WAIT, encoding: 'utf8', windowsHide: true, env: { ...process.env, TAILSCALE_BE_CLI: '1' } }, (err, out, wrong) => {
    done({ ok: !err, text: (err ? wrong.trim() || out.trim() || err.message : out).slice(0, err ? 400 : undefined) });
  }));
};
