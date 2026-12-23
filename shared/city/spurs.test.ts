import assert from 'node:assert/strict';
import test from 'node:test';
import { small } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { Terrain } from '../terrain.ts';
import { gateOf, STALLS } from './parking.ts';
import { sceneryOf } from './scenery.ts';

test("a street comes to the drive of every station's car park that has room for one", () => {
  const town = small(), { plan, city } = rebuild(town), v = viewOf(plan, city, town), s = sceneryOf(v, new Terrain(v.world, v.width, v.height));
  const streets = new Map(s.streets.map(q => [q.cy * v.cols + q.cx, q])), taken = new Set(v.sites.flatMap(q => Array.from({ length: q.rect.w * q.rect.h }, (_, k) => (q.rect.y + Math.floor(k / q.rect.w)) * v.cols + q.rect.x + k % q.rect.w)));
  const lots = s.stations.filter(q => q.id in STALLS);
  assert.ok(lots.length > 0);
  for (const l of lots) { const gate = gateOf(l.id, l.rect, l.turn, v.cols); assert.ok(streets.has(gate) || taken.has(gate), `${l.id} at ${l.x},${l.y}`); }
});
