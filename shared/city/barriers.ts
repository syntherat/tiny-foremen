// The barriers where the railway crosses a street on the level (docs/trains.md). Before a train comes the lights
// flash and nobody else may drive or walk on; when everybody is off, the arms come down; and only then may the
// train come. If somebody is still there the train brakes and waits, so arms never come down on anybody and a
// train never meets a car. Worked out in the page, never saved. Plain data, in tiles.
//
//   open -> flashing (nobody new) -> arms coming down -> shut (trains may pass) -> arms going up -> open
import type { Dir } from '../masterPlan.ts';
import type { Point } from '../town.ts';
import { bedsOf, levelCrossings } from './levelCrossings.ts';
import { CELL } from './planGrid.ts';
import type { Scenery } from './scenery.ts';
import type { CityView } from './view.ts';

export type Arm = { at: Point; over: Point; long: number }; // at: its post; over: which way it lies when it's down, one tile long
// One way in. edge: the middle of the street where its first cell begins; way: heading in; from, to: its street cells outside
// and inside; line: how far in from the edge the arms are (less than 0: outside); back: how far before the edge a car stops for it.
export type Gate = { edge: Point; way: Point; from: number; to: number; line: number; back: number; arms: [Arm, Arm] };
export type Crossing = { id: number; cells: number[]; old: boolean; gates: Gate[] }; // old: on a dirt road
export const CROSSING_POSTS = ['made-crossing-post', 'made-crossing-post-old'];
export const PIVOT = 0.165; //  how high the arms turn, in street cells
export const FLASH = { up: 0.33, over: 0.046, out: 0.03 }; // its two lamps: how high, how far to each side, and in front of the post

const POST = { new: 1.16, old: 0.82 }; // tiles from the middle of the street
const CLEAR = 0.24; //           between the arms and the track's gravel
const STOPS = 0.35; //           a car's line is this far before the arms
const WARN = 2; //               seconds the lights flash before the arms move, at least
const DOWN = 1.7, UP = 1.3; //   seconds the arms take
const PASSES = 0.75; //          this far up, traffic may go again
const PATIENCE = 12; //          seconds an agent on its way can keep a train waiting
const SOON = 2.2; //             seconds ahead an agent has the crossing kept open

const STEP: Record<Dir, Point> = { E: { x: 1, y: 0 }, W: { x: -1, y: 0 }, S: { x: 0, y: 1 }, N: { x: 0, y: -1 } };

// Which crossings there are. Tracks with no more than one cell of street between them share their barriers.
export function crossingsOf(v: Pick<CityView, 'cols' | 'crossings'>, s: Pick<Scenery, 'streets' | 'railCells' | 'track' | 'ways'>): Crossing[] {
  const { cols } = v, kinds = new Map(levelCrossings(v, s).cells.filter(c => c.kind !== 'beside').map(c => [c.cell, c.kind])), blocked = bedsOf(s.track), streets = new Map(s.streets.map(x => [x.cy * cols + x.cx, x]));
  const between = (i: number, on: number) => { const next = on + on - i; return !kinds.has(on) && kinds.has(next) && s.ways.get(on)?.length === 2 && s.ways.get(on)!.includes(next) ? next : undefined; };
  const seen = new Set<number>(), out: Crossing[] = [], middle = (i: number): Point => ({ x: i % cols * CELL + CELL / 2, y: Math.floor(i / cols) * CELL + CELL / 2 });
  for (const first of [...kinds.keys()].sort((a, b) => a - b)) {
    if (seen.has(first)) continue;
    const cells = [first]; seen.add(first);
    for (const i of cells) for (const on of s.ways.get(i) ?? []) {
      const next = kinds.has(on) ? undefined : between(i, on);
      if (seen.has(on) || (!kinds.has(on) && next === undefined)) continue;
      seen.add(on); cells.push(on);
    }
    const old = cells.every(i => !streets.get(i)?.piece.id.startsWith('roads-')), post = old ? POST.old : POST.new;
    const gates = cells.flatMap(to => (s.ways.get(to) ?? []).filter(i => !cells.includes(i)).map((from): Gate => {
      const a = middle(from), m = middle(to), way = { x: Math.sign(m.x - a.x), y: Math.sign(m.y - a.y) }, edge = { x: m.x - way.x * CELL / 2, y: m.y - way.y * CELL / 2 };
      const right = { x: -way.y, y: way.x }, at = (u: number, off: number): Point => ({ x: edge.x + way.x * u + right.x * off, y: edge.y + way.y * u + right.y * off });
      const straight = s.ways.get(from)!.length === 2 && s.ways.get(from)!.includes(2 * from - to);
      // Each arm as near to the track as it can be: they stand apart where the track runs across at an angle.
      const line = (side: 1 | -1) => { let u = straight ? -2.8 : -0.05; while (u < 1.2 && ![0.1, 0.4, 0.7, 1, post + 0.08].some(off => blocked(at(u + 0.1, off * side), CLEAR))) u += 0.1; return u; };
      const [r, l] = [line(1), line(-1)];
      const arm = (u: number, side: 1 | -1): Arm => ({ at: at(u, post * side), over: { x: -right.x * side, y: -right.y * side }, long: post - 0.04 });
      return { edge, way, from, to, line: Math.min(r, l), back: Math.max(0, STOPS - r), arms: [arm(r, 1), arm(l, -1)] };
    }));
    out.push({ id: first, cells, old, gates });
  }
  return out;
}

// The posts on the streets, each facing whoever comes up to it.
export function postCrossings(crossings: Crossing[], streets: Scenery['streets'], cols: number): void {
  const at = new Map(streets.map(s => [s.cy * cols + s.cx, s]));
  for (const c of crossings) for (const g of c.gates) for (const { at: p } of g.arms)
    at.get(Math.floor(p.y / CELL) * cols + Math.floor(p.x / CELL))?.props.push({ id: CROSSING_POSTS[c.old ? 1 : 0]!, x: p.x, y: p.y, turn: g.way.y < 0 ? 0 : g.way.x < 0 ? 1 : g.way.y > 0 ? 2 : 3 });
}

// How a crossing is now. up: its arms, 0 down to 1 up. closing: nobody new may go on. shut: down, and nobody is there.
export type Live = { plan: Crossing; up: number; closing: boolean; shut: boolean; flashed: number; called: boolean; near: boolean; asked: number }; // asked: seconds it was kept open for agents though a train wanted it
// Those who use the streets. `holds`: is somebody there, or can't stop any more? `comes`: is an agent about to go over?
export type User = { holds(c: Live, bars: Barriers): boolean; comes?(c: Live, bars: Barriers, seconds: number): boolean };

export class Barriers {
  readonly all: Live[] = [];
  readonly users: User[] = [];
  private cols = 1;
  private readonly of = new Map<number, Live>(); //    by street cell
  private readonly gates = new Map<number, { c: Live; g: Gate }[]>(); // by street cell, inside or outside
  private readonly backs = new Map<string, number>(); // by a lane's gate
  private blocked: ReturnType<typeof bedsOf> = () => false;

  constructor(cols: number, crossings: Crossing[], track: Scenery['track']) { this.set(cols, crossings, track); }

  // The city as it is after it grew: a crossing that was there stays as it is.
  set(cols: number, crossings: Crossing[], track: Scenery['track']): void {
    const before = new Map(this.of);
    this.cols = cols; this.blocked = bedsOf(track);
    this.all.length = 0; this.of.clear(); this.gates.clear(); this.backs.clear();
    for (const plan of crossings) {
      const was = plan.cells.map(i => before.get(i)).find(b => b), c: Live = { up: 1, closing: false, shut: false, flashed: 0, called: false, near: false, asked: 0, ...was, plan };
      this.all.push(c);
      for (const i of plan.cells) this.of.set(i, c);
      for (const g of plan.gates) {
        this.backs.set(`${g.from}>${g.to}`, g.back);
        for (const i of [g.from, g.to]) this.gates.set(i, [...this.gates.get(i) ?? [], { c, g }]);
      }
    }
  }

  // ---------- where ----------

  private cell(p: Point): number { return Math.floor(p.y / CELL) * this.cols + Math.floor(p.x / CELL); }
  // The crossing whose arms have this place between them.
  at(p: Point): Live | undefined {
    const i = this.cell(p), c = this.of.get(i), gates = this.gates.get(i);
    if (!gates) return c;
    const past = ({ edge, way, line }: Gate) => (p.x - edge.x) * way.x + (p.y - edge.y) * way.y > line;
    return c ? gates.every(({ c: o, g }) => o !== c || g.to !== i || past(g)) ? c : undefined : gates.find(({ g }) => g.from === i && past(g))?.c;
  }
  // On the track itself, or nearly.
  onTrack(p: Point): boolean { return this.blocked(p, 0.3); }
  // How far before its first cell a car stops, for this gate of a lane.
  back(gate: string): number { return this.backs.get(gate) ?? 0; }
  on(cell: number): Live | undefined { return this.of.get(cell); }

  // ---------- who may go ----------

  // No car may set off over this street cell now.
  bars(cell: number): boolean { const c = this.of.get(cell); return !!c && (c.closing || c.up < PASSES); }
  // Somebody on foot who goes from here to there has to wait.
  stops(from: Point, to: Point): boolean {
    const c = this.at(to);
    if (!c || !(c.closing || c.up < PASSES)) return false;
    return this.at(from) !== c || (c.up < 1 && this.onTrack(to) && !this.onTrack(from));
  }

  // ---------- trains ----------

  // A train is on its way, or on it. `near`: it couldn't stop before it any more.
  call(c: Live, near: boolean): void { c.called = true; c.near ||= near; }

  // After the trains have moved.
  update(dt: number): void {
    for (const c of this.all) {
      // An agent goes first while the train can still stop, also one that stands there: between two trains it opens for them.
      const wait = c.called && !c.near && c.asked < PATIENCE && this.users.some(u => u.comes?.(c, this, SOON));
      c.asked = !c.called ? 0 : wait ? c.asked + dt : c.asked;
      c.closing = c.called && !wait;
      c.called = c.near = false;
      if (!c.closing) { c.shut = false; c.flashed = 0; c.up = Math.min(1, c.up + dt / UP); continue; }
      c.flashed += dt;
      if (c.shut || c.flashed < WARN) continue;
      const free = !this.users.some(u => u.holds(c, this));
      c.up = Math.max(0, Math.min(1, c.up + (free ? -dt / DOWN : dt / UP)));
      c.shut = free && c.up === 0;
    }
  }
  // As the page opens: down already where a train is.
  start(): void { for (const c of this.all) if (c.called && !this.users.some(u => u.holds(c, this))) { c.up = 0; c.flashed = WARN; c.closing = c.shut = true; } }
}
