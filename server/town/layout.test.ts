import { test } from 'node:test';
import assert from 'node:assert/strict';
import { biomeOf } from '../../shared/terrain.ts';
import { isLandmark, lotOf, STRUCTURE_SIDE, yardsOf } from '../../shared/town.ts';
import { buildTown } from './layout.ts';
import { assertSoundTown, assertWaysStartAtDoorsteps, deskFiles } from './townChecks.ts';

// A small but realistic project: root files, nesting, one big folder.
const FILES = [
  'README.md', 'package.json',
  'src/main.ts', 'src/app.ts',
  'src/utils/a.ts', 'src/utils/b.ts',
  'docs/guide.md',
  ...Array.from({ length: 40 }, (_, i) => `src/components/c${i}.tsx`),
];

// `files` files over about `folders` folders, some nested, some in the root.
function project(files: number, folders: number): string[] {
  return Array.from({ length: files }, (_, i) => {
    const f = i % folders;
    if (f === 0) return `r${i}.ts`;
    return f % 3 === 0 ? `top${f % 9}/f${i}.ts` : `top${f % 9}/s${f % 5}/d${f}/f${i}.ts`;
  });
}

test('one building per folder with files, every file gets a desk', () => {
  const town = buildTown('/p/demo', FILES);
  assert.deepEqual(town.buildings.map((b) => b.folder).sort(), ['', 'docs', 'src', 'src/components', 'src/utils']);
  assert.deepEqual(deskFiles(town), [...FILES].sort());
  assert.equal(town.buildings.find((b) => b.folder === '')!.label, 'demo');
});

test('every town is sound, on any island, at any size', () => {
  const biomes = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const files = [0, 1, 12, 60, 250][i % 5]!;
    const town = buildTown(`/p/island${i}`, project(files, 2 + (i * 7) % 45));
    biomes.add(biomeOf(town.world));
    try {
      assertSoundTown(town);
      assertWaysStartAtDoorsteps(town);
    } catch (error) {
      throw new Error(`island${i} with ${files} files`, { cause: error });
    }
  }
  assert.equal(biomes.size, 6, 'all biomes are covered');
});

test('same files give the same town, in any order', () => {
  const files = project(200, 30);
  assert.deepEqual(buildTown('/p/demo', files), buildTown('/p/demo', [...files].reverse()));
});

test('another project is another world', () => {
  assert.notEqual(buildTown('/p/demo', FILES).world.seed, buildTown('/p/other', FILES).world.seed);
});

test('an empty project still has its yards, its statue and a road to the gate', () => {
  const town = buildTown('/p/empty', []);
  assert.equal(town.buildings.length, 0);
  assert.equal(town.testingGround.w, 12);
  assert.deepEqual(town.structures.map((s) => s.kind), ['statue']);
  assertSoundTown(town);
});

test('without root files, the middle of the island is left free', () => {
  const town = buildTown('/p/demo', FILES.filter((f) => f.includes('/')));
  const { cx, cy } = town.world;
  for (const rect of [...town.buildings.map((b) => b.rect), ...yardsOf(town).map((y) => y.rect)]) {
    const lot = lotOf(rect);
    assert.ok(!(cx >= lot.x && cx < lot.x + lot.w && cy >= lot.y && cy < lot.y + lot.h), 'the hall\'s spot is taken');
  }
  assertSoundTown(town);
});

test('the gate road wanders down to the shore, then runs straight out as a pier', () => {
  for (let i = 0; i < 20; i++) {
    const town = buildTown(`/p/wander${i}`, FILES);
    const { points } = town.roads[0]!;
    const last = points.length - 1;
    const turnsAt = (p: number) => points[p + 1]!.x - points[p]!.x !== points[p]!.x - points[p - 1]!.x;
    const turns = points.slice(1, last).filter((_, p) => turnsAt(p + 1)).length;
    assert.ok(turns >= 6, `wander${i}: only ${turns} turns`);
    for (let p = last - 3; p < last; p++) assert.ok(!turnsAt(p), `wander${i}: the pier bends`);
  }
});

test('ways rarely run side by side', () => {
  const town = buildTown('/p/demo', project(200, 30));
  const owner = new Map<string, number>(); // tile -> the first way on it
  const ways = [...town.roads, ...town.paths];
  ways.forEach(({ points }, w) => points.forEach((p) => owner.has(`${p.x},${p.y}`) || owner.set(`${p.x},${p.y}`, w)));
  let beside = 0;
  for (const [tile, w] of owner) {
    const [x, y] = tile.split(',').map(Number) as [number, number];
    if ([[x + 1, y], [x, y + 1]].some(([nx, ny]) => (owner.get(`${nx},${ny}`) ?? w) !== w)) beside++;
  }
  assert.ok(beside < owner.size * 0.15, `${beside} of ${owner.size} tiles`);
});

test('relatives live closer together than strangers', () => {
  const town = buildTown('/p/kin', project(300, 60));
  const distances = { same: [] as number[], other: [] as number[] };
  for (const a of town.buildings) for (const b of town.buildings) {
    if (a === b || !a.folder || !b.folder) continue;
    const kin = a.folder.split('/')[0] === b.folder.split('/')[0];
    distances[kin ? 'same' : 'other'].push(Math.hypot(a.rect.x - b.rect.x, a.rect.y - b.rect.y));
  }
  const mean = (list: number[]) => list.reduce((sum, n) => sum + n, 0) / list.length;
  assert.ok(mean(distances.same) < mean(distances.other));
});

test('5000 files in 800 folders settle in a few seconds', () => {
  const files = Array.from({ length: 5000 }, (_, i) => `top${(i % 800) % 12}/d${i % 800}/f${i}.ts`);
  const started = process.cpuUsage();
  const town = buildTown('/p/huge', files);
  const { user, system } = process.cpuUsage(started), took = (user + system) / 1000; // its own work, however busy the machine is
  assert.equal(town.buildings.length, 800);
  assert.equal(deskFiles(town).length, 5000);
  assert.ok(took < 10_000, `took ${Math.round(took)} ms`); // about 1 s on a Mac; 3 to 6 on a laptop that is busy with all the other tests
  assertSoundTown(town);
});

test('a big town has structures of several sizes, and a landmark for every 60 buildings', () => {
  const files = Array.from({ length: 1500 }, (_, i) => `top${(i % 200) % 8}/d${i % 200}/f${i}.ts`);
  const town = buildTown('/p/varied', files);
  for (const s of town.structures) {
    assert.equal(s.rect.w, STRUCTURE_SIDE[s.kind], `${s.kind} is ${STRUCTURE_SIDE[s.kind]} wide`);
    assert.equal(s.rect.h, STRUCTURE_SIDE[s.kind]);
  }
  const landmarks = town.structures.filter((s) => isLandmark(s.kind));
  assert.equal(landmarks.length, Math.floor(town.buildings.length / 60));
  assert.ok(town.structures.some((s) => STRUCTURE_SIDE[s.kind] === 2), 'small ones too');
  assert.ok(new Set(town.structures.map((s) => s.kind)).size >= 10, 'many kinds');
  assertSoundTown(town);
});
