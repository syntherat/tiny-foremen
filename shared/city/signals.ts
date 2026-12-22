// The railway's signals: a post beside the track for each way trains run, on their right, facing
// them. Before a station, before a junction, and along any long stretch between. Plain data in and
// out, in tiles. No trains run yet, so each shows one light that stays: red where a train would wait
// for a platform or a junction, green on open track.
import type { Point, Rect } from '../town.ts';
import { CELL } from './planGrid.ts';
import type { Run } from './laidTrack.ts';

export type Signal = Point & { facing: Point; light: 'red' | 'green' }; // facing: towards the train, one tile long
export type Place = { id: string; turn: number };

const BED = [0.5, 1.03]; //     from the middle of the track to the edge of its gravel: one track, two
const ASIDE = 0.5, KEEP = 0.3; // from that edge to the post, and from any other track's
const BEFORE = { station: 4, junction: 5 }; // tiles
const BACK = 12; //             how much further back it may stand, where there is no room
const LONG = 48, EVERY = 34; // track without a signal for longer than this gets some, about so far apart
const APART = 9, NEAR = 2.5; // between two for the same way: along the track, and across several tracks

// `free`: may something stand on this tile?
export function signalsOf(track: Run[], stations: Rect[], free: (x: number, y: number) => boolean): Signal[] {
  const grid = new Map<number, { p: Point; run: number; i: number }[]>(), key = (x: number, y: number) => Math.floor(y / CELL) * 4096 + Math.floor(x / CELL);
  track.forEach((r, run) => r.points.forEach((p, i) => { const k = key(p.x, p.y), list = grid.get(k); if (list) list.push({ p, run, i }); else grid.set(k, [{ p, run, i }]); }));
  const near = function* (p: Point) { for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) yield* grid.get(key(p.x + a * CELL, p.y + b * CELL)) ?? []; };
  const half = (r: Run) => BED[r.double ? 1 : 0]!;
  const lines = track.map(({ points }) => { const at = [0]; for (let i = 1; i < points.length; i++) at.push(at[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y)); return at; });

  // What lies along each track: from where to where, in tiles from its start.
  type Mark = { from: number; to: number; kind: 'station' | 'junction' };
  const marks: Mark[][] = track.map(() => []);
  track.forEach((r, run) => [0, r.points.length - 1].forEach(end => {
    const p = r.points[end]!, met = new Map<number, { d: number; i: number }>();
    for (const q of near(p)) if (q.run !== run) { const d = Math.hypot(q.p.x - p.x, q.p.y - p.y); if (d < 0.4 && d < (met.get(q.run)?.d ?? Infinity)) met.set(q.run, { d, i: q.i }); }
    if (!met.size) return;
    marks[run]!.push({ from: lines[run]![end]!, to: lines[run]![end]!, kind: 'junction' });
    for (const [other, { i }] of met) marks[other]!.push({ from: lines[other]![i]!, to: lines[other]![i]!, kind: 'junction' });
  }));
  for (const s of stations) track.forEach((r, run) => {
    let from = -1, to = -1;
    r.points.forEach((p, i) => { if (Math.max(s.x - p.x, p.x - s.x - s.w, s.y - p.y, p.y - s.y - s.h) < 2) { if (from < 0) from = lines[run]![i]!; to = lines[run]![i]!; } });
    if (from >= 0) marks[run]!.push({ from, to, kind: 'station' });
  });

  const out: Signal[] = [], stood = new Map<string, number[]>(); // along each track and way: where one stands
  const put = (run: number, way: 1 | -1, wanted: number, light: Signal['light'], back = BACK): void => {
    const { points } = track[run]!, at = lines[run]!, long = at.at(-1)!, id = run + ':' + way, own = stood.get(id) ?? [];
    for (let b = 0, i = way > 0 ? 0 : points.length - 1; b <= back; b += 0.5) {
      const s = wanted - way * b;
      if (s < 1 || s > long - 1 || own.some(o => Math.abs(o - s) < APART)) return;
      i = at.findIndex(v => v >= s);
      const a = points[Math.max(0, i - 1)]!, c = points[Math.min(points.length - 1, i + 1)]!, d = Math.hypot(c.x - a.x, c.y - a.y) || 1, go = { x: (c.x - a.x) / d * way, y: (c.y - a.y) / d * way };
      const off = half(track[run]!) + ASIDE, p = { x: points[i]!.x - go.y * off, y: points[i]!.y + go.x * off };
      if (!free(Math.floor(p.x), Math.floor(p.y))) continue;
      if ([...near(p)].some(q => Math.hypot(q.p.x - p.x, q.p.y - p.y) < half(track[q.run]!) + KEEP)) continue;
      if (out.some(o => { const far = Math.hypot(o.x - p.x, o.y - p.y); return far < 1 || (far < NEAR && -o.facing.x * go.x - o.facing.y * go.y > 0.7); })) continue;
      out.push({ ...p, facing: { x: -go.x, y: -go.y }, light });
      stood.set(id, [...own, s]);
      return;
    }
  };
  for (const kind of ['station', 'junction'] as const) marks.forEach((list, run) => { for (const m of list) if (m.kind === kind) {
    put(run, 1, m.from - BEFORE[kind], 'red');
    put(run, -1, m.to + BEFORE[kind], 'red');
  } });
  track.forEach((_, run) => { for (const way of [1, -1] as const) {
    const stops = [0, ...(stood.get(run + ':' + way) ?? []), lines[run]!.at(-1)!].sort((a, b) => a - b);
    for (let k = 1; k < stops.length; k++) {
      const gap = stops[k]! - stops[k - 1]!, n = gap > LONG ? Math.round(gap / EVERY) : 1;
      for (let j = 1; j < n; j++) put(run, way, stops[k - 1]! + gap * j / n, 'green', 6);
    }
  } });
  return out;
}

// Its picture: they face eight ways, a quarter turn at a time in two sets.
export function signalPiece({ facing, light }: Pick<Signal, 'facing' | 'light'>): Place {
  const eighth = (Math.round(Math.atan2(facing.x, facing.y) / (Math.PI / 4)) + 8) % 8;
  return { id: `signal-${light}${eighth % 2 ? '-slant' : ''}`, turn: eighth >> 1 };
}
export const LAMP_UP = { red: 0.385, green: 0.475 }; // how high its lit lamp is, in road cells
export const SIGNALS = ['signal-red', 'signal-red-slant', 'signal-green', 'signal-green-slant'];
