import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crowded } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { Terrain } from '../terrain.ts';
import { viewAt } from './fair.ts';
import { todayIn, whenWords } from './today.ts';

const town = crowded(), { plan, city } = rebuild(town), view = viewOf(plan, city, town), land = new Terrain(view.world, view.width, view.height);

test('on New Year\'s Eve it is said all day, stays past midnight, and is gone after it', () => {
  const at = (d: number, h: number, m = 0) => todayIn(view, land, new Date(2026, 11, d, h, m)).find(e => e.kind === 'newYear');
  assert.equal(at(30, 23), undefined);
  assert.equal(at(31, 9)!.on, false);
  assert.equal(at(31, 23)!.on, true);
  assert.equal(at(32, 0, 30)!.on, true);
  assert.equal(at(32, 1), undefined);
});

test('all year: what is on comes first and films last, each has a place, and it is the same with the ground there', () => {
  for (let d = 0; d < 365; d += 1) for (const h of [10, 20]) {
    const now = new Date(2026, 0, 1 + d, h, 5), list = todayIn(view, land, now), rank = list.map(e => (e.kind === 'film' ? 2 : 0) + (e.on ? 0 : 1));
    assert.deepEqual(rank, [...rank].sort());
    for (const e of list) assert.ok(e.at.x > 0 && e.at.y > 0 && e.place && e.ends > now.getTime() && !e.off);
    assert.deepEqual(todayIn(viewAt(view, land, now), land, now), list);
  }
});

test('the words for when', () => {
  const starts = new Date(2026, 5, 6, 19, 30).getTime(), ends = starts + 3.5 * 36e5;
  assert.equal(whenWords({ on: false, starts, ends }, starts - 5 * 36e5), 'at 19:30');
  assert.equal(whenWords({ on: false, starts, ends }, starts - 40 * 6e4), 'in 40 min');
  assert.equal(whenWords({ on: true, starts, ends }, starts + 6e4), 'until 23:00');
});
