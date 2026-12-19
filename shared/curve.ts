// Turns a way's chain of tiles into the line a real track would take.
//
// The chain goes one step at a time, so a diagonal is a staircase and every bend
// a right angle. Each point moves towards the middle of its neighbours, over and
// over, until stairs are straight diagonals and bends are round. Then points are
// put in between, STEPS to a tile, so point i * STEPS still belongs to tile i.

import { noise } from './noise.ts';

type Point = { x: number; y: number };

export const STEPS = 6; // points of the curve per tile of the chain

const ROUNDS = 3; // more would cut corners too far, and the leash would put a kink in them
const LEASH = 0.68; // tiles: how far a point may end up from its tile's middle (only hairpins get there)

// The curve through these tiles, in fractions of tiles. It starts and ends
// exactly in the middle of the first and last one.
export function smoothWay(points: Point[]): Point[] {
  return smoothLine(points.map((p) => ({ x: p.x + 0.5, y: p.y + 0.5 })));
}

// The same for any line of points (a worker's walk starts wherever it stands).
export function smoothLine(middles: Point[]): Point[] {
  let line = middles;
  for (let round = 0; round < ROUNDS; round++) {
    line = line.map((p, i) => {
      const before = line[i - 1], after = line[i + 1], home = middles[i]!;
      if (!before || !after) return home; // the ends stay put
      const dx = (before.x + 2 * p.x + after.x) / 4 - home.x;
      const dy = (before.y + 2 * p.y + after.y) / 4 - home.y;
      const pull = Math.min(1, LEASH / Math.max(LEASH, Math.hypot(dx, dy)));
      return { x: home.x + dx * pull, y: home.y + dy * pull };
    });
  }
  return fillIn(line);
}

// Nobody walks in a perfectly straight line: nudges a curve a little this way
// and that. The nudge depends only on the place, so it's the same on every load.
// `keep(i)`, 0 to 1: how much of it point i gets.
export function wander(curve: Point[], keep: (i: number) => number): Point[] {
  const reach = 0.45; // tiles
  return curve.map((p, i) => {
    const amount = reach * keep(i);
    return {
      x: p.x + (smoothNoise(p.x / 3.2, p.y / 3.2, 301) - 0.5) * amount,
      y: p.y + (smoothNoise(p.x / 3.2, p.y / 3.2, 302) - 0.5) * amount,
    };
  });
}

// Smooth noise, 0 to 1: random values on whole points, eased in between.
export function smoothNoise(x: number, y: number, salt: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const fx = ease(x - x0), fy = ease(y - y0);
  const top = noise(x0, y0, salt) * (1 - fx) + noise(x0 + 1, y0, salt) * fx;
  const bottom = noise(x0, y0 + 1, salt) * (1 - fx) + noise(x0 + 1, y0 + 1, salt) * fx;
  return top * (1 - fy) + bottom * fy;
}

// STEPS points per stretch, on a curve that passes through every point of the
// line without a kink (a Catmull-Rom spline).
function fillIn(line: Point[]): Point[] {
  const curve: Point[] = [];
  for (let i = 0; i < line.length - 1; i++) {
    const b = line[i]!, c = line[i + 1]!;
    const a = line[i - 1] ?? b, d = line[i + 2] ?? c;
    for (let s = 0; s < STEPS; s++) {
      const t = s / STEPS;
      const between = (a: number, b: number, c: number, d: number) =>
        b + (t / 2) * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
      curve.push({ x: between(a.x, b.x, c.x, d.x), y: between(a.y, b.y, c.y, d.y) });
    }
  }
  const last = line.at(-1);
  if (last) curve.push({ ...last });
  return curve;
}
