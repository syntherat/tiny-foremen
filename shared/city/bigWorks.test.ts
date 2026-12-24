import assert from 'node:assert/strict';
import test from 'node:test';
import { begunIn, fallen, quickAt, risen, secondsFor, STADIUM, stepAt, TOWER, withBegun, within, workAt } from './bigWorks.ts';
import type { CityView } from './view.ts';

const view = (...sites: [id: string, design: string][]) => ({ sites: sites.map(([id, design]) => ({ id, design })) }) as unknown as CityView;

test('towers take ten minutes, stadiums twenty, small buildings and the festival ground none', () => {
  assert.equal(secondsFor('landmark'), TOWER);
  assert.equal(secondsFor('tower-office-1x1-high-0'), TOWER);
  assert.equal(secondsFor('grounds0'), STADIUM);
  for (const small of ['cottagePlot-a', 'market', 'fair0', 'tower-office-1x1-mid-0', 'wingl0']) assert.equal(secondsFor(small), undefined, small);
});

test('the steps follow one another, and the walls never pass the frame', () => {
  assert.deepEqual([0, 0.2, 0.5, 0.95, 1].map(stepAt), ['digging', 'footing', 'frame', 'clearing', 'clearing']);
  let last = { frame: 0, walls: 0 };
  for (let p = 0; p <= 1; p += 0.01) { const now = risen(p); assert.ok(now.walls <= now.frame && now.frame >= last.frame && now.walls >= last.walls); last = now; }
  assert.deepEqual(risen(1), { frame: 1, walls: 1 });
  assert.equal(within(0.07, 'digging'), 0.5);
});

test('an old building is taken down before the new one begins', () => {
  assert.deepEqual(workAt(0.05, false), { p: 0.05 });
  assert.ok(workAt(0.05, true).down! > 0.4 && workAt(0.05, true).p === 0);
  assert.deepEqual([workAt(0.12, true), workAt(1, true)], [{ p: 0 }, { p: 1 }]);
  assert.deepEqual([quickAt(0.2).down, quickAt(1)], [0.5, { p: 1 }]);
  assert.deepEqual([0.41, 0.7, 0.92, 0.95].map(p => stepAt(quickAt(p).p)), ['frame', 'frame', 'frame', 'clearing'], 'a small one needs no digging');
  let last = fallen(0);
  assert.deepEqual(last, { walls: 1, frame: 1 });
  for (let q = 0; q <= 1; q += 0.02) { const now = fallen(q); assert.ok(now.walls <= now.frame && now.walls <= last.walls && now.frame <= last.frame); last = now; }
  assert.deepEqual(fallen(1), { walls: 0, frame: 0 });
});

test('only a large building that is new, or was another before, begins', () => {
  const before = view(['a', 'market'], ['b', 'tower'], ['c', 'office']), after = view(['a', 'tower'], ['b', 'tower'], ['c', 'office'], ['d', 'grounds0'], ['e', 'market']);
  assert.deepEqual(begunIn(before, after), ['a', 'd']);
  assert.deepEqual(begunIn(after, after), []);
});

test('the view says when it began until it is done, and is the same view otherwise', () => {
  const v = view(['a', 'tower'], ['b', 'market']);
  assert.equal(withBegun(v, {}, 5), v);
  assert.equal(withBegun(v, { a: { at: 1000 } }, 1000 + TOWER * 1000), v);
  assert.deepEqual(withBegun(v, { a: { at: 1000 }, b: { at: 1000 } }, 2000).sites.map(s => s.since), [1000, undefined]);
  const was = { design: 'market', rect: { x: 0, y: 0, w: 1, h: 1 }, front: 'S' as const };
  assert.deepEqual(withBegun(v, { a: { at: 1000, was } }, 2000).sites[0]!.was, was);
});
