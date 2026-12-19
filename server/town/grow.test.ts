import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTown } from './layout.ts';
import { growTown } from './grow.ts';
import { assertSoundTown, deskFiles } from './townChecks.ts';
import { harbourOf } from '../../shared/harbour.ts';
import { lotOf, type Desk, type Rect, type TownMap } from '../../shared/town.ts';

const FILES = [
  'README.md', 'package.json',
  'src/main.ts', 'src/app.ts',
  'src/utils/a.ts', 'src/utils/b.ts',
  'docs/guide.md',
  ...Array.from({ length: 40 }, (_, i) => `src/components/c${i}.tsx`),
];
const start = buildTown('/p/demo', FILES);

// Every building that is still there sits exactly where it was, with its old desks.
function assertNothingMoved(before: TownMap, after: TownMap): void {
  for (const b of before.buildings) {
    const now = after.buildings.find((a) => a.folder === b.folder && a.rect.x === b.rect.x && a.rect.y === b.rect.y);
    const stillHasFiles = b.desks.some((d) => deskFiles(after).includes(d.file));
    if (!now) {
      assert.ok(!stillHasFiles, `${b.folder || 'root'} moved`); // only an emptied building may go
      continue;
    }
    assert.deepEqual(now.rect, b.rect);
    assert.deepEqual(now.door, b.door);
    for (const d of b.desks) {
      const still: Desk | undefined = now.desks.find((n) => n.file === d.file);
      if (still) assert.deepEqual(still, d, `${d.file} stays at its desk`);
    }
  }
  for (const yard of ['testingGround', 'farmland', 'pasture'] as const) assert.deepEqual(after[yard], before[yard]);
  for (const list of ['roads', 'paths', 'structures'] as const) {
    assert.deepEqual(after[list].slice(0, before[list].length), before[list], `${list} stay, new ones come after`);
  }
  // New islands may join the ones there were.
  const { isles = [], ...first } = after.world, { isles: had = [], ...was } = before.world;
  assert.deepEqual([first, isles.slice(0, had.length), after.gate], [was, had, before.gate]);
  assert.ok(after.width >= before.width && after.height >= before.height);
}

function assertSound(before: TownMap, after: TownMap, files: string[]): void {
  assert.deepEqual(deskFiles(after), [...files].sort());
  assert.equal(after.fileCount, files.length);
  assertNothingMoved(before, after);
  assertSoundTown(after);
}

test('no change gives back the same town', () => {
  assert.equal(growTown(start, [...FILES].reverse(), false), start);
});

test('a new file takes a free desk in its folder: no new building, same size', () => {
  const files = [...FILES, 'src/utils/c.ts'];
  const grown = growTown(start, files, false);
  assertSound(start, grown, files);
  assert.equal(grown.buildings.length, start.buildings.length);
  assert.equal(grown.width, start.width);
  assert.equal(grown.height, start.height);
});

test('a removed file frees its desk; an emptied folder loses its building', () => {
  const files = FILES.filter((f) => f !== 'src/main.ts' && f !== 'docs/guide.md');
  const grown = growTown(start, files, false);
  assertSound(start, grown, files);
  assert.ok(!grown.buildings.some((b) => b.folder === 'docs'));
});

test('a new folder gets a new building near its parent folder', () => {
  const files = [...FILES, 'src/hooks/useThing.ts', 'src/hooks/useOther.ts'];
  const grown = growTown(start, files, false);
  assertSound(start, grown, files);
  const hooks = grown.buildings.find((b) => b.folder === 'src/hooks')!;
  assert.equal(hooks.label, 'hooks');
  assert.equal(hooks.desks.length, 2);
});

test('a full folder gets a second building; many rounds stay sound', () => {
  let town = start;
  let files = [...FILES];
  for (let round = 0; round < 6; round++) {
    const more = Array.from({ length: 15 }, (_, i) => `src/components/r${round}_${i}.tsx`);
    const before = town;
    files = [...files, ...more, `new${round}/file.ts`];
    town = growTown(town, files, false);
    assertSound(before, town, files);
  }
  assert.ok(town.buildings.filter((b) => b.folder === 'src/components').length > 1);
});

test('an emptied building leaves a cleared lot, which can be built on again', () => {
  const docs = start.buildings.find((b) => b.folder === 'docs')!;
  const without = FILES.filter((f) => f !== 'docs/guide.md');
  const emptied = growTown(start, without, false);
  assert.deepEqual(emptied.cleared, [lotOf(docs.rect)]);

  // A folder that comes and goes, over and over, keeps to the same land.
  let town = start;
  for (let round = 0; round < 8; round++) {
    const before = town;
    const files = round % 2 === 0 ? [...FILES, 'lone/x.ts'] : FILES;
    town = growTown(town, files, false);
    assertSound(before, town, files);
  }
  assert.ok(town.cleared.length <= 2, 'land is reused, not cleared again and again');
});

test('a structure goes up with every third building', () => {
  let files = [...FILES], town = start;
  for (let i = 0; i < 9; i++) {
    files = [...files, `extra${i}/a.ts`];
    town = growTown(town, files, false);
    assert.equal(town.structures.length, 1 + Math.floor(town.buildings.length / 3));
  }
  assert.ok(new Set(town.structures.map((s) => s.kind)).size >= 3, 'of different kinds');
});

test('a hall can still come to a town without root files', () => {
  const inFolders = FILES.filter((f) => f.includes('/'));
  const before = buildTown('/p/demo', inFolders);
  const after = growTown(before, FILES, false);
  assertSound(before, after, FILES);
  const { rect } = after.buildings.find((b) => b.folder === '')!;
  assert.ok(Math.hypot(rect.x + rect.w / 2 - after.world.cx, rect.y + rect.h / 2 - after.world.cy) < 8, 'in the middle');
});

test('when the island is full, the map gets bigger, to the right and below', () => {
  let town = start, files = [...FILES];
  for (let round = 0; round < 60 && town.width === start.width; round++) {
    files = [...files, ...Array.from({ length: 400 }, (_, i) => `big${round}/f${i}.ts`)];
    town = growTown(town, files, false);
  }
  assert.ok(town.width > start.width && town.height > start.height);
  assertSound(start, town, files);
});

test('many rounds of coming and going stay sound, on several islands', () => {
  for (let island = 0; island < 6; island++) {
    let files = FILES, town = buildTown(`/p/grow${island}`, files);
    for (let round = 0; round < 12; round++) {
      // Some folders vanish, some fill up, some are new.
      files = [
        ...files.filter((f) => !f.startsWith(`n${round - 3}/`) && !(round === 5 && f.startsWith('src/components/'))),
        ...Array.from({ length: 3 + round * 2 }, (_, i) => `n${round}/f${i}.ts`),
        ...Array.from({ length: 6 }, (_, i) => `src/utils/r${round}_${i}.ts`),
      ];
      const before = town;
      town = growTown(town, files, false);
      assertSound(before, town, files);
    }
  }
});

test('a growing town stays off its harbour', () => {
  const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (let island = 0; island < 4; island++) {
    let files = FILES, town = buildTown(`/p/port${island}`, files);
    for (let round = 0; round < 10; round++) {
      files = [...files, ...Array.from({ length: 40 }, (_, i) => `n${round}_${i % 8}/f${i}.ts`)];
      town = growTown(town, files, false);
    }
    const { area } = harbourOf(town)!;
    for (const { rect, folder } of town.buildings) assert.ok(!overlap(rect, area), `${folder} is on the harbour`);
  }
});
