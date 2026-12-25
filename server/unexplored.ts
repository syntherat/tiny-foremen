// The folders Claude Code has worked in, from its own records: the ones never
// started in Tiny Foremen are the sea chart's islands in the fog.
//
//   ~/.claude/projects/<folder, every non-letter/digit as '-'>/<session>.jsonl
//
// That name can't be turned back into a path ('-' may have been '/', '.', '_'...),
// but the lines in a session file carry the real one, as "cwd". Nothing here
// looks inside the projects themselves.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { folderName, sameName } from './folders.ts';

const RECORDS = path.join(os.homedir(), '.claude', 'projects');
const HEAD_BYTES = 256 * 1024; // "cwd" is in a session's first few lines
const TEMPORARY = ['/tmp', '/private/tmp', '/var/folders', '/private/var/folders', os.tmpdir()];
const WORKTREE = /[/\\]\.claude[/\\]worktrees[/\\].*$/; // a session's own copy of a project: that project

export type WorkedIn = { folder: string; used: number }; // used: ms, its latest session

const cwdOf = new Map<string, string>(); // record folder -> the project it's for (it never changes)

// Every folder still there, newest first. Not temporary ones, nor the home folder
// itself (a town of all your files is nobody's project).
export function workedIn(records = RECORDS, temporary = TEMPORARY): WorkedIn[] {
  const found = new Map<string, number>();
  for (const name of namesIn(records)) {
    const dir = path.join(records, name);
    const sessions = namesIn(dir).filter((n) => n.endsWith('.jsonl')).map((n) => path.join(dir, n));
    const cwd = cwdOf.get(dir) ?? firstCwd(sessions);
    if (!cwd) continue;
    cwdOf.set(dir, cwd);
    const folder = folderName(cwd.replace(WORKTREE, ''));
    if (sameName(folder, os.homedir()) || folder === path.parse(folder).root) continue;
    if (temporary.some((t) => sameName(folder, t) || sameName(folder.slice(0, t.length + 1), t + path.sep))) continue;
    if (!fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) continue;
    const used = Math.max(0, ...sessions.map((s) => fs.statSync(s, { throwIfNoEntry: false })?.mtimeMs ?? 0));
    found.set(folder, Math.max(found.get(folder) ?? 0, used));
  }
  return [...found].map(([folder, used]) => ({ folder, used })).sort((a, b) => b.used - a.used);
}

function namesIn(dir: string): string[] {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
}

function firstCwd(sessions: string[]): string | undefined {
  for (const file of sessions) {
    const cwd = /"cwd":("(?:[^"\\]|\\.)*")/.exec(headOf(file))?.[1];
    if (cwd) return JSON.parse(cwd) as string;
  }
  return undefined;
}

function headOf(file: string): string {
  let fd: number | undefined;
  try {
    fd = fs.openSync(file, 'r');
    const buffer = Buffer.alloc(HEAD_BYTES);
    return buffer.toString('utf8', 0, fs.readSync(fd, buffer, 0, HEAD_BYTES, 0));
  } catch {
    return '';
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}
