// No track turns on the spot. Where a finished stretch bends sharper than a train could take it, that
// bit is drawn afresh as one gentle bend between the good track on both sides (docs/railway-layout.md).
import type { Point } from '../town.ts';

const ARM = 0.3; //             cells before and after a point that its bend is measured over
export const SHARP = 16; //     degrees over that: an ordinary bend is 4
const LONGEST = 80; //          points on each side that may be drawn afresh, a tenth of a cell each

const degrees = (a: Point, b: Point, c: Point) => {
  const ux = b.x - a.x, uy = b.y - a.y, vx = c.x - b.x, vy = c.y - b.y;
  return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) * 180 / Math.PI;
};
// How sharply it bends at point i.
function bendAt(curve: Point[], i: number): number {
  const p = curve[i]!;
  let a = i, b = i;
  for (let d = 0; a > 0 && d < ARM; a--) d += Math.hypot(curve[a]!.x - curve[a - 1]!.x, curve[a]!.y - curve[a - 1]!.y);
  for (let d = 0; b < curve.length - 1 && d < ARM; b++) d += Math.hypot(curve[b]!.x - curve[b + 1]!.x, curve[b]!.y - curve[b + 1]!.y);
  return a === i || b === i ? 0 : degrees(curve[a]!, p, curve[b]!);
}
const worst = (curve: Point[], from: number, to: number) => { let most = 0; for (let i = Math.max(1, from); i <= Math.min(curve.length - 2, to); i++) most = Math.max(most, bendAt(curve, i)); return most; };
export const sharpest = (curve: Point[]): number => worst(curve, 1, curve.length - 2);

// Points `from` to `to` drawn afresh, leaving and arriving the way the track already runs there.
function redrawn(curve: Point[], from: number, to: number): Point[] {
  const a = curve[from]!, b = curve[to]!, before = curve[Math.max(0, from - 4)]!, after = curve[Math.min(curve.length - 1, to + 4)]!, long = Math.hypot(b.x - a.x, b.y - a.y);
  const way = (p: Point, q: Point) => { const d = Math.hypot(q.x - p.x, q.y - p.y); return d > 1e-6 ? { x: (q.x - p.x) / d * long, y: (q.y - p.y) / d * long } : { x: b.x - a.x, y: b.y - a.y }; };
  const u = way(before, a), v = way(b, after), out = curve.slice();
  for (let i = from + 1; i < to; i++) {
    const t = (i - from) / (to - from), t2 = t * t, t3 = t2 * t, at = (k: 'x' | 'y') => (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * u[k] + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * v[k];
    out[i] = { x: at('x'), y: at('y') };
  }
  return out;
}

// The same track without sharp bends: as many points, the same ends, and untouched where nothing is wrong.
// hits: how deep a point of it would lie in what stands beside the track. Of the gentle ways, the one that does so least.
export function smoothed(curve: Point[], hits: (p: Point) => number = () => 0): Point[] {
  let out = curve;
  for (let i = 1; i < out.length - 1; i++) {
    if (bendAt(out, i) <= SHARP) continue;
    let last = i;
    for (let j = i; j < out.length - 1 && j - last < 12; j++) if (bendAt(out, j) > SHARP) last = j;
    let best: { bend: number; hit: number; curve: Point[] } | undefined;
    for (let wide = 6; wide <= LONGEST; wide += 2) {
      for (const [back, on] of [[wide, wide], [wide, wide / 2], [wide / 2, wide]] as const) {
        const from = Math.max(0, i - Math.round(back)), to = Math.min(out.length - 1, last + Math.round(on)), next = redrawn(out, from, to), bend = Math.max(SHARP * 0.75, worst(next, from - 5, to + 5));
        if (best && bend > best.bend) continue;
        let hit = 0;
        for (let k = i - LONGEST; k <= last + LONGEST; k++) if (next[k]) hit = Math.max(hit, hits(next[k]!));
        if (!best || bend < best.bend || hit < best.hit - 1e-6) best = { bend, hit, curve: next };
      }
      if (best && best.bend <= SHARP * 0.75 && !best.hit) break;
    }
    if (best && best.bend < worst(out, i, last)) out = best.curve;
    i = last + 1;
  }
  return out;
}
