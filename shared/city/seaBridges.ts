// The railway's bridges over the sea: where they are, and what kind each one is. A young city's are
// timber; they grow with the city's work (docs/growing-up.md), and vary by length and from city to
// city. The track itself never moves. Drawn by client/city/seaBridge.ts.
import { noise } from '../noise.ts';
import type { Terrain } from '../terrain.ts';
import type { Point } from '../town.ts';
import type { Run } from './laidTrack.ts';

export type BridgeKind = 'timber' | 'truss' | 'arch' | 'viaduct' | 'cables';
export type SeaBridge = {
  line: Point[]; //   its middle, one point every STEP tiles, a little way onto the land at both ends
  long: number; //    over the water, in tiles
  tracks: { off: number; double: boolean }[]; // each line over it: how far beside the middle
  half: number; //    from its middle to the edge of the outer line's bed, in tiles
  kind: BridgeKind;
  form: 0 | 1; //     two designs of each kind
  paint: number; //   the city's colour for steel, 0 to 3
};

export const STEP = 0.5; // tiles between points of a bridge's line
const SHORTEST = 8; //      tiles of sea: less is a corner of a bay, crossed on a plain bank
const ISLET = 5; //         tiles: a bridge carries on over a smaller bit of land
const ONTO = 1.5; //        tiles a bridge runs onto the land
const TWIN = 3.4; //        tiles: lines this close share one bridge
const JOINS = 14; //        tiles from the shore where another line may still come in
const LONG = 40; //         tiles: worth hanging from cables
export const bedOf = (double: boolean) => double ? 1.03 : 0.5;

export function seaBridgesOf(runs: Run[], terrain: Terrain, level: number, seed: number): SeaBridge[] {
  type Span = { line: Point[]; long: number; double: boolean; run: Run };
  const wet = (p: Point) => terrain.isWater(Math.floor(p.x), Math.floor(p.y)), sea = (p: Point) => terrain.isSea(Math.floor(p.x), Math.floor(p.y)), spans: Span[] = [];
  for (const run of runs) {
    const { points, double } = run;
    const at = [0];
    for (let i = 1; i < points.length; i++) at.push(at[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y));
    const parts: { from: number; to: number; sea: number }[] = [];
    points.forEach((p, i) => {
      if (!wet(p)) return;
      const last = parts.at(-1), more = Number(sea(p));
      if (last && at[i]! - at[last.to]! < ISLET && (more || last.sea)) { last.to = i; last.sea += more; } else parts.push({ from: i, to: i, sea: more });
    });
    for (const { from, to, sea } of parts) {
      const long = at[to]! - at[from]!;
      if (long < SHORTEST || sea < (to - from) / 2) continue;
      const a = Math.max(0, at[from]! - ONTO), b = Math.min(at.at(-1)!, at[to]! + ONTO), n = Math.max(2, Math.round((b - a) / STEP)), line: Point[] = [];
      for (let k = 0, i = 0; k <= n; k++) {
        const s = a + (b - a) * k / n;
        while (i < points.length - 2 && at[i + 1]! < s) i++;
        const t = Math.min(1, Math.max(0, (s - at[i]!) / (at[i + 1]! - at[i]! || 1))), p = points[i]!, q = points[i + 1]!;
        line.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      }
      spans.push({ line, long, double, run });
    }
  }
  // Where another line comes in just off the shore, the bridge starts once they are one: until there
  // it's a stone bank, or the other would seem to dive under it.
  const clear = (line: Point[], half: number, own: Run[]): Point[] => {
    const met = line.map(() => false), reach = JOINS / STEP;
    for (const r of runs) if (!own.includes(r)) for (const p of r.points) {
      const near = half + bedOf(r.double) + 0.2;
      for (const i of [...line.keys()].filter(i => i < reach || i >= line.length - reach)) if (Math.hypot(line[i]!.x - p.x, line[i]!.y - p.y) < near) met[i] = true;
    }
    const a = met.slice(0, reach).lastIndexOf(true) + 1, b = met.indexOf(true, line.length - reach);
    const rest = line.slice(a, b < 0 ? line.length : b);
    return (rest.length - 1) * STEP >= SHORTEST ? rest : line;
  };
  // Two lines side by side all the way over share a bridge: its middle is between them.
  const out: SeaBridge[] = [], used = new Set<Span>();
  for (const s of spans.sort((a, b) => b.long - a.long || a.line[0]!.x - b.line[0]!.x || a.line[0]!.y - b.line[0]!.y)) {
    if (used.has(s)) continue;
    used.add(s);
    const twin = spans.find(o => !used.has(o) && besideAll(s.line, o.line)), whole = { long: s.long, form: 0 as const, paint: 0, kind: 'timber' as const };
    if (!twin) { out.push({ ...whole, line: clear(s.line, bedOf(s.double), [s.run]), tracks: [{ off: 0, double: s.double }], half: bedOf(s.double) }); continue; }
    used.add(twin);
    const apart = offOf(s.line, twin.line, s.line.length >> 1), line = s.line.map((p, i) => { const d = sideways(s.line, i); return { x: p.x + d.x * apart / 2, y: p.y + d.y * apart / 2 }; });
    const half = Math.abs(apart) / 2 + Math.max(bedOf(s.double), bedOf(twin.double));
    out.push({ ...whole, line: clear(line, half, [s.run, twin.run]), tracks: [{ off: -apart / 2, double: s.double }, { off: apart / 2, double: twin.double }], half });
  }
  const luck = (n: number) => noise(seed % 9973, Math.floor(seed / 9973), 520 + n), paint = Math.floor(luck(0) * 4), turn = Math.floor(luck(1) * 2);
  return out.map((b, i) => ({ ...b, paint, form: ((i + turn) % 2) as 0 | 1, kind: kindOf(b.long, i, level) }));
}

// place: 0 for the city's longest crossing. Each age brings a new kind; from the third on, which
// bridges get it depends on their length, so a grown city has several kinds side by side.
export function kindOf(long: number, place: number, level: number): BridgeKind {
  if (level <= 0) return 'timber';
  if (level === 1) return 'truss';
  if (level === 2) return long < 35 ? 'truss' : 'arch';
  if (level >= 4 && long >= LONG && place < 2) return 'cables';
  return place % 3 === 2 && long >= 35 ? 'arch' : 'viaduct';
}

const middleOf = (b: SeaBridge) => b.line[b.line.length >> 1]!;
export const seaBridgeKey = (b: SeaBridge) => `sea:${Math.round(middleOf(b).x)},${Math.round(middleOf(b).y)}`;
// The same crossing in an older city: a second line may have joined it since.
export function sameCrossing(a: SeaBridge, b: SeaBridge): boolean {
  const p = middleOf(a), q = middleOf(b);
  return Math.hypot(p.x - q.x, p.y - q.y) < 8 && Math.abs(a.long - b.long) < 14;
}

// The way across a line at a point, one tile long.
export function sideways(line: Point[], i: number): Point {
  const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, n = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: -(b.y - a.y) / n, y: (b.x - a.x) / n };
}

// How far the other line runs beside this one at a point, or NaN if it isn't there.
function offOf(line: Point[], other: Point[], i: number): number {
  const p = line[i]!, d = sideways(line, i);
  let best = Infinity, off = NaN;
  for (const q of other) { const x = q.x - p.x, y = q.y - p.y, along = Math.abs(x * d.y - y * d.x); if (along < best) { best = along; off = x * d.x + y * d.y; } }
  return best < STEP ? off : NaN;
}
function besideAll(line: Point[], other: Point[]): boolean {
  const offs = [0.15, 0.35, 0.5, 0.65, 0.85].map(t => offOf(line, other, Math.round(t * (line.length - 1))));
  return offs.every(o => Math.abs(o) < TWIN && Math.abs(o - offs[2]!) < 0.3);
}
