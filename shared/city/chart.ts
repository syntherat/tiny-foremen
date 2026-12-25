// The sea as somebody who steers a ship sees it (docs/sea.md): how far every place is from the nearest land, pier or
// bridge, and the way from one place to another with room for that ship. Railway bridges lie level with the land, so
// nothing passes them. A road bridge is passed only between its piers, straight and square, where the deck is high enough;
// an opening bridge in its middle, by any ship. Worked out in a painter's thread, never saved.
import type { Point } from '../town.ts';
import { channelsOf, placeOn, type RoadBridge } from './roadBridges.ts';
import type { SeaBridge } from './seaBridges.ts';
import { CLEARANCE, longOf, wideOf, type ShipKind } from './ships.ts';

export type Knot = Point & { through?: string; hold?: number }; // through: it comes here under this bridge; hold: how many tiles before and after it a bend may begin
export type Course = { line: Point[]; through: { key: string; s: number }[]; tight: number }; // a point every tile; s: how far along the bridge's middle is; tight: its smallest radius
type Gate = { bridge: RoadBridge; ends: [Point, Point]; hold: number };

const GRID = 3; //            tiles between the places it looks at
const FARTHEST = 60; //       no use in knowing it is farther from land than this
const LIKES = 12; //          tiles of water it likes to have on both sides, over what it needs
export const RADIUS: Record<ShipKind, number> = { foot: 4, car: 11, fast: 8, big: 18, coaster: 15, container: 24, barge: 9, tug: 5, fishing: 4, sail: 4, yacht: 6 };
// From its middle to anything solid, in a bend too, where its ends swing out.
export const roomOf = (kind: ShipKind): number => wideOf(kind) / 2 + 1.2 + longOf(kind) * 0.13;

export class Chart {
  readonly width: number; readonly height: number;
  private readonly land: Float32Array; // tiles to the nearest thing that isn't a bridge
  private readonly all: Float32Array; //  and with the bridges
  private readonly bridges: readonly RoadBridge[];
  private readonly gates = new Map<ShipKind, Gate[]>();
  private readonly cols: number; private readonly rows: number;

  // shut: other places no ship goes, in tiles: piers, landings, berths.
  constructor(width: number, height: number, water: (x: number, y: number) => boolean, shut: { x: number; y: number; r: number }[], rails: readonly Pick<SeaBridge, 'line' | 'half'>[], bridges: readonly RoadBridge[]) {
    this.width = width; this.height = height; this.bridges = bridges; this.cols = Math.ceil(width / GRID); this.rows = Math.ceil(height / GRID);
    const solid = new Uint8Array(width * height), disc = (p: Point, r: number) => { for (let y = Math.max(0, Math.floor(p.y - r)); y <= Math.min(height - 1, p.y + r); y++) for (let x = Math.max(0, Math.floor(p.x - r)); x <= Math.min(width - 1, p.x + r); x++) if (Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) <= r) solid[y * width + x] = 1; };
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (!water(x, y)) solid[y * width + x] = 1;
    for (const s of shut) disc(s, s.r);
    this.land = this.measure(solid);
    for (const b of rails) for (const p of b.line) disc(p, b.half + 0.8);
    for (const b of bridges) for (const p of b.line) disc(p, 2.2);
    this.all = this.measure(solid);
  }
  private measure(solid: Uint8Array): Float32Array {
    const { width: w, height: h } = this, d = new Float32Array(w * h), D = Math.SQRT2;
    for (let i = 0; i < d.length; i++) d[i] = solid[i] ? 0 : FARTHEST;
    const least = (i: number, x: number, y: number, by: number) => { if (x >= 0 && y >= 0 && x < w && y < h) { const n = d[y * w + x]! + by; if (n < d[i]!) d[i] = n; } };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (d[i]) { least(i, x - 1, y, 1); least(i, x, y - 1, 1); least(i, x - 1, y - 1, D); least(i, x + 1, y - 1, D); } }
    for (let y = h; y--;) for (let x = w; x--;) { const i = y * w + x; if (d[i]) { least(i, x + 1, y, 1); least(i, x, y + 1, 1); least(i, x + 1, y + 1, D); least(i, x - 1, y + 1, D); } }
    return d;
  }
  private read(d: Float32Array, p: Point): number { const x = Math.floor(p.x), y = Math.floor(p.y); return x < 0 || y < 0 || x >= this.width || y >= this.height ? FARTHEST : d[y * this.width + x]!; }
  // Tiles from here to the nearest land, pier or bridge. Off the map is open sea.
  room(p: Point): number { return this.read(this.all, p); }
  inside(p: Point): boolean { return p.x >= 0 && p.y >= 0 && p.x < this.width && p.y < this.height; }

  // Where a ship of this kind passes the road bridges: from one place to another, straight between two piers.
  gatesOf(kind: ShipKind): Gate[] {
    const had = this.gates.get(kind); if (had) return had;
    const out: Gate[] = [], long = longOf(kind), wide = wideOf(kind), hold = Math.min(8, RADIUS[kind] * 0.4), far = long / 2 + 2.5 + hold;
    for (const bridge of this.bridges) {
      const fits = channelsOf(bridge).filter(c => c.high > CLEARANCE[kind] && c.to - c.from > wide + 1).sort((a, b) => (b.to - b.from) - (a.to - a.from));
      let found = 0;
      for (const c of fits) {
        const s = (c.from + c.to) / 2, ends = [placeOn(bridge, s, -far), placeOn(bridge, s, far)] as [Point, Point], n = Math.ceil(far * 2), middle = placeOn(bridge, s);
        let free = true;
        for (let k = 0; k <= n && free; k++) { const p = { x: ends[0].x + (ends[1].x - ends[0].x) * k / n, y: ends[0].y + (ends[1].y - ends[0].y) * k / n }, by = Math.hypot(p.x - middle.x, p.y - middle.y); free = this.read(this.land, p) > wide / 2 + 0.8 && (by < 4 + wide || this.room(p) > wide / 2 + 0.8); }
        if (free) { out.push({ bridge, ends, hold }); if (++found === 2) break; }
      }
    }
    this.gates.set(kind, out);
    return out;
  }

  // The way over the open water, with room for it all the way. Undefined: there is none.
  route(a: Point, b: Point, kind: ShipKind): Knot[] | undefined {
    const { cols, rows } = this, need = roomOf(kind), at = (p: Point) => Math.min(rows - 1, Math.max(0, Math.floor(p.y / GRID))) * cols + Math.min(cols - 1, Math.max(0, Math.floor(p.x / GRID))), mid = (i: number): Point => ({ x: (i % cols + 0.5) * GRID, y: (Math.floor(i / cols) + 0.5) * GRID });
    const start = at(a), goal = at(b), aim = mid(goal), gates = this.gatesOf(kind), links = new Map<number, { to: number; gate: Gate; k: 0 | 1 }[]>();
    for (const gate of gates) for (const k of [0, 1] as const) { const i = at(gate.ends[k]); links.set(i, [...links.get(i) ?? [], { to: at(gate.ends[1 - k]!), gate, k }]); }
    const free = (i: number) => this.room(mid(i)) >= need || i === start || i === goal || links.has(i);
    const cost = new Float32Array(cols * rows).fill(Infinity), from = new Int32Array(cols * rows).fill(-1), by = new Map<number, { gate: Gate; k: 0 | 1 }>(), shut = new Uint8Array(cols * rows), heap = new Heap();
    cost[start] = 0; heap.push(start, 0);
    for (let i = heap.pop(); i !== undefined; i = heap.pop()) {
      if (shut[i]) continue; shut[i] = 1;
      if (i === goal) break;
      const x = i % cols, y = Math.floor(i / cols), reach = (j: number, step: number, link?: { gate: Gate; k: 0 | 1 }) => {
        const c = cost[i]! + step; if (c >= cost[j]!) return;
        cost[j] = c; from[j] = i; if (link) by.set(j, link); else by.delete(j);
        const m = mid(j); heap.push(j, c + Math.hypot(m.x - aim.x, m.y - aim.y) / GRID);
      };
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, j = Y * cols + X;
        if (!dx && !dy || X < 0 || Y < 0 || X >= cols || Y >= rows || shut[j] || !free(j)) continue;
        reach(j, (dx && dy ? Math.SQRT2 : 1) * (1 + 1.5 * Math.max(0, 1 - (this.room(mid(j)) - need) / LIKES)));
      }
      for (const l of links.get(i) ?? []) if (!shut[l.to]) reach(l.to, Math.hypot(l.gate.ends[1].x - l.gate.ends[0].x, l.gate.ends[1].y - l.gate.ends[0].y) / GRID + 6, l);
    }
    if (!shut[goal] || start === goal && Math.hypot(a.x - b.x, a.y - b.y) > GRID * 2) return undefined;
    const cells: number[] = []; for (let i = goal; i >= 0; i = from[i]!) cells.push(i);
    cells.reverse();
    // Pulled straight, but no nearer to land than it was; and exactly through its bridges.
    const out: Knot[] = [a]; let run: Point[] = [a];
    const end = (p: Point) => { run.push(p); for (let k = 0; k < run.length - 1;) { let j = run.length - 1; while (j > k + 1 && !this.straight(run, k, j, need)) j--; k = j; if (k < run.length - 1) out.push(run[k]!); } };
    for (const i of cells.slice(1)) {
      const link = by.get(i);
      if (!link) { run.push(mid(i)); continue; }
      const { gate: g, k } = link, p = g.ends[k], q = g.ends[1 - k]!;
      run.pop(); if (!run.length) run = [a];
      end(p);
      out.push({ ...p, hold: g.hold }, { ...q, through: g.bridge.key, hold: g.hold }); run = [q];
    }
    run.pop(); if (!run.length) run = [out.at(-1)!];
    end(b); out.push(b);
    return out;
  }
  private straight(run: Point[], i: number, j: number, need: number): boolean {
    let least = need + LIKES;
    for (let k = i; k <= j; k++) if (k && k < run.length - 1) least = Math.min(least, this.room(run[k]!));
    const a = run[i]!, b = run[j]!, n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 1.5);
    for (let k = 1; k < n; k++) if (this.room({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n }) < Math.max(least - 1, Math.min(need, least))) return false;
    return true;
  }

  // Its line as a ship sails it: round bends as wide as there is room for. Undefined: it would run aground.
  course(knots: Knot[], kind: ShipKind, from = 0, to = 0): Course | undefined { // from, to: this many tiles at its ends aren't looked at (its berth, off the map)
    const wide = RADIUS[kind], big = longOf(kind) > 9;
    for (let r = wide; r > wide * 0.3; r *= 0.75) { const c = bent(knots, r); if (big && c.tight < wide * 0.4) break; if (this.sails(c, kind, from, to)) return c; }
    // A big one that would have to turn too sharply takes a wider bend, off its line and back onto it.
    if (big) for (const r of [wide * 0.8, wide * 0.6, wide * 0.42]) { const c = steered(knots, r); if (c && this.sails(c, kind, from, to)) return c; }
    return undefined;
  }
  private sails(c: Course, kind: ShipKind, from: number, to: number): boolean {
    const least = roomOf(kind) * 0.75, near = longOf(kind) / 2 + 3 + Math.min(8, RADIUS[kind] * 0.4);
    return c.line.every((p, k) => k < from || k > c.line.length - 1 - to || this.room(p) >= least || c.through.some(t => Math.abs(t.s - k * (c.line.length > 1 ? STEP : 1)) < near));
  }
}

export const STEP = 1; // tiles between a course's points
function bent(knots: Knot[], radius: number): Course {
  const ks = knots.filter((k, i) => !i || k.through || Math.hypot(k.x - knots[i - 1]!.x, k.y - knots[i - 1]!.y) > 0.05), raw: Point[] = [ks[0]!]; let tight = Infinity;
  const len = (i: number) => Math.hypot(ks[i + 1]!.x - ks[i]!.x, ks[i + 1]!.y - ks[i]!.y);
  for (let i = 1; i + 1 < ks.length; i++) {
    const p = ks[i]!, a = ks[i - 1]!, b = ks[i + 1]!, la = len(i - 1), lb = len(i), u = { x: (a.x - p.x) / la, y: (a.y - p.y) / la }, w = { x: (b.x - p.x) / lb, y: (b.y - p.y) / lb }, turn = Math.PI - Math.acos(Math.max(-1, Math.min(1, u.x * w.x + u.y * w.y)));
    if (turn < 0.01) { raw.push(p); continue; }
    const half = (n: number, k: number) => k === 0 || k === ks.length - 2 ? n * 0.9 : n * 0.48, most = Math.min(half(la, i - 1), half(lb, i), p.hold ?? Infinity), t = Math.min(radius * Math.tan(turn / 2), most), r = t / Math.tan(turn / 2);
    tight = Math.min(tight, r);
    const n = Math.max(2, Math.ceil(turn / 0.1)), s = { x: p.x + u.x * t, y: p.y + u.y * t }, side = Math.sign(-u.x * w.y + u.y * w.x) || 1; let dir = Math.atan2(-u.y, -u.x), q = s;
    raw.push(s);
    for (let k = 0; k < n; k++) { const step = 2 * r * Math.sin(turn / n / 2), d = dir + side * turn / n / 2; q = { x: q.x + Math.cos(d) * step, y: q.y + Math.sin(d) * step }; dir += side * turn / n; raw.push(q); }
  }
  raw.push(ks.at(-1)!);
  // The same, evenly spaced.
  const line: Point[] = [], at = [0]; for (let i = 1; i < raw.length; i++) at.push(at[i - 1]! + Math.hypot(raw[i]!.x - raw[i - 1]!.x, raw[i]!.y - raw[i - 1]!.y));
  const long = at.at(-1)!, n = Math.max(1, Math.round(long / STEP));
  for (let k = 0, j = 1; k <= n; k++) { const s = long * k / n; while (j < at.length - 1 && at[j]! < s) j++; const a = raw[j - 1]!, b = raw[j]!, t = (s - at[j - 1]!) / (at[j]! - at[j - 1]! || 1); line.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); }
  const through = ks.flatMap((k, i) => { if (!k.through) return []; const a = ks[i - 1]!, m = { x: (a.x + k.x) / 2, y: (a.y + k.y) / 2 }; let best = 0, least = Infinity; line.forEach((p, j) => { const d = Math.hypot(p.x - m.x, p.y - m.y); if (d < least) { least = d; best = j; } }); return [{ key: k.through, s: best * long / n }]; });
  return { line, through, tight };
}

// As if somebody steered: always for a place a little way ahead on the line, never turning tighter than this. It has to end
// where the line does, and pass its bridges in the middle. Undefined: it doesn't.
function steered(knots: Knot[], radius: number): Course | undefined {
  const { line: aim, through } = bent(knots, 0.5), long = aim.length - 1, end = aim[long]!, last = aim[long - 1]!, look = radius * 0.8, out: Point[] = [{ ...aim[0]! }];
  let p = { ...aim[0]! }, dir = Math.atan2(aim[1]!.y - p.y, aim[1]!.x - p.x), k = 0;
  const past = (q: Point) => (q.x - end.x) * (end.x - last.x) + (q.y - end.y) * (end.y - last.y) >= 0;
  while (out.length < long * 2 + 200) {
    while (k < long && Math.hypot(aim[k]!.x - p.x, aim[k]!.y - p.y) < look) k++;
    const over = k === long ? look : 0, to = { x: end.x + (end.x - last.x) * over, y: end.y + (end.y - last.y) * over }, q = k === long ? to : aim[k]!, want = Math.atan2(q.y - p.y, q.x - p.x), off = Math.atan2(Math.sin(want - dir), Math.cos(want - dir));
    dir += Math.max(-STEP / radius, Math.min(STEP / radius, off)); p = { x: p.x + Math.cos(dir) * STEP, y: p.y + Math.sin(dir) * STEP };
    if (k === long && past(p) && Math.hypot(p.x - end.x, p.y - end.y) < look) break;
    out.push(p);
  }
  const at = out.at(-1)!, miss = { x: end.x - at.x, y: end.y - at.y }, n = Math.min(24, out.length >> 1), turned = Math.atan2(end.y - last.y, end.x - last.x) - dir;
  if (Math.hypot(miss.x, miss.y) > 2.2 || Math.abs(Math.atan2(Math.sin(turned), Math.cos(turned))) > 0.15) return undefined;
  for (let i = 0; i < n; i++) { const t = 1 - i / n, e = t * t * (3 - 2 * t), q = out[out.length - 1 - i]!; out[out.length - 1 - i] = { x: q.x + miss.x * e, y: q.y + miss.y * e }; }
  const got = through.map(g => { const m = aim[Math.round(g.s)]!; let best = 0, least = Infinity; out.forEach((q, i) => { const d = Math.hypot(q.x - m.x, q.y - m.y); if (d < least) { least = d; best = i; } }); return { key: g.key, s: best, least }; });
  return got.some(g => g.least > 0.8) ? undefined : { line: out, through: got.map(({ key, s }) => ({ key, s })), tight: radius };
}

class Heap {
  private readonly ids: number[] = []; private readonly ranks: number[] = [];
  push(id: number, rank: number): void {
    const { ids, ranks } = this; let i = ids.length; ids.push(id); ranks.push(rank);
    while (i) { const up = i - 1 >> 1; if (ranks[up]! <= rank) break; ids[i] = ids[up]!; ranks[i] = ranks[up]!; i = up; }
    ids[i] = id; ranks[i] = rank;
  }
  pop(): number | undefined {
    const { ids, ranks } = this; if (!ids.length) return undefined;
    const top = ids[0]!, id = ids.pop()!, rank = ranks.pop()!, n = ids.length;
    if (n) { let i = 0; for (;;) { let k = i * 2 + 1; if (k >= n) break; if (k + 1 < n && ranks[k + 1]! < ranks[k]!) k++; if (ranks[k]! >= rank) break; ids[i] = ids[k]!; ranks[i] = ranks[k]!; i = k; } ids[i] = id; ranks[i] = rank; }
    return top;
  }
}
