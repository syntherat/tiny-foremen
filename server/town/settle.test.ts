import { test } from 'node:test';
import assert from 'node:assert/strict';
import { terrainOf } from '../../shared/terrain.ts';
import { lotOf, yardsOf, type Rect } from '../../shared/town.ts';
import { buildTown } from './layout.ts';
import { Land, Settler, structuresEarned } from './settle.ts';
import { assertSoundTown } from './townChecks.ts';

const town = buildTown('/p/demo', ['README.md', 'src/a.ts', 'docs/b.md']);
const middle = { x: town.world.cx, y: town.world.cy };

test('the first structure is for free, then one for every third building', () => {
  assert.deepEqual([0, 2, 3, 5, 6].map(structuresEarned), [1, 1, 2, 2, 3]);
});

test('a site is free land: no hill, lot or road under it', () => {
  const land = new Land(town);
  const terrain = terrainOf(town);
  const site = land.findSite({ w: 6, h: 6 }, middle)!;
  const lot = lotOf(site);
  const things = [...town.buildings, ...yardsOf(town), ...town.structures].map((t) => lotOf(t.rect));
  for (const r of things) assert.ok(!overlaps(r, lot));
  for (const { points } of town.paths) for (const p of points) assert.ok(!overlaps({ ...p, w: 1, h: 1 }, lot));
  for (const { points } of town.roads) for (const p of points) assert.ok(!overlaps({ x: p.x - 1, y: p.y - 1, w: 3, h: 3 }, lot), 'next to a road');
  for (let y = lot.y; y < lot.y + lot.h; y++) for (let x = lot.x; x < lot.x + lot.w; x++) assert.ok(!terrain.isHill(x, y));
});

test('a site is near where it was wanted, and gone once taken', () => {
  const land = new Land(town);
  const first = land.findSite({ w: 6, h: 6 }, middle)!;
  land.occupy(first);
  const second = land.findSite({ w: 6, h: 6 }, middle)!;
  assert.ok(!overlaps(lotOf(first), lotOf(second)));
});

test('a cleared lot is a site again, even with the old door path in its ring', () => {
  const docs = town.buildings.find((b) => b.folder === 'docs')!.rect;
  const size = { w: docs.w, h: docs.h }, spot = { x: docs.x + docs.w / 2, y: docs.y + docs.h / 2 };
  const emptied = { ...town, buildings: town.buildings.filter((b) => b.rect !== docs), cleared: [lotOf(docs)] };
  assert.deepEqual(new Land(emptied).findSite(size, spot, { jitter: 0 }), docs);
});

test('with a reach, finds nothing further off', () => {
  const land = new Land(town);
  const { testingGround: yard } = town;
  assert.equal(land.findSite({ w: 3, h: 3 }, { x: yard.x + 6, y: yard.y + 6 }, { reach: 2 }), undefined);
});

test('no room at all: the map gets bigger, and the given one stays as it was', () => {
  const copy = structuredClone(town);
  const settler = new Settler(town);
  const site = settler.siteFor({ w: town.width, h: 6 }, middle);
  assert.ok(settler.town.width > town.width);
  assert.ok(site.x >= 1 && site.x + site.w < settler.town.width);
  assert.deepEqual(town, copy);
});

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

// Found by a sweep over many names: hills that pushed a big hall onto the landing,
// a hill on the landing itself, and hills round an empty hall's spot.
test('the gate road always reaches the pier, whatever the hills do', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => `f${i}`);
  const cases: [string, string[]][] = [
    ['/p/h61', many(500)], ['/p/h38', many(1500)], // big halls
    ['/p/h253', ['a']], //                            a hill on the landing
    ['/p/h42', []], ['/p/h96', []], //                no root files
  ];
  for (const [project, files] of cases) {
    const town = buildTown(project, files);
    assertSoundTown(town);
    assert.ok(town.roads[0]!.points.length > 5, `${project}: more than just the pier`);
    assert.deepEqual(town.roads[0]!.points.at(-1), town.gate);
  }
});
