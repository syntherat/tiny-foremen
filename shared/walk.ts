// The line a worker walks along a path of tiles.
//
// Not from tile middle to tile middle, which zigzags on a diagonal and turns
// sharply at every bend, but along the same kind of smooth curve a track is
// drawn with (shared/curve.ts): on a road or path it follows the track, nudges
// and all; over grass and floors it rounds the corners off. Where rounding off
// would take it too close to something blocked (a wall, a tree, water), that
// bit goes back towards the straight line between the tile middles, which is
// always clear: findPath only steps between open tiles, and never diagonally
// past a corner.

import { smoothLine, STEPS, wander } from './curve.ts';

type Point = { x: number; y: number };

export { STEPS };

const CLEARANCE = 0.22; // tiles: how close to a blocked tile the line may come
const TURN_MARGIN = 0.5; // eighths of a turn past a direction's edge before a worker turns

export type Ground = {
  isOpen: (x: number, y: number) => boolean; // may a worker stand on this tile?
  isWay: (x: number, y: number) => boolean; //  a road or path (not a bridge: those run straight)
};

// From `start` (where the worker stands, in fractions of tiles) through the
// middles of `tiles`. Point i * STEPS is about the middle of tiles[i - 1] (the start
// is point 0), and the last point is exactly the middle of the last tile.
export function walkLine(start: Point, tiles: Point[], ground: Ground): Point[] {
  if (tiles.length === 0) return [{ ...start }];
  const chain = [start, ...tiles.map((t) => ({ x: t.x + 0.5, y: t.y + 0.5 }))];
  const straight = (i: number) => {
    const n = Math.min(chain.length - 2, Math.floor(i / STEPS)), k = i / STEPS - n;
    const a = chain[n]!, b = chain[n + 1]!;
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  };

  // Nudged like the track where it's on one, easing in and out, and not at the ends.
  const last = (chain.length - 1) * STEPS;
  const onWay = (i: number) => {
    const t = chain[Math.round(i / STEPS)]!;
    return ground.isWay(Math.floor(t.x), Math.floor(t.y)) ? 1 : 0;
  };
  const keep = (i: number) => {
    let sum = 0, n = 0;
    for (let j = i - STEPS; j <= i + STEPS; j++) if (j >= 0 && j <= last) [sum, n] = [sum + onWay(j), n + 1];
    return (sum / n) * Math.min(1, i / (2 * STEPS), (last - i) / (2 * STEPS));
  };
  const smooth = wander(smoothLine(chain), keep);

  const clear = (p: Point) => {
    for (const dx of [-CLEARANCE, CLEARANCE]) {
      for (const dy of [-CLEARANCE, CLEARANCE]) if (!ground.isOpen(Math.floor(p.x + dx), Math.floor(p.y + dy))) return false;
    }
    return true;
  };
  return smooth.map((p, i) => {
    const s = straight(i);
    for (const k of [1, 0.6, 0.3]) {
      const q = { x: s.x + (p.x - s.x) * k, y: s.y + (p.y - s.y) * k };
      if (clear(q)) return q;
    }
    return s;
  });
}

// Which of the worker's 8 directions (0 = up the y axis, 2 = along x, 4 =
// down y, 3 = towards you) a heading of (dx, dy) tiles is. It keeps `was`
// unless the heading has moved well past the edge of that direction, so a
// worker on a gentle curve doesn't flick back and forth.
export function facingOf(dx: number, dy: number, was: number): number {
  if (dx === 0 && dy === 0) return was;
  const angle = Math.atan2(dx, -dy) / (Math.PI / 4); // in eighths of a turn
  const off = Math.abs(((angle - was + 12) % 8) - 4); // how far from `was`, 0 to 4
  if (off < 0.5 + TURN_MARGIN) return was;
  return ((Math.round(angle) % 8) + 8) % 8;
}
