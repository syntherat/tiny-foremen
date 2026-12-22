// Backups (docs/city-store.md). Two kinds, both under ~/.claude/tiny-foremen/backups/:
//
//   db/city-<time>[-label].db   a whole, checked copy of the city database (VACUUM INTO)
//   saves-<time>/               the JSON town saves and the project list, copied byte for
//                               byte with a manifest of their SHA-256, never touched again
//
// Making a backup only reads what it copies. Restoring first backs up what it replaces,
// so a restore can itself be undone.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const KEEP = 10; // database copies kept; older ones are removed (labelled ones too)

const stamp = (now: number) => new Date(now).toISOString().replace(/[:.]/g, '-');
const sha256 = (file: string) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// A path that doesn't exist yet: base, else base-2, base-3...
function fresh(base: string, ext = ''): string {
  for (let n = 1; ; n++) {
    const p = base + (n > 1 ? `-${n}` : '') + ext;
    if (!fs.existsSync(p)) return p;
  }
}

// True if the file is a sound SQLite database.
export function isSound(file: string): boolean {
  const beside = ['-wal', '-shm'].map(end => file + end).filter(f => !fs.existsSync(f)); // only reading leaves these behind, empty
  try {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      return (db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check === 'ok';
    } finally {
      db.close();
    }
  } catch {
    return false;
  } finally {
    for (const f of beside) fs.rmSync(f, { force: true });
  }
}

// ---- The database ----------------------------------------------------------

export function backupStore(db: DatabaseSync, backups: string, { now = Date.now(), label = '', keep = KEEP } = {}): string {
  const dir = path.join(backups, 'db');
  fs.mkdirSync(dir, { recursive: true });
  const file = fresh(path.join(dir, `city-${stamp(now)}${label ? '-' + label : ''}`), '.db');
  db.prepare('VACUUM INTO ?').run(file);
  if (!isSound(file)) throw Error(`the backup ${file} did not check out`);
  const old = fs.readdirSync(dir).filter((n) => n.startsWith('city-') && n.endsWith('.db')).sort();
  for (const name of old.slice(0, Math.max(0, old.length - keep))) fs.rmSync(path.join(dir, name));
  return file;
}

// Puts a backup in place of the database file. The database must be closed. What it
// replaces is kept beside it, as <file>.before-restore-<time>.
export function restoreStore(backup: string, file: string, now = Date.now()): string | undefined {
  if (!isSound(backup)) throw Error(`${backup} is not a sound database: nothing restored`);
  let kept: string | undefined;
  if (fs.existsSync(file)) {
    kept = fresh(`${file}.before-restore-${stamp(now)}`);
    const db = new DatabaseSync(file);
    try {
      db.prepare('VACUUM INTO ?').run(kept); // takes in anything still in the -wal file
    } finally {
      db.close();
    }
  }
  for (const extra of ['-wal', '-shm']) fs.rmSync(file + extra, { force: true });
  const draft = `${file}.${process.pid}.tmp`;
  fs.copyFileSync(backup, draft);
  fs.renameSync(draft, file);
  return kept;
}

// ---- The JSON saves --------------------------------------------------------

export type SavesManifest = { created: number; files: { name: string; bytes: number; sha256: string }[] };

// Every file a backup of the saves takes, relative to the saves folder.
function saveFiles(dir: string): string[] {
  const towns = path.join(dir, 'towns');
  const list = fs.existsSync(towns) ? fs.readdirSync(towns).filter((n) => n.endsWith('.json')).sort().map((n) => path.join('towns', n)) : [];
  if (fs.existsSync(path.join(dir, 'projects.json'))) list.unshift('projects.json');
  return list;
}

export function backupSaves(dir: string, { now = Date.now(), label = '' } = {}): { folder: string; manifest: SavesManifest } {
  const folder = fresh(path.join(dir, 'backups', `saves-${stamp(now)}${label ? '-' + label : ''}`));
  const manifest: SavesManifest = { created: now, files: [] };
  for (const name of saveFiles(dir)) {
    const from = path.join(dir, name), to = path.join(folder, name);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    manifest.files.push({ name, bytes: fs.statSync(to).size, sha256: sha256(to) });
  }
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const problems = checkSaves(folder);
  if (problems.length) throw Error(`the backup ${folder} did not check out: ${problems.join('; ')}`);
  return { folder, manifest };
}

// What's wrong with a backup of the saves: an empty list if it's whole.
export function checkSaves(folder: string): string[] {
  let manifest: SavesManifest;
  try {
    manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8')) as SavesManifest;
  } catch {
    return ['no readable manifest.json'];
  }
  const problems: string[] = [];
  for (const f of manifest.files) {
    const file = path.join(folder, f.name);
    if (!fs.existsSync(file)) problems.push(`${f.name} is missing`);
    else if (sha256(file) !== f.sha256) problems.push(`${f.name} has changed`);
  }
  return problems;
}

// Puts a backup of the saves back. Not while the server runs: it would save over them.
// The saves it replaces are backed up first (that backup is returned). Saves that are
// not in the backup are left as they are.
export function restoreSaves(folder: string, dir: string, now = Date.now()): string {
  const problems = checkSaves(folder);
  if (problems.length) throw Error(`${folder} is not whole, nothing restored: ${problems.join('; ')}`);
  const before = backupSaves(dir, { now, label: 'before-restore' }).folder;
  const { files } = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8')) as SavesManifest;
  for (const f of files) {
    const to = path.join(dir, f.name), draft = `${to}.${process.pid}.tmp`;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(folder, f.name), draft);
    fs.renameSync(draft, to);
  }
  return before;
}
