import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drift, sidesOf } from './verges.ts';

const W = 60, H = 40;
function street(rows: [from: number, to: number, colour: number[]][]): Uint8Array {
  const data = new Uint8ClampedArray(W * H * 4);
  for (const [from, to, c] of rows) for (let y = from; y < to; y++) for (let x = 0; x < W; x++) data.set([...c, 255], (y * W + x) * 4);
  return sidesOf(data, W, H);
}
const row = (on: Uint8Array, y: number) => on.subarray(y * W, (y + 1) * W).filter(n => n > 0).length;
const LANE = [106, 108, 123], KERB = [194, 198, 228], STRIP = [87, 88, 100];

test('snow lies on the kerb and the strip beside it, not on the lanes or their lines', () => {
  const on = street([[2, 7, KERB], [7, 12, STRIP], [12, 28, LANE], [20, 22, KERB], [28, 33, STRIP], [33, 38, KERB]]);
  for (const y of [4, 9, 30, 35]) assert.ok(row(on, y) > W - 4, `row ${y}`);
  assert.ok(on[8 * W + 30]! > on[11 * W + 30]!, 'less beside the lane');
  for (let y = 12; y < 28; y++) assert.equal(row(on, y), 0, `row ${y}`);
});

test('on a gravel lane it lies along the rim, not in the middle', () => {
  const on = street([[2, 5, [157, 135, 101]], [5, 35, [193, 175, 141]], [35, 38, [157, 135, 101]]]);
  assert.ok(row(on, 6) > W - 10 && row(on, 34) > W - 10);
  assert.equal(row(on, 20), 0);
});

test('patches cross from one cell to the next, and cells differ', () => {
  for (const k of [0.03, 0.1, 0.18, 0.85, 0.97]) {
    assert.ok(Math.abs(drift(k, 0.9999, 0) - drift(k, 0.0001, 2)) < 0.01, `along ${k}`);
    assert.ok(Math.abs(drift(0.9999, k, 1) - drift(0.0001, k, 0)) < 0.01, `across ${k}`);
  }
  assert.ok(Math.abs(drift(0.1, 0.5, 0) - drift(0.1, 0.5, 1)) > 0.001);
});
