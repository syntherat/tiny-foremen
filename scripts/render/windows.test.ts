import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findWindows, isGlass, isPane } from './windows.ts';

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

test('of the made models, dark panes are windows; teal roofs and blue paint are not', () => {
  assert.ok(isPane(0x23364b) && isPane(0x6295b8) && isPane(0x365772));
  assert.ok(!isPane(0x267879) && !isPane(0x345587) && !isPane(0x364657) && !isPane(0xf3eedf));
});

test('a thin frame is no window when windows must fill their outline', () => {
  const frame = picture(40, 40, (x, y) => x > 1 && y > 1 && x < 38 && y < 38 && (x < 4 || y < 4));
  assert.equal(findWindows(frame).length, 1);
  assert.equal(findWindows(frame, 0.5).length, 0);
  assert.equal(findWindows(picture(40, 40, (x, y) => x > 5 && x < 20 && y > 5 && y < 30), 0.5).length, 1);
});

test('two panes that meet at a corner are two windows, each with its own outline', () => {
  const p = picture(40, 30, (x, y) => x >= 5 && x < 35 && y >= 5 && y < 20);
  for (let i = 0; i < p.width * p.height; i++) if (i % p.width < 20 && p.data[i * 4] === GLASS[0]) p.data[i * 4] = 0;
  assert.equal(findWindows(p, 0.5).length, 2);
});

test('the narrow side of a pane is part of it, not a window', () => {
  const p = picture(40, 30, (x, y) => x >= 5 && x < 25 && y >= 5 && y < 20);
  for (let i = 0; i < p.width * p.height; i++) if (i % p.width >= 23 && p.data[i * 4] === GLASS[0]) p.data[i * 4] = 0;
  assert.equal(findWindows(p, 0.5).length, 1);
});
