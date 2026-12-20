import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findWindows, isGlass } from './windows.ts';

const GLASS = [0x66, 0x94, 0xd8], WALL = [0xff, 0xff, 0xff];

function picture(width: number, height: number, isWindow: (x: number, y: number) => boolean) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([...(isWindow(i % width, Math.floor(i / width)) ? GLASS : WALL), 255], i * 4);
  return { data, width, height };
}

test("the kits' glass is glass; their metal, roofs and solar panels are not", () => {
  assert.ok(isGlass(0x66, 0x94, 0xd8) && isGlass(204, 229, 255));
  assert.ok(!isGlass(158, 166, 200) && !isGlass(72, 76, 170) && !isGlass(95, 200, 140) && !isGlass(255, 255, 255));
});

test('each window is found, as its four corners', () => {
  const found = findWindows(picture(30, 12, (x, y) => y >= 2 && y < 8 && ((x >= 3 && x < 8) || (x >= 15 && x < 25))));
  assert.equal(found.length, 2);
  const box = (w: number[]) => [0, 1].flatMap((k) => { const c = w.filter((_, i) => i % 2 === k); return [Math.min(...c), Math.max(...c)]; });
  assert.deepEqual(found.map(box), [[3, 8, 2, 8], [15, 25, 2, 8]]);
  assert.ok(found.every((w) => w.length === 8));
});

test('slivers are left out', () => {
  assert.equal(findWindows(picture(10, 10, (x, y) => x === 4 && y > 6)).length, 0);
});
