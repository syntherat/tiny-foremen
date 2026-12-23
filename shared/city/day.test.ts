import assert from 'node:assert/strict';
import test from 'node:test';
import { busyAt, outNow, pull, whenOf } from './day.ts';

const at = (hour: number, weekend = false) => ({ hour, weekend });

test('two rush hours, about half as many by day, a fifth at night, and a quarter fewer while nobody works', () => {
  assert.equal(busyAt(at(8)), 1);
  assert.equal(busyAt(at(18)), 1);
  assert.ok(Math.abs(busyAt(at(10.5)) - 0.5) < 0.01);
  assert.ok(Math.abs(busyAt(at(3)) - 0.2) < 0.01);
  assert.equal(busyAt({ ...at(8), idle: true }), 0.75);
  assert.ok(busyAt(at(8, true)) < 0.4); // no morning rush at the weekend
  for (const weekend of [false, true]) for (let h = 0; h < 24; h += 0.1) assert.ok(Math.abs(busyAt(at(h, weekend)) - busyAt(at(h + 0.1, weekend))) < 0.06, `${h}`); // never at once
});

test('people go to work, to the shops, home, and out', () => {
  assert.ok(pull('downtown', at(8)) > pull('residential', at(8)) * 3);
  assert.ok(pull('commercial', at(12)) > pull('industrial', at(12)));
  assert.ok(pull('residential', at(18)) > pull('downtown', at(18)));
  assert.ok(pull('entertainment', at(20)) > pull('industrial', at(20)) * 3);
  assert.ok(pull('downtown', at(9, true)) < pull('downtown', at(9)));
});

test('no tractors at night, rubbish trucks early, taxis late', () => {
  assert.equal(outNow('tractor', at(23)), 0);
  assert.equal(outNow('rubbish', at(15)), 0);
  assert.ok(outNow('rubbish', at(7)) > 0);
  assert.ok(outNow('taxi', at(22)) > outNow('taxi', at(12)));
});

test('the clock of the page', () => {
  assert.deepEqual(whenOf(new Date(2026, 11, 26, 8, 30)), { hour: 8.5, weekend: true, idle: false }); // a Saturday
  assert.equal(whenOf(new Date(2026, 11, 23, 8, 30)).weekend, false);
});
