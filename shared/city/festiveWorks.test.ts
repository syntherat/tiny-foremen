import assert from 'node:assert/strict';
import test from 'node:test';
import { secondsFor } from './bigWorks.ts';
import { along, beside, NUMBERS, written } from './deco.ts';
import { LANDMARK, pieceAt, standsAt } from './festiveWorks.ts';
import { COMES, decorOf } from './season.ts';
import { loadsAt } from './siteTrucks.ts';

test('every tree and the year are built before the half hour is over, and taken down within one', () => {
  for (const model of ['xmas-tree-grand', 'xmas-tree-town', 'newyear-tree-grand-2027', 'newyear-tree-town']) for (const turn of [0, 0.3, 0.7, 1]) {
    assert.ok(LANDMARK.test(model) && secondsFor(model), model);
    assert.ok(standsAt(model, turn) < COMES);
    for (const going of [false, true]) {
      const seen: string[] = [];
      let last = -1;
      for (let since = 0; since <= COMES; since += 5) {
        const at = pieceAt(model, turn, { feast: 'christmas', up: 0.5, since, going }), now = typeof at === 'string' ? at : 'works';
        if (seen.at(-1) !== now) seen.push(now);
        if (typeof at !== 'string') { assert.ok(at.all > last && at.all < 1 && at.down === going); last = at.all; }
      }
      assert.deepEqual(seen, going ? ['stands', 'works', 'gone'] : seen[0] === 'works' ? ['works', 'stands'] : ['gone', 'works', 'stands'], `${model} ${turn} ${going}`);
    }
  }
});

test('the year is up as the new year begins, and Christmas starts at midnight of the 19th', () => {
  const eve = decorOf(new Date(2026, 11, 31, 23, 56))!;
  assert.equal(pieceAt('newyear-tree-grand-2027', 0, eve), 'stands');
  const first = decorOf(new Date(2026, 11, 19, 0, 1))!, after = decorOf(new Date(2026, 11, 27, 0, 10))!;
  assert.deepEqual([first.going, first.since, after.going, after.since], [false, 60, true, 600]);
});

test('lorries bring what is needed and take it away again', () => {
  assert.ok(loadsAt('xmas-tree-grand', 0.7).some(l => l.goods === 'Lights and stars' && !l.sends));
  assert.ok(loadsAt('xmas-tree-grand', 0, 0.5).every(l => l.sends));
});

test('the lettering has every sign it needs, and its lines keep their distance', () => {
  assert.equal(NUMBERS.length, 10);
  assert.ok(written('HAPPY NEW YEAR', 0.3).lines.length > 30);
  for (const { lines, wide } of NUMBERS) for (const p of lines) {
    for (const [x, y] of p) assert.ok(x >= -0.01 && x <= wide + 0.01 && y >= -0.01 && y <= 1.01);
    for (const [x, y] of beside(p, 0.08)) assert.ok(x > -0.25 && x < wide + 0.25 && y > -0.25 && y < 1.25, 'no spikes at the corners');
  }
  const dots = along([[0, 0], [1, 0], [1, 1]], 0.1);
  assert.ok(dots.length >= 19 && dots.length <= 21);
});
