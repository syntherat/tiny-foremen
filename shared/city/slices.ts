// What stands before what, as the page draws it. A building's picture is cut into upright slices a street cell
// wide, each at the depth of the ground it stands on in front (client/city/structures.ts). A train's car is
// long, so beside a platform its own middle doesn't say enough: it goes behind or before each slice it meets.
// All in tiles, as the side shown has them; across the screen is x - y.
import type { Point, Rect } from '../town.ts';
import { CELL } from './planGrid.ts';

export type Slice = { from: number; to: number; depth: number }; // from, to: across the screen
export function slicesOf({ x, y, w, h }: Rect, lift = 0): Slice[] {
  const out: Slice[] = [], put = (from: number, front: number) => out.push({ from, to: from + CELL, depth: front - 0.5 + lift });
  for (let k = 0; k < w; k += CELL) put(x + k - (y + h), x + k + y + h);
  for (let k = h - CELL; k >= 0; k -= CELL) put(x + w - (y + k + CELL), x + w + y + k);
  return out;
}

export type Block = Rect & { depths: Slice[]; whole: number }; // whole: its depth as the one picture shown from far away
export const blockOf = (r: Rect): Block => ({ ...r, depths: slicesOf(r), whole: r.x + r.y + (r.w + r.h) / 2 });

const HALF = 0.34; // of a train's width
// How deep in the picture a car is drawn that stands here, so long, heading this way.
export function depthOf(at: Point, way: Point, long: number, blocks: Block[]): number {
  const half = long / 2, ex = Math.abs(way.x) * half + Math.abs(way.y) * HALF, ey = Math.abs(way.y) * half + Math.abs(way.x) * HALF, own = at.x + at.y;
  let above = -Infinity, below = Infinity;
  for (const b of blocks) {
    if (at.x + ex < b.x - 3 || at.x - ex > b.x + b.w + 3 || at.y + ey < b.y - 3 || at.y - ey > b.y + b.h + 3) continue;
    const before = at.y - ey >= b.y + b.h - 0.05 || at.x - ex >= b.x + b.w - 0.05, behind = at.y + ey <= b.y + 0.05 || at.x + ex <= b.x + 0.05;
    if (before === behind) continue;
    const from = at.x - at.y - ex - ey, to = at.x - at.y + ex + ey, met = b.depths.filter(s => s.from < to && s.to > from).map(s => s.depth);
    if (!met.length) continue;
    if (before) above = Math.max(above, b.whole, ...met); else below = Math.min(below, b.whole, ...met);
  }
  return own >= below ? below - 0.02 : own <= above ? above + 0.02 : own;
}
