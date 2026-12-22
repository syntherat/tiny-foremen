// The real rebuild step gives the approved test towns exactly what their review showed (half of
// them here, half in the other file, so they run side by side).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { developed, vale } from './fixtures.ts';
import { study } from './study.ts';

for (const make of [developed, vale]) test(`the rebuild matches the approved review: ${make().name}`, () => {
  const town = make(), { review, carried } = study(town);
  const { plan, city, carried: now } = rebuild(town, { dominant: 'traditional', complement: 'contemporary' });
  assert.deepEqual(plan, review.plan);
  assert.deepEqual([...now.city.sites], [...carried.city.sites]);
  assert.deepEqual(now.final.folders, carried.final.folders);
  assert.deepEqual([now.harbour, now.bridges, now.streets, now.links, now.crossings], [carried.harbour, carried.bridges, carried.streets, carried.links, carried.crossings]);
  assert.equal(city.addresses.length, town.buildings.length);
});
