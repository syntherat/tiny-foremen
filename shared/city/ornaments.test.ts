import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridged, crowded, small } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { Terrain } from '../terrain.ts';
import { ornamentsOf } from './ornaments.ts';
import { CELL } from './planGrid.ts';
import { sceneryOf } from './scenery.ts';

for (const [name, town] of [['island city', bridged()], ['crowded city', crowded()], ['small town', small()]] as const) test(`${name}: Christmas is all over it, and in nobody's way`, () => {
  const { plan, city } = rebuild(town), view = viewOf(plan, city, town), land = new Terrain(view.world, view.width, view.height), scenery = sceneryOf(view, land), all = ornamentsOf(view, scenery, land);
  assert.deepEqual(ornamentsOf(view, scenery, land), all, 'the same for everybody');
  const of = (model: RegExp) => all.filter(o => model.test(o.model)), streets = new Set(scenery.streets.map(s => s.cy * view.cols + s.cx)), cell = (o: { x: number; y: number }) => Math.floor(o.y / CELL) * view.cols + Math.floor(o.x / CELL);
  assert.ok(of(/tree-grand/).length <= 1 && of(/tree/).length >= 1, 'the city has its tree');
  assert.ok(all.length > view.sites.length / 2, `${all.length} for ${view.sites.length} buildings`);
  const arches = of(/arch-span/);
  assert.equal(of(/arch-post/).length, arches.length * 2);
  for (const a of arches) { assert.ok(streets.has(cell(a))); for (const b of arches) if (a !== b && !(a.turn === b.turn && (a.x === b.x || a.y === b.y))) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= CELL * 1.4, 'arches stand apart, but for those side by side over a wide street'); }
  // The posts keep to the edge of the street: nothing drives there.
  for (const p of of(/arch-post/)) assert.ok(Math.max(Math.abs(p.x / CELL % 1 - 0.5), Math.abs(p.y / CELL % 1 - 0.5)) > 0.4);
  for (const o of of(/tree|fir|snowman|gifts|canes|pot/)) assert.ok(!streets.has(cell(o)), `${o.model} stands in a street`);
  for (const o of all) assert.ok(!land.isWater(Math.floor(o.x), Math.floor(o.y)) || o.model === 'xmas-lamp', `${o.model} in the water`);
  const mine = new Map(view.sites.map(s => [s.id, s.rect]));
  for (const o of all) if (o.site) { const r = mine.get(o.site)!; assert.ok(o.x >= r.x * CELL && o.y >= r.y * CELL && o.x <= (r.x + r.w) * CELL && o.y <= (r.y + r.h) * CELL, `${o.model} is off its plot`); }
});
