// Claude Code running in terminals of this server (docs/terminal.md). Each is a real terminal without a window;
// what is on its screen is kept here too, so a page that opens later, or again, sees it as it is.
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import type { SerializeAddon as Serializer } from '@xterm/addon-serialize';
import type { Terminal as Screen } from '@xterm/headless';
import type { Recipe, TerminalInfo, TerminalState, ToPage } from '../../shared/terminal.ts';
import { claudeEnv, findClaude, programOf, statusLine } from './claude.ts';

const COLS = 80, ROWS = 30; // until a page says how big it is
const KEPT = 3000; //          lines above the screen
const MOST = 12; //            at once: each is a whole Claude Code
const TITLE = 80;
const LONGEST = 3000; //       ms the server waits for its agents when it ends

type Pty = { onData(told: (data: string) => void): void; onExit(told: (e: { exitCode: number }) => void): void; write(data: string): void; resize(cols: number, rows: number): void; kill(): void; _agent?: { _conoutSocketWorker?: { dispose(): void } } };
type PtyModule = { spawn(file: string, args: string[], options: { name: string; cols: number; rows: number; cwd: string; env: Record<string, string>; useConptyDll?: boolean }): Pty };
type Watcher = { send: (m: ToPage) => void; early?: ToPage[] | undefined }; // early: what came while its first screen was being made
type Running = { folder: string; info: TerminalInfo; pty: Pty; size: { cols: number; rows: number }; screen: Screen; copy: Serializer; watchers: Set<Watcher> }; // size: the last one asked for

type Old = { id: string; cwd: string; title: string; copy: boolean };

const require = createRequire(import.meta.url);

export class Terminals {
  private readonly all = new Map<string, Running>();
  private readonly changed: (folder: string) => void;
  private pty: PtyModule | null | undefined;
  private leaving = false;

  private readonly ended: (folder: string, id: string) => void;
  private readonly port: number | undefined;

  // `changed`: a project's list of terminals is another one now. `ended`: a session is over, also when it could not say so itself.
  // `port`: where this server listens, for the plan's limits (limits.ts).
  constructor(changed: (folder: string) => void = () => {}, ended: (folder: string, id: string) => void = () => {}, port?: number) { this.changed = changed; this.ended = ended; this.port = port; }

  get problem(): TerminalState['problem'] { return process.env.TINY_FOREMEN_DEMO ? 'demo' : !this.module() ? 'no-terminal' : !findClaude() ? 'no-claude' : undefined; }

  // It is a part made for each kind of computer, and optional: it can be missing, or there and not work.
  private module(): PtyModule | null {
    if (this.pty !== undefined) return this.pty;
    try {
      const pty = require('@lydell/node-pty') as PtyModule;
      if (process.platform !== 'win32') pty.spawn('/bin/sh', ['-c', 'exit'], { name: 'dumb', cols: 1, rows: 1, cwd: '/', env: {} });
      this.pty = pty;
    } catch (err) {
      console.warn('no terminals here:', (err as Error).message);
      this.pty = null;
    }
    return this.pty;
  }

  get running(): number { return [...this.all.values()].filter(t => t.info.ended === undefined).length; }

  list(folder: string): TerminalInfo[] { return [...this.all.values()].filter(t => t.folder === folder).map(t => t.info); }

  // What to run for a new session in this folder, or an old one carried on (`copy`: in a copy, the old one stays as it is). Its hooks
  // carry the same id, so its agent in the city is known by it. An editor runs it in a terminal of its own (docs/editor.md).
  recipe(folder: string, old?: Old): Recipe {
    if (this.problem === 'demo') throw new Error('this is the demo');
    const found = findClaude();
    if (!found) throw new Error('Claude Code is not installed');
    const { file, args } = programOf(found), id = old && !old.copy ? old.id : crypto.randomUUID();
    return { id, file, cwd: old?.cwd ?? folder, args: [...args, ...!old ? ['--session-id', id] : old.copy ? ['--resume', old.id, '--fork-session', '--session-id', id] : ['--resume', id], ...this.port ? ['--settings', JSON.stringify({ statusLine: statusLine(this.port) })] : []] };
  }

  start(folder: string, old?: Old): string {
    const same = old && !old.copy ? this.all.get(old.id) : undefined;
    if (same?.info.ended === undefined && same) return same.info.id;
    if (this.leaving) throw new Error('Tiny Foremen is stopping');
    const pty = this.module();
    if (!pty) throw new Error('the terminal does not work on this computer');
    const { id, file, args, cwd } = this.recipe(folder, old);
    if (this.running >= MOST) throw new Error(`${MOST} agents are running already`);
    const { Terminal } = require('@xterm/headless') as typeof import('@xterm/headless'), { SerializeAddon } = require('@xterm/addon-serialize') as typeof import('@xterm/addon-serialize');
    if (same) this.close(same.info.id);
    const screen = new Terminal({ cols: COLS, rows: ROWS, scrollback: KEPT, allowProposedApi: true }), copy = new SerializeAddon();
    screen.loadAddon(copy as never);
    // useConptyDll: the terminal part that comes with node-pty. Windows' own writes the whole screen again at every new size, and lines
    // are then there twice, or gone. Elsewhere it means nothing.
    const t: Running = { folder, info: { id, title: old?.title ?? '' }, size: { cols: COLS, rows: ROWS }, screen, copy, watchers: new Set(), pty: pty.spawn(file, args, { name: 'xterm-256color', cols: COLS, rows: ROWS, cwd, env: claudeEnv(), useConptyDll: true }) };
    this.all.set(id, t);
    screen.onData(data => this.input(id, data)); // what a program asks its terminal is answered here, once: the pages keep quiet
    screen.onTitleChange(title => {
      if (title.endsWith(file)) return; // Windows' own, before the program gives one
      const words = title.replace(/^[^\p{L}\p{N}]+/u, '').slice(0, TITLE); // without the little star that turns while it works
      if (words && words !== t.info.title) { t.info = { ...t.info, title: words }; this.changed(folder); }
    });
    t.pty.onData(data => { screen.write(data); this.tell(t, { type: 'output', data }); });
    t.pty.onExit(({ exitCode }) => {
      t.info = { ...t.info, ended: exitCode };
      if (process.platform === 'win32') { t.pty.kill(); t.pty._agent?._conoutSocketWorker?.dispose(); } // or a thread of node-pty's stays for each that ended by itself: kill() alone waits for words that don't come any more
      this.tell(t, { type: 'end', code: exitCode });
      this.ended(folder, id);
      if (this.all.has(id)) this.changed(folder);
    });
    this.changed(folder);
    return id;
  }

  private tell(t: Running, m: ToPage): void { for (const w of t.watchers) if (w.early) w.early.push(m); else w.send(m); }

  // Sends the screen as it is now, then everything that comes. Undefined: there is no such terminal. Gives back how to stop watching.
  watch(id: string, send: (m: ToPage) => void): (() => void) | undefined {
    const t = this.all.get(id);
    if (!t) return undefined;
    const w: Watcher = { send };
    t.watchers.add(w);
    this.show(t, w);
    return () => { t.watchers.delete(w); };
  }

  // Told once all that came before is on the screen, and nothing of what comes after.
  private show(t: Running, w: Watcher): void {
    w.early = [];
    t.screen.write('', () => {
      w.send({ type: 'screen', data: t.copy.serialize(), cols: t.screen.cols, rows: t.screen.rows });
      if (t.info.ended !== undefined && !w.early!.some(m => m.type === 'end')) w.send({ type: 'end', code: t.info.ended });
      for (const m of w.early!) w.send(m);
      w.early = undefined;
    });
  }

  input(id: string, data: string): void { const t = this.all.get(id); if (t && t.info.ended === undefined) t.pty.write(data); }

  // The screen here and every page, also the one that asks, take the new size at the same place in the text. Text drawn for another size
  // than it was written for wraps in other places, and what then goes back up to write over it misses it: it is there twice.
  resize(id: string, cols: number, rows: number): void {
    const t = this.all.get(id), fit = (n: number, least: number, most: number) => Math.max(least, Math.min(most, Math.floor(n)));
    if (!t || t.info.ended !== undefined || !Number.isFinite(cols) || !Number.isFinite(rows)) return;
    const c = fit(cols, 20, 400), r = fit(rows, 5, 200);
    if (c === t.size.cols && r === t.size.rows) return;
    t.size = { cols: c, rows: r };
    t.pty.resize(c, r);
    t.screen.write('', () => t.screen.resize(c, r)); // once all that came before is on it
    this.tell(t, { type: 'size', cols: c, rows: r });
  }

  // Stops it if it still runs. The conversation itself is Claude Code's, and stays.
  close(id: string): void {
    const t = this.all.get(id);
    if (!t) return;
    this.all.delete(id);
    if (t.info.ended === undefined) t.pty.kill();
    t.screen.dispose();
    this.changed(t.folder);
  }

  // For the end of the server. On Windows it has to wait for them: an agent that ends while Node itself ends can hold it for good.
  // A new one would be left behind, so from here on none is started.
  async closeAll(): Promise<void> {
    this.leaving = true;
    const left = process.platform === 'win32' ? [...this.all.values()].filter(t => t.info.ended === undefined) : [];
    const over = left.map(t => new Promise<void>(done => t.pty.onExit(() => done())));
    for (const id of [...this.all.keys()]) this.close(id);
    if (left.length) await Promise.race([Promise.all(over), new Promise(done => setTimeout(done, LONGEST))]);
  }
}
