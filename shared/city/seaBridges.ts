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
  open?: [boolean, boolean]; // does it start, or end, on another bridge and not on the land?
  mates?: { line: Point[]; half: number; arm?: true }[]; // the bridges its deck is one with: no edge between them. arm: one that goes on alone from where tracks part
  body?: [number, number]; // arches, cages and towers stand only from here to here, in tiles along it: on their own, and straight. Shorter than BODY: none
};

export const STEP = 0.5; // tiles between points of a bridge's line
const SHORTEST = 8; //      tiles of sea: less is a corner of a bay, crossed on a plain bank
const ISLET = 5; //         tiles: a bridge carries on over a smaller bit of land
const ONTO = 1.5; //        tiles a bridge runs onto the land
const TWIN = 3.4; //        tiles: lines this close share one bridge
const PART = 4; //          tiles: where two lines on one bridge part further than this from the shore, each goes on alone
const EVEN = 0.04; //       tiles: two lines this evenly apart are side by side
const LAP = 3; //           points a line that goes on alone still lies on the shared bridge, so no gap shows between them
const NEAR = 1.4; //        tiles between two decks that still look like one bridge
export const BODY = 12; //         tiles an arch, a cage or a tower's cables need for themselves
const LONG = 40; //         tiles: worth hanging from cables
export const bedOf = (double: boolean) => double ? 1.03 : 0.5;

export function seaBridgesOf(runs: Run[], terrain: Terrain, level: number, seed: number): SeaBridge[] {
  type Span = { line: Point[]; long: number; double: boolean; open: [boolean, boolean] };
  const wet = (p: Point) => terrain.isWater(Math.floor(p.x), Math.floor(p.y)), sea = (p: Point) => terrain.isSea(Math.floor(p.x), Math.floor(p.y)), spans: Span[] = [];
  for (const { points, double } of chained(runs, wet)) {
    const at = [0];
    for (let i = 1; i < points.length; i++) at.push(at[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y));
    const parts: { from: number; to: number; sea: number }[] = [];
    points.forEach((p, i) => {
      if (!wet(p)) return;
      const last = parts.at(-1), more = Number(sea(p));
      if (last && at[i]! - at[last.to]! < ISLET && (more || last.sea)) { last.to = i; last.sea += more; } else parts.push({ from: i, to: i, sea: more });
    });
    for (const { from, to, sea } of parts) {
      // Where the line itself begins or ends at sea, on another's track, so does its bridge.
      const long = at[to]! - at[from]!, open: [boolean, boolean] = [!from, to === points.length - 1];
      if (long < (open[0] || open[1] ? 2 : SHORTEST) || sea < (to - from) / 2) continue;
      const a = Math.max(0, at[from]! - ONTO), b = Math.min(at.at(-1)!, at[to]! + ONTO), n = Math.max(2, Math.round((b - a) / STEP)), line: Point[] = [];
      for (let k = 0, i = 0; k <= n; k++) {
        const s = a + (b - a) * k / n;
        while (i < points.length - 2 && at[i + 1]! < s) i++;
        const t = Math.min(1, Math.max(0, (s - at[i]!) / (at[i + 1]! - at[i]! || 1))), p = points[i]!, q = points[i + 1]!;
        line.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      }
      spans.push({ line, long, double, open });
    }
  }
  // Two lines side by side share a bridge as far as they run together: its middle is between them. Where they part, each goes on alone.
  type Plain = Pick<SeaBridge, 'line' | 'long' | 'tracks' | 'half'> & { open: [boolean, boolean] };
  const out: Plain[] = [], used = new Set<Span>();
  const alone = ({ line, long, double, open }: Pick<Span, 'line' | 'long' | 'double' | 'open'>) => out.push({ line, long, tracks: [{ off: 0, double }], half: bedOf(double), open });
  for (const s of spans.sort((a, b) => b.long - a.long || a.line[0]!.x - b.line[0]!.x || a.line[0]!.y - b.line[0]!.y)) {
    if (used.has(s)) continue;
    used.add(s);
    const other = spans.filter(o => !used.has(o)).map(o => ({ o, run: together(s.line, o.line) })).find(({ o, run }) => run && (run.to - run.from) * STEP > Math.min(s.long, o.long) * 0.55);
    if (!other) { alone(s); continue; }
    const { o: twin, run } = other, most = s.line.length - 1, { apart } = run!;
    used.add(twin);
    const from = run!.from * STEP < PART ? 0 : run!.from, to = (most - run!.to) * STEP < PART ? most : run!.to;
    const line = s.line.map((p, i) => { const d = sideways(s.line, i); return { x: p.x + d.x * apart / 2, y: p.y + d.y * apart / 2 }; }).slice(from, to + 1);
    out.push({ line, long: s.long * (to - from) / most, tracks: [{ off: -apart / 2, double: s.double }, { off: apart / 2, double: twin.double }], half: Math.abs(apart) / 2 + Math.max(bedOf(s.double), bedOf(twin.double)), open: [from ? true : s.open[0], to < most ? true : s.open[1]] });
    // What is left of each: from a little way inside the shared bridge to its own shore. The other line may run the other way.
    const a = nearest(twin.line, s.line[from]!), z = nearest(twin.line, s.line[to]!), parts: [boolean, boolean] = [from > 0, to < most];
    for (const [span, cut, parted] of [[s, [from, to], parts], [twin, [Math.min(a, z), Math.max(a, z)], a > z ? [parts[1], parts[0]] : parts]] as const) for (const end of [0, 1] as const) {
      if (!parted[end]) continue;
      const part = end ? span.line.slice(Math.max(0, cut[1]! - LAP)) : span.line.slice(0, cut[0]! + LAP + 1);
      if (part.length > LAP + 3) alone({ line: part, long: (part.length - 1 - LAP) * STEP - ONTO, double: span.double, open: end ? [true, span.open[1]] : [span.open[0], true] });
    }
  }
  // Decks that meet are one deck, and the bridges one bridge: of one kind, form and colour.
  const luck = (n: number) => noise(seed % 9973, Math.floor(seed / 9973), 520 + n), paint = Math.floor(luck(0) * 4), turn = Math.floor(luck(1) * 2);
  const meet = (a: Plain, b: Plain) => a.line.some(p => b.line.some(q => Math.hypot(p.x - q.x, p.y - q.y) < a.half + b.half + NEAR)), first = out.map((_, i) => i);
  const mates = out.map((a, i) => out.filter((b, j) => i !== j && meet(a, b)));
  const armed = (b: Plain) => b.tracks.length < 2 && b.open.some(Boolean);
  // From shore to shore, with what goes on alone.
  const crossing = (i: number) => out[i]!.long + (out[i]!.tracks.length > 1 ? Math.max(0, ...mates[i]!.filter(armed).map(m => m.long)) : 0);
  for (let k = 0; k < out.length; k++) out.forEach((_, i) => { for (const m of mates[i]!) first[i] = Math.min(first[i]!, first[out.indexOf(m)]!); });
  return out.map((b, i) => {
    const group = out.flatMap((o, j) => first[j] === first[i] ? [kindOf(crossing(j), j, level)] : []);
    const kind = KINDS.find(k => group.includes(k))!, form = ((first[i]! + turn) % 2) as 0 | 1;
    const { open, ...rest } = b, joined = open.some(Boolean) || !!mates[i]!.length, body = joined || b.tracks.length > 1 ? bodyOf(b, mates[i]!, kind === 'cables') : undefined;
    return { ...rest, paint, form, kind, ...(joined ? { open, mates: mates[i]!.map(m => ({ line: m.line, half: m.half, ...(armed(m) ? { arm: true as const } : {}) })) } : {}), ...(body ? { body: kind === 'cables' && armed(b) ? [0, 0] : body } : {}) };
  });
}

// The longest stretch that is clear of every other bridge, and for cables a straight one.
function bodyOf({ line, half }: Pick<SeaBridge, 'line' | 'half'>, mates: Pick<SeaBridge, 'line' | 'half'>[], straight: boolean): [number, number] {
  const clear = line.map(p => mates.every(m => m.line.every(q => Math.hypot(p.x - q.x, p.y - q.y) > half + m.half + 0.8)));
  const way = (i: number) => { const d = sideways(line, i); return Math.atan2(d.y, d.x); }, bend = (i: number, j: number) => Math.abs(Math.atan2(Math.sin(way(i) - way(j)), Math.cos(way(i) - way(j))));
  let best: [number, number] = [0, 0];
  for (let i = 0, from = 0; i < line.length; i++) {
    if (!clear[i]) { from = i + 1; continue; }
    if (straight) while (bend(from, i) > 0.12) from++;
    if (i - from > best[1] - best[0]) best = [from, i];
  }
  return [best[0] * STEP, best[1] * STEP];
}

const KINDS: BridgeKind[] = ['cables', 'arch', 'truss', 'viaduct', 'timber'];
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
// A line whose track is in pieces that meet out at sea, as where it comes onto another's: one piece again.
function chained(runs: Run[], wet: (p: Point) => boolean): Pick<Run, 'points' | 'double'>[] {
  const out: Pick<Run, 'points' | 'double'>[] = [...runs], touch = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 0.5;
  for (let i = 0; i < out.length; i++) for (let j = 0; j < out.length; j++) {
    const a = out[i]!, b = out[j]!, end = a.points.at(-1)!;
    if (i === j || a.double !== b.double || !wet(end) || !touch(end, b.points[0]!)) continue;
    // Only where it runs on: two that end here, or a bend back, are not one line.
    const p = a.points[Math.max(0, a.points.length - 4)]!, q = b.points[Math.min(3, b.points.length - 1)]!, u = { x: end.x - p.x, y: end.y - p.y }, v = { x: q.x - end.x, y: q.y - end.y };
    if (u.x * v.x + u.y * v.y < 0.9 * Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)) continue;
    out[i] = { points: [...a.points, ...b.points.slice(1).filter(p => !touch(p, end))], double: a.double };
    out.splice(j, 1); if (j < i) i--; j = -1;
  }
  return out;
}
const nearest = (line: Point[], p: Point): number => line.reduce((best, q, i) => Math.hypot(q.x - p.x, q.y - p.y) < Math.hypot(line[best]!.x - p.x, line[best]!.y - p.y) ? i : best, 0);
// The longest stretch over which the other line stays beside this one, and how far beside.
function together(line: Point[], other: Point[]): { from: number; to: number; apart: number } | undefined {
  const offs = line.map((_, i) => offOf(line, other, i)), near = offs.filter(o => Math.abs(o) < TWIN).sort((a, b) => a - b), apart = near[near.length >> 1];
  if (apart === undefined || Math.abs(apart) < 0.6) return undefined; // on the same track: they join, they don't run side by side
  let best = [0, -1], from = -1;
  for (let i = 0; i <= line.length; i++) {
    const beside = i < line.length && Math.abs(offs[i]! - apart) < 0.3;
    if (beside && from < 0) from = i;
    if (!beside && from >= 0) { if (i - 1 - from > best[1]! - best[0]!) best = [from, i - 1]; from = -1; }
  }
  // Up to where one begins to turn away, not where it has turned: the rails run on without a jump.
  while (best[0]! < best[1]! && Math.abs(offs[best[0]!]! - apart) > EVEN) best[0]!++;
  while (best[1]! > best[0]! && Math.abs(offs[best[1]!]! - apart) > EVEN) best[1]!--;
  return best[1]! > best[0]! ? { from: best[0]!, to: best[1]!, apart } : undefined;
}
