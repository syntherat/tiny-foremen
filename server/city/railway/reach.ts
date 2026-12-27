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

type Leg = { piece: number; from: number; to: number; way: number }; // a stretch of a piece, by its points

const SERVES = 0.55; // cells from a station's land to the middle of a track that serves it
const TAIL = 6; //      points (a tenth of a cell each) the track runs on past its last platform
const HALF = 0.5; //  cells between the points of a way
const JOIN = 6; //      points: ends this near a piece's own end reach it, so no gap shows at a junction
const ASIDE = 80; //    points
const HOP = 30; //      points
const BENT = 35, ALONG = 12; // points: how much of a piece's end is that bend, and how far it runs along the other
const SEAM = 1.3; //    cells: a gap in the rails up to this long, straight ahead, is closed
const GAP = 0.2, ON = 0.005; // cells: nearer than this, a piece ends on the next; and is exactly on it
const CROWDED = 0.8, MEETS = 0.02, STUB = 14; // cells, cells and points: a line that stops this near another track, having left it no further back than this, stops where it left it
const STAY = 0.03; //   cells: keep to the same piece while no other is nearer than this

const beside = ({ x, y, w, h }: Rect, p: Point) => Math.max(x - p.x, p.x - x - w, y - p.y, p.y - y - h) < SERVES;

// The laid track with its ends made good. Where a piece comes onto another, its last bit is one gentle bend that ends exactly on
// the other's rails and runs along them for a little, so no rail stops short. And railways laid before the 5th rules (relay.ts)
// have a gap of a cell where a loop comes round to its own start: closed here, so no train crosses it on nothing.
export function joinedUp<T extends { curve: Point[] }>(pieces: T[]): T[] {
  const far = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y), cells = new Map<number, { j: number; i: number }[]>(), key = (x: number, y: number) => y * 4096 + x;
  pieces.forEach((p, j) => p.curve.forEach((q, i) => { const k = key(Math.floor(q.x), Math.floor(q.y)), at = cells.get(k); if (at) at.push({ j, i }); else cells.set(k, [{ j, i }]); }));
  const way = (c: Point[], i: number, by: number) => { const a = c[Math.max(0, i - 3)]!, b = c[Math.min(c.length - 1, i + 3)]!, d = far(a, b) || 1; return { x: (b.x - a.x) / d * by, y: (b.y - a.y) / d * by }; };
  return pieces.map((piece, k) => {
    if (piece.curve.length < 5) return piece;
    let curve = piece.curve;
    for (const end of [0, 1]) {
      const own = end ? curve : [...curve].reverse(), at = own.at(-1)!, go = way(own, own.length - 1, 1);
      let onto: { j: number; i: number; d: number } | undefined, ahead: Point | undefined, gap = SEAM;
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) for (const { j, i } of cells.get(key(Math.floor(at.x) + x, Math.floor(at.y) + y)) ?? []) {
        const c = pieces[j]!.curve, q = c[i]!, d = far(at, q);
        if (j === k && (end ? c.length - 1 - i : i) < c.length / 2) continue; // itself: only its other end
        const w = way(c, i, 1);
        if (d < GAP && Math.abs(w.x * go.x + w.y * go.y) > 0.9 && d < (onto?.d ?? GAP)) onto = { j, i, d };
        if (d >= GAP && d < gap && (end || j !== k) && (q.x - at.x) * go.x + (q.y - at.y) * go.y > d * 0.95) { gap = d; ahead = q; }
      }
      let next = own;
      if (onto && own.length < 2 * BENT) {
        // Too short to bend at both ends: it is drawn over a little, less and less towards its middle.
        const c = pieces[onto.j]!.curve, w = way(c, onto.i, 1), q = c[onto.i]!, along = (at.x - q.x) * w.x + (at.y - q.y) * w.y, by = { x: q.x + w.x * along - at.x, y: q.y + w.y * along - at.y }, half = own.length >> 1;
        next = own.map((p, n) => { const t = Math.max(0, 1 - (own.length - 1 - n) / half); return { x: p.x + by.x * t, y: p.y + by.y * t }; });
      } else if (onto) {
        const { j, i } = onto, c = pieces[j]!.curve, w = way(c, i, 1), by = w.x * go.x + w.y * go.y > 0 ? 1 : -1, there = by > 0 ? c.length - 1 - i : i;
        const ends = Math.min(i, c.length - 1 - i) < 3;
        if (ends && there < 3) continue; // two that end here: nothing to run along
        if (ends && onto.d < 0.01) continue; // it goes on as the other
        const to = i + by * Math.min(ALONG, there), from = own.length - 1 - Math.min(BENT, own.length >> 1), a = own[from]!, b = c[to]!, u = way(own, from, 1), v = way(c, to, by), long = far(a, b), n = Math.max(2, Math.round(long * 10));
        const on = (t: number, x: 'x' | 'y') => { const t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a[x] + (t3 - 2 * t2 + t) * u[x] * long + (3 * t2 - 2 * t3) * b[x] + (t3 - t2) * v[x] * long; };
        next = [...own.slice(0, from + 1), ...Array.from({ length: n }, (_, m) => ({ x: on((m + 1) / n, 'x'), y: on((m + 1) / n, 'y') }))];
      } else if (ahead) {
        const n = Math.max(1, Math.round(gap * 10)), to = ahead;
        next = [...own, ...Array.from({ length: n }, (_, m) => ({ x: at.x + (to.x - at.x) * (m + 1) / n, y: at.y + (to.y - at.y) * (m + 1) / n }))];
      } else continue;
      curve = end ? next : next.reverse();
    }
    return curve === piece.curve ? piece : { ...piece, curve };
  });
}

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
  // The nearest track that is there by now, but for the piece this is on.
  const nearest = (p: Point, but: number) => {
    let best = Infinity;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const { piece, i } of cells.get(Math.floor(p.x) + a + ',' + (Math.floor(p.y) + b)) ?? []) if (piece !== but && now[piece]!.tracks[i]) best = Math.min(best, Math.hypot(pieces[piece]!.curve[i]!.x - p.x, pieces[piece]!.curve[i]!.y - p.y));
    return best;
  };
  // Where a young line stops for now, at both ends: a buffer stop, exactly on its last bit of rail. If it stops only just past a
  // junction it goes back to that, so no stub is left lying beside the other track.
  const stopsOf = (legs: Leg[], n: number): Reach['ends'] => [0, 1].flatMap(last => {
    const leg = last ? legs.at(-1) : legs[0], by = leg ? last ? leg.way : -leg.way : 0;
    if (!leg || !by) return [];
    const { curve } = pieces[leg.piece]!, on = now[leg.piece]!, from = last ? leg.to : leg.from;
    let i = from;
    while (on.tracks[i + by] && Math.abs(i + by - from) <= JOIN) i += by; // its rails run on to the piece's own end
    if (nearest(curve[i]!, leg.piece) < CROWDED) {
      for (let k = 0; k <= STUB; k++) {
        const at = i - k * by;
        if (!curve[at] || (at - (last ? leg.from : leg.to)) * by <= 0 || on.line[at] !== n) break;
        if (nearest(curve[at]!, leg.piece) > MEETS) continue;
        for (let m = i; m !== at; m -= by) { on.tracks[m] = 0; on.line[m] = -1; }
        if (last) leg.to = at; else leg.from = at;
        return [];
      }
    }
    if (last) leg.to = i; else leg.from = i;
    const at = curve[i]!, back = curve[i - by] ?? at, long = Math.hypot(at.x - back.x, at.y - back.y) || 1, to = { x: (at.x - back.x) / long, y: (at.y - back.y) / long };
    return nearest({ x: at.x + to.x, y: at.y + to.y }, leg.piece) < 0.4 ? [] : [{ at, to }]; // not where another line's track goes on
  });
  const walked: { n: number; closed: boolean; young: boolean; legs: Leg[] }[] = [], ways: Reach['ways'] = plan.lines.map(() => undefined);
  plan.lines.forEach((l, n) => {
    const tracks = age.line[n]!;
    if (!tracks) return;
    const route = l.kind === 'loop' && age.stops[n]! < Infinity ? stretch(plan, n, age.stops[n]!) : undefined;
    if (!route) { pieces.forEach((p, k) => { if (p.line === n) mark(k, 0, p.curve.length - 1, n, tracks); }); }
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
    if (l.kind === 'loop') walked.push({ n, closed, young: !!route, legs });
  });
  const loose = walked.flatMap(({ n, young, legs }) => young ? stopsOf(legs, n) : []);
  for (const { n, closed, legs } of walked) ways[n] = wayOf(legs, pieces, closed, (piece, a, b) => mark(piece, a, b, n, age.line[n]!));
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
  return { open: closedUp(open, loose), later, ends: loose, ways };
}

// The last hair's breadth between two open rails: straight ahead it is laid, sideways the end is drawn over.
function closedUp(open: Piece[], stops: Reach['ends']): Piece[] {
  const cells = new Map<string, { k: number; i: number }[]>(), far = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
  open.forEach((p, k) => p.curve.forEach((q, i) => { const key = Math.floor(q.x) + ',' + Math.floor(q.y), at = cells.get(key); if (at) at.push({ k, i }); else cells.set(key, [{ k, i }]); }));
  return open.map((piece, k) => {
    let { curve } = piece;
    for (const end of [0, 1]) {
      const own = end ? curve : [...curve].reverse(), at = own.at(-1)!, back = own.at(-2) ?? at;
      if (stops.some(s => far(s.at, at) < ON)) continue;
      let best: Point | undefined, d = GAP;
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) for (const { k: j, i } of cells.get(Math.floor(at.x) + x + ',' + (Math.floor(at.y) + y)) ?? []) {
        if (j === k) continue;
        const c = open[j]!.curve, a = c[i]!, b = c[i + 1] ?? a, dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / (dx * dx + dy * dy || 1))), q = { x: a.x + dx * t, y: a.y + dy * t };
        if (far(at, q) < d) { d = far(at, q); best = q; }
      }
      if (!best || d < ON) continue;
      const by = { x: best.x - at.x, y: best.y - at.y }, ahead = (by.x * (at.x - back.x) + by.y * (at.y - back.y)) / (d * (far(at, back) || 1)) > 0.9, over = Math.min(BENT, own.length - 1);
      const next = ahead ? [...own, best] : own.map((p, n) => { const t = Math.max(0, 1 - (own.length - 1 - n) / over); return { x: p.x + by.x * t * t, y: p.y + by.y * t * t }; });
      curve = end ? next : next.reverse();
    }
    return curve === piece.curve ? piece : { ...piece, curve };
  });
}

// Along these stretches of the pieces, one after the other, as points half a cell apart.
function wayOf(legs: Leg[], pieces: { curve: Point[] }[], closed: boolean, mark: (piece: number, a: number, b: number) => void): Way | undefined {
  const fine: Point[] = [], steady: typeof legs = [];
  // Off along a track close by and back again: a train stays on the first.
  for (let k = 0; k < legs.length; k++) {
    const a = steady.at(-1), b = legs[k]!, c = legs[k + 1];
    if (a && c && a.piece === c.piece && a.way === c.way && Math.abs(b.to - b.from) < ASIDE && (c.to - a.to) * a.way >= 0 && Math.abs(c.from - a.to) < ASIDE) { a.to = c.to; k++; } else steady.push({ ...b });
  }
  const whole = steady.filter(l => (l.to - l.from) * l.way >= 0); // not what is passed over at a junction
  // Never through the grass: where one stretch doesn't end on the next, both run on along their own track to where those meet.
  whole.forEach((a, k) => {
    const b = whole[k + 1] ?? (closed ? whole[0]! : undefined), A = pieces[a.piece]!.curve, B = b && pieces[b.piece]!.curve;
    if (!b || !B || a === b || Math.hypot(A[a.to]!.x - B[b.from]!.x, A[a.to]!.y - B[b.from]!.y) < ON) return;
    if (a.piece === b.piece && a.way === b.way && (b.from - a.to) * a.way > 0) { mark(a.piece, a.to, b.from); a.to = b.from; return; }
    let best = Infinity, end = a.to, start = b.from;
    for (let i = Math.max(0, a.to - ASIDE); i <= Math.min(A.length - 1, a.to + ASIDE); i++) {
      if ((i - a.from) * a.way < 0) continue;
      for (let j = Math.max(0, b.from - ASIDE); j <= Math.min(B.length - 1, b.from + ASIDE); j++) {
        const off = Math.hypot(A[i]!.x - B[j]!.x, A[i]!.y - B[j]!.y) * 1000 + Math.abs(i - a.to) + Math.abs(j - b.from);
        if (off < best && (b.to - j) * b.way >= 0) { best = off; end = i; start = j; }
      }
    }
    mark(a.piece, a.to, end); mark(b.piece, start, b.from);
    a.to = end; b.from = start;
  });
  for (const { piece, from, to, way } of whole) {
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
