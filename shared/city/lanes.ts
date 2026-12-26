// The lanes cars drive in a new city (docs/traffic.md): the right-hand side of every street in use,
// round its bends and dead ends, over its bridges and flyovers. Plain data, in tiles as the plan has them.
//
//   a gate   where a lane leaves one street cell for the next: "from>to"
//   a path   the line from a gate to the next one, through the cell between (or over a whole flyover)
//
// Two paths that share a gate meet there in the same place, heading the same way, so nothing ever jumps.
import type { Dir } from '../masterPlan.ts';
import { deckTiles } from '../modernBridges.ts';
import type { Street } from '../modernRoads.ts';
import type { Point } from '../town.ts';
import { HIGH, sideways, type Flyover } from './flyover.ts';
import type { Junction } from './junctions.ts';
import { deckAt, joinedOver, standing, type RoadBridge } from './roadBridges.ts';
import { CELL } from './planGrid.ts';
import type { Scenery } from './scenery.ts';
import type { CityView } from './view.ts';

export type Spot = Point & { z: number }; // z: how high the road is, 0 on the ground to 1 on a flyover
export type Path = {
  key: string; from: string; to: string; // its gates; '' where the road leaves the map
  cell: number; //      the cell it goes through (a flyover's first)
  line: Spot[]; //      a point every STEP or so
  at: number[]; //      how far along each point is
  long: number;
  turn: -1 | 0 | 1; //  -1 left, 1 right
  kind: 'street' | 'bend' | 'junction' | 'round' | 'back' | 'over' | 'out' | 'in'; // back: round at a dead end
  level: number; //     its street's
  tight: number; //     the smallest radius on it, in tiles
  span?: { bridge: RoadBridge; back: boolean }; // over the sea from island to island; back: from its last end to its first
};

const STEP = 0.15;
export const LANE = 0.45;
const AVENUE = 0.8, DIVIDED = 1.95; //      tiles from a street's middle to its lane's
const CORNER = 0.5; //                                    the same at a bend: a car's nose swings out there
const DECK = { wide: 0.5, small: 0.33 }, UP = 0.05; //    on a bridge, and how high its deck is
const BAY = 0.42, ASIDE = 0.24; //                        beside a kerb bay: its lanes, and how far the middle line moves over
const RING = { mini: 0.98, roundabout: 2.1 }; //          a roundabout's lane
const BEYOND = 13; //                                     tiles a car goes on past the map's edge
const HALF = CELL / 2;
export const TILE_UP = 19.6 / (29 * HIGH); // a tile's height, where a flyover's is 1 (client/city/agents.ts)
const SIDES: Dir[] = ['N', 'E', 'S', 'W'];

type Way = Point; // a step of one cell
const right = (d: Way): Point => ({ x: -d.y, y: d.x });

export class Lanes {
  readonly gates = new Map<string, Path[]>(); // the paths on from each gate
  readonly paths = new Map<string, Path>();
  readonly entries: Path[] = []; //             the ways in from off the map
  readonly blind = new Set<string>(); //        gates that only lead to dead ends
  readonly junctions = new Map<number, Junction>(); // by their cells
  private readonly cols: number;
  private readonly streets: Map<number, Street>;
  private readonly ways: Map<number, number[]>;
  private readonly decks = new Map<number, number>(); // cells on a bridge -> its lane
  private readonly over = new Map<number, Flyover>();
  private readonly spans = new Map<number, RoadBridge>(); // the first and last cells of the road bridges over the sea

  constructor(view: Pick<CityView, 'cols' | 'outside'>, scenery: Pick<Scenery, 'streets' | 'ways' | 'bridges' | 'flyovers' | 'junctions'> & Partial<Pick<Scenery, 'roadBridges'>>) {
    this.cols = view.cols;
    const spans = (scenery.roadBridges ?? []).filter(b => standing(b));
    this.ways = joinedOver(scenery.ways, spans);
    for (const b of spans) for (const i of b.stubs) if (this.ways.has(i)) this.spans.set(i, b);
    for (const j of scenery.junctions) for (const i of j.cells) this.junctions.set(i, j);
    this.streets = new Map(scenery.streets.map(s => [s.cy * view.cols + s.cx, s]));
    for (const b of scenery.bridges) for (const p of deckTiles(b)) this.decks.set(Math.floor(p.y / CELL) * view.cols + Math.floor(p.x / CELL), b.wide || b.big ? DECK.wide : DECK.small);
    for (const f of scenery.flyovers) for (const i of f.cells) this.over.set(i, f);
    const edge = view.outside.at(-1), last = edge ? edge.y * view.cols + edge.x : -1, before = view.outside.at(-2);
    for (const [a, nexts] of this.ways) for (const b of nexts) this.gates.set(gate(a, b), []);
    for (const [a, nexts] of this.ways) for (const b of nexts) {
      if (this.within(a, b)) { this.gates.delete(gate(a, b)); continue; } // on a flyover: part of one path
      for (const p of this.through(a, b, b === last && !!before)) this.add(p);
    }
    if (last >= 0 && before && this.ways.has(last)) {
      const b = before.y * view.cols + before.x, p = this.off(b, last, true);
      if (this.gates.has(gate(last, b))) { this.paths.set(p.key, p); this.entries.push(p); }
    }
    this.findBlind();
  }

  // As it comes from another thread, which takes only what is in it.
  static back(lanes: Lanes, points: Float64Array): Lanes {
    let n = 0;
    for (const p of lanes.paths.values()) { const many = points[n++]!; for (let i = 0; i < many; i++) { p.line.push({ x: points[n++]!, y: points[n++]!, z: points[n++]! }); p.at.push(points[n++]!); } }
    return Object.setPrototypeOf(lanes, Lanes.prototype) as Lanes;
  }
  // What to send there: a big city's lanes have a hundred thousand points, and as plain numbers they are across at once.
  // Everything else goes in `send`, while the paths are without them.
  sent(send: (points: Float64Array) => void): void {
    const all = [...this.paths.values()], points = new Float64Array(all.reduce((n, p) => n + 1 + 4 * p.line.length, 0)), were = all.map(({ line, at }) => ({ line, at }));
    let n = 0;
    for (const p of all) { points[n++] = p.line.length; p.line.forEach(({ x, y, z }, i) => { points.set([x, y, z, p.at[i]!], n); n += 4; }); p.line = []; p.at = []; }
    try { send(points); } finally { all.forEach((p, i) => Object.assign(p, were[i])); }
  }

  private add(p: Path): void { this.paths.set(p.key, p); this.gates.get(p.from)!.push(p); }

  private middle(i: number): Point { return { x: i % this.cols * CELL + HALF, y: Math.floor(i / this.cols) * CELL + HALF }; }
  private step(a: number, b: number): Way { return { x: b % this.cols - a % this.cols, y: Math.floor(b / this.cols) - Math.floor(a / this.cols) }; }
  get bridged(): boolean { return this.spans.size > 0; } // is there a road bridge to another island?
  private within(a: number, b: number): boolean { const f = this.over.get(a) ?? this.spans.get(a); return !!f && f === (this.over.get(b) ?? this.spans.get(b)); }

  // How far this cell's lane is from the middle, at its side towards `d`.
  private lane(i: number, d: Way): number {
    const deck = this.decks.get(i), up = this.streets.get(i)?.upgrade, side = SIDES[d.y < 0 ? 0 : d.x > 0 ? 1 : d.y > 0 ? 2 : 3]!;
    if (deck !== undefined) return deck;
    if (up?.kind === 'avenue') return AVENUE;
    if (up?.kind === 'divided') return DIVIDED;
    const narrow = (['W', 'S', 'E', 'N'] as const)[up?.turn ?? 0]; // the end that is like the street before it
    if (up?.kind === 'merge') return side === narrow ? LANE : AVENUE;
    if (up?.kind === 'split') return side === narrow ? AVENUE : DIVIDED;
    return LANE;
  }

  private bends(i: number): boolean { if (this.spans.has(i)) return false; const [a, b, more] = this.ways.get(i) ?? []; return a !== undefined && b !== undefined && more === undefined && Math.abs(a - b) !== 2 && Math.abs(a - b) !== 2 * this.cols; }

  // Where the lane from a to b crosses from one to the other.
  private gateAt(a: number, b: number): Point {
    const d = this.step(a, b), r = right(d), m = this.middle(a), beside = [a, b].map(i => this.streets.get(i)?.piece).find(p => p && /^made-bay-(\d|between)/.test(p.id));
    let off = Math.min(this.lane(a, d), this.lane(b, { x: -d.x, y: -d.y })), x = m.x + d.x * HALF, y = m.y + d.y * HALF;
    if (off === LANE && (this.bends(a) || this.bends(b))) off = CORNER;
    if (beside) { // the bay is to the north at turn 0, then west, south, east: the road is on its other side
      const [u, v] = ([[0, 1], [1, 0], [0, -1], [-1, 0]] as const)[beside.turn]!;
      off = Math.min(off, BAY); x += u * ASIDE; y += v * ASIDE;
    }
    return { x: x + r.x * off, y: y + r.y * off };
  }

  // Every way on from a, through b.
  private through(a: number, b: number, leaves: boolean): Path[] {
    if (leaves) return [this.off(a, b, false)];
    const f = this.over.get(b);
    if (f) return this.across(f, a, b);
    const s = this.spans.get(b);
    if (s) return [this.seaward(s, a, b)];
    const { ways } = this, kind = this.streets.get(b)?.upgrade?.kind, d = this.step(a, b), all = ways.get(b)!, on = all.filter(c => c !== a), level = this.streets.get(b)?.level ?? 1;
    if (kind === 'arm') { const c = b + (b - a); return ways.get(c) && this.streets.get(c)?.upgrade?.kind === 'roundabout' ? this.round(a, b, c, 'roundabout') : []; }
    if (kind === 'mini') return this.round(a, b, b, 'mini');
    const from = this.gateAt(a, b), up = (i: number, k: number) => this.decks.has(i) && this.decks.has(k) ? UP : 0, z = [up(a, b), up(b, a)] as const;
    if (!on.length) return [path(`${a}>${b}>${a}`, gate(a, b), gate(b, a), b, this.back(from, this.gateAt(b, a), d, this.middle(b)), -1, 'back', level, 0.52, [z[0], z[0]])];
    return on.map(c => {
      const e = this.step(b, c), to = this.gateAt(b, c), turn = Math.sign(d.x * e.y - d.y * e.x) as -1 | 0 | 1;
      return path(`${a}>${b}>${c}`, gate(a, b), gate(b, c), b, turn ? quarter(from, to, d) : slide(from, to, d), turn, all.length > 2 ? 'junction' : turn ? 'bend' : 'street', level, turn ? CELL / 2 - turn * LANE : 99, [z[0], up(b, c)]);
    });
  }

  // Round the end of a dead end: out a little, then a half circle.
  private back(from: Point, to: Point, d: Way, m: Point): Point[] {
    const r = right(d), at = (ahead: number, side: number) => ({ x: m.x + d.x * ahead + r.x * side, y: m.y + d.y * ahead + r.y * side }), R = 0.52;
    const half = Array.from({ length: 13 }, (_, k) => { const t = k / 12 * Math.PI; return at(0.12 + Math.sin(t) * R, Math.cos(t) * R); });
    return [...slide(from, half[0]!, d), ...half, ...slide(half.at(-1)!, to, { x: -d.x, y: -d.y })];
  }

  // Round a roundabout, anticlockwise: in from a by its cell or arm b, out of any arm, back the way it came too.
  private round(a: number, b: number, centre: number, kind: 'mini' | 'roundabout'): Path[] {
    const m = this.middle(centre), R = RING[kind], d = this.step(a, b), from = this.gateAt(a, b), full = Math.PI * 2, inset = kind === 'mini' ? 0.62 : 0.42, level = this.streets.get(centre)?.level ?? 4, out: Path[] = [];
    const on = (t: number) => ({ x: m.x + Math.cos(t) * R, y: m.y + Math.sin(t) * R }), way = (t: number) => ({ x: Math.sin(t), y: -Math.cos(t) });
    for (const c of this.ways.get(centre)!) {
      const e = this.step(centre, c), exit = kind === 'mini' ? c : c + (c - centre), last = kind === 'mini' ? centre : c;
      if (!this.gates.has(gate(last, exit))) continue;
      const to = this.gateAt(last, exit), t0 = Math.atan2(-d.y, -d.x) - inset;
      let sweep = ((t0 - (Math.atan2(e.y, e.x) + inset)) % full + full) % full;
      if (sweep > full - 0.01) sweep = 0;
      const t1 = t0 - sweep, n = Math.max(1, Math.ceil(sweep * R / STEP)), ring = Array.from({ length: n + 1 }, (_, k) => on(t0 - sweep * k / n));
      const turn = Math.sign(d.x * e.y - d.y * e.x) as -1 | 0 | 1;
      out.push(path(`${a}>${centre}>${exit}`, gate(a, b), gate(last, exit), centre, [...curve(from, d, on(t0), way(t0)), ...ring, ...curve(on(t1), way(t1), to, e)], turn, 'round', level, R));
    }
    return out;
  }

  // Over a whole flyover, up and down again.
  private across(f: Flyover, a: number, b: number): Path[] {
    const ahead = f.cells[0] === b, line = ahead ? f.line : [...f.line].reverse(), last = ahead ? f.cells.at(-1)! : f.cells[0]!, d = this.step(a, b), m = this.middle(b), start = line[0]!;
    // Only from its ends: nothing joins it half way.
    if (f.cells.at(ahead ? 0 : -1) !== b || Math.hypot(m.x - d.x * HALF - start.x, m.y - d.y * HALF - start.y) > 0.1) return [];
    const out = this.ways.get(last)?.find(c => { const e = this.step(last, c), q = this.middle(last), end = line.at(-1)!; return Math.hypot(q.x + e.x * HALF - end.x, q.y + e.y * HALF - end.y) < 0.1; });
    const lane = line.map((p, i) => { const s = sideways(line, i); return { x: p.x + s.x * LANE, y: p.y + s.y * LANE, z: p.z }; });
    if (out === undefined) return [];
    // Its ends meet the gates, wherever the streets' lanes are there.
    const from = this.gateAt(a, b), to = this.gateAt(last, out), n = lane.length - 1, ease = Math.min(8, n >> 1), first = { ...lane[0]! }, end = { ...lane[n]! };
    lane.forEach((p, i) => { const s = Math.max(0, 1 - i / ease), t = Math.max(0, 1 - (n - i) / ease); p.x += (from.x - first.x) * s + (to.x - end.x) * t; p.y += (from.y - first.y) * s + (to.y - end.y) * t; });
    return [path(`${a}>${b}>${out}`, gate(a, b), gate(last, out), b, lane, 0, 'over', 1, CELL - LANE)];
  }

  // Over a whole road bridge, from the street at one end to the street at the other.
  private seaward(b: RoadBridge, a: number, stub: number): Path {
    const back = b.stubs[0] !== stub, [out, last] = back ? [b.ends[0].cell, b.stubs[0]] : [b.ends[1].cell, b.stubs[1]], line = back ? [...b.line].reverse() : b.line, n = line.length - 1;
    const lane = line.map((p, i) => { const s = sideways(line, i); return { x: p.x + s.x * LANE, y: p.y + s.y * LANE, z: deckAt(b, b.long * i / n) * TILE_UP }; }), ease = Math.min(8, n >> 1);
    const from = this.gateAt(a, stub), to = this.gateAt(last, out), first = { ...lane[0]! }, end = { ...lane[n]! };
    lane.forEach((p, i) => { const s = Math.max(0, 1 - i / ease), t = Math.max(0, 1 - (n - i) / ease); p.x += (from.x - first.x) * s + (to.x - end.x) * t; p.y += (from.y - first.y) * s + (to.y - end.y) * t; });
    const level = Math.max(2, ...b.ends.map(e => this.streets.get(e.cell)?.level ?? 1));
    return { ...path(`${a}>${stub}>${out}`, gate(a, stub), gate(last, out), stub, lane, 0, 'over', level, 99), span: { bridge: b, back } };
  }

  // Off the map's edge by the road out of town, or in from there.
  private off(a: number, b: number, comes: boolean): Path {
    const d = this.step(a, b), n = Math.ceil((CELL + BEYOND) / STEP), start = this.gateAt(...(comes ? [b, a] : [a, b]) as [number, number]);
    const line = Array.from({ length: n + 1 }, (_, k) => ({ x: start.x + d.x * k * STEP, y: start.y + d.y * k * STEP }));
    return comes ? path(`in>${b}>${a}`, '', gate(b, a), b, line.reverse(), 0, 'in', 1, 99, UP) : path(`${a}>${b}>out`, gate(a, b), '', b, line, 0, 'out', 1, 99, UP);
  }

  // From these gates every way on ends at a dead end: no place for a big truck passing through.
  private findBlind(): void {
    const into = new Map<string, string[]>(), left = new Map<string, number>(), queue: string[] = [];
    for (const [g, list] of this.gates) {
      const on = list.filter(p => p.kind !== 'back');
      left.set(g, on.length);
      for (const p of on) into.set(p.to, [...into.get(p.to) ?? [], g]);
      if (!on.length) queue.push(g);
    }
    for (const g of queue) {
      this.blind.add(g);
      for (const q of into.get(g) ?? []) { const n = left.get(q)! - 1; left.set(q, n); if (!n) queue.push(q); }
    }
  }
}

const gate = (a: number, b: number) => `${a}>${b}`;

function path(key: string, from: string, to: string, cell: number, line: (Point & { z?: number })[], turn: Path['turn'], kind: Path['kind'], level: number, tight: number, z: number | readonly [number, number] = 0): Path {
  const out: Spot[] = [], at: number[] = [];
  for (const p of line) {
    const q = out.at(-1), d = q ? Math.hypot(p.x - q.x, p.y - q.y) : 0;
    if (q && d < 1e-6) continue;
    at.push((at.at(-1) ?? 0) + d);
    out.push({ x: p.x, y: p.y, z: p.z ?? (typeof z === 'number' ? z : 0) });
  }
  if (typeof z !== 'number') out.forEach((p, i) => { p.z = z[0] + (z[1] - z[0]) * at[i]! / at.at(-1)!; }); // onto a bridge, or off it
  return { key, from, to, cell, line: out, at, long: at.at(-1)!, turn, kind, level, tight };
}

const count = (a: Point, b: Point) => Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / STEP));

// Straight on, moving over smoothly if the lane does.
function slide(a: Point, b: Point, d: Way): Point[] {
  const along = (b.x - a.x) * d.x + (b.y - a.y) * d.y, r = right(d), over = (b.x - a.x) * r.x + (b.y - a.y) * r.y, n = count(a, b);
  return Array.from({ length: n + 1 }, (_, k) => { const t = k / n, s = t * t * (3 - 2 * t) * over; return { x: a.x + d.x * along * t + r.x * s, y: a.y + d.y * along * t + r.y * s }; });
}

// A quarter circle from a, heading d, to b.
function quarter(a: Point, b: Point, d: Way): Point[] {
  const c = d.x ? { x: b.x, y: a.y } : { x: a.x, y: b.y }, n = count(a, b) + 2; // the corner they both point at
  return Array.from({ length: n + 1 }, (_, k) => { const t = k / n * Math.PI / 2, s = 1 - Math.sin(t), u = 1 - Math.cos(t); return { x: c.x + (a.x - c.x) * s + (b.x - c.x) * u, y: c.y + (a.y - c.y) * s + (b.y - c.y) * u }; });
}

// A smooth curve from a, heading d, to b, heading e.
function curve(a: Point, d: Way, b: Point, e: Way): Point[] {
  const far = Math.hypot(b.x - a.x, b.y - a.y) * 0.4, p = { x: a.x + d.x * far, y: a.y + d.y * far }, q = { x: b.x - e.x * far, y: b.y - e.y * far }, n = count(a, b);
  return Array.from({ length: n + 1 }, (_, k) => { const t = k / n, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const; return { x: a.x * w[0] + p.x * w[1] + q.x * w[2] + b.x * w[3], y: a.y * w[0] + p.y * w[1] + q.y * w[2] + b.y * w[3] }; });
}

// The place this far along a path.
export function spotAt(p: Path, s: number): Spot {
  const { at, line } = p;
  let lo = 0, hi = at.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m]! <= s) lo = m; else hi = m; }
  const a = line[lo]!, b = line[hi]!, t = Math.max(0, Math.min(1, (s - at[lo]!) / (at[hi]! - at[lo]! || 1)));
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}
