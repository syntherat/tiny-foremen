import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ago } from './chatTime.ts';

test('how long ago, in words', () => {
  const now = new Date(2026, 5, 20, 12).getTime(), min = 6e4, day = 1440 * min;
  assert.deepEqual([10e3, 5 * min, 3 * 60 * min, day, 3 * day].map(m => ago(now - m, now)), ['just now', '5 min ago', '3 h ago', '1 day ago', '3 days ago']);
  assert.equal(ago(new Date(2026, 4, 2).getTime(), now), '2 May');
  assert.equal(ago(new Date(2025, 0, 2).getTime(), now), '2 Jan 2025');
});
