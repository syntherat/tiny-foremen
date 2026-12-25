// All of Claude Code's conversations of the projects somebody looked at: only their words are kept, in memory, and of a
// file that has grown only what is new is read. Runs in a thread of its own (worker.ts).
import fs from 'node:fs';
import path from 'node:path';
import type { ChatList, ChatPart, ChatRow } from '../../shared/chats.ts';
import { sameName } from '../folders.ts';
import { projectOf } from '../stream.ts';
import { emptyTalk, hasWords, take, titleOf, type Talk } from './words.ts';

const CHUNK = 4 * 1024 * 1024, LINE = 64 * 1024 * 1024; // bytes read at once, and the longest line that is looked at
const MOST = 200, PART = 80; //                            chats in a list, and items of one sent at once
const AROUND = 45; //                                      letters shown before what was found
const WORKTREE = /[/\\]\.claude[/\\]worktrees[/\\].*$/;

type Kept = { file: string; read: number; stamp: string; talk: Talk };
export type Accounts = { others: Set<string> } | undefined; // chats that belong to another account than the one signed in

// Claude Code's name for a folder's records.
export const recordName = (folder: string): string => folder.replace(/[^a-zA-Z0-9]/g, '-');

export class Records {
  private readonly root: string;
  private readonly kept = new Map<string, Kept>(); // by file

  constructor(root: string) { this.root = root; }

  // `all`: those of other accounts too.
  list(folder: string, started: string[], find: string, all: boolean, accounts: Accounts): ChatList {
    const here = this.of(folder, started), others = accounts && here.filter(k => accounts.others.has(idOf(k.file))).length;
    const words = find.toLowerCase().split(/\s+/).filter(Boolean), rows: { row: ChatRow; best: number }[] = [];
    for (const k of here) {
      if (!all && accounts?.others.has(idOf(k.file))) continue;
      const found = words.length ? search(k.talk, words) : { best: 0 };
      if (found) rows.push({ best: found.best, row: { id: idOf(k.file), title: titleOf(k.talk), at: k.talk.at, asks: k.talk.asks, ...('hit' in found && found.hit ? { hit: found.hit } : {}), ...(fs.existsSync(cwdOf(k)) ? {} : { gone: true as const }) } });
    }
    rows.sort((a, b) => a.best - b.best || b.row.at - a.row.at);
    return { chats: rows.slice(0, MOST).map(r => r.row), more: Math.max(0, rows.length - MOST), ...(others === undefined ? {} : { others }) };
  }

  // Some of it, up to item `before`, or its end.
  read(folder: string, started: string[], id: string, before = Infinity): ChatPart | undefined {
    const k = this.one(folder, started, id);
    if (!k) return undefined;
    const end = Math.min(before, k.talk.items.length), from = Math.max(0, end - PART);
    return { title: titleOf(k.talk), items: k.talk.items.slice(from, end), from, ...(fs.existsSync(cwdOf(k)) ? {} : { gone: true as const }) };
  }

  // Where it ran: Claude Code finds it again only from there.
  where(folder: string, started: string[], id: string): { cwd: string; title: string } | undefined {
    const k = this.one(folder, started, id), cwd = k && cwdOf(k);
    return cwd && fs.existsSync(cwd) ? { cwd, title: titleOf(k.talk) } : undefined;
  }

  private one(folder: string, started: string[], id: string): Kept | undefined { return this.of(folder, started).find(k => idOf(k.file) === id); }

  // Those of a project: of its folder, of folders in it that are no project of their own, and of its worktrees.
  private of(folder: string, started: string[]): Kept[] {
    const name = recordName(folder).slice(0, 180), out: Kept[] = []; // long ones are cut, with a number behind them
    for (const dir of namesIn(this.root)) {
      const begins = (s: string) => sameName(dir.slice(0, s.length), s);
      if (!sameName(dir, name) && !begins(name + '-') && !(name.length === 180 && begins(name))) continue;
      for (const n of namesIn(path.join(this.root, dir))) {
        if (!n.endsWith('.jsonl')) continue;
        const k = this.renew(path.join(this.root, dir, n));
        if (k?.talk.asks && projectOf(started, cwdOf(k).replace(WORKTREE, '')) === folder) out.push(k);
      }
    }
    return out;
  }

  private renew(file: string): Kept | undefined {
    let k = this.kept.get(file);
    const s = fs.statSync(file, { throwIfNoEntry: false });
    if (!s) { this.kept.delete(file); return undefined; }
    const stamp = `${s.size}/${s.mtimeMs}`;
    if (k?.stamp === stamp) return k;
    if (!k || s.size < k.read) this.kept.set(file, k = { file, read: 0, stamp, talk: emptyTalk() }); // new, or written anew
    try { k.read = readLines(file, k.read, line => { if (hasWords(line)) take(k!.talk, line); }); k.stamp = stamp; } catch { /* the next time */ }
    return k;
  }
}

const idOf = (file: string): string => path.basename(file, '.jsonl');

// Of the folders it was in, the one its records are kept under.
function cwdOf(k: Kept): string {
  const dir = path.basename(path.dirname(k.file));
  return k.talk.cwds.find(c => sameName(recordName(c), dir)) ?? k.talk.cwds[0] ?? '';
}

function namesIn(dir: string): string[] { try { return fs.readdirSync(dir); } catch { return []; } }

// Every whole line from byte `from` on. Gives back where the last one ended: what comes after it is still being written.
export function readLines(file: string, from: number, told: (line: Buffer) => void): number {
  const fd = fs.openSync(file, 'r'), chunk = Buffer.allocUnsafe(CHUNK);
  let at = from, done = from, rest: Buffer[] = [], long = 0;
  try {
    for (;;) {
      const n = fs.readSync(fd, chunk, 0, CHUNK, at);
      if (!n) return done;
      let start = 0;
      for (let end; start < n && (end = chunk.indexOf(10, start)) >= 0 && end < n; start = end + 1) {
        const piece = chunk.subarray(start, end);
        if (long + piece.length <= LINE) told(rest.length ? Buffer.concat([...rest, piece]) : piece);
        rest = []; long = 0;
        done = at + end + 1;
      }
      if (start < n) { long += n - start; if (long <= LINE) rest.push(Buffer.from(chunk.subarray(start, n))); else rest = []; }
      at += n;
    }
  } finally { fs.closeSync(fd); }
}

// All the words must be in it. best: 0 in the title, 1 side by side in one message, 2 anywhere.
function search(talk: Talk, words: string[]): { best: number; hit?: NonNullable<ChatRow['hit']> } | undefined {
  const title = titleOf(talk).toLowerCase(), phrase = words.join(' ');
  if (words.every(w => title.includes(w))) return { best: 0 };
  const left = new Set(words.filter(w => !title.includes(w)));
  let one: NonNullable<ChatRow['hit']> | undefined;
  for (let i = talk.items.length - 1; i >= 0; i--) { // the latest first
    const { who, text } = talk.items[i]!;
    if (who === 'did') continue;
    const low = text.toLowerCase(), at = low.indexOf(phrase);
    if (at >= 0) return { best: 1, hit: around(text, at, phrase.length) };
    for (const w of left) { const at = low.indexOf(w); if (at >= 0) { left.delete(w); one ??= around(text, at, w.length); } }
  }
  return left.size || !one ? undefined : { best: 2, hit: one };
}

function around(text: string, at: number, long: number): NonNullable<ChatRow['hit']> {
  const start = Math.max(0, at - AROUND), front = (start ? '...' : '') + text.slice(start, at).replace(/\s+/g, ' ').trimStart(), found = text.slice(at, at + long);
  return { text: front + found + text.slice(at + long, at + long + AROUND * 2).replace(/\s+/g, ' '), from: front.length, to: front.length + found.length };
}
