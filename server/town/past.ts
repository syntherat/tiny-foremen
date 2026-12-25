// The work done on a project before its town was first opened, so a big project opens as a grown
// city and not as an empty village (docs/town.md, "Work done before"). Counted once, in the same
// unit as an agent's edits, per folder, from whichever says more:
//
//   history   one edit for each file changed in each commit
//   size      one edit per file, and more for a long one: for a project without git, without
//             commits yet, or whose history is one big import
//
// The whole project gets more for the days it was worked on: its development age. Days with a commit,
// or days its files were last changed on, whichever are more. Never the time that merely went by,
// and nothing for the first day, so a new project still starts as a village.
//
// Everything is read on this computer. A git that's missing, broken or slow only means going by size.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Measures, TownMap } from '../../shared/town.ts';
import { folderOf, noWork } from '../../shared/work.ts';

const COMMITS = 5000; //    the newest: far more than any level needs
const PATIENCE = 10_000; // ms for all of git
const EDIT = 2500; //       bytes of a file that count as one more edit
const MOST = 8; //          edits one file's size can count for
const DAY = 10; //          edits a day of work on it counts for: one building in the city
const REPOS = 20; //        repositories inside the project that are read
// Made by a program, or not text: their size says nothing about work.
const UNWRITTEN = /\.(png|jpe?g|gif|webp|avif|ico|icns|svg|bmp|tiff?|psd|mp[34]|mov|webm|wav|ogg|flac|woff2?|ttf|otf|eot|pdf|zip|gz|tar|7z|jar|war|class|so|dll|dylib|exe|bin|wasm|glb|gltf|fbx|obj|sqlite3?|db|lock|map|min\.(js|css))$|(^|\/)(package-lock\.json|pnpm-lock\.yaml|npm-shrinkwrap\.json|go\.sum)$/i;

export type Past = { folders: Record<string, number>; from: 'history' | 'size'; measured: Measures }; // from: which counted for more

export function pastWork(project: string, files: string[]): Past {
  const { size, bytes, changed } = bySize(project, files), { history, commits, days } = byHistory(project, files), folders: Record<string, number> = {};
  for (const folder of size.keys()) folders[folder] = Math.max(size.get(folder)!, history.get(folder) ?? 0);
  const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
  return { folders, from: sum(history) > sum(size) ? 'history' : 'size',
    measured: { files: files.length, folders: size.size, kilobytes: Math.round(bytes / 1024), commits, days: Math.max(days.size, changed.size) } };
}

// The town with that work in it. Edits already counted are in the history too, so the larger number stands.
export function withPast(town: TownMap, past: Past): TownMap {
  const work = town.work ?? noWork(), folders = { ...work.folders };
  for (const [folder, n] of Object.entries(past.folders)) folders[folder] = Math.max(n, folders[folder] ?? 0);
  const total = Object.values(folders).reduce((a, b) => a + b, 0) + Math.max(0, past.measured.days - 1) * DAY;
  return { ...town, past: past.from, measured: past.measured, work: { ...work, folders, total: Math.max(total, work.total) } };
}

function bySize(project: string, files: string[]) {
  const out = new Map<string, number>(), changed = new Set<string>();
  let all = 0;
  for (const file of files) {
    let bytes = 0;
    if (!UNWRITTEN.test(file)) try { const s = fs.statSync(path.join(project, file)); bytes = s.size; changed.add(s.mtime.toISOString().slice(0, 10)); } catch { /* gone since it was listed */ }
    all += bytes;
    out.set(folderOf(file), (out.get(folderOf(file)) ?? 0) + Math.min(MOST, 1 + Math.floor(bytes / EDIT)));
  }
  return { size: out, bytes: all, changed };
}

// Only folders the town has: work on what's gone, or left out of the town, isn't seen in it.
function byHistory(project: string, files: string[]) {
  const out = new Map<string, number>(), here = new Set(files.map(folderOf)), until = Date.now() + PATIENCE, days = new Set<string>();
  let commits = 0;
  for (const repo of ['', ...inside(project, here)]) {
    const left = until - Date.now();
    if (left <= 0) break;
    for (const day of git(path.join(project, repo), left, '--format=%as')) for (const d of day.trim().split('\n')) if (d) { commits++; days.add(d); }
    for (const file of git(path.join(project, repo), Math.max(1, until - Date.now()), '--format=', '--name-only')) {
      const folder = folderOf(repo ? `${repo}/${file}` : file);
      if (here.has(folder)) out.set(folder, (out.get(folder) ?? 0) + 1);
    }
  }
  return { history: out, commits, days };
}

// A folder of the project can be a repository of its own.
export function inside(project: string, folders: Set<string>): string[] {
  const seen = new Set<string>();
  for (const folder of folders) for (let f = folder; f && !seen.has(f); f = folderOf(f)) seen.add(f);
  return [...seen].filter(f => fs.existsSync(path.join(project, f, '.git'))).sort().slice(0, REPOS);
}

// Something about every commit (its day, or its files), relative to this folder, also when the repository starts above it.
function git(folder: string, timeout: number, ...what: string[]): string[] {
  try {
    return execFileSync('git', ['-c', 'log.showSignature=false', 'log', '-n', String(COMMITS), '--no-merges', '--no-renames', '--no-ext-diff', ...what, '-z', '--relative', '--', '.'],
      { cwd: folder, encoding: 'utf8', timeout, maxBuffer: 256 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).split('\0').map(f => f.replace(/^\n+/, '')).filter(f => f !== '');
  } catch {
    return []; // no git, no repository, no commits yet, or too slow
  }
}
