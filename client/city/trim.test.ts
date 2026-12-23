import assert from 'node:assert/strict';
import test from 'node:test';
import { bedAt, fitBeside, trim } from './trim.ts';

const line = (x: number, double: boolean) => ({ points: Array.from({ length: 60 }, (_, i) => ({ x, y: i * 0.3 })), double });
const plot = { x: 3, y: 6, w: 3, h: 3 };

test('a building whose plot the track runs over stands clear of the gravel, on its own plot', () => {
  for (const [x, double] of [[2.9, true], [2.95, false], [6.1, true], [2.2, true]] as const) {
    const { size, ...by } = fitBeside(plot, [line(x, double)]), half = (plot.w - 0.4) * size / 2, middle = plot.x + plot.w / 2 + by.x;
    assert.ok(Math.abs(middle - x) - half >= (double ? 1.13 : 0.6) + 0.299, 'a strip of ground beside the gravel');
    assert.ok(middle - half >= plot.x - 0.001 && middle + half <= plot.x + plot.w + 0.001);
    assert.ok(size >= 0.6 && Math.abs(by.y) < 0.01);
  }
});

test('one away from the track stays exactly where it is', () => {
  assert.deepEqual(bedAt(plot, [line(1.5, true)]), []);
  assert.deepEqual(fitBeside(plot, [line(1.5, true)]), { x: 0, y: 0, size: 1 });
});

test('only lawn on the gravel goes: from the outline inwards, with its dark rim, never a wall', () => {
  const [w, h] = [12, 6], data = new Uint8ClampedArray(w * h * 4), put = (x: number, y: number, c: number[]) => data.set([...c, 255], (y * w + x) * 4);
  for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) put(x, y, x === 1 ? [90, 100, 70] : x < 7 ? [164, 195, 118] : x === 7 ? [150, 70, 50] : [164, 195, 118]);
  trim(data, w, h, x => x < 5 || x > 8);
  const there = Array.from({ length: w }, (_, x) => data[(2 * w + x) * 4 + 3]! > 0 ? 1 : 0).join('');
  assert.equal(there.slice(0, 9), '000001111', 'the rim and the lawn on the gravel are gone, the rest of the lawn and the wall stay');
});
