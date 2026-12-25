// Saved towns: each project's town is kept on disk, so a restart never moves
// what's built. One JSON file per project, outside the project so it never
// shows up in its git:
//
//   ~/.claude/tiny-foremen/towns/<folder name>-<hash of its path>.json
//
// openTown() gives a project's town when the server starts:
//
//   nothing saved  -> a new town (layout.ts)
//   a saved town   -> the same one, grown (grow.ts) by whatever changed
//                     while the server was off
//
// To start a town afresh: `tiny-foremen fresh [path]` deletes its file.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { TownMap } from '../../shared/town.ts';
import { swapIn } from '../folders.ts';
import { growTown } from './grow.ts';
import { withHarbourDesign } from './harbours.ts';
import { buildModernTown, withOutside, mendTown } from './planned.ts';
import type { ScanResult } from './scan.ts';

// Add 1 when a saved town would no longer fit the code that reads it: TownMap
// changed, or the land or harbour under it did (neither is in the file: both are
// worked out again from `world` and the pier). Saved towns of another version are
// laid out afresh. A test in saved.test.ts fails if the land or harbour changes.
// 2 (2026-12-20): modern towns, built on a master plan (planned.ts); every older town is laid out afresh.
export const TOWN_VERSION = 2;

export const DIR = process.env.TINY_FOREMEN_DIR ?? path.join(os.homedir(), '.claude', 'tiny-foremen');

type SavedTown = { version: number; town: TownMap };

export function savedFile(project: string, dir = DIR): string {
  const hash = createHash('sha256').update(project).digest('hex').slice(0, 12);
  return path.join(dir, 'towns', `${path.basename(project) || 'root'}-${hash}.json`);
}

// Never throws: a town that can't be saved still shows, it just won't be remembered.
export function saveTown(town: TownMap, dir = DIR): void {
  const file = savedFile(town.project, dir);
  const saved: SavedTown = { version: TOWN_VERSION, town };
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Write next to it, then swap: stopping halfway can't leave half a town.
    const draft = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(draft, JSON.stringify(saved));
    swapIn(draft, file);
  } catch (err) {
    console.warn(`could not save the town of ${town.project}:`, (err as Error).message);
  }
}

// The saved town, or undefined if there is none we can use.
export function loadTown(project: string, dir = DIR): TownMap | undefined {
  const file = savedFile(project, dir);
  try {
    const { version, town } = JSON.parse(fs.readFileSync(file, 'utf8')) as SavedTown;
    if (version === TOWN_VERSION && town.project === project) return town;
    console.warn(`${file} is from another version: laying the town out afresh`);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.warn(`can't read ${file}, laying the town out afresh:`, (err as Error).message);
  }
  return undefined;
}

// When the town was last saved, or 0 if it never was.
export function savedAt(project: string, dir = DIR): number {
  return fs.statSync(savedFile(project, dir), { throwIfNoEntry: false })?.mtimeMs ?? 0;
}

// Every project with a saved town (and its folder still there), the oldest file first.
export function savedProjects(dir = DIR): string[] {
  const towns = path.join(dir, 'towns');
  let files: string[];
  try {
    files = fs.readdirSync(towns).filter((n) => n.endsWith('.json')).map((n) => path.join(towns, n));
  } catch {
    return []; // nothing saved yet
  }
  const found: { project: string; at: number }[] = [];
  for (const file of files) {
    try {
      const { town } = JSON.parse(fs.readFileSync(file, 'utf8')) as SavedTown;
      if (fs.existsSync(town.project)) found.push({ project: town.project, at: fs.statSync(file).mtimeMs });
    } catch {
      // a broken file: that town is laid out afresh when it's started again
    }
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.project);
}

// Forget a project's town, so the next start lays it out afresh. False if none was saved.
export function forgetTown(project: string, dir = DIR): boolean {
  const file = savedFile(project, dir);
  if (!fs.existsSync(file)) return false;
  fs.rmSync(file);
  return true;
}

// `scan` throws when the folder can't be read (a disk not plugged in, say): then the
// town is shown as it was, and nothing is saved, so it's all still there next time.
export function openTown(project: string, scan: () => ScanResult, dir = DIR): TownMap {
  const loaded = loadTown(project, dir);
  const saved = loaded && (loaded.world.modern ? mendTown(withOutside(loaded)) : withHarbourDesign(loaded));
  let found: ScanResult;
  try {
    found = scan();
  } catch (err) {
    console.warn(`could not read ${project}:`, (err as Error).message);
    return saved ?? buildModernTown(project, []);
  }
  const town = saved ? growTown(saved, found.files, found.truncated) : buildModernTown(project, found.files, found.truncated);
  if (town !== loaded) saveTown(town, dir);
  return town;
}
