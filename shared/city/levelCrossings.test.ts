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

// A straight street along y = 10, and a track that comes down towards it and turns away before the road.
test('track that only comes past a street, over the edge of its cells, is no crossing', () => {
  const street = (cx: number) => ({ cx, cy: 10, links: new Set(['E', 'W']), piece: { id: 'roads-road-straight', turn: 1 }, props: [] });
  const at = (deep: number) => { // how far the track's middle comes into the cells of the street, in tiles
    const points = Array.from({ length: 400 }, (_, i) => ({ x: i * 0.3, y: 30 + deep - Math.max(0, Math.abs(i * 0.3 - 60) - 3) * 0.5 })), railCells = [19, 20].map(x => 10 * 60 + x);
    return levelCrossings({ cols: 60, crossings: [] }, { streets: Array.from({ length: 40 }, (_, x) => street(x)), railCells, track: [{ points, double: false, junction: false, line: 0 }] } as unknown as Parameters<typeof levelCrossings>[1]).cells.map(c => c.kind);
  };
  assert.deepEqual(at(-0.3), ['beside', 'beside']);
  assert.deepEqual(at(0.6), ['paved', 'paved'], 'on the road it is one');
});
