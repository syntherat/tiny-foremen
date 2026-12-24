import assert from 'node:assert/strict';
import { test } from 'node:test';
import { christmas, christmasDay, decorOf, flightAt, showOf, shownAt, snowSeason, turnOf } from './season.ts';

test('the season keeps its dates, every year', () => {
  for (const year of [2026, 2027, 2031]) {
    const days = Array.from({ length: 365 }, (_, i) => new Date(year, 0, 1 + i, 12)), said = (is: (d: Date) => boolean) => days.filter(is).map(d => `${d.getMonth() + 1}/${d.getDate()}`);
    assert.deepEqual(said(christmas), ['12/19', '12/20', '12/21', '12/22', '12/23', '12/24', '12/25', '12/26']);
    assert.deepEqual(said(christmasDay), ['12/25']);
    assert.equal(said(snowSeason).length, 41);
    assert.ok(snowSeason(new Date(year, 11, 1)) && snowSeason(new Date(year, 0, 10, 23, 59)) && !snowSeason(new Date(year, 0, 11)) && !snowSeason(new Date(year, 10, 30, 23, 59)));
    assert.ok(!christmasDay(new Date(year, 11, 24, 23, 59, 59)) && christmasDay(new Date(year, 11, 25)));
  }
});

test('Santa comes every 10 to 15 minutes, at the same moment for everybody', () => {
  const from = Date.UTC(2026, 11, 24, 18), times: number[] = [];
  for (let now = from; now < from + 864e5;) { const at = flightAt(now); times.push(at); assert.equal(flightAt(at - 5000), at); now = at + 61e3; }
  for (let i = 1; i < times.length; i++) { const gap = (times[i]! - times[i - 1]!) / 60e3; assert.ok(gap >= 10 && gap <= 15, `${gap} minutes`); }
  assert.ok(times.length > 95);
  assert.equal(flightAt(times[3]! + 5000), times[3], 'while he is in view it is still that flight');
});

test('decorations come up slowly, half an hour long, and go as slowly', () => {
  const at = (...d: [number, number, number, number, number?]) => decorOf(new Date(...d)), near = (a: number | undefined, b: number) => assert.ok(a !== undefined && Math.abs(a - b) < 0.01, `${a}, not ${b}`);
  const is = (a: ReturnType<typeof decorOf>, feast: string) => assert.deepEqual([a?.feast, a?.up, a?.going], [feast, 1, false]);
  assert.equal(at(2027, 11, 18, 23, 59), undefined);
  near(at(2027, 11, 19, 0, 15)?.up, 0.5); is(at(2027, 11, 19, 0, 30), 'christmas');
  is(at(2027, 11, 26, 23, 59), 'christmas'); near(at(2027, 11, 27, 0, 15)?.up, 0.5); assert.equal(at(2027, 11, 27, 0, 30), undefined);
  assert.equal(at(2027, 11, 31, 23, 29), undefined); near(at(2027, 11, 31, 23, 45)?.up, 0.5);
  is(at(2028, 0, 1, 0), 'newyear'); // all there as the year begins
  is(at(2028, 0, 10, 23, 59), 'newyear'); assert.equal(at(2028, 0, 11, 0, 15)?.going, true); near(at(2028, 0, 11, 0, 15)?.up, 0.5); assert.equal(at(2028, 0, 11, 1), undefined);
  // From the heart of the city outwards; each has its turn before the end, and nothing is there at once.
  assert.ok(turnOf(0, 0.5) < turnOf(1, 0.5));
  for (const [away, luck] of [[0, 0], [0.5, 0.3], [1, 1], [2, 1]] as const) { const turn = turnOf(away, luck); assert.equal(shownAt(turn, turn), 0); assert.equal(shownAt(1, turn), 1); const half = shownAt(turn + 1 / 720, turn); assert.ok(half > 0.3 && half < 0.7); }
});

test('the show: the 25th, the last ten seconds of the year, and the first ten days of the new one', () => {
  assert.deepEqual(showOf(new Date(2026, 11, 25, 9)), { feast: 'christmas', year: 2026, left: 0 });
  assert.equal(showOf(new Date(2026, 11, 26)), undefined);
  assert.equal(showOf(new Date(2026, 11, 31, 23, 59, 49)), undefined);
  assert.deepEqual(showOf(new Date(2026, 11, 31, 23, 59, 52)), { feast: 'newyear', year: 2027, left: 8 });
  for (const day of [1, 10]) assert.deepEqual(showOf(new Date(2027, 0, day, 20)), { feast: 'newyear', year: 2027, left: 0 });
  assert.equal(showOf(new Date(2027, 0, 11)), undefined);
});
