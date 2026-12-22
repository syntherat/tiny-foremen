// A road over the railway: one smooth line that climbs, may curve, and comes down again. Its shape
// for everything that needs it: the pictures (client/city/flyover.ts), the live turn, and people
// walking over. Plain data in and out, in tiles; heights go from 0 (the ground) to 1 (over a train).
import type { Point } from '../town.ts';
import { CELL } from './planGrid.ts';
import type { Run } from './laidTrack.ts';

export type Flyover = {
  cells: number[]; //                    in order, the first and last on the ground at their outer edge
  line: (Point & { z: number })[]; //    its middle, a point every STEP tiles
  piers: number[]; //                    where one stands: indexes into `line`
  paved: [boolean, boolean]; //          is the street it meets at its first and last cell?
};
// It matches the streets it joins. Paved at both ends: a concrete flyover as wide as a street. Else a
// country bridge, as wide as a dirt road: earth banks, stone where they end, a timber deck between.
export const country = (f: Flyover): boolean => !(f.paved[0] && f.paved[1]);
export const wideOf = (f: Flyover): number => country(f) ? 2.3 : CELL;
export const SOLID = 0.45; //            lower than this it stands on a solid ramp, above on piers
export const HIGH = 1.4; //       times as high as the town's flyovers, so there's air under it
const STEP = 0.25, BEND = CELL; //       a corner's curve starts a cell before its middle
const APART = [3, 5.5] as const; //      tiles between piers: at least, and as a rule
const CLEAR = 0.45; //                   from a pier's middle to the gravel of a track

const ease = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

// `cells`: neighbours, one after the other. `climb`: how many cells the way up and the way down take.
export function flyover(cells: number[], climb: readonly [number, number], cols: number, track: Pick<Run, 'points' | 'double'>[], paved: Flyover['paved']): Flyover {
  const mid = cells.map(i => ({ x: (i % cols + 0.5) * CELL, y: (Math.floor(i / cols) + 0.5) * CELL })), first = mid[0]!, last = mid.at(-1)!;
  const half = (a: Point, b: Point) => ({ x: a.x + (a.x - b.x) / 2, y: a.y + (a.y - b.y) / 2 });
  const corners = [half(first, mid[1]!), ...mid.slice(1, -1).filter((p, i) => (p.x - mid[i]!.x) * (mid[i + 2]!.y - p.y) !== (p.y - mid[i]!.y) * (mid[i + 2]!.x - p.x)), half(last, mid.at(-2)!)];
  const path: Point[] = [corners[0]!];
  for (let i = 1; i < corners.length - 1; i++) {
    const a = corners[i - 1]!, p = corners[i]!, b = corners[i + 1]!, to = (q: Point) => { const d = Math.hypot(q.x - p.x, q.y - p.y); return { x: (q.x - p.x) / d, y: (q.y - p.y) / d }; }, u = to(a), w = to(b);
    // A quarter circle that touches both sides.
    for (let k = 0; k <= 12; k++) { const t = k / 12 * Math.PI / 2, s = 1 - Math.sin(t), c = 1 - Math.cos(t); path.push({ x: p.x + BEND * (u.x * s + w.x * c), y: p.y + BEND * (u.y * s + w.y * c) }); }
  }
  path.push(corners.at(-1)!);
  // The same line, evenly spaced.
  const at = [0]; for (let i = 1; i < path.length; i++) at.push(at[i - 1]! + Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.y - path[i - 1]!.y));
  const long = at.at(-1)!, n = Math.max(1, Math.round(long / STEP)), line: Flyover['line'] = [];
  for (let k = 0, j = 1; k <= n; k++) {
    const s = long * k / n; while (j < at.length - 1 && at[j]! < s) j++;
    const a = path[j - 1]!, b = path[j]!, t = (s - at[j - 1]!) / (at[j]! - at[j - 1]! || 1);
    line.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: ease(s / (climb[0] * CELL)) * ease((long - s) / (climb[1] * CELL)) });
  }
  return { cells, line, piers: piersOf(line, track, long / n), paved };
}

// Piers stand on clear ground only: beside a track or between two, never on one. Where there's no such place the road spans on.
function piersOf(line: Flyover['line'], track: Pick<Run, 'points' | 'double'>[], step: number): number[] {
  const x0 = Math.min(...line.map(p => p.x)) - 3, x1 = Math.max(...line.map(p => p.x)) + 3, y0 = Math.min(...line.map(p => p.y)) - 3, y1 = Math.max(...line.map(p => p.y)) + 3;
  const near = track.flatMap(r => r.points.filter(p => p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1).map(p => ({ ...p, keep: (r.double ? 1.03 : 0.5) + CLEAR })));
  const free = (p: Point) => near.every(q => Math.hypot(q.x - p.x, q.y - p.y) > q.keep), out: number[] = [];
  const up = line.findIndex(p => p.z >= SOLID), down = line.findLastIndex(p => p.z >= SOLID);
  if (up < 0) return out;
  for (let from = up; ;) {
    const lo = from + Math.ceil(APART[0] / step), hi = from + Math.floor(APART[1] / step), end = down - Math.ceil(APART[0] / 2 / step);
    let pick = -1;
    for (let i = Math.min(hi, end); i >= lo; i--) if (free(line[i]!)) { pick = i; break; }
    if (pick < 0) for (let i = hi + 1; i <= end; i++) if (free(line[i]!)) { pick = i; break; }
    if (pick < 0) return out;
    out.push(pick); from = pick;
  }
}

// How high the road is here, 0 to 1. Off it: undefined.
export function heightOn(f: Flyover, p: Point): number | undefined {
  let best = Infinity, z = 0;
  for (const q of f.line) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < best) { best = d; z = q.z; } }
  return best <= wideOf(f) / 2 + 0.2 ? z : undefined;
}

// The solid part ends, and the deck begins, at these two indexes into `line`.
export const banks = (f: Flyover): [number, number] => {
  const up = f.line.findIndex(p => p.z >= SOLID);
  return up < 0 ? [f.line.length, f.line.length] : [up, f.line.findLastIndex(p => p.z >= SOLID) + 1];
};
export const STONE = 3; // steps of a country bridge's bank that are stone, where it ends
// How far a country bridge's earth bank spreads at its foot, in tiles: nothing at the stone.
export const spread = (f: Flyover, i: number): number => {
  const [up, down] = banks(f), left = i < (up + down) / 2 ? up - STONE - i : i - down - STONE;
  return Math.max(0, Math.min(0.6, f.line[i]!.z * 1.6, left * STEP * 0.4));
};

// Across the road at each point: a step to its right-hand side, one tile long.
export const sideways = (line: Point[], i: number): Point => {
  const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: -(b.y - a.y) / d, y: (b.x - a.x) / d };
};
