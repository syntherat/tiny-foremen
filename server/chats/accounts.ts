// Which conversations belong to which Claude account. Claude Code keeps those of all accounts together; the Claude app has a list for
// each account, in its own folder:
//
//   Claude/config.json                                       "lastKnownAccountUuid": the one signed in
//   Claude/claude-code-sessions/<account>/<...>/<x>.json     "cliSessionId": a conversation
//
// Those files are the app's own and may change: then nothing can be told, and all conversations are shown. Only ids are taken from them,
// and they never leave the thread that reads them.
import fs from 'node:fs';
import path from 'node:path';
import type { Accounts } from './records.ts';

const DEEP = 4;

export function appFolder(home: string, env: NodeJS.ProcessEnv = process.env, platform = process.platform): string {
  return platform === 'darwin' ? path.join(home, 'Library', 'Application Support', 'Claude') : platform === 'win32' ? path.join(env.APPDATA ?? path.join(home, 'AppData', 'Roaming'), 'Claude') : path.join(env.XDG_CONFIG_HOME ?? path.join(home, '.config'), 'Claude');
}

export class AccountLists {
  private readonly home: string;
  private readonly app: string;
  private readonly known = new Map<string, { stamp: number; id: string }>(); // by file

  constructor(home: string, app = appFolder(home)) { this.home = home; this.app = app; }

  now(): Accounts {
    try {
      const lists = path.join(this.app, 'claude-code-sessions'), mine = this.signedIn();
      if (!mine || !fs.existsSync(path.join(lists, mine))) return undefined;
      const own = new Set<string>(), others = new Set<string>();
      for (const account of fs.readdirSync(lists)) this.ids(path.join(lists, account), DEEP, account === mine ? own : others);
      for (const id of own) others.delete(id);
      return { others };
    } catch { return undefined; }
  }

  // The app's, else Claude Code's own.
  private signedIn(): string | undefined {
    const of = (file: string, get: (d: Record<string, unknown>) => unknown) => { try { const id = get(JSON.parse(fs.readFileSync(file, 'utf8'))); return typeof id === 'string' && /^[\w-]+$/.test(id) ? id : undefined; } catch { return undefined; } };
    return of(path.join(this.app, 'config.json'), d => d.lastKnownAccountUuid) ?? of(path.join(this.home, '.claude.json'), d => (d.oauthAccount as { accountUuid?: unknown } | undefined)?.accountUuid);
  }

  private ids(dir: string, deep: number, into: Set<string>): void {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const file = path.join(dir, e.name);
      if (e.isDirectory()) { if (deep > 1) this.ids(file, deep - 1, into); continue; }
      if (!e.name.endsWith('.json')) continue;
      const stamp = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
      let k = this.known.get(file);
      if (k?.stamp !== stamp) {
        let id = '';
        try { const d = JSON.parse(fs.readFileSync(file, 'utf8')) as { cliSessionId?: unknown } | null; if (typeof d?.cliSessionId === 'string') id = d.cliSessionId; } catch { /* being written */ }
        this.known.set(file, k = { stamp, id });
      }
      if (k.id) into.add(k.id);
    }
  }
}
