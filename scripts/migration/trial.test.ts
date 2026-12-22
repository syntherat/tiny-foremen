import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recount } from '../../server/city/rebuild/districts.ts';
import { developed, small, crowded } from './fixtures.ts';
import { trial, validate } from './trial.ts';

test('a restored synthetic town keeps its credited work and every original address record', () => {
  const source = developed();
  const before = structuredClone(source);
  const review = trial(source);
  assert.deepEqual(source, before);
  assert.equal(review.plan.seed, source.world.seed);
  assert.deepEqual(review.overlay.work, source.work);
  assert.deepEqual(review.overlay.levels, source.levels);
  assert.equal(review.overlay.folders.length, source.buildings.length);
  assert.ok(review.overlay.folders.some(f => f.host !== f.id && f.edits > 0));
  for (const [i, f] of review.overlay.folders.entries()) {
    const b = source.buildings[i]!;
    assert.equal(f.folder.path, b.folder);
    assert.deepEqual(f.files, b.desks.map(d => d.file));
    assert.equal(f.level, b.level ?? 0);
    assert.equal(f.edits, source.work!.folders[b.folder]);
    assert.ok(review.overlay.sites.some(s => s.id === f.host));
    if (f.host === f.id) assert.equal(f.history.at(-1)?.level, f.level);
  }
  const site = review.overlay.sites[0]!;
  const door = site.door;
  site.door = -1;
  assert.throws(() => validate(review));
  site.door = door;
  review.overlay.sites.push({ ...site, id: 'overlap' });
  assert.throws(() => validate(review));
});

test('rehearsing an idle town twice adds no work, levels or history', () => {
  const town = small();
  const a = trial(town), b = trial(town);
  assert.deepEqual(a.overlay, b.overlay);
  assert.ok(a.overlay.sites.length);
  assert.equal(a.overlay.work.total, 0);
  for (const f of a.overlay.folders) assert.deepEqual(f.history.map(m => m.level), [0]);
});

test('recount splits and merges once per destination and reports retired districts', () => {
  const result = recount({ 1: 3, 2: 1, 3: 2 }, [
    { district: 1, target: 10, edits: 100 }, { district: 1, target: 10, edits: 10 },
    { district: 2, target: 10, edits: 40 }, { district: 1, target: 11, edits: 500 },
  ]);
  assert.deepEqual(result.districts, [{ id: 10, edits: 150, level: 2 }, { id: 11, edits: 500, level: 3 }]);
  assert.deepEqual(result.losses, ['#1 L3 → #10 L2', '#3 L2 → no destination']);
});

test('the largest piece of a split district keeps its earned level and no other piece gains one', () => {
  const result = recount({ 1: 3, 2: 2 }, [
    { district: 1, target: 10, edits: 300 }, { district: 1, target: 11, edits: 200 },
    { district: 1, target: -1, edits: 400 }, { district: 2, target: 12, edits: 30 }, { district: 2, target: 13, edits: 30 },
  ]);
  assert.deepEqual(result.districts.map(d => [d.id, d.level, d.inherited]),
    [[10, 3, 1], [11, 2, undefined], [-1, 2, undefined], [12, 2, 2], [13, 0, undefined]]);
  assert.deepEqual(result.losses, ['#1 L3 → #11 L2', '#1 L3 → #-1 L2', '#2 L2 → #13 L0']);
});

test('crowded folders keep independent credit without developing their host twice', () => {
  const town = crowded();
  const { overlay } = trial(town);
  assert.equal(overlay.folders.length, 98);
  assert.equal(overlay.districts.reduce((sum, d) => sum + d.edits, 0), town.work!.total);
  const waiting = overlay.folders.filter(f => f.needsSite);
  assert.ok(waiting.length);
  for (const f of waiting) {
    const host = overlay.folders.find(h => h.id === f.host)!;
    assert.equal(f.target, host.target);
    assert.equal(f.level, town.buildings.find(b => b.folder === f.folder.path)!.level);
    assert.equal(host.history.at(-1)?.level, host.level);
    assert.deepEqual(f.history, []);
  }
  assert.ok(overlay.inventory.some(row => row[0] === 'Harbour' && row[1] === 'Built' && row[2] === 'Reserved'));
});
