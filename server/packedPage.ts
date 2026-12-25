// The page for the user's phone when Tiny Foremen runs from the source: Vite's page is some 600 files and 31 MB of code, which
// is nothing on this computer and half a minute to a phone. So it is packed, and again when something in it has changed.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIR } from './town/saved.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const WAIT = 60_000; //            ms
const OLD = 7 * 24 * 3600e3; //    ms an old part stays, for a page still open on a phone

export type Pack = (outDir: string, art: string) => Promise<void>;

export class PackedPage {
  readonly dir: string;
  private readonly parts: string[];
  private readonly art: string;
  private readonly pack: Pack;
  private busy: Promise<boolean> | undefined;

  constructor(dir = path.join(DIR, 'phone-page'), root = ROOT, pack: Pack = run) {
    this.dir = dir; this.pack = pack;
    this.art = path.join(root, 'client', 'public');
    this.parts = [path.join(root, 'client'), path.join(root, 'shared'), path.join(root, 'package-lock.json')];
  }

  // Packed, and as the source is now. False: it could not be, and there is none from before.
  ready(): Promise<boolean> { return this.busy ??= this.look().finally(() => { this.busy = undefined; }); }

  private async look(): Promise<boolean> {
    const stamp = path.join(this.dir, 'stamp'), art = version([this.art]), now = `${version(this.parts, this.art)} ${art}`;
    let was = '';
    try { was = fs.readFileSync(stamp, 'utf8'); } catch { /* never packed */ }
    if (was === now) return true;
    try {
      await this.pack(this.dir, art);
      const parts = path.join(this.dir, 'assets');
      if (fs.existsSync(parts)) for (const f of fs.readdirSync(parts)) if (Date.now() - fs.statSync(path.join(parts, f)).mtimeMs > OLD) fs.rmSync(path.join(parts, f));
      fs.writeFileSync(stamp, now);
      return true;
    } catch (err) {
      console.error(`the page for the phone could not be packed: ${(err as Error).message.slice(0, 500)}`);
      return was !== '';
    }
  }
}

// Changes when a file is added, taken away or written.
export function version(from: string[], without = ''): string {
  const sum = crypto.createHash('sha256');
  const look = (at: string) => {
    if (at === without) return;
    const s = fs.statSync(at, { throwIfNoEntry: false });
    if (s?.isDirectory()) for (const f of fs.readdirSync(at).sort()) look(path.join(at, f));
    else if (s && !at.endsWith('.test.ts')) sum.update(`${at}\0${s.size}\0${s.mtimeMs}\n`);
  };
  from.forEach(look);
  return sum.digest('hex').slice(0, 12);
}

// In a program of its own: it takes a second or two, and the agents' events don't wait for it.
const run: Pack = (outDir, art) => new Promise((done, fail) => {
  const { NODE_ENV: _, ...env } = process.env;
  execFile(process.execPath, [path.join(ROOT, 'scripts', 'pack-page.ts'), outDir, art], { env, timeout: WAIT, windowsHide: true }, (err, _out, wrong) => { if (err) fail(new Error(wrong.trim() || err.message)); else done(); });
});
