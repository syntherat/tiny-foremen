import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { harbourOf, PIER_LENGTH } from '../../shared/harbour.ts';
import { CLASSIC, designOf } from '../../shared/harbourDesign.ts';
import { terrainOf } from '../../shared/terrain.ts';
import type { TownMap } from '../../shared/town.ts';
import { growTown } from './grow.ts';
import { buildTown } from './layout.ts';
import { forgetTown, loadTown, openTown, savedFile, saveTown, TOWN_VERSION } from './saved.ts';
import { scanProject } from './scan.ts';
import { assertSoundTown, deskFiles } from './townChecks.ts';

const FILES = ['README.md', 'src/main.ts', 'src/utils/a.ts', 'docs/guide.md'];
const scanOf = (files: string[]) => () => ({ files, truncated: false });

// A folder of its own for each test, gone when it ends.
function tempDir(t: { after: (fn: () => void) => void }): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiny-foremen-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('a restart gives back the very same town', (t) => {
  const dir = tempDir(t);
  const first = openTown('/p/demo', scanOf(FILES), dir);
  assert.deepEqual(openTown('/p/demo', scanOf(FILES), dir), first);
});

test('a grown town keeps its buildings after a restart, where a new layout would move them', (t) => {
  const dir = tempDir(t);
  let files = FILES, town = openTown('/p/demo', scanOf(files), dir);
  for (let round = 0; round < 10; round++) {
    files = [...files, ...Array.from({ length: 12 }, (_, i) => `n${round}/f${i}.ts`)];
    town = growTown(town, files, false);
    saveTown(town, dir);
  }
  assert.notDeepEqual(buildTown('/p/demo', files).buildings, town.buildings);
  assert.deepEqual(openTown('/p/demo', scanOf(files), dir), town);
});

test('files changed while the server was off: the saved town grows, nothing else moves', (t) => {
  const dir = tempDir(t);
  const before = openTown('/p/demo', scanOf(FILES), dir);
  const files = [...FILES.filter((f) => f !== 'docs/guide.md'), 'lib/x.ts'];
  const after = openTown('/p/demo', scanOf(files), dir);
  assert.deepEqual(deskFiles(after), [...files].sort());
  assertSoundTown(after);
  for (const folder of ['', 'src', 'src/utils']) {
    const find = (town: TownMap) => town.buildings.find((b) => b.folder === folder);
    assert.deepEqual(find(after), find(before));
  }
  assert.deepEqual(loadTown('/p/demo', dir), after, 'and it is saved');
});

test('a folder that cannot be read shows its saved town, and does not empty it', (t) => {
  const dir = tempDir(t);
  const gone = path.join(dir, 'no-such-folder');
  const before = openTown(gone, scanOf(FILES), dir);
  assert.deepEqual(openTown(gone, () => scanProject(gone), dir), before);
  assert.deepEqual(loadTown(gone, dir), before);
});

test('a broken file or another version: a new town, saved over it', (t) => {
  const dir = tempDir(t);
  t.mock.method(console, 'warn', () => {});
  const fresh = openTown('/p/demo', scanOf(FILES), dir);
  const file = savedFile('/p/demo', dir);
  for (const bad of ['{"version":1,"tow', 'null', JSON.stringify({ version: TOWN_VERSION + 1, town: fresh })]) {
    fs.writeFileSync(file, bad);
    assert.deepEqual(openTown('/p/demo', scanOf(FILES), dir), fresh);
    assert.deepEqual(loadTown('/p/demo', dir), fresh);
  }
});

test('projects with the same name have a town each, and one can be forgotten', (t) => {
  const dir = tempDir(t);
  openTown('/a/app', scanOf(FILES), dir);
  openTown('/b/app', scanOf(FILES), dir);
  assert.notEqual(savedFile('/a/app', dir), savedFile('/b/app', dir));
  assert.equal(forgetTown('/a/app', dir), true);
  assert.equal(forgetTown('/a/app', dir), false);
  assert.equal(loadTown('/a/app', dir), undefined);
  assert.ok(loadTown('/b/app', dir));
});

test('the land and harbour under saved towns have not changed', () => {
  // Fixed islands and piers, so only the land and the harbour's own rules count, not layout.ts.
  const hash = createHash('sha256');
  const size = 163, cx = 81, cy = 81;
  const empty = buildTown('/p/land', FILES);
  for (let seed = 1; seed <= 8; seed++) {
    const bare = { ...empty, width: size, height: size, world: { seed, cx, cy, radius: 56 } };
    const terrain = terrainOf(bare);
    let shore = cy;
    for (let y = cy; y < size; y++) if (!terrain.isSea(cx, y)) shore = y;
    const gate = { x: cx, y: shore + PIER_LENGTH };
    // The same design must give the same harbour: where things are, not how they're kept.
    for (const harbour of [CLASSIC, designOf(seed)]) {
      const h = harbourOf({ ...bare, gate, harbour, roads: [{ points: [{ x: cx, y: gate.y - 1 }, gate] }] })!;
      hash.update(JSON.stringify([h.area, h.quay, h.frontage, h.piers, h.moles, h.berths]));
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      hash.update(terrain.isHill(x, y) ? 'h' : terrain.isSea(x, y) ? 's' : terrain.isWater(x, y) ? 'w' : '.');
    }
  }
  assert.equal(`${TOWN_VERSION} ${hash.digest('hex').slice(0, 16)}`, '2 183880a43d2a4e19',
    'saved towns no longer fit: add 1 to TOWN_VERSION in saved.ts, and put the new value here');
});
