// The laid tracks, each stretch slid sideways clear of the plots and streets beside it, bending as
// little as it can, like a sprung rail. Junctions, crossings and stations stay exactly where they are.
import { laidTrack } from '../../../shared/city/laidTrack.ts';
import { CELL } from '../../../shared/city/planGrid.ts';
import type { Point, Rect } from '../../../shared/town.ts';
import { BED, gentle } from './gentle.ts';

export type Laid = { curve: Point[]; tracks: 1 | 2; line?: number }; // one finished run of track, in cells; line: whose it is, the first one's where lines share it

// In cells: free air beside the bed, points this far apart, how far a track may slide, the finest
// step of that, and how far along a slide fades out.
const AIR = 0.06, APART = 0.1, FAR = 0.7, STEP = 0.02, FADE = 5;
const JUNCTION = 2.2; //            cells round a junction that stay put

export const gap = (r: Rect, x: number, y: number) => Math.hypot(x - Math.max(r.x, Math.min(r.x + r.w, x)), y - Math.max(r.y, Math.min(r.y + r.h, y)));

export function slide(lines: Laid[], plots: Rect[], stations: Rect[], streets: number[], cols: number): Laid[] {
  const runs = laidTrack(lines.map(l => ({ ...l, exact: true }))).map(r => ({ tracks: r.double ? 2 as const : 1 as const, line: lines[r.line]!.line, points: r.points.map(p => ({ x: p.x / CELL, y: p.y / CELL })) }));
  const cell = (p: Point) => Math.floor(p.y) * cols + Math.floor(p.x), crossed = new Set(runs.flatMap(r => r.points.map(cell))), street = new Set(streets);
  const near = new Map<string, Rect[]>(); // what to keep clear of, by the cells round it
  for (const r of [...plots, ...streets.filter(i => !crossed.has(i)).map(i => ({ x: i % cols, y: Math.floor(i / cols), w: 1, h: 1 }))]) {
    for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) {
      const key = x + ',' + y, list = near.get(key);
      if (list) list.push(r); else near.set(key, [r]);
    }
  }
  const beside = (p: Point) => near.get(Math.floor(p.x) + ',' + Math.floor(p.y)) ?? [];
  const ends = runs.flatMap((r, run) => [r.points[0]!, r.points.at(-1)!].map(p => ({ p, run })));

  return runs.map(({ points, tracks, line }, run) => {
    const n = points.length, half = BED[tracks] / CELL + AIR;
    if (n < 12) return { curve: gentle(points, tracks, beside), tracks, ...(line === undefined ? {} : { line }) };
    const across = points.map((_, i) => {
      const a = points[Math.max(0, i - 3)]!, b = points[Math.min(n - 1, i + 3)]!, d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: -(b.y - a.y) / d, y: (b.x - a.x) / d };
    });
    const joins = ends.filter(e => e.run !== run);
    const fixed = points.map((p, i) => i < 4 || i > n - 5 || street.has(cell(p)) ||
      // Straight along a platform. Before and after it the track may ease away from what is there.
      stations.some(s => { const [a, b] = s.w >= s.h ? [1, 0] : [0, 1]; return p.x > s.x - a * 0.1 - b && p.x < s.x + s.w + a * 0.1 + b && p.y > s.y - b * 0.1 - a && p.y < s.y + s.h + b * 0.1 + a; }) ||
      joins.some(({ p: e }) => Math.hypot(e.x - p.x, e.y - p.y) < JUNCTION && points.slice(Math.max(0, i - 25), i + 26).some(q => Math.hypot(q.x - e.x, q.y - e.y) < 0.15)));
    // Each plot stays on the side of the track it is on now.
    const side = new Map<Rect, { d: number; s: number }>();
    points.forEach((p, i) => {
      for (const r of beside(p)) {
        const x = r.x + r.w / 2 - p.x, y = r.y + r.h / 2 - p.y, d = Math.hypot(x, y);
        if (d < (side.get(r)?.d ?? Infinity)) side.set(r, { d, s: Math.sign(x * across[i]!.x + y * across[i]!.y) });
      }
    });
    // How far each point may go: at least low, at most high.
    const low = points.map(() => -FAR), high = points.map(() => FAR);
    points.forEach((p, i) => {
      if (fixed[i]) return;
      for (const r of beside(p)) {
        const { s } = side.get(r)!, clear = (off: number) => gap(r, p.x - s * across[i]!.x * off, p.y - s * across[i]!.y * off) >= half;
        let least = -Infinity;
        for (let off = -FAR; off < FAR; off += STEP) if (!clear(off)) least = off + STEP;
        if (least === -Infinity || least > FAR - STEP) continue; // clear already, or nowhere near enough room
        if (s > 0) high[i] = Math.min(high[i]!, -least); else low[i] = Math.max(low[i]!, least);
      }
      if (low[i]! > high[i]!) low[i] = high[i] = (low[i]! + high[i]!) / 2; // too narrow: down the middle
    });
    const off = leastBending(low, high, fixed);
    // Beside a stretch that must stay, a slide may start too suddenly: never sharper than a train can turn.
    return { curve: gentle(points.map((p, i) => ({ x: p.x + across[i]!.x * off[i]!, y: p.y + across[i]!.y * off[i]! })), tracks, beside), tracks, ...(line === undefined ? {} : { line }) };
  });
}

// The smoothest line of offsets within low..high: least bending, and back to 0 where it can. A point
// that goes past its limit is held there, until none does.
function leastBending(low: number[], high: number[], fixed: boolean[]): Float64Array {
  const n = low.length, bend = 1 / APART ** 4, home = 1 / FADE ** 4, hold = 1e7, held = new Int8Array(n);
  let off = new Float64Array(n);
  for (let round = 0; round < 300; round++) {
    // Five numbers to a row (the middle, and one and two to the right), solved in one sweep each way.
    const mid = new Float64Array(n).fill(home), one = new Float64Array(n), two = new Float64Array(n), to = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      if (fixed[i]) mid[i]! += hold;
      if (held[i]) { mid[i]! += hold; to[i] = hold * (held[i]! > 0 ? low[i]! : high[i]!); }
    }
    for (let i = 1; i < n - 1; i++) { mid[i - 1]! += bend; mid[i]! += 4 * bend; mid[i + 1]! += bend; one[i - 1]! -= 2 * bend; one[i]! -= 2 * bend; two[i - 1]! += bend; }
    for (let i = 0; i + 1 < n; i++) {
      const a = one[i]! / mid[i]!;
      mid[i + 1]! -= a * one[i]!; to[i + 1]! -= a * to[i]!;
      if (i + 2 >= n) continue;
      one[i + 1]! -= a * two[i]!;
      const b = two[i]! / mid[i]!;
      mid[i + 2]! -= b * two[i]!; to[i + 2]! -= b * to[i]!;
    }
    off = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) off[i] = (to[i]! - (i + 1 < n ? one[i]! * off[i + 1]! : 0) - (i + 2 < n ? two[i]! * off[i + 2]! : 0)) / mid[i]!;
    let changed = false;
    for (let i = 0; i < n; i++) {
      const was = held[i]!, x = off[i]!;
      const now = was ? ((was > 0 ? x > low[i]! + 1e-9 : x < high[i]! - 1e-9) ? 0 : was) : x < low[i]! - 1e-4 ? 1 : x > high[i]! + 1e-4 ? -1 : 0;
      if (now !== was) { held[i] = now; changed = true; }
    }
    if (!changed) break;
  }
  return off;
}
