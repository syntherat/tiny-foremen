import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crowded } from '../../scripts/migration/fixtures.ts';
import { carriedLook, GARDEN } from '../../shared/city/scenery.ts';
import { rebuild } from './rebuild/rebuild.ts';
import { viewOf } from './view.ts';

test('no landmark stands beside another like it, and no toy bus stop is shown: small gardens instead, where they stood', () => {
  const town = crowded(), { plan, city } = rebuild(town), marks = city.sites.filter(s => s.use === 'structure');
  // Put a second fountain next to the first, as older cities have them.
  const first = marks.find(s => s.name === 'Fountain')!, beside = marks.find(s => s !== first && s.name !== 'Fountain' && Math.hypot(s.rect.x - first.rect.x, s.rect.y - first.rect.y) < 14);
  if (beside) beside.name = beside.kind = 'Fountain';
  const saved = structuredClone(city), shown = viewOf(plan, city, town).sites.filter(s => s.use === 'structure');
  assert.deepEqual(city, saved, 'nothing saved changes');
  assert.deepEqual(shown.map(s => [s.id, s.rect, s.door]), marks.map(s => [s.id, s.rect, s.door]), 'nothing moves');
  assert.ok(shown.some(s => s.name === GARDEN) && shown.every(s => s.name !== 'Bus stop'));
  for (const a of shown) {
    if (a.name === GARDEN) { assert.equal(a.kind, GARDEN); assert.match(carriedLook(a)!.main.id, /^suburban-/); continue; }
    for (const b of shown) assert.ok(a === b || a.name !== b.name || Math.hypot(a.rect.x - b.rect.x, a.rect.y - b.rect.y) >= 14, a.name);
  }
});
