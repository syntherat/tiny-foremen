import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fullAgain, leftOf, stateOf } from './tanks.ts';

test('what is left, and when it is full again', () => {
  const now = new Date(2026, 5, 19, 11).getTime(), min = 60e3, at = (d: number, h: number, m = 0) => new Date(2026, 5, d, h, m).getTime(); // a Friday
  assert.equal(leftOf({ used: 37.5, until: now + min }, now), 62);
  assert.equal(leftOf({ used: 99.7, until: now + min }, now), 0);
  assert.equal(leftOf({ used: 90, until: now }, now), 100, 'its time has come');
  assert.deepEqual([100, 36, 35, 16, 15, 0].map(stateOf), ['fine', 'fine', 'low', 'low', 'nearly', 'nearly']);
  assert.deepEqual([at(19, 14, 20), at(19, 11, 5), at(19, 13), at(20, 1), at(20, 9), at(22, 9), now - min].map(until => fullAgain({ used: 40, until }, now)),
    ['Full again at 14:20, in 3 h 20 min', 'Full again at 11:05, in 5 min', 'Full again at 13:00, in 2 h', 'Full again tomorrow at 01:00', 'Full again tomorrow at 09:00', 'Full again on Monday at 09:00', 'Full']);
  assert.equal(fullAgain({ used: 0, until: now + min }, now), 'Full');
});
