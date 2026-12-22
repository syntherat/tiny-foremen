import assert from 'node:assert/strict';
import { test } from 'node:test';
import { banks, country, flyover, heightOn, SOLID, spread, wideOf } from './flyover.ts';
import { CELL } from './planGrid.ts';

const COLS = 40, cell = (x: number, y: number) => y * COLS + x;
const straight = Array.from({ length: 12 }, (_, i) => cell(4 + i, 10)), curved = [...straight, ...Array.from({ length: 6 }, (_, i) => cell(15, 11 + i))];
const rails = (x: number, double = true) => ({ double, points: Array.from({ length: 400 }, (_, i) => ({ x, y: i * 0.2 })) });
const tracks = [rails(26), rails(29.4), rails(33, false)];

for (const [name, cells] of [['straight', straight], ['curved', curved]] as const) {
  const f = flyover(cells, [3, 3], COLS, tracks, [true, true]), step = (i: number) => Math.hypot(f.line[i]!.x - f.line[i - 1]!.x, f.line[i]!.y - f.line[i - 1]!.y);
  test(`a ${name} flyover leaves and meets the street without a step or a kink`, () => {
    assert.deepEqual({ ...f.line[0]! }, { x: 4 * CELL, y: 10.5 * CELL, z: 0 });
    assert.ok(Math.abs(f.line.at(-1)!.z) < 1e-9);
    for (let i = 1; i < f.line.length; i++) {
      assert.ok(step(i) > 0.15 && step(i) < 0.35, `points ${step(i).toFixed(2)} apart`);
      assert.ok(Math.abs(f.line[i]!.z - f.line[i - 1]!.z) < 0.06, 'too steep');
      if (i > 1) { const a = f.line[i - 2]!, b = f.line[i - 1]!, c = f.line[i]!, turn = Math.abs(Math.atan2((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y))); assert.ok(turn < 0.2, `a kink of ${turn.toFixed(2)}`); }
    }
  });
  test(`a ${name} flyover is all the way up over the tracks, and no pier stands on one`, () => {
    for (const p of f.line) if (tracks.some(t => Math.abs(t.points[0]!.x - p.x) < 1.03 && p.y < 33)) assert.ok(p.z > 0.99);
    assert.ok(f.piers.length > 1);
    for (const i of f.piers) {
      assert.ok(f.line[i]!.z >= SOLID);
      for (const t of tracks) assert.ok(Math.min(...t.points.map(q => Math.hypot(q.x - f.line[i]!.x, q.y - f.line[i]!.y))) > (t.double ? 1.03 : 0.5) + 0.3);
    }
  });
}

test('people are as high as the road under them, and on the ground beside it', () => {
  const f = flyover(straight, [3, 3], COLS, tracks, [true, true]);
  assert.ok(heightOn(f, { x: 4 * CELL + 0.1, y: 10.5 * CELL })! < 0.05);
  assert.ok(heightOn(f, { x: 10 * CELL, y: 10.5 * CELL + 1 })! > 0.99);
  assert.equal(heightOn(f, { x: 10 * CELL, y: 13 * CELL }), undefined);
});

test('it is a wide flyover only between two paved streets, and a country bridge from a dirt road', () => {
  const of = (a: boolean, b: boolean) => flyover(straight, [3, 3], COLS, tracks, [a, b]), dirt = of(false, false);
  assert.deepEqual([of(true, true), of(true, false), of(false, true), dirt].map(country), [false, true, true, true]);
  assert.equal(wideOf(of(true, true)), CELL);
  assert.ok(wideOf(dirt) < CELL);
  assert.equal(heightOn(dirt, { x: 10 * CELL, y: 10.5 * CELL + 1.45 }), undefined);
  // Its banks are flat to the ground at the road, and end in upright stone.
  const [up, down] = banks(dirt);
  assert.ok(up > 0 && down > up && down < dirt.line.length);
  for (const i of [0, up - 1, down, dirt.line.length - 1]) assert.ok(spread(dirt, i) < 1e-9);
  assert.ok(spread(dirt, up >> 1) > 0.1);
});
