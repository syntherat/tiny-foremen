// Where a street's road lies in its cell: straight arms to the sides it joins, or an arc round a bend. In tiles.
import type { Dir } from '../masterPlan.ts';
import { CELL } from './planGrid.ts';

export const HALF_ROAD = 1.12; // from the middle of the road to its edge
const HALF = CELL / 2, WAY: Record<Dir, [number, number]> = { E: [1, 0], W: [-1, 0], S: [0, 1], N: [0, -1] };

// The corner a bend goes round, from the middle of its cell. Nothing for a street that isn't one.
export function bendRound(links: Iterable<Dir>): { x: number; y: number } | undefined {
  const ways = [...links].map(d => WAY[d]);
  if (ways.length !== 2) return undefined;
  const x = ways[0]![0] + ways[1]![0], y = ways[0]![1] + ways[1]![1];
  return x && y ? { x: x * HALF, y: y * HALF } : undefined;
}

// How far a point of the cell, seen from its middle, is from the middle of the road there.
export function fromRoad(links: Iterable<Dir>, x: number, y: number): number {
  const round = bendRound(links);
  if (round) return Math.abs(Math.hypot(x - round.x, y - round.y) - HALF);
  let least = Math.hypot(x, y);
  for (const d of links) { const [a, b] = WAY[d], t = Math.max(0, x * a + y * b); least = Math.min(least, Math.hypot(x - a * t, y - b * t)); }
  return least;
}
