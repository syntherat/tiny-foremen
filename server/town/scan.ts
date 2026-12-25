// List the files of a project, as paths relative to the project root.
//
// In a git repo we ask git, so .gitignore is respected exactly.
// Otherwise we walk the folders and skip the usual generated ones.
//
// A project can also leave things out of its town, without leaving them out
// of git, with an `.tinyforemenignore` file at its root: one path per line,
// a folder ends in '/', and '#' starts a comment. For example:
//   client/public/art/
//   docs/old-notes.md

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const MAX_FILES = 5000;

const SKIP_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', 'out', 'coverage', '.next', '.cache',
  '__pycache__', '.venv', 'venv', 'target', '.idea', '.vscode',
]);

function listWithGit(project: string): string[] | null {
  try {
    const out = execFileSync(
      'git',
      ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
      { cwd: project, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
    );
    // ls-files can list deleted-but-tracked files; keep only ones that exist.
    return out.split('\0').filter((f) => f !== '' && fs.existsSync(path.join(project, f)));
  } catch {
    return null; // not a git repo, or git not installed
  }
}

// Skips ignored files and folders as it goes, so they never use up the limit.
// Stops one past the limit, so the caller can tell the town was cut short.
function listByWalking(project: string, ignored: string[]): string[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return; // a folder we may not read: leave it out, don't lose the whole town
    }
    for (const entry of entries) {
      if (files.length > MAX_FILES) return;
      const rel = path.relative(project, path.join(dir, entry.name)).split(path.sep).join('/');
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.') && !isIgnored(`${rel}/`, ignored)) walk(path.join(dir, entry.name));
      } else if (entry.isFile() && !isIgnored(rel, ignored)) {
        files.push(rel);
      }
    }
  };
  walk(project);
  return files;
}

export type ScanResult = { files: string[]; truncated: boolean };

const IGNORE_FILE = '.tinyforemenignore';

// Throws if the project folder itself can't be read, so that a missing folder is
// never taken for one whose files were all deleted.
export function scanProject(project: string): ScanResult {
  fs.readdirSync(project);
  const ignored = readIgnoreList(project);
  const all = (listWithGit(project) ?? listByWalking(project, ignored))
    .map((f) => f.split(path.sep).join('/')) // always forward slashes
    .filter((f) => !isIgnored(f, ignored))
    .sort();
  return { files: all.slice(0, MAX_FILES), truncated: all.length > MAX_FILES };
}

// The paths in the project's .tinyforemenignore, or none.
export function readIgnoreList(project: string): string[] {
  let text: string;
  try {
    text = fs.readFileSync(path.join(project, IGNORE_FILE), 'utf8');
  } catch {
    return [];
  }
  return text
    .split('\n')
    .map((line) => line.replace(/#.*/, '').trim().replace(/^\.?\//, '')) // drop comments and a leading ./ or /
    .filter((line) => line !== '');
}

export function isIgnored(file: string, ignored: string[]): boolean {
  return ignored.some((entry) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry));
}
