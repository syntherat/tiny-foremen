import assert from 'node:assert/strict';
import test from 'node:test';
import { bridged, crowded, small } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { Terrain } from '../terrain.ts';
import { CELL } from './planGrid.ts';
import { sceneryOf } from './scenery.ts';
import { Walking } from './walking.ts';

for (const [name, make] of [['islands', bridged], ['crowded', crowded], ['small', small]] as const) test(`everybody can walk to every door: ${name}`, () => {
  const town = make(), { plan, city } = rebuild(town), v = viewOf(plan, city, town), scenery = sceneryOf(v, new Terrain(v.world, v.width, v.height)), walking = new Walking(v, scenery);
  const doors = v.sites.filter(s => s.use !== 'support'), from = walking.door(doors[0]!);
  const paths = new Set(scenery.landings.flatMap(l => l.path.map(p => Math.floor(p.y) * v.width + Math.floor(p.x))));
  let ferries = 0;
  for (const s of doors) for (const to of [walking.door(s), walking.door(s, 1)]) for (const [a, b] of [[from, to], [to, from]] as const) {
    const legs = walking.route(a, b);
    assert.ok(legs, `${s.id} can be reached`);
    let at = a.at;
    for (const leg of legs) {
      if ('ferry' in leg) { ferries++; const [p, q] = walking.piers[leg.ferry]!; assert.deepEqual(at, (leg.from ? q : p).spot); at = (leg.from ? p : q).spot; continue; }
      assert.ok(Math.hypot(leg.line[0]!.x - at.x, leg.line[0]!.y - at.y) < 0.01, `${s.id} starts where it stood`);
      for (const p of leg.line) {
        assert.ok(Math.hypot(p.x - at.x, p.y - at.y) < 1, `${s.id} jumps`);
        at = p;
        const cell = Math.floor(p.y / CELL) * v.cols + Math.floor(p.x / CELL), tile = Math.floor(p.y) * v.width + Math.floor(p.x);
        const pier = walking.piers.flat().some(q => q && Math.hypot(q.spot.x - p.x, q.spot.y - p.y) < 5);
        const path = [-1, 0, 1].some(dx => [-1, 0, 1].some(dy => paths.has(tile + dx + dy * v.width)));
        assert.ok(walking.isStreet(cell) || path || pier, `${s.id} leaves the street at ${p.x},${p.y}`);
      }
    }
    assert.ok(Math.hypot(at.x - b.at.x, at.y - b.at.y) < 0.01, `${s.id} gets there`);
  }
  assert.equal(ferries > 0, v.ferries.length > 0, 'islands with no bridge are reached by ferry');
});
