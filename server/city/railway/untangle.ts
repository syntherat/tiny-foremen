// The lines of a city, so that none has to cross another. The plan draws each as a loop of its own, and they lie
// across each other. Two loops always cross an even number of times: between two of those places they trade the
// stretch from one to the other, with its stations, and then they only touch. A loop that crosses itself goes the other
// way round between the two times it passes there. No track is added and every station keeps a line.
import { noise } from '../../../shared/noise.ts';
import type { RailLine } from '../../../shared/city/cityPlan.ts';
import type { Point, Rect } from '../../../shared/town.ts';

export type Loop = RailLine & { calls?: Call[] }; // calls: how far along its path it comes past each station, where that is known
export type Call = { site: number; k: number };
type Cell = Point & { stops: number[] }; // stops: the stations the line calls at here
type Meet = { i: number; j: number }; //   places along the two lines where they cross

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
export const outside = (r: Rect, p: Point) => Math.max(r.x - p.x, p.x - r.x - r.w + 1, r.y - p.y, p.y - r.y - r.h + 1);

// How far along its path a line comes past each of its stations, in their order.
export function callsOf(line: Loop, sites: { rect: Rect }[]): Call[] {
  if (line.calls) return line.calls;
  const out: Call[] = [], central = sites[line.stops[0]!]!.rect;
  let from = line.path.findIndex(p => outside(central, p) > 0);
  for (const site of line.stops.slice(1)) {
    let k = -1, best = 1.01;
    for (let q = Math.max(0, from); q < line.path.length && (k < 0 || q <= k + 6); q++) {
      const d = outside(sites[site]!.rect, line.path[q]!);
      if (k < 0 ? d <= best : d < best) { best = d; k = q; }
    }
    if (k >= 0) { from = k; out.push({ site, k }); }
  }
  return out;
}

// Is the way from `at` to `to` on the left of a line that comes from `from` and goes on to `next`?
function left(at: Point, from: Point, next: Point, to: Point): boolean {
  const turn = (p: Point) => Math.atan2(p.y - at.y, p.x - at.x), round = (a: number) => (a + 4 * Math.PI) % (2 * Math.PI);
  return round(turn(to) - turn(next)) < round(turn(from) - turn(next));
}

// Where b crosses a: they share a cell, or some cells one after the other, and part again on the other side.
function meets(a: Cell[], b: Cell[]): Meet[] {
  const own = a === b, at = (l: Cell[], i: number) => l[((i % l.length) + l.length) % l.length]!, on = new Map<string, number[]>(), out: Meet[] = [];
  b.forEach((p, j) => { const k = p.x + ',' + p.y, list = on.get(k); if (list) list.push(j); else on.set(k, [j]); });
  a.forEach((p, i) => {
    for (const j of on.get(p.x + ',' + p.y) ?? []) {
      if (own && j <= i) continue;
      for (const way of same(at(a, i + 1), at(b, j + 1)) ? [1] : same(at(a, i + 1), at(b, j - 1)) ? [-1] : [1]) {
        if (same(at(a, i - 1), at(b, j - way)) || same(at(a, i - 1), at(b, j + way))) continue; // they met before this
        let n = 0;
        while (n < a.length && same(at(a, i + n + 1), at(b, j + way * (n + 1)))) n++;
        const into = left(p, at(a, i - 1), at(a, i + 1), at(b, j - way)), off = left(at(a, i + n), at(a, i + n - 1), at(a, i + n + 1), at(b, j + way * (n + 1)));
        if (n < a.length && into !== off) out.push({ i, j });
      }
    }
  });
  return out;
}

const calls = (part: Cell[]) => part.reduce((n, c) => n + c.stops.length, 0);
const turned = (part: Cell[]) => part.map(c => ({ ...c, stops: [...c.stops].reverse() })).reverse();
// Parts put together, without a way out and straight back again where they meet.
function joined(...parts: Cell[][]): Cell[] {
  const out: Cell[] = [];
  for (const c of parts.flat()) {
    const last = out.at(-1), before = out.at(-2);
    if (last && same(last, c)) out[out.length - 1] = { ...last, stops: [...last.stops, ...c.stops] };
    else if (before && same(before, c)) { out.pop(); out[out.length - 1] = { ...before, stops: [...before.stops, ...last!.stops, ...c.stops] }; } else out.push(c);
  }
  return out;
}

const TRIES = 40, MOST = 80; // orders to trade in, and trades in each
export const CLOSE = 30; // cells from Central where a crossing is worst
const CROSSING = 50, FEW = 3, MANY = 16; // what a crossing left over costs, against lines of very different lengths; stations a line should have at least
// The lines without a crossing, as evenly long in stations as one of TRIES orders to trade in gives.
// dry: whether there is land all round a place, for a line to turn on: none trade on a bridge.
// None trade in Central either, where two may share a platform: each keeps its own way through.
export function untangled(lines: Loop[], sites: { rect: Rect }[], dry: (p: Point) => boolean, salt = 0): Loop[] {
  const loops = lines.map((line, n) => ({ line, n })).filter(({ line }) => line.kind === 'loop' && line.path.length > 3);
  const first = loops.map(({ line }) => { const cells = line.path.map((p): Cell => ({ x: p.x, y: p.y, stops: [] })); for (const { site, k } of callsOf(line, sites)) cells[k]!.stops.push(site); return cells; });
  const central = sites[loops[0]?.line.stops[0] ?? 0]!.rect;
  let best: { ways: Cell[][]; cost: number } | undefined;
  for (let t = 0; t < TRIES; t++) {
    const ways = first.slice(), found = new Map<string, Meet[]>();
    const list = (a: number, b: number) => { const k = a + ',' + b; if (!found.has(k)) found.set(k, meets(ways[a]!, ways[b]!)); return found.get(k)!; };
    const changed = (a: number, way: Cell[]) => { ways[a] = way; for (const k of [...found.keys()]) if (k.split(',').includes(String(a))) found.delete(k); };
    const pairs = ways.flatMap((_, a) => ways.slice(a).map((_, k) => [a, a + k] as const));
    for (let n = 0; n <= MOST; n++) {
      const good = (a: number, b: number) => list(a, b).filter(m => { const p = ways[a]![m.i]!; return dry(p) && outside(central, p) > 0; }), open = pairs.filter(([a, b]) => good(a, b).length > (a === b ? 0 : 1));
      const left = pairs.reduce((sum, [a, b]) => sum + list(a, b).reduce((n, m) => n + (outside(central, ways[a]![m.i]!) < CLOSE ? 2 : 1) * CROSSING, 0), 0), cost = left + ways.reduce((sum, w) => sum + Math.max(0, FEW - calls(w)) * 60 + calls(w) ** 2 + Math.max(0, calls(w) - MANY) ** 2 * 3, 0);
      if (!best || cost < best.cost) best = { ways: ways.slice(), cost };
      if (!open.length) break;
      const pick = (of: number, kind: number) => Math.floor(noise(t * 101 + n, kind, 71 + salt) * of), [a, b] = open[pick(open.length, 1)]!, at = good(a, b), A = ways[a]!, B = ways[b]!;
      if (a === b) { const { i, j } = at[pick(at.length, 2)]!; changed(a, joined(A.slice(0, i + 1), turned(A.slice(i + 1, j)), A.slice(j))); continue; }
      const k = pick(at.length, 2), p = at[k]!, q = at[(k + 1 + pick(at.length - 1, 3)) % at.length]!, [from, to] = p.i < q.i ? [p, q] : [q, p], on = from.j < to.j, low = Math.min(p.j, q.j), high = Math.max(p.j, q.j);
      const mine = A.slice(from.i + 1, to.i), theirs = B.slice(low + 1, high);
      changed(a, joined(A.slice(0, from.i + 1), on ? theirs : turned(theirs), A.slice(to.i)));
      changed(b, joined(B.slice(0, low + 1), on ? mine : turned(mine), B.slice(high)));
    }
  }
  const out = lines.slice();
  loops.forEach(({ line, n }, k) => { const way = best!.ways[k]!; out[n] = { ...line, path: way.map(({ x, y }) => ({ x, y })), curve: way.map(({ x, y }) => ({ x: x + 0.5, y: y + 0.5 })), stops: [line.stops[0]!, ...way.flatMap(c => c.stops)], calls: way.flatMap((c, i) => c.stops.map(site => ({ site, k: i }))) }; });
  return out;
}
// Where the lines still cross, themselves too.
export function crossingsOf(lines: { path: Point[]; kind?: string }[]): Point[] {
  const ways = lines.filter(l => l.kind !== 'freight' && l.path.length > 3).map(l => l.path.map((p): Cell => ({ x: p.x, y: p.y, stops: [] })));
  return ways.flatMap((a, i) => ways.slice(i).flatMap(b => meets(a, b).map(({ i: k }) => ({ x: a[k]!.x, y: a[k]!.y }))));
}
// Where laid track goes straight over other track, or over itself. Lines that join, run together and part again cross no rails.
const SHALLOW = 0.2, ONE_PLACE = 1.5; // the sine of a smaller angle: a switch; and cells between two such places
export function railsOver(laid: { curve: Point[] }[]): Point[] {
  type Bit = { a: Point; b: Point; run: number; i: number };
  const cells = new Map<number, Bit[]>(), out: Point[] = [], key = (x: number, y: number) => y * 4096 + x;
  laid.forEach(({ curve }, run) => curve.forEach((b, i) => { if (!i) return; const k = key(Math.floor(b.x), Math.floor(b.y)), bit = { a: curve[i - 1]!, b, run, i }, at = cells.get(k); if (at) at.push(bit); else cells.set(k, [bit]); }));
  for (const bits of cells.values()) for (const s of bits) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) for (const t of cells.get(key(Math.floor(s.b.x) + x, Math.floor(s.b.y) + y)) ?? []) {
    if (t.run < s.run || (t.run === s.run && t.i <= s.i + 5)) continue;
    const ux = s.b.x - s.a.x, uy = s.b.y - s.a.y, vx = t.b.x - t.a.x, vy = t.b.y - t.a.y, turn = ux * vy - uy * vx;
    if (Math.abs(turn) <= SHALLOW * Math.hypot(ux, uy) * Math.hypot(vx, vy)) continue;
    const wx = t.a.x - s.a.x, wy = t.a.y - s.a.y, on = (wx * vy - wy * vx) / turn, off = (wx * uy - wy * ux) / turn;
    if (on < 0 || on > 1 || off < 0 || off > 1) continue;
    const p = { x: s.a.x + ux * on, y: s.a.y + uy * on };
    if (!out.some(q => Math.hypot(q.x - p.x, q.y - p.y) < ONE_PLACE)) out.push(p);
  }
  return out;
}
