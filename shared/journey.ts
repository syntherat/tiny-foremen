// How a worker gets from one place to another, over the sea if it must.
//
//   walk -> (board a ferry -> cross -> land) -> walk ...
//
// Islands joined by bridges are one land: you can walk all over it. Between lands only
// the ferries go. So a journey is the fewest crossings from the land you're on to the
// one you want, with the cheapest walk (findPath in shared/grid.ts) on each.

import { findPath, isWalkable, type Grid } from './grid.ts';
import type { Point } from './town.ts';

// What a ferry is to somebody on foot: at each end, the tiles where you board and land.
export type Crossing = { ferry: number; from: 0 | 1 }; // from its end 0 to 1, or back
export type FerryStops = { ferry: number; ends: [Point[], Point[]] };

// `path`: the tiles to walk (none if already there). Then, perhaps, a crossing that
// lands on tile `land`, and the rest of the journey from there.
export type Journey = { path: Point[]; by?: Crossing & { land: Point; then: Journey } };

// `grid`: all that can be walked on once everything's built. `now`: what's walkable
// already; a worker goes round what's still being laid if it can. Null: no way there.
export function planJourney(grid: Grid, now: Grid, stops: FerryStops[], from: Point, goals: Point[]): Journey | null {
  const walk = (a: Point, to: Point[]) => findPath(now, a, to) ?? findPath(grid, a, to);
  const lands = landsOf(grid), landAt = (p: Point) => lands[p.y * grid.width + p.x]!;
  const open = goals.filter((g) => isWalkable(grid, g.x, g.y));
  const here = landAt(from);
  if (here === 0 || stops.length === 0 || open.some((g) => landAt(g) === here)) {
    const path = walk(from, open);
    return path && { path };
  }

  // Land by land, the fewest crossings first.
  const wanted = new Set(open.map(landAt));
  const reached = new Map<number, { before: number; by: Crossing }>();
  const queue = [here];
  let there = -1;
  for (let n = 0; n < queue.length && there < 0; n++) {
    for (const { ferry, ends } of stops) {
      for (const end of [0, 1] as const) {
        const a = ends[end][0], b = ends[end === 0 ? 1 : 0][0];
        if (!a || !b || landAt(a) !== queue[n]) continue;
        const next = landAt(b);
        if (next === here || reached.has(next)) continue;
        reached.set(next, { before: queue[n]!, by: { ferry, from: end } });
        queue.push(next);
        if (wanted.has(next)) there = next;
      }
    }
  }
  if (there < 0) return null;

  const crossings: Crossing[] = [];
  for (let land = there; land !== here; land = reached.get(land)!.before) crossings.unshift(reached.get(land)!.by);
  const go = (at: Point, n: number): Journey | null => {
    const by = crossings[n];
    if (!by) {
      const path = walk(at, open);
      return path && { path };
    }
    const { ends } = stops.find((s) => s.ferry === by.ferry)!;
    const path = walk(at, ends[by.from]), land = ends[by.from === 0 ? 1 : 0][0]!;
    const then = go(land, n + 1);
    return path && then && { path, by: { ...by, land, then } };
  };
  return go(from, 0);
}

// Where it ends: the last tile, or undefined if it's no step at all.
export function endOf(journey: Journey): Point | undefined {
  return journey.by ? endOf(journey.by.then) ?? journey.by.land : journey.path.at(-1);
}

// Per tile, which land it's on: 1 and up; 0 where you can't walk.
const known = new WeakMap<Grid, Int32Array>();
export function landsOf(grid: Grid): Int32Array {
  const old = known.get(grid);
  if (old) return old;
  const { width: W, height: H, blocked } = grid;
  const lands = new Int32Array(W * H);
  let count = 0;
  for (let start = 0; start < lands.length; start++) {
    if (blocked[start] || lands[start]) continue;
    lands[start] = ++count;
    const stack = [start];
    while (stack.length > 0) {
      const i = stack.pop()!, x = i % W;
      for (const next of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (next < 0 || next >= lands.length || blocked[next] || lands[next]) continue;
        lands[next] = count;
        stack.push(next);
      }
    }
  }
  known.set(grid, lands);
  return lands;
}
