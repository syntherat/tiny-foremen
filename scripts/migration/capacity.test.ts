import assert from 'node:assert/strict';
import { test } from 'node:test';
import { capacity } from './capacity.ts';
import { crowded } from './fixtures.ts';
import { trial } from './trial.ts';

test('Quarry diagnostics isolate access, eligibility and competition without changing the trial', () => {
  const review = trial(crowded());
  const before = structuredClone(review);
  const r = capacity(review);
  assert.deepEqual(review, before);
  assert.equal(r.zones.reduce((sum, z) => sum + z.total, 0), r.plots);
  assert.deepEqual([r.plots, r.reachable, r.eligible, r.fits, r.own], [599, 208, 2, 2, 2]);
  assert.deepEqual(r.conflicts, []);
  assert.equal(r.workshopFirst, r.own);
  assert.deepEqual([r.access, r.shops, r.accessWithShops], [9, 2, 39]);
});
