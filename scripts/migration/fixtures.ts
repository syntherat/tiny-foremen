// Only generated towns. No caller-supplied paths, project scans or default save directories.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { withAvenues } from '../../server/town/avenues.ts';
import { buildModernTown, withHarbour } from '../../server/town/planned.ts';
import { loadTown, savedFile, saveTown } from '../../server/town/saved.ts';
import { backupSaves, checkSaves, restoreSaves } from '../../server/city/persistence/backup.ts';
import { withLevels } from '../../shared/work.ts';
import type { TownMap } from '../../shared/town.ts';

export function fixture(name: string, folders: Record<string, [number, number]>, trips: number) {
  const files = Object.entries(folders).flatMap(([folder, [count]]) =>
    Array.from({ length: count }, (_, i) => (folder ? folder + '/' : '') + i + '.ts'));
  const edits = Object.fromEntries(Object.entries(folders).map(([folder, [, n]]) => [folder, n]));
  const total = Object.values(edits).reduce((a, b) => a + b, 0);
  const built = buildModernTown('/fixtures/' + name, files);
  // Each stands for one kind of place (a full island, one with a bridge, a harbour in the way), found on the land as it
  // was before the main island grew. `today` gives the same project a city as a new one gets it.
  const town: TownMap = { ...built, world: { ...built.world, homeGrow: 1 } };
  return withAvenues(withHarbour(withLevels(town, { folders: edits, total, trips })));
}

export function today(town: TownMap): TownMap {
  const { homeGrow: _, ...world } = town.world;
  return { ...town, world };
}

export function rehearsal<T>(town: TownMap, run: (copy: TownMap, database: string) => T) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foremen-rehearsal-'));
  try {
    const source = path.join(dir, 'source'), restored = path.join(dir, 'restored');
    saveTown(town, source);
    const original = savedFile(town.project, source);
    const bytes = fs.readFileSync(original);
    const { folder } = backupSaves(source);
    restoreSaves(folder, restored);
    assert.deepEqual(fs.readFileSync(savedFile(town.project, restored)), bytes);
    const copy = loadTown(town.project, restored);
    assert.ok(copy);
    const result = run(copy, path.join(dir, 'review.db'));
    assert.deepEqual(fs.readFileSync(original), bytes);
    assert.deepEqual(checkSaves(folder), []);
    return result;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export function developed() {
  return fixture('Delta', {
    '': [8, 125], src: [48, 310], tests: [32, 46], docs: [27, 17], scripts: [11, 10],
    data: [15, 135], config: [6, 0], client: [42, 52], server: [81, 13],
    shared: [14, 0], assets: [28, 0],
  }, 7);
}

export function small() {
  return fixture('Pine', { '': [2, 0], src: [1, 0] }, 0);
}

export function crowded() {
  const folders: Record<string, [number, number]> = { '': [6, 300], src: [40, 125] };
  for (let i = 1; i <= 96; i++) folders['src/unit-' + i] = [3, i % 4 === 0 ? 40 : 10];
  return fixture('Quarry', folders, 27);
}

// Small home islands, so the folders fill them and the agents build a bridge.
// Knollwick is also worked hard enough to earn street upgrades.
export function bridged() { return bridgeCase('Knollwick', 90, 60, 40); }
export function farBridge() { return bridgeCase('Knollhaven', 45, 20, 10); }
function bridgeCase(name: string, count: number, edits: number, trips: number) {
  const folders: Record<string, [number, number]> = { '': [6, 300], src: [40, 125] };
  for (let i = 1; i <= count; i++) folders['src/unit-' + i] = [3, edits];
  return fixture(name, folders, trips);
}

// Worked hard enough for the older streets to have earned avenues.
export function busy() {
  const folders: Record<string, [number, number]> = { '': [6, 1500], src: [40, 1500] };
  for (let i = 1; i <= 30; i++) folders['src/u' + i] = [3, 200];
  return fixture('Heath', folders, 60);
}

// Additional parking example with a hall, workshops and offices.
export function harbour() { return parkingCase('Harbour'); }
export function vale() { return parkingCase('Vale'); }
function parkingCase(name: string) {
  return fixture(name, { '': [8,150], src: [40,155], scripts: [5,30], client: [2,50], docs: [4,10], server: [50,170] },1);
}
