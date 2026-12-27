// Which rails each train runs on, and the switches where one track becomes two (docs/trains.md). The
// trains ride these lines and the ground is painted from them, so a train is never beside its rails.
// Plain data in and out, in tiles.
import type { Point } from '../town.ts';
import type { Run } from './laidTrack.ts';
import { CELL } from './planGrid.ts';
import type { CityView } from './view.ts';

export const APART = 0.56; //     from the middle to each of two tracks
const SWITCH = 12; //             how long one track takes to come over to one of two
const FROM = 9; //                how far before a switch to look which side a line comes from
const FINE = 0.3; //              between the points of a switch
const SAME = 0.12; //             nearer than this and going the same way: the same rails

export type Course = { line: number; closed: boolean; points: Point[]; side: number[] }; // points: where its rails are; side: how far that is to the right of the middle of the track

const mod = (a: number, n: number) => ((a % n) + n) % n;
const eased = (t: number) => { const v = Math.min(1, Math.max(0, t)); return v * v * (3 - 2 * v); };
const key = (p: Point) => Math.floor(p.y) * 65536 + Math.floor(p.x);

// Every way trains run: on the right one of two tracks, once for each direction; on a single track one way round.
export function coursesOf(view: Pick<CityView, 'lines' | 'routes'>): Course[] {
  const cells = new Map<number, { p: Point; tracks: number }[]>(), out: Course[] = [];
  for (const l of view.lines) for (const p of l.curve) { const k = key(p), at = cells.get(k); if (at) at.push({ p, tracks: l.tracks }); else cells.set(k, [{ p, tracks: l.tracks }]); }
  const tracksAt = (p: Point) => {
    let best = 9, tracks = 1;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) for (const c of cells.get(key({ x: p.x + x, y: p.y + y })) ?? []) { const d = Math.hypot(c.p.x - p.x, c.p.y - p.y); if (d < best - 0.02 || (d < best + 0.02 && c.tracks > tracks)) { best = Math.min(d, best); tracks = c.tracks; } }
    return tracks;
  };
  view.routes?.forEach(({ way, stops }, line) => {
    if (!way || !stops) return;
    const { closed } = way, n = way.points.length, two = way.points.map(p => tracksAt(p) === 2), middle = way.points.map(p => ({ x: p.x * CELL, y: p.y * CELL }));
    const i0 = (i: number) => closed ? mod(i, n) : Math.min(n - 1, Math.max(0, i)), step = way.points.length > 1 ? Math.hypot(middle[1]!.x - middle[0]!.x, middle[1]!.y - middle[0]!.y) : 1;
    // All of a switch lies on the single track: the two run on whole to where they end.
    const reach = Math.ceil(SWITCH / step), side = two.map((t, i) => { if (t) return APART; for (let d = 1; d < reach; d++) if (two[i0(i - d)] || two[i0(i + d)]) return APART * (1 - eased(d * step / SWITCH)); return 0; });
    const across = (i: number) => { const a = middle[i0(i - 1)]!, b = middle[i0(i + 1)]!, d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: -(b.y - a.y) / d, y: (b.x - a.x) / d }; };
    const both = closed && way.tracks === 2 && two.filter(Boolean).length > n / 2;
    // Where only one way round is used, it's the one that joins the nearer of two tracks more often, and so crosses the other less.
    let right = 0;
    if (closed && !both) two.forEach((t, i) => { for (const by of [-1, 1]) if (t && !two[i0(i + by)]) { const p = middle[i]!, q = middle[i0(i + by * Math.ceil((SWITCH + FROM) / step))]!, s = across(i); right += Math.sign(Math.round(((q.x - p.x) * s.x + (q.y - p.y) * s.y) * 2)); } });
    for (const back of both ? [false, true] : [right < 0]) {
      const points = middle.map((p, i) => { const s = across(i), off = back ? -side[i]! : side[i]!; return { x: p.x + s.x * off, y: p.y + s.y * off }; });
      out.push({ line, closed, points: back ? points.reverse() : points, side: back ? [...side].reverse() : side });
    }
  });
  return out;
}

// The track as it is painted: single track stops where a switch takes over, and each switch is a track of its own.
export function railsOf(track: Run[], courses: Course[]): Run[] {
  type At = Point & { dx: number; dy: number; off: number; used?: boolean };
  const add = (all: Map<number, At[]>, p: At) => { const k = key(p), at = all.get(k); if (at) at.push(p); else all.set(k, [p]); };
  const near = (all: Map<number, At[]>, p: Point, dx: number, dy: number, most: number): At[] => { const out: At[] = []; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) for (const q of all.get(key({ x: p.x + x, y: p.y + y })) ?? []) if (Math.hypot(q.x - p.x, q.y - p.y) < most && Math.abs(q.dx * dx + q.dy * dy) > 0.9) out.push(q); return out; };
  const heading = (l: Point[], i: number) => { const a = l[Math.max(0, i - 1)]!, b = l[Math.min(l.length - 1, i + 1)]!, d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { dx: (b.x - a.x) / d, dy: (b.y - a.y) / d }; };
  // The middle of the track under every course, close enough together that none is missed.
  const under = new Map<number, At[]>(), laid = new Map<number, At[]>(), switches: Run[] = [];
  for (const { points, side, closed, line } of courses) {
    const n = points.length, at = (i: number) => closed ? mod(i, n) : Math.min(n - 1, Math.max(0, i));
    const go = points.map((_, i) => { const a = points[at(i - 1)]!, b = points[at(i + 1)]!, d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { dx: (b.x - a.x) / d, dy: (b.y - a.y) / d }; });
    const turning = (i: number) => side[i]! > 0 && side[i]! < APART;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = at(i + 1), p = points[i]!, q = points[j]!, m = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / FINE));
      for (let k = 0; k < m; k++) { const t = k / m, off = side[i]! + (side[j]! - side[i]!) * t, { dx, dy } = go[i]!; add(under, { x: p.x + (q.x - p.x) * t + dy * off, y: p.y + (q.y - p.y) * t - dx * off, dx, dy, off }); }
    }
    // From one end of a switch to the other; what an earlier line's switch covers isn't laid twice.
    for (let i = 0; i < n; i++) {
      if (!turning(i) || ((closed || i) && turning(at(i - 1)))) continue;
      const line0: Point[] = [];
      for (let k = i - 1; ; k++) {
        const a = points[at(k)]!, b = points[at(k + 1)]!, u = points[at(k - 1)]!, v = points[at(k + 2)]!, m = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / FINE));
        const on = (x: 'x' | 'y', t: number) => 0.5 * (2 * a[x] + (b[x] - u[x]) * t + (2 * u[x] - 5 * a[x] + 4 * b[x] - v[x]) * t * t + (3 * a[x] - u[x] - 3 * b[x] + v[x]) * t * t * t);
        for (let s = 0; s < m; s++) line0.push({ x: on('x', s / m), y: on('y', s / m) });
        if (!turning(at(k + 1)) || k > i + n) { line0.push(b); break; }
      }
      let part: Point[] = [];
      const done = () => { if (part.length > 2) switches.push({ points: part, double: false, junction: true, line }); part = []; }, fresh: At[] = [];
      line0.forEach((p, k) => { const { dx, dy } = heading(line0, k); if (near(laid, p, dx, dy, SAME).length) { if (part.length) part.push(p); done(); } else { part.push(p); fresh.push({ ...p, dx, dy, off: 0 }); } });
      done();
      for (const p of fresh) add(laid, p);
    }
  }
  const out: Run[] = [];
  for (const r of track) {
    if (r.double) { out.push(r); continue; }
    // Single track under switches only: no train is ever in the middle there.
    const gone = r.points.map((p, i) => { const { dx, dy } = heading(r.points, i), on = near(under, p, dx, dy, 0.35); return on.length > 0 && on.every(q => q.off > 0.004); });
    for (let i = 0; i < gone.length;) {
      let j = i;
      while (j + 1 < gone.length && gone[j + 1] === gone[i]) j++;
      if (!gone[i]) { const points = r.points.slice(Math.max(0, i - 1), j + 2); if (points.length > 1) out.push(points.length === r.points.length ? r : { ...r, points }); }
      i = j + 1;
    }
  }
  return [...out, ...switches];
}
