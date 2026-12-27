// The small parts of the railway on the ground: gravel, sleepers and what holds the rails on them. Where
// two tracks come together one long sleeper lies under both, as at a real switch, and there is a gap in
// the rails where wheels pass through. Built once for each run, as paths in tiles; painted by flats.ts.
import { APART } from '../../shared/city/rails.ts';
import type { Point } from '../../shared/town.ts';

export const GAUGE = 0.23; // half the way between two rails
export type Track = { points: Point[]; double: boolean; line: number };
export type Parts = { shade: Path2D; wood: Path2D[]; edge: Path2D; bolts: Path2D; gaps: Path2D };
type Spot = Point & { dx: number; dy: number; rank: number }; // where a track is, which way it goes, and whose it is: the lower one's sleepers lie whole
type Other = { t: number; same: boolean; rank: number }; //      t: how far to the side; same: it runs the same way

// The bridges over the sea have the same track, as shapes (seaBridge.ts): its stones, and a rail from the ground up, how wide and its colour.
export const STONE = '#aba292', STEEL = [[0.13, '#6b4a38'], [0.085, '#403c3d'], [0.056, '#b3bac1']] as const, SHINE = 0.02;
export const WOOD = ['#6f5a47', '#7a634d', '#665240', '#836c55', '#735d4c'];
export const LONG = 0.72, HALF = 0.092, EVERY = 0.42; // a sleeper's length, half its width, and from one to the next
const SHARES = 0.95; //  tiles between two tracks that share their sleepers
export const CROSSES = 0.6; //  and nearer than this to a track that goes across, there are none
const cellOf = (x: number, y: number) => Math.floor(y) * 65536 + Math.floor(x);

function spot(points: Point[], i: number, off: number, rank = 0): Spot {
  const p = points[i]!, a = points[Math.max(0, i - 1)]!, b = points[Math.min(points.length - 1, i + 1)]!, n = Math.hypot(b.x - a.x, b.y - a.y) || 1, dx = (b.x - a.x) / n, dy = (b.y - a.y) / n;
  return { x: p.x - dy * off, y: p.y + dx * off, dx, dy, rank };
}

export class Sleepers {
  private readonly runs: Track[];
  private readonly built = new Map<Track, Parts>();
  private near?: Map<number, Spot[]>; // every single track, by the tile
  constructor(runs: Track[]) { this.runs = runs; }

  private spots(): Map<number, Spot[]> {
    if (this.near) return this.near;
    const all = this.near = new Map<number, Spot[]>();
    this.runs.forEach((r, n) => { for (const side of r.double ? [-1, 1] : [0]) r.points.forEach((_, i) => {
      const s = spot(r.points, i, side * APART, rankOf(r, n, side)), k = cellOf(s.x, s.y), at = all.get(k);
      if (at) at.push(s); else all.set(k, [s]);
    }); });
    return all;
  }

  private others(s: Spot): Other[] {
    const best = new Map<number, Other & { along: number }>(), all = this.spots();
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) for (const q of all.get(cellOf(s.x + x, s.y + y)) ?? []) {
      if (q.rank === s.rank) continue;
      const vx = q.x - s.x, vy = q.y - s.y, along = Math.abs(vx * s.dx + vy * s.dy), t = vy * s.dx - vx * s.dy, had = best.get(q.rank);
      if (along < 0.2 && Math.abs(t) < 1.2 && (!had || along < had.along)) best.set(q.rank, { t, along, same: Math.abs(q.dx * s.dx + q.dy * s.dy) > 0.9, rank: q.rank });
    }
    return [...best.values()];
  }

  of(r: Track): Parts {
    const had = this.built.get(r);
    if (had) return had;
    const parts: Parts = { shade: new Path2D(), wood: WOOD.map(() => new Path2D()), edge: new Path2D(), bolts: new Path2D(), gaps: new Path2D() }, n = this.runs.indexOf(r);
    this.built.set(r, parts);
    for (const side of r.double ? [-1, 1] : [0]) {
      const rank = rankOf(r, n, side);
      let next = EVERY / 2, open = false;
      r.points.forEach((p, i) => {
        const s = spot(r.points, i, side * APART, rank), gap = this.others(s).some(o => Math.abs(o.t) > 0.3 && Math.abs(o.t) < 0.62);
        if (gap && open) for (const w of [-1, 1]) { const off = side * APART + w * (GAUGE - 0.075), a = spot(r.points, i - 1, off), b = spot(r.points, i, off); parts.gaps.moveTo(a.x, a.y); parts.gaps.lineTo(b.x, b.y); }
        open = gap;
        const q = r.points[i + 1], long = q ? Math.hypot(q.x - p.x, q.y - p.y) : 0;
        for (; next < long; next += EVERY) this.sleeper(parts, { ...s, x: s.x + s.dx * next, y: s.y + s.dy * next });
        next -= long;
      });
    }
    return parts;
  }

  private sleeper(parts: Parts, at: Spot) {
    const by = this.others(at);
    if (by.some(o => o.rank < at.rank && Math.abs(o.t) < (o.same ? SHARES : CROSSES))) return; // the other's reaches under both
    const shared = by.filter(o => o.same && Math.abs(o.t) < SHARES).map(o => o.t), lo = Math.min(0, ...shared) - LONG / 2, hi = Math.max(0, ...shared) + LONG / 2;
    const box = (path: Path2D, a0: number, a1: number, t0: number, t1: number, down = 0) => {
      ([[a0, t0], [a1, t0], [a1, t1], [a0, t1]] as const).forEach(([a, t], k) => { const x = at.x + at.dx * a - at.dy * t + down, y = at.y + at.dy * a + at.dx * t + down; if (k) path.lineTo(x, y); else path.moveTo(x, y); });
      path.closePath();
    };
    const tone = Math.abs(Math.round(at.x * 7.3 + at.y * 13.7)) % WOOD.length, askew = ((tone * 37) % 5 - 2) * 0.008; // no two quite alike
    box(parts.shade, -HALF, HALF, lo - 0.01, hi + 0.01, 0.045);
    box(parts.wood[tone]!, -HALF, HALF, lo + askew, hi + askew);
    box(parts.edge, -HALF, -HALF + 0.028, lo + askew, hi + askew);
    for (const t of [0, ...shared]) for (const w of [-1, 1]) for (const e of [-0.075, 0.075]) box(parts.bolts, -0.035, 0.035, t + w * GAUGE + e - 0.022, t + w * GAUGE + e + 0.022);
  }
}
const rankOf = (r: Track, n: number, side: number) => r.line * 1e5 + n * 2 + (side > 0 ? 1 : 0);

// Gravel: little stones, light and dark.
let stones: OffscreenCanvas | undefined;
const COLOURS = ['rgba(96,88,78,0.1)', 'rgba(226,218,202,0.14)', 'rgba(120,108,92,0.1)', 'rgba(206,196,180,0.13)'];
export function gravel(c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D): CanvasPattern {
  if (!stones) {
    stones = new OffscreenCanvas(256, 256);
    const g = stones.getContext('2d')!;
    let n = 7;
    const luck = () => (n = n * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 5200; i++) { const x = luck() * 256, y = luck() * 256, r = 0.8 + luck() * 1.7; g.fillStyle = COLOURS[Math.floor(luck() * 4)]!; g.beginPath(); g.ellipse(x, y, r, r * 0.75, luck() * 3, 0, 7); g.fill(); }
  }
  const p = c.createPattern(stones, 'repeat')!;
  p.setTransform(new DOMMatrix().scale(1 / 48));
  return p;
}
