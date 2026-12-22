import assert from 'node:assert/strict';
import test from 'node:test';
import { bridged, crowded, small } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { Terrain } from '../terrain.ts';
import { levelCrossings } from './levelCrossings.ts';
import { sceneryOf } from './scenery.ts';

for (const [name, make] of [['islands', bridged], ['crowded', crowded], ['small', small]] as const) test(`every level crossing suits its road: ${name}`, () => {
  const town = make(), { plan, city } = rebuild(town), v = viewOf(plan, city, town), s = sceneryOf(v, new Terrain(v.world, v.width, v.height));
  const { cells, stops } = levelCrossings(v, s), streets = new Map(s.streets.map(x => [x.cy * v.cols + x.cx, x.piece.id]));
  assert.deepEqual(cells.map(c => c.cell), s.railCells);
  for (const { cell, kind } of cells) {
    if (kind === 'paved') assert.match(streets.get(cell)!, /^roads-/);
    if (kind === 'dirt') assert.doesNotMatch(streets.get(cell) ?? '', /^roads-/);
  }
  const fenced = new Set(v.crossings.filter(c => c.verdict === 'fence').flatMap(c => c.cells));
  assert.ok(cells.every(c => !fenced.has(c.cell) || c.kind === 'beside'), 'no way over where the road only touches the track');
  for (const { cell, from, to } of stops) {
    assert.match(streets.get(cell)!, /^roads-/, 'only paved streets have markings');
    for (const p of [from, to]) for (const r of s.track) for (const q of r.points) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > (r.double ? 1.03 : 0.5) + 0.4, 'traffic stops clear of the track');
  }
});
