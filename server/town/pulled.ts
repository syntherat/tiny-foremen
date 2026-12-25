// Teammates' work, pulled into the project (docs/pulled-work.md): one edit for each file changed in each
// commit that newly arrived in the branch, as in the history (past.ts). Git is only asked, on this
// computer: nothing is fetched. What doesn't count:
//
//   the user's own commits      their edits were counted as the agents made them
//   merges                      their commits come by themselves
//   what was here before        by the commit, by its author, time, title and files (rebased, picked), or by what it
//                               makes of a file (squashed, taken back)
//   the first look              everything there then is the past's (past.ts)
//
// What is remembered lies in a file of its own beside the towns, without anybody's name or address:
// names are read from git again when the page needs them.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { noNews, type PulledNews } from '../../shared/pulled.ts';
import { folderOf } from '../../shared/work.ts';
import { swapIn } from '../folders.ts';
import { inside } from './past.ts';
import { DIR, savedFile } from './saved.ts';

const COMMITS = 5000; // the newest that are read at once
const HEADS = 60; //     places a branch was at that are remembered, of each repository
const STAYS = 24 * 3600e3; // ms a crew and the news of a pull are kept
const run = promisify(execFile);

type Ref = { repo: string; commit: string }; // whose name is that commit's author's
type Held = Ref & { commits: number; files: number; folders: Record<string, number> };
type Saved = {
  version: 1;
  heads: Record<string, string[]>; // by repository (its folder in the project): where its branches were seen
  mine: string[]; others: string[]; // addresses the user was asked about, as marks (mark())
  held: Record<string, Held>; //      work of addresses that may be the user's, by mark, till they say
  crews: Record<string, Ref & { level: number; at: number }>;
  last?: { id: string; at: number; commits: number; files: number; by: Ref[] };
};
type Commit = { hash: string; address: string; name: string; print: string; files: { path: string; made: string }[] };
export type Work = { commits: number; files: number; folders: Record<string, number>; by: Ref[]; who: Record<string, Ref> }; // who: did most in that folder

export const mark = (address: string): string => createHash('sha256').update('address ' + address.trim().toLowerCase()).digest('hex').slice(0, 16);
export const pulledFile = (project: string, dir = DIR): string => savedFile(project, dir).replace(`${path.sep}towns${path.sep}`, `${path.sep}pulled${path.sep}`);

export class Pulled {
  private readonly project: string;
  private readonly file: string;
  private saved: Saved;
  private readonly names = new Map<string, string>(); // by commit
  private readonly asked = new Map<string, { name: string; address: string }>(); // by commit, too
  private busy: Promise<unknown> = Promise.resolve();
  elsewhere = false; // a repository keeps its files outside the project: its branches can't be watched

  // `afresh`: the town's past was counted just now, with everything that is there.
  constructor(project: string, afresh: boolean, dir = DIR) {
    this.project = project; this.file = pulledFile(project, dir);
    this.saved = (afresh ? undefined : this.load()) ?? { version: 1, heads: {}, mine: [], others: [], held: {}, crews: {} };
  }
  private load(): Saved | undefined {
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Saved;
      if (saved.version === 1) return saved;
    } catch (err) { if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.warn(`can't read ${this.file}:`, (err as Error).message); }
    return undefined;
  }
  private save(): boolean {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const draft = `${this.file}.${process.pid}.tmp`;
      fs.writeFileSync(draft, JSON.stringify(this.saved));
      swapIn(draft, this.file);
      return true;
    } catch (err) { console.warn('could not save what was pulled:', (err as Error).message); return false; }
  }
  private inTurn<T>(job: () => Promise<T>): Promise<T> { const next = this.busy.then(job); this.busy = next.catch(() => {}); return next; }

  // Has a branch moved, and what of others came with it? `files`: those the town has, asked when it is needed.
  look(files: () => string[]): Promise<Work | undefined> { return this.inTurn(() => this.lookNow(files)); }
  private async lookNow(files: () => string[]): Promise<Work | undefined> {
    const here = new Set(files().map(folderOf)), found: Work = { commits: 0, files: 0, folders: {}, by: [], who: {} }, sums = new Map<string, { ref: Ref; commits: number; folders: Record<string, number> }>();
    let moved = false;
    this.elsewhere = false;
    for (const repo of new Set(['', ...inside(this.project, here)])) {
      const at = path.join(this.project, repo), head = (await git(at, 'rev-parse', '--verify', '-q', 'HEAD^{commit}'))?.trim();
      if (!head) continue;
      if (!fs.statSync(path.join(at, '.git'), { throwIfNoEntry: false })?.isDirectory()) this.elsewhere = true;
      const heads = this.saved.heads[repo];
      if (heads?.includes(head)) continue;
      // Those still there. None: it's another repository now, or the first look.
      const known = heads && (await git(at, 'rev-list', '--no-walk', '--ignore-missing', ...heads))?.trim().split('\n').filter(Boolean);
      if (known?.length) {
        const came = await log(at, ['--reverse', head, '--not', ...known]);
        if (!came) continue; // too slow, or broken: looked at again next time
        if (came.some(c => c.files.length) && !await this.sort(at, repo, came, known, here, sums)) continue;
      }
      const all = known?.length ? (await git(at, 'merge-base', '--independent', head, ...known.slice(-HEADS)))?.trim().split('\n').filter(Boolean) ?? [...known, head] : [head];
      // Also where it is now, if that lies on the way to another: so it isn't looked at each time.
      this.saved.heads[repo] = [...new Set([...all.filter(h => h !== head), head])].slice(-HEADS);
      moved = true;
    }
    for (const { ref, commits, folders } of [...sums.values()].sort((a, b) => b.commits - a.commits)) {
      found.commits += commits; found.by.push(ref);
      add(found, folders, ref, sums);
    }
    // Saved before the town is: should it stop between the two, some work is missed, and never counted twice.
    if (moved && !this.save()) return undefined;
    return found.files ? found : undefined;
  }

  // Whose the commits are, and what of them is new.
  private async sort(at: string, repo: string, came: Commit[], known: string[], here: Set<string>, sums: Map<string, { ref: Ref; commits: number; folders: Record<string, number> }>): Promise<boolean> {
    const { mine, name, made } = await user(at), own = (c: Commit) => made.has(c.hash) || mine.has(c.address) || this.saved.mine.includes(mark(c.address));
    if (came.every(own)) return true;
    const before = await log(at, known);
    if (!before) return false;
    const prints = new Set(before.map(c => c.print)), states = new Set(before.flatMap(c => c.files.map(state)));
    for (const c of came) {
      const fresh = !own(c) && !prints.has(c.print) ? c.files.filter(f => !states.has(state(f)) && here.has(folderOf(repo ? `${repo}/${f.path}` : f.path))) : [];
      prints.add(c.print);
      for (const f of c.files) states.add(state(f));
      if (!fresh.length) continue;
      const m = mark(c.address), ref = { repo, commit: c.hash }, folders: Record<string, number> = {};
      for (const f of fresh) { const folder = folderOf(repo ? `${repo}/${f.path}` : f.path); folders[folder] = (folders[folder] ?? 0) + 1; }
      this.names.set(c.hash, c.name);
      const maybe = !this.saved.others.includes(m) && [...mine].some(a => alike(a, name, c)), sum = maybe
        ? this.saved.held[m] ??= { ...ref, commits: 0, files: 0, folders: {} }
        : sums.get(m) ?? sums.set(m, { ref, commits: 0, folders: {} }).get(m)!;
      sum.commits++;
      if ('files' in sum) sum.files += fresh.length;
      for (const [folder, n] of Object.entries(folders)) sum.folders[folder] = (sum.folders[folder] ?? 0) + n;
    }
    return true;
  }

  // The user says whose an address is: a teammate's work that waited for that counts now.
  answer(who: string, isMe: boolean): Promise<Work | undefined> {
    return this.inTurn(async () => {
      const held = this.saved.held[who];
      if (!held) return undefined;
      delete this.saved.held[who];
      this.saved[isMe ? 'mine' : 'others'].push(who);
      if (!this.save() || isMe) return undefined;
      const { repo, commit, commits, files, folders } = held, ref = { repo, commit };
      return { commits, files, folders, by: [ref], who: Object.fromEntries(Object.keys(folders).map(f => [f, ref])) };
    });
  }

  // The town has it now: which buildings it took to which level.
  counted(work: Work, levels: Record<string, number>, now = Date.now()): void {
    const s = this.saved;
    for (const [folder, c] of Object.entries(s.crews)) if (now - c.at > STAYS) delete s.crews[folder];
    for (const [folder, level] of Object.entries(levels)) if (work.who[folder]) s.crews[folder] = { ...work.who[folder], level, at: now };
    s.last = { id: now.toString(36), at: now, commits: work.commits, files: work.files, by: work.by.slice(0, 8) };
    this.save();
  }

  async news(now = Date.now()): Promise<PulledNews> {
    const { crews, last, held } = this.saved, out: PulledNews = { ...noNews, crews: {}, ask: [] };
    for (const [folder, c] of Object.entries(crews)) if (now - c.at < STAYS) out.crews[folder] = { level: c.level, name: await this.nameOf(c) };
    if (last && now - last.at < STAYS) out.last = { id: last.id, commits: last.commits, files: last.files, raised: Object.keys(crews).filter(f => crews[f]!.at === last.at), names: [...new Set(await Promise.all(last.by.map(ref => this.nameOf(ref))))] };
    for (const [who, h] of Object.entries(held)) {
      if (!this.asked.has(h.commit)) { const [name = '', address = ''] = (await git(path.join(this.project, h.repo), 'show', '-s', '--format=%aN%x00%aE', h.commit))?.trim().split('\0') ?? []; this.asked.set(h.commit, { name, address }); }
      const { name, address } = this.asked.get(h.commit)!;
      if (address) out.ask.push({ who, name, address, commits: h.commits });
    }
    return out;
  }
  private async nameOf({ repo, commit }: Ref): Promise<string> {
    let name = this.names.get(commit);
    if (name === undefined) this.names.set(commit, name = (await git(path.join(this.project, repo), 'show', '-s', '--format=%aN', commit))?.trim() ?? '');
    return name || 'A teammate';
  }
}

const state = (f: { path: string; made: string }) => `${f.made} ${f.path}`;

function add(found: Work, folders: Record<string, number>, ref: Ref, sums: Map<string, { ref: Ref; folders: Record<string, number> }>): void {
  for (const [folder, n] of Object.entries(folders)) {
    found.files += n;
    found.folders[folder] = (found.folders[folder] ?? 0) + n;
    if ([...sums.values()].every(s => (s.folders[folder] ?? 0) <= n)) found.who[folder] ??= ref;
  }
}

// Who uses this computer: git's own address, those of the commits made here, and which commits those are.
async function user(at: string): Promise<{ mine: Set<string>; name: string; made: Set<string> }> {
  const [email = '', name = '', reflog = ''] = await Promise.all([git(at, 'config', 'user.email'), git(at, 'config', 'user.name'), git(at, 'log', '-g', '-n', String(COMMITS), '--format=%H%x00%aE%x00%gs', 'HEAD')]);
  const mine = new Set([email.trim().toLowerCase()]), made = new Set<string>();
  for (const line of reflog.split('\n')) {
    const [hash, address, what] = line.split('\0');
    if (what && /^commit\b/.test(what)) { made.add(hash!); mine.add(address!.toLowerCase()); }
  }
  mine.delete('');
  return { mine, name: name.trim(), made };
}

// Somebody of the same name, or an address that begins the same: the user from another computer, or from GitHub's page?
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const local = (address: string) => plain(address.split('@')[0]!.replace(/^\d+\+/, ''));
export function alike(address: string, name: string, c: { address: string; name: string }): boolean {
  const me = [local(address), plain(name)].filter(s => s.length > 2);
  return me.includes(local(c.address)) || me.includes(plain(c.name));
}

// Commits, and what each made of which file; relative to this folder, also when the repository starts above it.
async function log(at: string, which: string[]): Promise<Commit[] | undefined> {
  const text = await git(at, '-c', 'log.showSignature=false', 'log', '-n', String(COMMITS), '--no-merges', '--no-renames', '--no-ext-diff', '--raw', '--no-abbrev', '-z', '--relative', '--format=%x01%H%x02%aE%x02%aN%x02%at%x02%s%x03', ...which, '--', '.');
  return text?.split('\x01').slice(1).map(part => {
    const [head = '', raw = ''] = part.split('\x03'), [hash = '', address = '', name = '', time = '', title = ''] = head.split('\x02');
    const files = [...raw.matchAll(/:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) \w+\0([^\0]+)\0/g)].map(([, made, path]) => ({ path: path!, made: made! }));
    return { hash, address: address.toLowerCase(), name, files, print: createHash('sha256').update([address.toLowerCase(), time, title, ...files.map(f => f.path).sort()].join('\0')).digest('base64') };
  });
}

// What git says, or undefined: no git, no repository, no commits yet, or too slow.
async function git(at: string, ...args: string[]): Promise<string | undefined> {
  try { return (await run('git', args, { cwd: at, encoding: 'utf8', timeout: 30_000, maxBuffer: 256 * 1024 * 1024, windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } })).stdout; } catch { return undefined; }
}
