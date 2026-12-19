// Only the curve: ways.ts itself needs a browser (Phaser), and passes it on.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smoothWay, STEPS, wander } from '../shared/curve.ts';
import { noise } from '../shared/noise.ts';

type Point = { x: number; y: number };

// A chain of tiles from a string of steps: 'r' is +x, 'd' is +y, 'l' and 'u' back.
function chain(steps: string): Point[] {
  const points = [{ x: 20, y: 20 }];
  for (const s of steps) {
    const { x, y } = points.at(-1)!;
    points.push({ x: x + (s === 'r' ? 1 : s === 'l' ? -1 : 0), y: y + (s === 'd' ? 1 : s === 'u' ? -1 : 0) });
  }
  return points;
}

const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const heading = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);

// The sharpest change of direction between two neighbouring points, in degrees.
function sharpestTurn(curve: Point[]): number {
  let most = 0;
  for (let i = 2; i < curve.length; i++) {
    const turn = heading(curve[i - 1]!, curve[i]!) - heading(curve[i - 2]!, curve[i - 1]!);
    most = Math.max(most, Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))));
  }
  return (most * 180) / Math.PI;
}

const WINDING = 'rrrrddrdrdrdrrrruuuruuurrrrrddddddlddd';

test('the ends are the middles of the first and last tile', () => {
  const points = chain(WINDING), curve = smoothWay(points);
  const last = points.at(-1)!;
  assert.deepEqual(curve[0], { x: 20.5, y: 20.5 });
  assert.deepEqual(curve.at(-1), { x: last.x + 0.5, y: last.y + 0.5 });
});

test('it stays within 0.7 tile of its tiles, also on random walks', () => {
  for (let walk = 0; walk < 50; walk++) {
    // Only right and down or up, never straight back.
    const steps = Array.from({ length: 60 }, (_, i) => (noise(i, walk, 1) < 0.5 ? 'r' : noise(i >> 2, walk, 2) < 0.5 ? 'd' : 'u'));
    const points = chain(steps.join('').replaceAll('du', 'dr').replaceAll('ud', 'ur'));
    smoothWay(points).forEach((p, i) => {
      // Measured to the chain itself, the line through the middles.
      const a = points[Math.floor(i / STEPS)]!, b = points[Math.ceil(i / STEPS)]!, t = i / STEPS - Math.floor(i / STEPS);
      const on = { x: a.x + (b.x - a.x) * t + 0.5, y: a.y + (b.y - a.y) * t + 0.5 };
      assert.ok(apart(p, on) <= 0.7, `walk ${walk}, point ${i}: ${apart(p, on)}`);
    });
  }
});

test('a staircase becomes a straight diagonal', () => {
  const curve = smoothWay(chain('rd'.repeat(12)));
  for (const p of curve.slice(4 * STEPS, -4 * STEPS)) {
    assert.ok(Math.abs(p.x - p.y - 0.5) < 0.1, `${p.x}, ${p.y}`);
  }
});

test('bends are round', () => {
  assert.ok(sharpestTurn(smoothWay(chain('rrrrrrrrdddddddd'))) < 12);
  assert.ok(sharpestTurn(smoothWay(chain(WINDING))) < 25);
});

test('the points are close together, STEPS to a tile', () => {
  const points = chain(WINDING), curve = smoothWay(points);
  assert.equal(curve.length, (points.length - 1) * STEPS + 1);
  for (let i = 1; i < curve.length; i++) assert.ok(apart(curve[i - 1]!, curve[i]!) < 1.5 / STEPS);
});

test('very short ways are fine', () => {
  assert.deepEqual(smoothWay([]), []);
  assert.deepEqual(smoothWay([{ x: 3, y: 4 }]), [{ x: 3.5, y: 4.5 }]);
  assert.equal(smoothWay(chain('r')).length, STEPS + 1);
});

test('wandering is small, the same every time, and can be switched off', () => {
  const curve = smoothWay(chain('r'.repeat(30)));
  const loose = wander(curve, () => 1);
  assert.deepEqual(loose, wander(curve, () => 1));
  assert.deepEqual(wander(curve, () => 0), curve);
  assert.ok(Math.max(...loose.map((p, i) => apart(p, curve[i]!))) < 0.35);
  assert.ok(new Set(loose.map((p) => p.y.toFixed(2))).size > 5); // no longer straight
});
