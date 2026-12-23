// How far each line of a laid railway runs by now (shared/city/railAge.ts says for how many of its
// stops). A young line goes from Central to a station part of the way round, and ends at a buffer
// stop there; later it reaches further along the same route, then closes its loop. Every open line
// is walked along its route, piece by piece, so only track a train would really use is there.
import type { CityPlan } from '../../../shared/city/cityPlan.ts';
import { loop } from '../../../shared/city/laidTrack.ts';
import type { RailAge } from '../../../shared/city/railAge.ts';
import type { Point, Rect } from '../../../shared/town.ts';

export type Piece = { curve: Point[]; tracks: 1 | 2; line?: number }; // line: the first open one on it, or for what's to come, the first that will be
export type Way = { points: Point[]; closed: boolean }; // a line's route on the finished track, HALF a cell between points; closed: all the way round
export type Reach = { open: Piece[]; later: Piece[]; ends: { at: Point; to: Point }[]; ways: (Way | undefined)[] }; // ends: buffer stops; to: which way the track would go on; ways: each line's, for its trains

const SERVES = 0.55; // cells from a station's land to the middle of a track that serves it
const TAIL = 6; //      points (a tenth of a cell each) the track runs on past its last platform
const HALF = 0.5; //  cells between the points of a way
const JOIN = 6; //      points: ends this near a piece's own end reach it, so no gap shows at a junction
const ASIDE = 80; //    points
const HOP = 30; //      points
const STAY = 0.03; //   cells: keep to the same piece while no other is nearer than this

const beside = ({ x, y, w, h }: Rect, p: Point) => Math.max(x - p.x, p.x - x - w, y - p.y, p.y - y - h) < SERVES;

export function reachOf(plan: CityPlan, age: RailAge): Reach {
  const pieces = plan.laid ?? [], now = pieces.map(p => ({ tracks: new Uint8Array(p.curve.length), line: new Int16Array(p.curve.length).fill(-1) }));
  const cells = new Map<string, { piece: number; i: number }[]>();
  pieces.forEach((p, piece) => p.curve.forEach((q, i) => { const k = Math.floor(q.x) + ',' + Math.floor(q.y), at = cells.get(k); if (at) at.push({ piece, i }); else cells.set(k, [{ piece, i }]); }));
  const mark = (piece: number, a: number, b: number, line: number, tracks: number) => {
    const { curve, tracks: most } = pieces[piece]!, on = now[piece]!;
    let from = Math.min(a, b), to = Math.max(a, b);
    if (from <= JOIN) from = 0;
    if (to >= curve.length - 1 - JOIN) to = curve.length - 1;
    for (let i = from; i <= to; i++) { on.tracks[i] = Math.max(on.tracks[i]!, Math.min(tracks, most)); if (on.line[i]! < 0) on.line[i] = line; }
  };
  // From one piece to the next: where one stops on the other, the bit between counts too.
  const joined = (a: number, i: number, b: number, j: number, line: number, tracks: number): [number, number] => {
    const A = pieces[a]!.curve, B = pieces[b]!.curve, near = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
    if (near(A[i]!, B[j]!) < 0.2) return [i, j];
    let best: [number, number, number] | undefined; // how much more track, and where they meet
    const meet = (from: Point[], end: number, to: Point[], flip: boolean) => to.forEach((q, k) => {
      if (near(from[end]!, q) >= 0.2) return;
      const [x, y] = flip ? [k, end] : [end, k], more = Math.abs(x - i) + Math.abs(y - j);
      if (more < (best?.[0] ?? 80)) best = [more, x, y];
    });
    for (const end of [0, A.length - 1]) meet(A, end, B, false);
    for (const end of [0, B.length - 1]) meet(B, end, A, true);
    if (!best) return [i, j];
    mark(a, i, best[1], line, tracks); mark(b, j, best[2], line, tracks);
    return [best[1], best[2]];
  };
  const ends: Point[][] = [], ways: Reach['ways'] = plan.lines.map(() => undefined);
  plan.lines.forEach((l, n) => {
    const tracks = age.line[n]!;
    if (!tracks) return;
    const route = l.kind === 'loop' && age.stops[n]! < Infinity ? stretch(plan, n, age.stops[n]!) : undefined;
    if (!route) { pieces.forEach((p, k) => { if (p.line === n) mark(k, 0, p.curve.length - 1, n, tracks); }); }
    else ends.push([route[0]!, route[1]!], [route.at(-1)!, route.at(-2)!]);
    // Along its route: which piece it is on, and from where to where.
    const parts: { piece: number; first: number; last: number }[] = [];
    let part: (typeof parts)[number] | undefined;
    for (const q of route ?? loop(l.curve)) {
      let best = { piece: -1, i: 0, d: 0.7 }, same = { i: 0, d: Infinity };
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const { piece, i } of cells.get(Math.floor(q.x) + a + ',' + (Math.floor(q.y) + b)) ?? []) {
        const p = pieces[piece]!.curve[i]!, d = Math.hypot(p.x - q.x, p.y - q.y);
        if (d < best.d) best = { piece, i, d };
        if (part && piece === part.piece && Math.abs(i - part.last) < HOP && d < same.d) same = { i, d };
      }
      if (best.piece < 0) continue;
      if (part && same.d <= best.d + STAY) { part.last = same.i; continue; }
      // Off to a track close by for a moment and back: it never left.
      const before = parts.at(-2);
      if (before && part && before.piece === best.piece && Math.abs(before.last - best.i) < HOP && Math.abs(part.last - part.first) < HOP) { parts.pop(); part = before; part.last = best.i; continue; }
      parts.push(part = { piece: best.piece, first: best.i, last: best.i });
    }
    const closed = !route && l.kind === 'loop', legs = parts.map(({ piece, first, last }) => ({ piece, from: first, to: last, way: Math.sign(last - first) }));
    parts.forEach((a, k) => {
      mark(a.piece, a.first, a.last, n, tracks);
      const b = parts[k + 1] ?? (closed && parts.length > 1 ? parts[0] : undefined);
      if (!b) return;
      const [out, into] = parts[k + 1] ? joined(a.piece, a.last, b.piece, b.first, n, tracks) : [a.last, b.first];
      legs[k]!.to = out; legs[(k + 1) % parts.length]!.from = into;
    });
    if (l.kind === 'loop') ways[n] = wayOf(legs, pieces, closed);
  });
  // The pieces, cut where the open part of them starts and ends.
  const open: Piece[] = [], later: Piece[] = [];
  pieces.forEach(({ curve, tracks, line }, k) => {
    const on = now[k]!;
    for (let i = 0; i < curve.length - 1;) {
      let j = i + 1;
      const here = (m: number) => Math.min(on.tracks[m]!, on.tracks[m + 1]!), t = here(i);
      while (j < curve.length - 1 && here(j) === t) j++;
      const whose = t ? Math.min(...[...on.line.subarray(i, j + 1)].filter(n => n >= 0)) : line;
      (t ? open : later).push({ curve: curve.slice(i, j + 1), tracks: t ? t as 1 | 2 : tracks, ...(whose === undefined ? {} : { line: whose }) });
      i = j;
    }
  });
  // A buffer stop wherever nothing goes on: not where another line's track does.
  const loose = ends.flatMap(([at, back]) => {
    const long = Math.hypot(at!.x - back!.x, at!.y - back!.y) || 1, to = { x: (at!.x - back!.x) / long, y: (at!.y - back!.y) / long }, past = { x: at!.x + to.x, y: at!.y + to.y };
    return open.some(p => p.curve.some(q => Math.hypot(q.x - past.x, q.y - past.y) < 0.4)) ? [] : [{ at: at!, to }];
  });
  return { open, later, ends: loose, ways };
}

// Along these stretches of the pieces, one after the other, as points half a cell apart.
function wayOf(legs: { piece: number; from: number; to: number; way: number }[], pieces: { curve: Point[] }[], closed: boolean): Way | undefined {
  const fine: Point[] = [], steady: typeof legs = [];
  // Off along a track close by and back again: a train stays on the first.
  for (let k = 0; k < legs.length; k++) {
    const a = steady.at(-1), b = legs[k]!, c = legs[k + 1];
    if (a && c && a.piece === c.piece && a.way === c.way && Math.abs(b.to - b.from) < ASIDE && (c.to - a.to) * a.way >= 0 && Math.abs(c.from - a.to) < ASIDE) { a.to = c.to; k++; } else steady.push({ ...b });
  }
  for (const { piece, from, to, way } of steady) {
    if ((to - from) * way < 0) continue; // passed over at the junction
    for (let i = from; ; i += way || 1) { const p = pieces[piece]!.curve[i]!, q = fine.at(-1); if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 0.02) fine.push(p); if (i === to || !way) break; }
  }
  if (fine.length < 20) return undefined;
  const ring = closed ? [...fine, fine[0]!] : fine, at = [0];
  for (let i = 1; i < ring.length; i++) at.push(at[i - 1]! + Math.hypot(ring[i]!.x - ring[i - 1]!.x, ring[i]!.y - ring[i - 1]!.y));
  const long = at.at(-1)!, n = Math.round(long / HALF), points: Point[] = [], short = (v: number) => Math.round(v * 1000) / 1000;
  for (let k = 0, i = 0; k < n + (closed ? 0 : 1); k++) {
    const s = long * k / n;
    while (i < ring.length - 2 && at[i + 1]! < s) i++;
    const a = ring[i]!, b = ring[i + 1]!, t = Math.min(1, (s - at[i]!) / (at[i + 1]! - at[i]! || 1));
    points.push({ x: short(a.x + (b.x - a.x) * t), y: short(a.y + (b.y - a.y) * t) });
  }
  return { points, closed };
}

// The part of a line's route that is there: from the far end of Central to just past its last stop
// so far, whichever way round gets there sooner. Undefined: all of it.
function stretch(plan: CityPlan, n: number, stops: number): Point[] | undefined {
  const { curve, stops: all } = plan.lines[n]!, ring = loop(curve).slice(0, -1), long = ring.length, central = plan.sites[all[0]!]!.rect;
  const start = ring.findIndex(p => beside(central, p));
  if (start < 0) return;
  // Central's own track, both ways from there.
  const at = (i: number) => ring[((i % long) + long) % long]!;
  let a = start, b = start;
  while (b - a < long && beside(central, at(a - 1))) a--;
  while (b - a < long && beside(central, at(b + 1))) b++;
  const wayTo = (step: 1 | -1) => {
    const from = step > 0 ? a : b, leave = step > 0 ? b : a, seen = new Set<number>();
    for (let i = leave; Math.abs(i - from) < long - 1; i += step) {
      const site = all.find(s => s !== all[0] && !seen.has(s) && beside(plan.sites[s]!.rect, at(i)));
      if (site === undefined) continue;
      seen.add(site);
      if (seen.size < stops) continue;
      const { rect } = plan.sites[site]!;
      while (beside(rect, at(i + step)) && Math.abs(i - from) < long - 1) i += step;
      const rail = (j: number) => { const p = at(j); return !plan.road[Math.floor(p.y) * plan.cols + Math.floor(p.x)]; };
      let tail = 0;
      while (tail < TAIL && rail(i + step * (tail + 3))) tail++; // never out onto a street
      return { from, to: i + step * tail, step };
    }
    return undefined;
  };
  // The way round never changes as it grows: it is chosen by the first stop.
  const wanted = stops; stops = 1;
  const [fore, back] = [wayTo(1), wayTo(-1)], length = (w: typeof fore) => w ? Math.abs(w.to - w.from) : Infinity;
  stops = wanted;
  const way = wayTo(length(back) < length(fore) ? -1 : 1);
  if (!way) return;
  const out: Point[] = [];
  for (let i = way.from - way.step * TAIL; i !== way.to + way.step; i += way.step) out.push(at(i));
  return out.length > 2 && out.length < long ? out : undefined;
}
