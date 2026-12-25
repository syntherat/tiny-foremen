// Road bridges over the sea, from one island to the next (docs/sea.md). Each joins two streets that are already there:
// out of the side of one, squarely, a bend, straight over the water, a bend, and squarely into the side of the other.
// Nothing moves for one: it needs free land at both ends, and where there is none the ferry stays the only way over.
// A city earns them as it grows, and some cities like bridges more than others. Only the two ends are saved: how a
// bridge runs and looks is worked out from them here. Plain data in and out, lengths in tiles.
import { noise } from '../noise.ts';
import type { Terrain } from '../terrain.ts';
import type { Dir } from '../masterPlan.ts';
import type { Point } from '../town.ts';
import { laidTrack } from './laidTrack.ts';
import { PIER, type Landing } from './landings.ts';
import { CELL } from './planGrid.ts';
import type { Scenery } from './scenery.ts';
import { seaBridgesOf } from './seaBridges.ts';
import { longOf, METRES, wideOf } from './ships.ts';
import type { CityView } from './view.ts';

// cell: the street it leaves. out: to which side. on: tiles straight on from that street's edge to the corner of its bend.
export type BridgeEnd = { cell: number; out: Dir; on: number };
export type RoadBridgeSite = { ends: [BridgeEnd, BridgeEnd]; since?: number }; // since: when its crew began, in ms; none: it stood there from the start
export type RoadBridgeKind = 'beam' | 'girder' | 'arch' | 'truss' | 'stayed' | 'suspension' | 'opening';
export const ROAD_BRIDGE = 10 * 60; // seconds it takes to build, like any large project (bigWorks.ts)
export type RoadBridge = {
  key: string; since?: number;
  ends: [BridgeEnd, BridgeEnd];
  stubs: [number, number]; //  the cells it begins and ends on, next to the two streets
  line: Point[]; //            its middle from street to street, a point every PITCH
  long: number;
  wet: [number, number]; //    from the first water under it to the last, along it
  body: [number, number]; //   the straight part over water: its towers, arch or truss stand there, and before and after it is on columns
  cells: number[]; //          the land it runs over: nothing else goes there
  kind: RoadBridgeKind; paint: number;
  rise: number; climb: number; // how high the middle is, and over how long it gets there
};

const STEP: Record<Dir, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
export const LEAF = 6; //                   tiles: half of the stretch of an opening bridge that lifts
export const PITCH = 0.5, WIDE = 1.42; //   WIDE: from its middle to its edge
const AIR = 0.5; //                         tiles beside it that stay free on land
const TURN = 6.5; //                        tiles a bend begins before its corner
const ONS = [7, 10, 13, 17]; //             how far on the corner may be
const SHORTEST = 24, LONGEST = 190; //      tiles from street to street
const MIDST = 18; //                        tiles of straight bridge its towers or arch need at least
const LAND = 26; //                         tiles of it over land at either end, at most
const BENT = Math.cos(56 * Math.PI / 180); // no bend is sharper than this
const MOVES = 40; //                        what a pier that has to move counts against a place, in tiles
const OTHERS = 60, APART = 15; //           other places kept for a pair of islands: so much worse at most, and the ends so far apart, in tiles
const FROM_TRACKS = 5; //                   tiles to a railway bridge
const OPENS = 2 * LEAF + 14, LIFTS = 38 * CELL; // tiles of straight bridge an opening one needs, and how long one may be
const SHORT = 14 * CELL, MIDDLE = 24 * CELL; // how long a bridge of beams, and one of steel, may be

// How high its road is, this far along it: level at the streets, up over the first and last stretch.
const smooth = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
export const deckAt = ({ long, rise, climb }: Pick<RoadBridge, 'long' | 'rise' | 'climb'>, s: number): number => 0.05 * smooth(Math.min(s, long - s) / 3) + rise * smooth(s / climb) * smooth((long - s) / climb);
// Where along it its lamps stand, one at either side.
// How far along its lamps stand. None on the part that lifts, or by its towers.
export const roadBridgeLamps = ({ long, kind, body }: Pick<RoadBridge, 'long' | 'kind' | 'body'>): number[] =>
  Array.from({ length: Math.max(0, Math.ceil((long - 5) / 5)) }, (_, i) => 3 + i * 5).filter(s => kind !== 'opening' || Math.abs(s - (body[0] + body[1]) / 2) > LEAF + 3);

const luck = (seed: number, n: number) => noise(seed % 9973, Math.floor(seed / 9973), 640 + n);

// Is this a city of bridges, or one of ferries?
export const likesBridges = (seed: number): boolean => luck(seed, 0) < 0.5;
// How many a city of this level has earned.
export const bridgesEarned = (level: number, seed: number): number => Math.max(0, Math.min(3, likesBridges(seed) ? level - 1 : Math.floor((level - 1) / 2)));

// ---------- who uses them ----------

// Is it finished? Till then nobody goes over it.
export const standing = (b: Pick<RoadBridge, 'since'>, now = Date.now()): boolean => !b.since || now - b.since >= ROAD_BRIDGE * 1000;
// The streets and what they run on into, with these bridges: from a street to the bridge's own first cell, and from there to its last.
export function joinedOver(ways: ReadonlyMap<number, number[]>, bridges: readonly Pick<RoadBridge, 'ends' | 'stubs'>[]): Map<number, number[]> {
  const out = new Map(ways);
  for (const { ends, stubs } of bridges) {
    if (ends.some(e => !ways.has(e.cell))) continue;
    ends.forEach((e, k) => { out.set(e.cell, [...out.get(e.cell)!, stubs[k]!]); out.set(stubs[k]!, [e.cell, stubs[1 - k]!]); });
  }
  return out;
}
// The place so far along it and so far beside its middle (more than 0: to the right of somebody who goes that way).
export function placeOn({ line, long }: Pick<RoadBridge, 'line' | 'long'>, s: number, beside = 0): Point {
  const n = line.length - 1, f = Math.min(n, Math.max(0, s / long * n)), i = Math.min(n - 1, Math.floor(f)), t = f - i, p = line[i]!, q = line[i + 1]!, a = across(line, i), b = across(line, i + 1);
  return { x: p.x + (q.x - p.x) * t + (a.x + (b.x - a.x) * t) * beside, y: p.y + (q.y - p.y) * t + (a.y + (b.y - a.y) * t) * beside };
}
// How far along a place is, and how far beside the middle. Undefined: it isn't on this bridge.
export function onBridge({ line, long }: Pick<RoadBridge, 'line' | 'long'>, p: Point): { s: number; beside: number } | undefined {
  let best = -1, least = (WIDE + 0.5) ** 2;
  for (let i = 0; i < line.length; i++) { const d = (line[i]!.x - p.x) ** 2 + (line[i]!.y - p.y) ** 2; if (d < least) { least = d; best = i; } }
  if (best < 0) return undefined;
  const q = line[best]!, a = across(line, best), u = { x: a.y, y: -a.x }, pitch = long / (line.length - 1), s = best * pitch + (p.x - q.x) * u.x + (p.y - q.y) * u.y, beside = (p.x - q.x) * a.x + (p.y - q.y) * a.y;
  return s < -0.01 || s > long + 0.01 || Math.abs(beside) > WIDE ? undefined : { s, beside };
}
export const FOOTWAY = 1.17, PATH_UP = 0.07; // tiles from its middle to where people walk, and how much higher that is than the road
const BARRIER = 3.6; //                         tiles from a leaf's foot to the barrier (scripts/render/roadBridgeModels.ts)
// The stretch of an opening bridge nobody may be on while it lifts: from one barrier to the other, along it.
export const liftOf = ({ kind, body }: Pick<RoadBridge, 'kind' | 'body'>): { from: number; to: number; middle: number } | undefined => {
  const middle = (body[0] + body[1]) / 2, half = LEAF + BARRIER + 0.35;
  return kind === 'opening' ? { from: middle - half, to: middle + half, middle } : undefined;
};

// Where ships pass under it: along the bridge from one pier to the next, and metres of air over the water there. Under an
// opening bridge's middle there is as much as any ship needs. The piers are where roadBridgeModels.ts puts them.
export function channelsOf(b: Pick<RoadBridge, 'kind' | 'body' | 'long' | 'rise' | 'climb'>): { from: number; to: number; high: number }[] {
  const { kind, body: [m0, m1] } = b, over = m1 - m0, middle = (m0 + m1) / 2, evenly = (from: number, to: number, n: number, half: number) => Array.from({ length: Math.max(0, n - 1) }, (_, i) => ({ s: from + (to - from) * (i + 1) / n, half }));
  const piers = kind === 'beam' ? evenly(m0, m1, Math.max(2, Math.round(over / 6.5)), 0.6) : kind === 'girder' ? evenly(m0, m1, Math.max(3, 2 * Math.round(over / 24) + 1), 0.8) : kind === 'arch' ? evenly(m0, m1, Math.max(1, Math.round(over / 34)), 1.1)
    : kind === 'truss' ? [0.25, 0.75].map(f => ({ s: m0 + 0.6 + (over - 1.2) * f, half: 1.15 })) : kind === 'stayed' ? [0.26, 0.74].map(f => ({ s: m0 + over * f, half: 1.3 })) : kind === 'suspension' ? [0.2, 0.8].map(f => ({ s: m0 + over * f, half: 1.2 }))
    : [-1, 1].flatMap(e => { const foot = middle + e * LEAF, end = e < 0 ? m0 : m1; return [{ s: foot + e * TOWER.back, half: 2.2 }, ...evenly(Math.min(end, foot + e * 3), Math.max(end, foot + e * 3), Math.max(1, Math.round(Math.abs(end - foot - e * 3) / 9)), 0.8)]; });
  const all = [{ s: m0, half: 0 }, ...piers.sort((p, q) => p.s - q.s), { s: m1, half: 0 }], out: { from: number; to: number; high: number }[] = [];
  for (let i = 0; i + 1 < all.length; i++) {
    const from = all[i]!.s + all[i]!.half, to = all[i + 1]!.s - all[i + 1]!.half; if (to - from < 1) continue;
    const opens = kind === 'opening' && Math.abs((from + to) / 2 - middle) < 1, s = (from + to) / 2;
    out.push({ from, to, high: opens ? Infinity : (Math.min(deckAt(b, s - 1), deckAt(b, s + 1)) - THICK) * METRES / CELL });
  }
  return out;
}
const THICK = 0.3; // the deck, in tiles

// The four towers of an opening bridge: how far along, how far beside its middle, and how high over the deck their windows are.
export const TOWER = { back: 1.35, windows: [1.3, 3.4] };
export const roadBridgeTowers = ({ kind, body }: Pick<RoadBridge, 'kind' | 'body'>): { s: number; side: number }[] =>
  kind === 'opening' ? [-1, 1].flatMap(e => [-1, 1].map(o => ({ s: (body[0] + body[1]) / 2 + e * (LEAF + TOWER.back), side: o * (WIDE + 0.95) }))) : [];

// The line from street to street.
function lineOf([a, b]: RoadBridgeSite['ends'], cols: number): Point[] {
  const edge = ({ cell, out }: BridgeEnd) => { const [dx, dy] = STEP[out]; return { x: (cell % cols + 0.5 + dx / 2) * CELL, y: (Math.floor(cell / cols) + 0.5 + dy / 2) * CELL }; };
  const corner = (e: BridgeEnd) => { const p = edge(e), [dx, dy] = STEP[e.out]; return { x: p.x + dx * e.on, y: p.y + dy * e.on }; };
  const all = [edge(a), corner(a), corner(b), edge(b)], path: Point[] = [all[0]!], far = (p: Point, q: Point) => Math.hypot(q.x - p.x, q.y - p.y);
  const towards = (p: Point, q: Point, by: number) => { const d = far(p, q) || 1; return { x: p.x + (q.x - p.x) / d * by, y: p.y + (q.y - p.y) / d * by }; };
  for (const i of [1, 2]) {
    const c = all[i]!, from = towards(c, all[i - 1]!, Math.min(TURN, far(c, all[i - 1]!))), to = towards(c, all[i + 1]!, Math.min(TURN, far(c, all[i + 1]!) / 2));
    for (let k = 0; k <= 12; k++) { const t = k / 12; path.push({ x: from.x * (1 - t) ** 2 + 2 * c.x * t * (1 - t) + to.x * t * t, y: from.y * (1 - t) ** 2 + 2 * c.y * t * (1 - t) + to.y * t * t }); }
  }
  path.push(all[3]!);
  const at = [0]; for (let i = 1; i < path.length; i++) at.push(at[i - 1]! + far(path[i - 1]!, path[i]!));
  const long = at.at(-1)!, n = Math.round(long / PITCH), out: Point[] = [];
  for (let k = 0, j = 1; k <= n; k++) {
    const s = long * k / n; while (j < at.length - 1 && at[j]! < s) j++;
    const p = path[j - 1]!, q = path[j]!, t = (s - at[j - 1]!) / (at[j]! - at[j - 1]! || 1);
    out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  }
  return out;
}
const across = (line: Point[], i: number): Point => { const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: -(b.y - a.y) / d, y: (b.x - a.x) / d }; };

export const roadBridgeKey = ({ ends: [a, b] }: RoadBridgeSite) => `road:${a.cell},${b.cell}`;
const stubOf = (e: BridgeEnd, cols: number) => e.cell + STEP[e.out][0] + STEP[e.out][1] * cols;

// The saved ones as they stand. Two of a city never look the same, and neither do two cities' next to one another.
// tracks: the railway's bridges, which lie too low for ships.
export function roadBridgesOf(sites: readonly RoadBridgeSite[], cols: number, terrain: Pick<Terrain, 'isWater'>, seed: number, tracks: readonly { line: Point[] }[] = []): RoadBridge[] {
  const used: RoadBridgeKind[] = [], paints = PAINTS.map((p, i) => ({ p, at: luck(seed, 20 + i) })).sort((a, b) => a.at - b.at).map(q => q.p);
  return sites.map((site, n) => {
    const line = lineOf(site.ends, cols), long = (line.length - 1) * PITCH, wetAt = line.map(p => terrain.isWater(Math.floor(p.x), Math.floor(p.y)));
    const cells = new Set<number>();
    line.forEach((p, i) => { const d = across(line, i); for (const o of [-WIDE, -WIDE / 2, 0, WIDE / 2, WIDE]) { const x = Math.floor(p.x + d.x * o), y = Math.floor(p.y + d.y * o); if (!terrain.isWater(x, y)) cells.add(Math.floor(y / CELL) * cols + Math.floor(x / CELL)); } });
    for (const e of site.ends) cells.delete(e.cell);
    // Where it runs as straight as in its middle.
    const heads = (i: number) => { const d = across(line, i); return Math.atan2(d.y, d.x); }, mid = heads(line.length >> 1), bent = (i: number) => Math.abs(Math.atan2(Math.sin(heads(i) - mid), Math.cos(heads(i) - mid))) > 0.01;
    let from = line.length >> 1, to = from; while (from > 0 && wetAt[from - 1] && !bent(from - 1)) from--; while (to < line.length - 1 && wetAt[to + 1] && !bent(to + 1)) to++;
    const wet: [number, number] = [Math.max(0, wetAt.indexOf(true)) * PITCH, Math.max(0, wetAt.lastIndexOf(true)) * PITCH];
    const kinds = (long <= SHORT ? ['beam', 'girder'] : long <= MIDDLE ? ['arch', 'truss', 'girder'] : ['stayed', 'suspension']) as RoadBridgeKind[], first = Math.floor(luck(seed, 1) * kinds.length);
    const order = kinds.map((_, i) => kinds[(first + i) % kinds.length]!), straight = (to - from) * PITCH;
    // One of a city opens for ships, where there's room: the second it builds, in some cities the first.
    // And only where a big ship can come: straight at it, from both sides, with no railway across its way.
    const reached = () => { const mid = line[Math.round((from + to) / 2)]!, d = across(line, Math.round((from + to) / 2)); return [-1, 1].every(e => Array.from({ length: SQUARE }, (_, k) => ({ x: mid.x + d.x * e * (k + 1), y: mid.y + d.y * e * (k + 1) })).every(p => [-4, 0, 4].every(o => terrain.isWater(Math.floor(p.x + d.y * o), Math.floor(p.y - d.x * o))) && tracks.every(t => t.line.every(q => near(p, q) > 6)))); };
    const opens = !used.includes('opening') && (n > 0 || luck(seed, 2) < 0.35) && long <= LIFTS && straight >= OPENS && reached();
    const kind = opens ? 'opening' : order.find(k => !used.includes(k)) ?? order[n % order.length]!;
    used.push(kind);
    const rise = long <= SHORT ? 1.5 : long <= MIDDLE || opens ? 2.1 : 2.7;
    return { key: roadBridgeKey(site), ...(site.since ? { since: site.since } : {}), ends: site.ends, stubs: [stubOf(site.ends[0], cols), stubOf(site.ends[1], cols)], line, long, cells: [...cells],
      wet, body: to - from > MIDST / PITCH ? [from * PITCH, to * PITCH] : wet, kind, paint: paints[n % paints.length]!, rise, climb: Math.min(long * 0.46, rise / 0.1) };
  });
}
const SQUARE = 30; // tiles a big ship needs on both sides of the bridge, to come at it straight
const PAINTS = [0xc2492f, 0x2f6f73, 0xb8862d, 0x35618e, 0x7f3a45, 0x5f8f68];

// ---------- finding the places ----------

// A ferry's pier and the boat at it, with the room they need beside a bridge: circles, a tile apart.
function berthOf(l: Landing, { sailings }: Pick<Scenery, 'sailings'>): { x: number; y: number; r: number }[] {
  const { kind } = sailings[l.ferry]!, [dx, dy] = STEP[l.out];
  return Array.from({ length: Math.ceil(PIER + longOf(kind)) }, (_, k) => ({ x: l.x + dx * k, y: l.y + dy * k, r: wideOf(kind) / 2 + WIDE + 1.5 }));
}

const near = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y);

// Is this city, with its bridges, as it should be: every pier, boat and footpath clear of every bridge?
// A footpath may start at the corner where the bridge's road does.
export const clearOfPiers = ({ roadBridges, landings, sailings }: Pick<Scenery, 'roadBridges' | 'landings' | 'sailings'>): boolean => roadBridges.every(b => landings.every(l =>
  berthOf(l, { sailings }).every(q => b.line.every(p => Math.hypot(p.x - q.x, p.y - q.y) >= q.r)) && l.path.every(q => near(q, l.path[0]!) < 3 || b.line.every((p, i) => deckAt(b, i * PITCH) > 2 || near(p, q) >= WIDE + 0.3))));

type End = Omit<BridgeEnd, 'on'> & { part: number; dirt: boolean; x: number; y: number };
export type Place = RoadBridgeSite & { parts: [number, number]; score: number };

// Every pair of islands a bridge could join, with the good places for each, the best first. On the city as the page draws it.
export function bridgePlaces(v: CityView, terrain: Terrain, scenery: Scenery): Place[] {
  const { cols, rows, width, height } = v, cellAt = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows ? y * cols + x : -1;
  const step = (i: number, d: Dir) => cellAt(i % cols + STEP[d][0], Math.floor(i / cols) + STEP[d][1]);
  const built = new Set([...v.streets.built, ...scenery.ways.keys(), ...v.outside.map(p => cellAt(p.x, p.y))]);

  // Land it may not run over, a tile at a time, and water it stays off.
  const shut = new Uint8Array(width * height), shutRect = (x0: number, y0: number, x1: number, y1: number) => { for (let y = Math.max(0, Math.floor(y0)); y < Math.min(height, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(width, x1); x++) shut[y * width + x] = 1; };
  const shutCell = (i: number) => shutRect(i % cols * CELL, Math.floor(i / cols) * CELL, (i % cols + 1) * CELL, (Math.floor(i / cols) + 1) * CELL);
  for (const { rect: r } of [...v.sites, ...v.stations, ...v.later?.stations ?? []]) shutRect(r.x * CELL, r.y * CELL, (r.x + r.w) * CELL, (r.y + r.h) * CELL);
  for (const { rect: r } of scenery.stations) shutRect(r.x, r.y, r.x + r.w, r.y + r.h);
  for (const i of [...built, ...scenery.fronts]) shutCell(i);
  v.road.forEach((r, i) => { if (r) shutCell(i); }); // streets still to come, too
  for (const c of [...v.crossings, ...v.later?.crossings ?? []]) for (const i of c.way ?? []) shutCell(i);
  for (const s of scenery.streets) if (s.upgrade) shutRect(s.cx * CELL - 3, s.cy * CELL - 3, s.cx * CELL + 6, s.cy * CELL + 6);
  if (v.airport) { const r = v.airport.rect; shutRect(r.x * CELL, r.y * CELL, (r.x + r.w) * CELL, (r.y + r.h) * CELL); }
  if (scenery.harbour) { const r = scenery.harbour.area; shutRect(r.x - 6, r.y - 6, r.x + r.w + 6, r.y + r.h + 6); }
  // The ferries' piers with the boat at each, and the footpaths down to them: they can move aside, but only if they must.
  const piers = new Uint8Array(width * height);
  for (const l of scenery.landings) for (const { x, y, r } of [...berthOf(l, scenery), ...l.path.map(p => ({ ...p, r: WIDE }))]) for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(height - 1, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(width - 1, x + r); i++) piers[j * width + i] = 1;
  const track = laidTrack([...v.lines, ...v.later?.lines ?? []]), round = (p: Point, r: number) => shutRect(p.x - r, p.y - r, p.x + r, p.y + r);
  for (const l of track) for (const p of l.points) round(p, (l.double ? 1.03 : 0.5) + 1);
  for (const b of seaBridgesOf(track, terrain, v.townLevel, v.world.seed)) for (const p of b.line) round(p, b.half + FROM_TRACKS);
  for (const b of roadBridgesOf(v.roadBridges ?? [], cols, terrain, v.world.seed)) for (const p of b.line) round(p, WIDE + FROM_TRACKS);

  // The streets that hang together already, by land, over a bridge or under one.
  const part = new Map<number, number>(); let parts = 0;
  for (const i of scenery.ways.keys()) if (!part.has(i)) { const n = parts++, queue = [i]; part.set(i, n); for (const q of queue) for (const j of scenery.ways.get(q) ?? []) if (!part.has(j)) { part.set(j, n); queue.push(j); } }
  for (const f of scenery.flyovers) join(part.get(f.cells[0]!), part.get(f.cells.at(-1)!));
  for (const { ends: [a, b] } of v.roadBridges ?? []) join(part.get(a.cell), part.get(b.cell));
  function join(a?: number, b?: number) { if (a !== undefined && b !== undefined && a !== b) for (const [i, n] of part) if (n === b) part.set(i, a); }

  // Streets with room for one more road at their side, and the sea not far beyond.
  const wet = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && terrain.isWater(Math.floor(x), Math.floor(y));
  const crossed = new Set([...scenery.railCells, ...scenery.flyovers.flatMap(f => f.cells)]), bays = new Set([...(v.bays ?? []), ...(v.hydrants ?? [])].map(b => b.cell + b.side)), doors = new Set(v.sites.map(s => s.door));
  const stops = new Set(scenery.buses.stops.flatMap(s => s.shelter ? [cellAt(Math.floor(s.shelter.x / CELL), Math.floor(s.shelter.y / CELL))] : []));
  const ends: End[] = [];
  for (const s of scenery.streets) {
    const cell = s.cy * cols + s.cx, n = part.get(cell), links = [...s.links];
    if (n === undefined || s.upgrade || s.wet || s.join || crossed.has(cell) || links.length > 2) continue;
    for (const out of ['N', 'E', 'S', 'W'] as const) {
      const [dx, dy] = STEP[out], stub = step(cell, out), next = stub < 0 ? -1 : step(stub, out);
      if (links.includes(out) || stub < 0 || next < 0 || built.has(stub) || built.has(next) || bays.has(cell + out) || stops.has(stub)) continue;
      // Nothing but this street meets it, on either side.
      if ([[dy, dx], [-dy, -dx]].some(([a, b]) => built.has(cellAt(s.cx + dx + a!, s.cy + dy + b!)))) continue;
      const x = (s.cx + 0.5 + dx / 2) * CELL, y = (s.cy + 0.5 + dy / 2) * CELL;
      let sea = 0; for (let k = 3; k <= LAND + 8; k++) if ([-0.5, 0, 0.5].some(a => wet(x + dx * k + dy * a * k, y + dy * k + dx * a * k))) { sea = k; break; }
      if (!sea) continue;
      ends.push({ cell, out, part: n, dirt: s.surface !== 'asphalt', x, y });
    }
  }

  // For two ends: the best way between them, or none.
  const tileShut = (x: number, y: number) => x < 1 || y < 1 || x >= width - 1 || y >= height - 1 || !!shut[Math.floor(y) * width + Math.floor(x)];
  const fits = (site: RoadBridgeSite): { long: number; moves: boolean } | undefined => {
    const line = lineOf(site.ends, cols), n = line.length - 1, stub = CELL / PITCH;
    let first = -1, last = -1, dry = 0, moves = false;
    for (let i = 0; i <= n; i++) {
      const p = line[i]!, d = across(line, i), water = wet(p.x, p.y);
      if (water) { if (first < 0) first = i; last = i; } else dry++;
      if (i === 0 || i === n) continue;
      if (piers[Math.floor(p.y) * width + Math.floor(p.x)]) moves = true;
      const side = i <= stub || i >= n - stub ? WIDE : WIDE + AIR; // beside the stub is the street's own corner
      for (const o of [-side, -side / 2, 0, side / 2, side]) { const x = p.x + d.x * o, y = p.y + d.y * o; if (tileShut(x, y) || terrain.isHill(Math.floor(x), Math.floor(y))) return undefined; }
      if (first < 0 && i * PITCH > LAND) return undefined;
    }
    // The first cell at either end is dry, and most of what is between the shores is sea.
    if (first < CELL / PITCH || (n - last) < CELL / PITCH || (n - last) * PITCH > LAND || (last - first) * PITCH < 9) return undefined;
    const between = dry - first - (n - last);
    return between > (last - first) * 0.35 ? undefined : { long: n * PITCH + (first + n - last) * PITCH * 0.6 + between * PITCH, moves };
  };
  const best = new Map<string, Place>(), near = new Map<string, Place>(),  pairs: { a: End; b: End; d: number }[] = [];
  for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
    const a = ends[i]!, b = ends[j]!, dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (a.part === b.part || d < SHORTEST || d > LONGEST) continue;
    if ((dx * STEP[a.out][0] + dy * STEP[a.out][1]) / d < BENT - 0.15 || -(dx * STEP[b.out][0] + dy * STEP[b.out][1]) / d < BENT - 0.15) continue;
    pairs.push({ a, b, d });
  }
  pairs.sort((p, q) => p.d - q.d || p.a.cell - q.a.cell || p.b.cell - q.b.cell);
  for (const { a, b, d } of pairs) {
    const parts: [number, number] = a.part < b.part ? [a.part, b.part] : [b.part, a.part], key = parts.join(), had = best.get(key);
    if (had && had.score + OTHERS < d) continue; // too far behind the best
    const worse = (a.dirt ? 9 : 0) + (b.dirt ? 9 : 0) + (doors.has(a.cell) ? 4 : 0) + (doors.has(b.cell) ? 4 : 0);
    for (const on of ONS) for (const off of ONS) {
      const p = { x: a.x + STEP[a.out][0] * on, y: a.y + STEP[a.out][1] * on }, q = { x: b.x + STEP[b.out][0] * off, y: b.y + STEP[b.out][1] * off }, w = { x: q.x - p.x, y: q.y - p.y }, l = Math.hypot(w.x, w.y);
      const c0 = (w.x * STEP[a.out][0] + w.y * STEP[a.out][1]) / l, c1 = -(w.x * STEP[b.out][0] + w.y * STEP[b.out][1]) / l;
      if (l < TURN * 2 || c0 < BENT || c1 < BENT) continue;
      const least = l + worse + (2 - c0 - c1) * 45, now = best.get(key);
      if (now && now.score + OTHERS <= least) continue;
      const site: RoadBridgeSite = { ends: [{ cell: a.cell, out: a.out, on }, { cell: b.cell, out: b.out, on: off }] }, got = fits(site);
      if (!got) continue;
      const score = got.long + worse + (2 - c0 - c1) * 45 + (got.moves ? MOVES : 0), of = [key, ...[a, b].map(e => Math.floor(e.x / APART) + ':' + Math.floor(e.y / APART))].join(' '), had = near.get(of);
      if (!had || score < had.score) near.set(of, { ...site, parts, score });
      if (!now || score < now.score) best.set(key, { ...site, parts, score });
    }
  }
  return [...near.values()].filter(p => p.score <= best.get(p.parts.join())!.score + OTHERS).sort((a, b) => a.score - b.score || a.ends[0].cell - b.ends[0].cell);
}
