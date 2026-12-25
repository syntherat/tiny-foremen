import assert from 'node:assert/strict';
import test from 'node:test';
import { bridged } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { terrainOf } from '../terrain.ts';
import type { Point } from '../town.ts';
import { CELL } from './planGrid.ts';
import { bridgePlaces, bridgesEarned, clearOfPiers, deckAt, LEAF, likesBridges, PITCH, roadBridgeLamps, roadBridgesOf, roadBridgeTowers, WIDE, type RoadBridgeSite } from './roadBridges.ts';
import { sceneryOf } from './scenery.ts';

// A strait between two shores, `wide` cells of water from cell 10 on, and a bridge straight over it in row y.
const cols = 100, over = (wide: number, y = 10): RoadBridgeSite => ({ ends: [{ cell: y * cols + 5, out: 'E', on: 7 }, { cell: y * cols + 14 + wide, out: 'W', on: 7 }] });
const strait = (wide: number) => ({ isWater: (x: number) => x >= 10 * CELL && x < (10 + wide) * CELL });
const SEEDS = Array.from({ length: 40 }, (_, i) => i * 7919 + 3);

test('a bridge comes down to the street at both ends, and climbs gently', () => {
  for (const wide of [4, 12, 30]) {
    const [b] = roadBridgesOf([over(wide)], cols, strait(wide), 7), n = b!.line.length;
    assert.ok(deckAt(b!, 0) === 0 && Math.abs(deckAt(b!, b!.long)) < 1e-9);
    const steps = b!.line.slice(1).map((_, i) => Math.abs(deckAt(b!, (i + 1) * PITCH) - deckAt(b!, i * PITCH)) / PITCH);
    assert.ok(Math.max(...steps) < 0.2, `as steep as ${Math.max(...steps).toFixed(2)}`);
    for (let i = 1; i < n; i++) assert.ok(Math.abs(Math.hypot(b!.line[i]!.x - b!.line[i - 1]!.x, b!.line[i]!.y - b!.line[i - 1]!.y) - PITCH) < 0.05);
    assert.ok(b!.body[0] >= b!.wet[0] && b!.body[1] <= b!.wet[1], 'its towers stand in the water');
  }
});

test('its kind goes by its length, and no two in a city look the same', () => {
  const kinds = (wide: number) => new Set(SEEDS.map(seed => roadBridgesOf([over(wide)], cols, strait(wide), seed)[0]!.kind));
  assert.deepEqual([...kinds(3)].sort(), ['beam', 'girder']);
  for (const k of kinds(12)) assert.ok(['arch', 'truss', 'girder', 'opening'].includes(k), k);
  for (const k of kinds(28)) assert.ok(['stayed', 'suspension', 'opening'].includes(k), k);
  for (const seed of SEEDS) {
    const all = roadBridgesOf([over(20, 10), over(20, 30), over(20, 50)], cols, strait(20), seed);
    assert.equal(new Set(all.map(b => b.kind)).size, 3); assert.equal(new Set(all.map(b => b.paint)).size, 3);
    assert.equal(all.filter(b => b.kind === 'opening').length, 1, 'one of them opens for ships');
    // The ones that stand keep their looks when another comes.
    assert.deepEqual(roadBridgesOf([over(20, 10), over(20, 30)], cols, strait(20), seed), all.slice(0, 2));
  }
});

test('an opening bridge has its four towers in the water, and no lamp on what lifts', () => {
  const all = SEEDS.flatMap(seed => roadBridgesOf([over(20, 10), over(20, 30)], cols, strait(20), seed)), opening = all.filter(b => b.kind === 'opening');
  assert.ok(opening.length >= SEEDS.length);
  for (const b of opening) {
    const middle = (b.body[0] + b.body[1]) / 2, towers = roadBridgeTowers(b);
    assert.equal(towers.length, 4);
    for (const t of towers) assert.ok(t.s > b.wet[0] && t.s < b.wet[1] && Math.abs(t.side) > WIDE);
    assert.ok(roadBridgeLamps(b).length > 4 && roadBridgeLamps(b).every(s => Math.abs(s - middle) > LEAF + 1));
  }
  assert.ok(all.filter(b => b.kind !== 'opening').every(b => !roadBridgeTowers(b).length));
});

test('bridges are earned: some cities get many, some keep to their ferries', () => {
  for (const seed of SEEDS) {
    const by = [0, 1, 2, 3, 4, 5].map(level => bridgesEarned(level, seed));
    assert.ok(by[0] === 0 && by[1] === 0 && by.every((n, i) => !i || n >= by[i - 1]!) && by.at(-1)! <= 3);
    assert.equal(by[4], likesBridges(seed) ? 3 : 1);
  }
  const like = SEEDS.filter(likesBridges).length;
  assert.ok(like > 10 && like < 30, `${like} of ${SEEDS.length} like bridges`);
});

const town = bridged(), { plan, city } = rebuild(town), v = viewOf(plan, city, town), terrain = terrainOf(v), bare = sceneryOf(v, terrain), places = bridgePlaces(v, terrain, bare);
const cellOf = (p: Point) => Math.floor(p.y / CELL) * v.cols + Math.floor(p.x / CELL);

test('every place joins two islands, square to two streets in use, over nothing that is there', () => {
  assert.ok(places.length > 1);
  const built = new Set(v.streets.built), taken = new Set(v.sites.flatMap(s => { const out: number[] = []; for (let y = 0; y < s.rect.h; y++) for (let x = 0; x < s.rect.w; x++) out.push((s.rect.y + y) * v.cols + s.rect.x + x); return out; }));
  for (const place of places) {
    const b = roadBridgesOf([place], v.cols, terrain, plan.seed)[0]!;
    assert.notEqual(place.parts[0], place.parts[1]);
    for (const { cell } of place.ends) assert.ok(built.has(cell));
    for (const [p, q] of [[b.line[0]!, b.line[4]!], [b.line.at(-1)!, b.line.at(-5)!]]) assert.ok(Math.min(Math.abs(p!.x - q!.x), Math.abs(p!.y - q!.y)) < 0.01, 'it leaves the street squarely');
    for (const p of b.line.slice(1, -1)) if (!terrain.isWater(Math.floor(p.x), Math.floor(p.y))) assert.ok(!built.has(cellOf(p)) && !taken.has(cellOf(p)), 'over a street or a building');
    for (const { points } of bare.track) for (const p of points) assert.ok(b.line.every(q => Math.hypot(p.x - q.x, p.y - q.y) > WIDE + 0.5), 'over the railway');
  }
});

test('the streets it joins get a real junction, and nothing that stands moves', () => {
  const site = places.find(({ ends }) => clearOfPiers(sceneryOf({ ...v, roadBridges: [{ ends }] }, terrain)))!, now = sceneryOf({ ...v, roadBridges: [{ ends: site.ends }] }, terrain), [b] = now.roadBridges;
  assert.ok(now.landings.every(l => b!.line.every(p => Math.hypot(p.x - l.x, p.y - l.y) > WIDE)));
  const at = (s: typeof now, cell: number) => s.streets.filter(q => q.cx === cell % v.cols && q.cy === Math.floor(cell / v.cols));
  b!.ends.forEach((e, k) => {
    assert.ok(at(now, e.cell).length === 1 && at(now, b!.stubs[k]!).length === 0, 'the street is there, and no street piece under the bridge');
    assert.ok(at(now, e.cell)[0]!.links.has(e.out) && !at(bare, e.cell)[0]!.links.has(e.out), 'the street has a way to the bridge');
    assert.ok(at(now, e.cell)[0]!.surface !== 'gravel', 'and is paved');
  });
  assert.deepEqual(now.streets.map(s => s.cy * v.cols + s.cx).sort((a, b) => a - b), bare.streets.map(s => s.cy * v.cols + s.cx).sort((a, b) => a - b), 'the same streets');
  assert.deepEqual(now.track, bare.track); assert.deepEqual(now.stations, bare.stations);
  // Two islands a bridge joins need no other.
  assert.ok(bridgePlaces({ ...v, roadBridges: [{ ends: site.ends }] }, terrain, now).every(p => p.parts.join() !== site.parts.join()));
});
