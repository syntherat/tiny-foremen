import assert from 'node:assert/strict';
import test from 'node:test';
import { bridged, crowded } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { Terrain } from '../terrain.ts';
import type { Point } from '../town.ts';
import { APART, landingsOf, type Shore } from './landings.ts';
import { sceneryOf } from './scenery.ts';
import type { SeaBridge } from './seaBridges.ts';
import { longOf, mooredIn, wideOf } from './ships.ts';

for (const [name, make] of [['islands', bridged], ['crowded', crowded]] as const) {
  const town = make(), { plan, city } = rebuild(town), v = viewOf(plan, city, town), terrain = new Terrain(v.world, v.width, v.height);
  const wet = (p: Point) => terrain.isWater(Math.floor(p.x), Math.floor(p.y));
  const shore = (bridges: SeaBridge[]): Shore => ({ bridges, airport: [], kept: i => v.streets.built.includes(i), link: from => [from] });
  const along = (way: Point[]) => way.slice(1).flatMap((q, i) => { const p = way[i]!, n = Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) * 2); return Array.from({ length: n + 1 }, (_, k) => ({ x: p.x + (q.x - p.x) * k / n, y: p.y + (q.y - p.y) * k / n })); });
  const plain = landingsOf(v, terrain, shore([]));

  test(`with no bridge near, a landing stays where the plan has it, and its ferry keeps to the water: ${name}`, () => {
    assert.ok(plain.landings.length >= 2);
    for (const l of plain.landings) {
      const f = v.ferries[l.ferry]!, i = l.end ? f.exit[0]! : f.approach.at(-1)!;
      assert.ok(Math.abs(Math.hypot(l.x - i % v.width - 0.5, l.y - Math.floor(i / v.width) - 0.5) - 1.2) < 0.01);
    }
    for (const s of plain.sailings) assert.ok(along(s.way).every(wet), 'a ferry sails over land');
  });

  test(`a landing by a bridge moves along the shore, and so does its boat and its way: ${name}`, () => {
    const l = plain.landings[0]!, step = { x: Math.sign(l.boat.x - l.x), y: Math.sign(l.boat.y - l.y) }, side = { x: -step.y, y: step.x };
    // One that leaves the land right beside it.
    const line = Array.from({ length: 24 }, (_, k) => ({ x: l.x + side.x * 2 + step.x * (k / 2 - 2), y: l.y + side.y * 2 + step.y * (k / 2 - 2) }));
    const bridge: SeaBridge = { line, long: 11, tracks: [], half: 1, kind: 'truss', form: 0, paint: 0 }, now = landingsOf(v, terrain, shore([bridge])), m = now.landings.find(q => q.ferry === l.ferry && q.end === l.end)!;
    const gap = (p: Point) => Math.min(...line.map(q => Math.hypot(q.x - p.x, q.y - p.y))) - bridge.half;
    assert.ok(Math.hypot(m.x - l.x, m.y - l.y) > 2, 'it moved');
    for (const p of [m, m.boat, ...along(now.sailings[l.ferry]!.way)]) assert.ok(gap(p) > APART - 1, `still ${gap(p).toFixed(1)} tiles from the bridge`);
    assert.ok(along(now.sailings[l.ferry]!.way).every(wet), 'its ferry sails over land');
    assert.ok(m.path.every(p => !wet(p)), 'the footpath stays on land');
    assert.ok(Math.hypot(m.path.at(-1)!.x - m.x, m.path.at(-1)!.y - m.y) < 2, 'and leads to the pier');
    for (const [i, p] of m.path.entries()) if (i) assert.ok(Math.hypot(p.x - m.path[i - 1]!.x, p.y - m.path[i - 1]!.y) < 3.1, 'without a gap');
  });

  test(`a landing never moves to a lake: ${name}`, () => {
    // Right behind the landing there is a lake, nearer than the next free shore.
    const l = plain.landings[0]!, step = { x: Math.sign(l.boat.x - l.x), y: Math.sign(l.boat.y - l.y) }, lake = { x: Math.floor(l.x - step.x * 22), y: Math.floor(l.y - step.y * 22) };
    // Dry land with a lake in it, big enough for the boat.
    const inLake = (x: number, y: number) => Math.abs(x - lake.x) <= 15 && Math.abs(y - lake.y) <= 15, round = (x: number, y: number) => Math.abs(x - lake.x) <= 18 && Math.abs(y - lake.y) <= 18;
    const water = (x: number, y: number) => inLake(x, y) || !round(x, y) && terrain.isWater(x, y), land = Object.assign(Object.create(terrain) as Terrain, { isWater: water, isHill: (x: number, y: number) => !round(x, y) && terrain.isHill(x, y) });
    const line = Array.from({ length: 30 }, (_, k) => ({ x: l.x + step.x * (k / 2 - 1), y: l.y + step.y * (k / 2 - 1) })), now = landingsOf(v, land, shore([{ line, long: 15, tracks: [], half: 1, kind: 'truss', form: 0, paint: 0 }]));
    const m = now.landings.find(q => q.ferry === l.ferry && q.end === l.end)!;
    assert.ok(Math.hypot(m.x - l.x, m.y - l.y) > 2, 'it moved'); assert.ok(!inLake(Math.floor(m.boat.x), Math.floor(m.boat.y)), 'its boat lies in the lake');
    assert.ok(along(now.sailings[l.ferry]!.way).every(p => water(Math.floor(p.x), Math.floor(p.y))), 'its ferry sails over land');
  });

  test(`ships lie on open water and clear of each other: ${name}`, () => {
    const { harbour } = sceneryOf(v, terrain);
    if (!harbour) return;
    const piers = new Set([...harbour.quay, ...harbour.pier].map(p => p.x + ',' + p.y)), free = (p: Point) => wet(p) && !piers.has(Math.floor(p.x) + ',' + Math.floor(p.y));
    let before = 0;
    for (const level of [1, 2, 3, 4]) {
      const ships = mooredIn(harbour, level, v.world.seed, free);
      assert.ok(ships.length >= before, 'a bigger harbour has no fewer'); before = ships.length;
      assert.deepEqual(ships, mooredIn(harbour, level, v.world.seed, free));
      const box = (s: (typeof ships)[number]) => { const l = longOf(s.kind) / 2, w = wideOf(s.kind) / 2; return s.way.x ? { x: l, y: w } : { x: w, y: l }; };
      for (const [i, a] of ships.entries()) {
        const r = box(a);
        for (const x of [-r.x, 0, r.x]) for (const y of [-r.y, 0, r.y]) assert.ok(free({ x: a.at.x + x, y: a.at.y + y }), `the ${a.kind} lies on something`);
        for (const b of ships.slice(i + 1)) { const q = box(b); assert.ok(Math.abs(a.at.x - b.at.x) >= r.x + q.x || Math.abs(a.at.y - b.at.y) >= r.y + q.y, `the ${a.kind} lies in the ${b.kind}`); }
      }
    }
    assert.ok(before > 0);
  });
}
