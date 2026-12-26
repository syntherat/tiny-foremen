// Where cars park in a new city, and how they get in and out (docs/traffic.md): the kerb bays, and the
// car parks beside a street. Worked out from the streets and never saved.
//
//   a space   where one car stands, nose out, and its way in and way out: a few legs, some driven backwards
//   a place   one bay or car park; in a car park one car moves at a time
//
// Every way in starts on the lane beside the place and every way out ends on it: right in, right out.
import type { Dir } from '../masterPlan.ts';
import { pieceFor, streetPiece } from '../modernRoads.ts';
import type { Point, Rect } from '../town.ts';
import type { Lanes, Path } from './lanes.ts';
import { spotAt } from './lanes.ts';
import { CELL } from './planGrid.ts';
import type { Scenery } from './scenery.ts';
import { TURN_OF } from './turned.ts';
import type { CityView } from './view.ts';

export type Leg = { line: Point[]; at: number[]; long: number; back: boolean; waits?: boolean }; // back: in reverse; waits: for a gap in the traffic first
export type Lane = { path: Path; s: number };
export type Stretch = { from: number; to: number } | undefined; // of the lane, in tiles from where a way leaves or joins it
export type Way = {
  legs: Leg[];
  lane: Lane; before?: Path; //          where it leaves or joins the lane, and the path before that one
  chain: { path: Path; at: number }[]; // the lane on both sides of there: a car on `path` is `at` + its s away
  over: Space[]; //                      spaces it sweeps across, which must be empty
  slow: boolean; //                      out: with hardly any room to stop before a junction
  sweep: Stretch[][]; //                 for each leg, every STEP along it: what it still needs of the lane from there on
};
export type Space = { id: string; place: Place; at: Point; way: Point; truck: boolean; in?: Way; out?: Way }; // without ways nobody can get there
export type Place = { id: string; kerb: boolean; spaces: Space[]; own?: Yard };
// In front of a station or a hospital: only its own cars stand there. plot: all of its land, behind: without the forecourt, in tiles.
export type Yard = { kind: OwnCar; plot: Rect; behind: Rect };
export type OwnCar = 'police' | 'ambulance' | 'fire-engine';

export const BODY = { car: { long: 1.36, wide: 0.6 }, truck: { long: 2.02, wide: 0.66 } }; // the biggest that park, in tiles
const SLIDE = { car: 2.5, truck: 3 };   //  how far along the kerb a car slides in or out
const HALF = CELL / 2, ASIDE = 1.11; //                      from the street's middle to a bay's
const TO: Record<Dir, Point> = { N: { x: 0, y: -1 }, E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 } };

export const spin = ({ x, y }: Point, turn: number): Point => { for (let k = 0; k < turn; k++) [x, y] = [y, -x]; return { x, y }; };
// ---------- the ways, drawn in the car park's own tiles ----------

// A pen that moves like a car: forwards or back, in a straight line or a quarter circle.
class Pen {
  legs: Leg[] = [];
  private line: Point[];
  private back = false;
  at: Point; way: Point; // way: where the car's nose points
  constructor(at: Point, way: Point) { this.at = at; this.way = way; this.line = [at]; }
  private to(p: Point): void { if (Math.hypot(p.x - this.at.x, p.y - this.at.y) > 1e-6) { this.line.push(p); this.at = p; } }
  gear(back: boolean): this { if (back !== this.back) { this.end(); this.back = back; } return this; }
  end(waits = false): this { if (this.line.length > 1) this.legs.push({ ...leg(this.line, this.back) }); this.line = [this.at]; if (waits) this.waiting = this.legs.length; return this; }
  private waiting = -1;
  go(n: number): this { const s = this.back ? -1 : 1, k = Math.max(1, Math.ceil(n / 0.15)), a = this.at; for (let i = 1; i <= k; i++) this.to({ x: a.x + this.way.x * s * n * i / k, y: a.y + this.way.y * s * n * i / k }); return this; }
  // Up to where the car is level with this line across its way.
  until(axis: 'x' | 'y', v: number): this { return this.go(Math.max(0, (v - this.at[axis]) * this.way[axis] * (this.back ? -1 : 1))); }
  // A quarter circle, with the wheels to the nose's right (1) or its left (-1).
  turn(r: number, steer: 1 | -1): this {
    const s = this.back ? -1 : 1, side = steer * s, w = this.way, q = { x: -w.y * side, y: w.x * side }, a = this.at, n = Math.ceil(r * 1.6 / 0.12);
    for (let i = 1; i <= n; i++) { const t = i / n * Math.PI / 2; this.to({ x: a.x + (w.x * s * Math.sin(t) + q.x * (1 - Math.cos(t))) * r, y: a.y + (w.y * s * Math.sin(t) + q.y * (1 - Math.cos(t))) * r }); }
    this.way = { x: q.x * s, y: q.y * s };
    return this;
  }
  // Smoothly over to a place, with the nose pointing the same way at its end.
  over(p: Point, way = this.way): this {
    const s = this.back ? -1 : 1, a = this.at, d = this.way, long = Math.hypot(p.x - a.x, p.y - a.y), far = long * (Math.abs(d.x * way.x + d.y * way.y) < 0.2 ? 0.39 : 0.42), n = Math.ceil(long / 0.12); // 0.39: a quarter circle
    const b = { x: a.x + d.x * s * far, y: a.y + d.y * s * far }, c = { x: p.x - way.x * s * far, y: p.y - way.y * s * far };
    for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; this.to({ x: u ** 3 * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t ** 3 * p.x, y: u ** 3 * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t ** 3 * p.y }); }
    this.way = way;
    return this;
  }
  done(): Leg[] { this.end(); if (this.waiting >= 0 && this.legs[this.waiting]) this.legs[this.waiting]!.waits = true; return this.legs; }
}
function leg(line: Point[], back: boolean): Leg {
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y));
  return { line, at, long: at.at(-1)!, back };
}

const N = { x: 0, y: -1 }, S = { x: 0, y: 1 }, W = { x: -1, y: 0 }, E = { x: 1, y: 0 };
const TIGHT = 0.9, ROUND = 1.1; // turning circles inside

// A stall, and its ways. `Join`: where on the lane a way starts or ends, and which way the lane heads there.
type Join = { at: Point; way: Point };
type Stall = { x: number; z: number; way: Point; drive: number; court: boolean; in: (j: Join) => Pen; out: (j: Join) => Pen }; // drive: where it leaves the street, court: by a drive
const REVERSE = 1.2, NARROW = 0.74; // turning circles on the street: into a space beside it, and the tightest ever
const mouthOf = ({ at: { x, y } }: Join, edge: number, drive: number) => y - Math.max(0.85, Math.min(1.25, y - edge, Math.max(0.85, Math.abs(x - drive)))); // how far in the turn off a lane ends
// Straight off the street: a little past it, then backwards in.
function beside(x: number, z: number): Stall {
  const line = (j: Join) => Math.min(1.35, j.at.y - 0.9);
  return { x, z, way: S, drive: x, court: false, in: j => new Pen(j.at, j.way).gear(true).over({ x, y: line(j) }, S).until('y', z), out: j => new Pen({ x, y: z }, S).until('y', line(j) - 0.55).end(true).until('y', line(j)).over(j.at, j.way) };
}
// Into the car park by its drive at x = drive, and out by it again.
function court(edge: number, drive: number, stall: { x: number; z: number; way: Point }, enter: (p: Pen) => Pen, leave: (p: Pen) => Pen): Stall {
  return { ...stall, drive, court: true,
    in: j => enter(new Pen(j.at, j.way).over({ x: drive, y: mouthOf(j, edge, drive) }, N)).until('y', stall.z).until('x', stall.x),
    out: j => leave(new Pen({ x: stall.x, y: stall.z }, stall.way)).until('y', edge - 0.75).end(true).until('y', mouthOf(j, edge, drive)).over(j.at, j.way) };
}
// The tightest turn on the piece of a way that is on the street, in tiles.
function tightest(l: Leg): number {
  let r = 99;
  for (let i = 3; i < l.line.length - 3; i++) {
    const a = l.line[i - 3]!, b = l.line[i]!, c = l.line[i + 3]!, u = Math.atan2(b.y - a.y, b.x - a.x), v = Math.atan2(c.y - b.y, c.x - b.x), d = Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u)));
    if (d > 0.01) r = Math.min(r, (l.at[i + 3]! - l.at[i - 3]!) / 2 / d);
  }
  return r;
}
// The big ones: a drive in the middle, an aisle across, a row of spaces on each side of it.
// `more`: spaces down the middle too, with an aisle on each side of them, where the car park is deep enough:
// one row at 3 cells, two back to back at 4. to: where their noses point, 1 the street.
export function rowsOf(w: number, d: number, more = false): { back: number[]; front: number[]; middle: { x: number; z: number; to: 1 | -1 }[]; z: number; aisle: number } {
  const half = w * CELL / 2, back: number[] = [], front: number[] = [], deep = more ? d : 2;
  for (let x = 0.5; x + TIGHT + 0.68 <= half - 0.4; x++) back.push(-x, x);
  for (let x = 1.9; x + TIGHT + 0.68 <= half + 0.05; x++) front.push(-x, x);
  const z = d * CELL / 2 - (deep === 3 ? 0.95 : 1.05);
  // A single row faces the back aisle on one side of the drive, and the front one on the other.
  const middle = deep >= 4 ? front.flatMap(x => [{ x, z: -0.75, to: -1 as const }, { x, z: 0.75, to: 1 as const }]) : deep === 3 ? front.map(x => ({ x, z: 0, to: x > 0 ? 1 as const : -1 as const })) : [];
  return { back, front, middle, z, aisle: deep >= 4 ? 2.95 : deep === 3 ? z / 2 : 0 };
}
export function rows(w: number, d: number, more = false): Stall[] {
  const { back, front, middle, z, aisle } = rowsOf(w, d, more), edge = d * CELL / 2;
  return [...back.map(x => [x, -z, S, -aisle] as const), ...middle.map(m => [m.x, m.z, m.to > 0 ? S : N, m.to * aisle] as const), ...front.map(x => [x, z, N, aisle] as const)].map(([x, at, way, a]) => {
    const right = x > 0 ? 1 : -1, near = at === -z && Math.abs(x) < 2;
    return court(edge, 0, { x, z: at, way },
      // Up the drive, along the aisle past the space, and back into it.
      p => p.until('y', a + TIGHT).turn(TIGHT, right).until('x', x + right * TIGHT).gear(true).turn(TIGHT, way === S ? (right > 0 ? 1 : -1) : (right > 0 ? -1 : 1)),
      p => near ? p.go(0.45).over({ x: 0, y: a ? a + 1.6 : Math.min(edge - 0.9, 1.9) }) : p.until('y', a + (way === S ? -TIGHT : TIGHT)).turn(TIGHT, (way === S) === (right > 0) ? 1 : -1).until('x', right * TIGHT).turn(TIGHT, right > 0 ? -1 : 1));
  });
}
// The big ones' sizes.
export const LOTS: Record<string, [w: number, d: number]> = { lot0: [3, 2], lot1: [5, 3], lot2: [7, 4] };
// The parking of a stadium (docs/events.md): pieces that lie against it and each other and share one surface. A wing along
// each side of it, with a walk between, and at its front a piece on each side of the main walk. w, d: the piece, in cells;
// lot: the part of it that is parking; at: that part's middle, from the piece's; join: the end (-1 left, 1 right, as seen
// from inside with the street in front) where the next piece begins.
export type Fans = { w: number; d: number; lot: [w: number, d: number]; at: Point; join: 1 | -1; wing: boolean };
const wing = (w: number, d: number, join: 1 | -1): Fans => ({ w, d, lot: [w, d - 1], at: { x: 0, y: 0.5 }, join, wing: true });
const half = (lot: number, join: 1 | -1, walk = 1): Fans => ({ w: lot + walk, d: 3, lot: [lot, 3], at: { x: join * walk / 2, y: 0 }, join, wing: false }); // walk: its share of the main one
export const FANS: Record<string, Fans> = { wingl0: wing(12, 5, -1), wingl1: wing(11, 5, -1), wingl2: wing(7, 5, -1), wingr0: wing(12, 5, 1), wingr1: wing(11, 5, 1), wingr2: wing(7, 5, 1),
  midl0: wing(10, 5, -1), midr0: wing(10, 5, 1), sidel0: wing(9, 4, -1), sidel1: wing(8, 3, -1), sider0: wing(9, 4, 1), sider1: wing(8, 3, 1), frontl0: half(4, 1), frontl1: half(3, 1), frontr0: half(4, -1), frontr1: half(3, -1), frontr2: half(3, -1, 0) };
// Every fifth space of the rows in the middle is a bed with a tree.
export const planted = ({ lot: [w, d] }: Fans): number[] => { if (d < 3) return []; const { front } = rowsOf(w, d, true); return front.filter(x => x > 0).filter((_, i, all) => i % 5 === 2 && all.length > 4).flatMap(x => [-x, x]); };
function fanStalls(f: Fans): Stall[] {
  const { x: dx, y } = { x: f.at.x * CELL, y: f.at.y * CELL }, beds = planted(f), here = (p: Point) => ({ x: p.x + dx, y: p.y + y });
  const inner = (j: Join): Join => ({ at: { x: j.at.x - dx, y: j.at.y - y }, way: j.way });
  const move = (p: Pen): Pen => { const legs = p.done().map(l => ({ ...l, line: l.line.map(here) })); p.done = () => legs; return p; };
  return rows(...f.lot, true).filter(s => !(Math.abs(s.z) < 1 && beds.includes(s.x))).map(s => ({ ...s, x: s.x + dx, z: s.z + y, drive: s.drive + dx, in: j => move(s.in(inner(j))), out: j => move(s.out(inner(j))) }));
}
export const STALLS: Record<string, { d: number; stalls: Stall[] }> = {
  'parking-pocket': { d: 1, stalls: [beside(-0.63, -0.2), beside(0.63, -0.2)] },
  'parking-side': { d: 1, stalls: [beside(1.86, 0)] },
  'parking-lane': { d: 2, stalls: [-0.67, 0.55, 1.76].map(z => court(3, 0.95, { x: -0.57, z, way: E },
    p => p.until('y', z - ROUND).gear(true).turn(ROUND, 1), p => p.until('x', 0.95 - ROUND).turn(ROUND, 1))) },
  'parking-solar': { d: 2, stalls: [1.89, 0.63, -0.63].map(x => court(3, 1.9, { x, z: -1.53, way: S },
    p => p.until('y', 0.5 + ROUND).turn(ROUND, -1).until('x', x - ROUND).gear(true).turn(ROUND, -1), p => p.go(0.4).over({ x: 1.9, y: 2.2 }))) },
  'parking-rear': { d: 2, stalls: [0.675, -0.585].map(x => court(3, 2, { x, z: -1.59, way: S },
    p => p.until('y', ROUND - 0.05).turn(ROUND, -1).until('x', x - ROUND).gear(true).turn(ROUND, -1),
    p => x > 0 ? p.go(0.25).over({ x: 2, y: 1.1 }) : p.until('y', -ROUND - 0.05).turn(ROUND, -1).until('x', 2 - ROUND).turn(ROUND, 1))) },
  ...Object.fromEntries(Object.entries(LOTS).map(([id, [w, d]]) => [id, { d, stalls: rows(w, d, true) }])),
  ...Object.fromEntries(Object.entries(FANS).map(([id, f]) => [id, { d: f.d, stalls: fanStalls(f) }])),
};

// On a dirt road nobody painted any lines: the same spaces, but everybody stands a bit askew, the same way every time.
// The last stretch of a way in, and the first of a way out, bends to where the car really stands.
function askew(s: Stall, n: number, most: number): Stall {
  const luck = (k: number) => { const v = Math.sin((n + 1) * 12.9898 + k * 78.233) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
  const a = most * (n % 2 ? 1 : -1) * (0.45 + 0.55 * Math.abs(luck(1))) * (luck(2) > -0.4 ? 1 : -0.6), x = s.x + luck(3) * 0.05 + s.way.x * Math.abs(luck(4)) * 0.14, z = s.z + luck(3) * 0.05 * Math.abs(s.way.x) + s.way.y * Math.abs(luck(4)) * 0.14;
  const bend = (l: Leg, end: boolean): Leg => {
    const far = Math.min(1.3, l.long);
    return { ...leg(l.line.map((p, i) => {
      const u = Math.min(1, (end ? l.long - l.at[i]! : l.at[i]!) / far), w = 1 - u * u * (3 - 2 * u), c = Math.cos(a * w), d = Math.sin(a * w), px = p.x - s.x, py = p.y - s.z;
      return { x: s.x + px * c - py * d + (x - s.x) * w, y: s.z + px * d + py * c + (z - s.z) * w };
    }), l.back), ...(l.waits ? { waits: true } : {}) };
  };
  const bent = (p: Pen, end: boolean): Pen => { const legs = p.done(), i = end ? legs.length - 1 : 0; legs[i] = bend(legs[i]!, end); p.done = () => legs; return p; };
  return { ...s, x, z, way: { x: s.way.x * Math.cos(a) - s.way.y * Math.sin(a), y: s.way.x * Math.sin(a) + s.way.y * Math.cos(a) }, in: j => bent(s.in(j), true), out: j => bent(s.out(j), false) };
}
// The car parks as they are on a dirt road (scripts/render/parkingDirt.ts draws them). The office side bay and the
// workshop court are modern buildings, which never stand on one.
export const DIRT: Record<string, { d: number; stalls: Stall[] }> = Object.fromEntries(['parking-pocket', 'parking-lane', 'parking-solar', ...Object.keys(LOTS)].map(id => {
  const { d, stalls } = STALLS[id]!;
  return [id, { d, stalls: stalls.map((s, n) => askew(s, n, id in LOTS ? d > 2 ? 0.17 : 0.2 : 0.3)) }];
}));
for (const [id, look] of Object.entries(DIRT)) STALLS['dirt-' + id] = look;

// The street cell a car park's drive comes out at. rect: in tiles.
export function gateOf(design: string, rect: Rect, turn: number, cols: number): number {
  const { d, stalls } = STALLS[design]!, at = spin({ x: design.endsWith('pocket') ? 0 : stalls[0]!.drive / CELL, y: d / 2 + 0.5 }, turn);
  return Math.floor((rect.y + rect.h / 2) / CELL + at.y) * cols + Math.floor((rect.x + rect.w / 2) / CELL + at.x);
}

// Where they stand, along the front of each design from its middle, in cells, nose to the left as you face it: clear
// of its doors, its canopy and its sign.
const YARDS: Record<string, { kind: OwnCar; at: number[] }> = {
  police0: { kind: 'police', at: [-0.48] }, police1: { kind: 'police', at: [-0.96] }, police2: { kind: 'police', at: [-1.2, -0.63] },
  fire0: { kind: 'fire-engine', at: [-0.72] }, fire1: { kind: 'fire-engine', at: [-0.96] }, fire2: { kind: 'fire-engine', at: [-1.35, -0.45] },
  hospital0: { kind: 'ambulance', at: [-0.96] }, hospital1: { kind: 'ambulance', at: [-1.2] }, hospital2: { kind: 'ambulance', at: [-1.44, -0.87] },
};
const DEEP = 1.5, BACK = 0.78; //         tiles: a forecourt, and from its front edge to the middle of who stands there
const SIDLE = 0.45; // tiles between two places tried along a front
const SHUNT = 0.3; //  and between two lengths of backing up there
const driven = (s: Space) => [...s.in!.legs, ...s.out!.legs].reduce((n, l) => n + l.long, 0);
export const hasYard = (design: string) => design in YARDS;

// Where a drive comes out at a bend or at a street's end, the street opens towards it, as at a junction. Only
// how it looks: its links, and with them the traffic, stay.
const TOWARDS: Dir[] = ['N', 'W', 'S', 'E']; // the way from the street into a car park of this turn
export function openGates(lots: { design: string; rect: Rect; turn: number }[], streets: Scenery['streets'], cols: number): void {
  const at = new Map(streets.map(s => [s.cy * cols + s.cx, s]));
  for (const { design, rect, turn } of lots) if (design in STALLS) {
    const s = at.get(gateOf(design, rect, turn, cols)), side = TOWARDS[turn]!;
    if (!s || s.links.has(side) || !/-(bend|end-round)$/.test(s.piece.id)) continue;
    const links = new Set([...s.links, side]);
    s.piece = s.surface === 'gravel' ? streetPiece({ ...s, links }) : pieceFor(links);
  }
}

// Which of the two looks a car park has: dirt while the road its drive meets is, paved from then on. Never saved.
// With no road at its drive, any paved street beside it will do. rect: in tiles.
export function surfaceOf(streets: Scenery['streets'], cols: number): (design: string, rect: Rect, turn: number) => string {
  const dirt = new Map(streets.map(s => [s.cy * cols + s.cx, s.piece.id.startsWith('made-gravel-')]));
  return (design, rect, turn) => {
    if (!(design in DIRT)) return design;
    const x = rect.x / CELL, y = rect.y / CELL, w = rect.w / CELL, h = rect.h / CELL;
    let is = dirt.get(gateOf(design, rect, turn, cols));
    if (is === undefined) for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) if (i < 0 || j < 0 || i === w || j === h) { const q = dirt.get((y + j) * cols + x + i); if (q !== undefined) is = (is ?? true) && q; }
    return is ? 'dirt-' + design : design;
  };
}

// ---------- on the map ----------

const along = (p: Path, s: number) => spotAt(p, s);
export const STEP = 0.12; //  tiles between the places looked at along a way
const OVER = 0.3; //         tiles a car that comes out may stand over the edge of a junction
const REACH = 5, WIDE = 0.36; // how much of the lane a way can need, and how far to the side of it a car there reaches
const tangent = ({ path, s }: Lane): Point => { const a = along(path, Math.max(0, s - 0.1)), b = along(path, Math.min(path.long, s + 0.1)), d = Math.hypot(b.x - a.x, b.y - a.y); return { x: (b.x - a.x) / d, y: (b.y - a.y) / d }; };

// Worked out once for a city: the road works ask for them too, and the parked cars (roadWorks.ts, parkers.ts).
const known = new WeakMap<Lanes, { view: object; scenery: object; places: Place[] }>();
export function placesOf(view: Pick<CityView, 'cols' | 'bays' | 'sites'>, scenery: Pick<Scenery, 'streets' | 'stations'>, lanes: Lanes): Place[] {
  const had = known.get(lanes);
  if (had?.view === view && had.scenery === scenery) return had.places;
  const places = workOut(view, scenery, lanes);
  known.set(lanes, { view, scenery, places });
  return places;
}
// They were worked out on another thread, together with these lanes.
export const placesAre = (places: Place[], view: object, scenery: object, lanes: Lanes): void => { known.set(lanes, { view, scenery, places }); };
function workOut(view: Pick<CityView, 'cols' | 'bays' | 'sites'>, scenery: Pick<Scenery, 'streets' | 'stations'>, lanes: Lanes): Place[] {
  const { cols } = view, into = new Map<string, Path[]>(), places: Place[] = [];
  const calm = new Set<Path['kind']>(['street', 'bend', 'back']), plain = (p: Path | undefined) => p && calm.has(p.kind) && !lanes.junctions.has(p.cell) ? p : undefined; // no junction, flyover or map's edge
  const through = new Map<number, Path[]>(); // the calm lanes through each cell
  for (const p of lanes.paths.values()) if (plain(p)) { into.set(p.to, [...into.get(p.to) ?? [], p]); through.set(p.cell, [...through.get(p.cell) ?? [], p]); }
  const all = new Map<number, Path[]>(); // every lane through each cell
  for (const p of lanes.paths.values()) { const list = all.get(p.cell); if (list) list.push(p); else all.set(p.cell, [p]); }
  const leaving = new Map<string, Path[]>(); // the ways out of junctions, by the gate they end at, straight on first
  for (const p of lanes.paths.values()) if (p.kind === 'junction') { const list = leaving.get(p.to) ?? []; if (p.turn) list.push(p); else list.unshift(p); leaving.set(p.to, list); }
  // This far along a lane, from the start of a path: on it, or on the ones before and after.
  const find = (path: Path, s: number): Lane | undefined => {
    let p: Path | undefined = path;
    while (p && s < 0) { p = into.get(p.from)?.[0]; if (p) s += p.long; }
    while (p && s > p.long) { s -= p.long; p = plain(lanes.gates.get(p.to)?.[0]); }
    return p && { path: p, s };
  };
  // The same in the junction it comes out of, if there is one that close behind.
  const behind = (l: Lane, by: number): Lane | undefined => {
    let { path, s } = l;
    for (s += by; s < 0;) { const p = into.get(path.from)?.[0]; if (!p) { const j = leaving.get(path.from)?.[0]; return j && s + j.long >= 0 ? { path: j, s: s + j.long } : undefined; } path = p; s += p.long; }
    return undefined;
  };
  // Does this piece of a way get in the way of those going the other way? At a dead end they are on the same lane.
  const crosses = (l: Leg, { path }: Lane): boolean => path.kind !== 'back' && near4(path.cell).some(c => (all.get(c) ?? []).some(q => q !== path && q.kind !== 'back' && !linked(path, q) && q.line.some(b => l.line.some(a => Math.hypot(a.x - b.x, a.y - b.y) < 0.68))));
  const near4 = (c: number) => [c, c - 1, c + 1, c - cols, c + cols], linked = (p: Path, q: Path) => p.to === q.from || q.to === p.from;
  // Everything about a way but its legs. After one out the car's nose must be short of the next junction, or hardly over its line.
  const wayOf = (legs: Leg[], lane: Lane, toward: Point, truck: boolean, out: boolean): Way | undefined => {
    const size = BODY[truck ? 'truck' : 'car'], chain: Way['chain'] = [], side: (number | undefined)[] = [], spots: { o: number; x: number; y: number }[] = [], at = along(lane.path, lane.s);
    if (out && !find(lane.path, lane.s + size.long / 2 - OVER)) return undefined;
    let bent = false;
    for (let o = -REACH; o <= REACH + 1e-6; o += 0.25) { // how far the lane is to the side of a straight line
      const l = find(lane.path, lane.s + o) ?? behind(lane, o), p = l && along(l.path, l.s);
      side.push(p && (p.y - at.y) * toward.x - (p.x - at.x) * toward.y);
      if (p) { spots.push({ o, x: p.x - at.x, y: p.y - at.y }); if (Math.abs((p.x - at.x) * toward.x + (p.y - at.y) * toward.y - o) > 0.15) bent = true; }
      if (l && !chain.some(c => c.path === l.path)) chain.push({ path: l.path, at: o - l.s });
    }
    const start = chain[0]!; // everybody else who comes out of the junction behind it
    for (const p of leaving.get(start.path.to) ?? []) if (p !== start.path && start.path.kind === 'junction') chain.push({ path: p, at: start.at + start.path.long - p.long });
    const need = (o: number) => { still = still ? { from: Math.min(still.from, o), to: Math.max(still.to, o) } : { from: o, to: o }; };
    const sweep: Stretch[][] = [];
    let still: Stretch;
    for (let n = legs.length - 1; n >= 0; n--) {
      const l = legs[n]!, list: Stretch[] = [];
      for (let k = Math.ceil(l.long / STEP); k >= 0; k--) {
        const { at: c, way } = poseOn(l, k * STEP), close = bent ? spots.filter(q => Math.hypot(c.x - at.x - q.x, c.y - at.y - q.y) < size.long / 2 + 0.7) : spots;
        if (!close.length) { list[k] = still; continue; }
        for (let u = -1; u <= 1.001; u += 0.2) for (const w of [-1, 0, 1]) {
          const a = u * size.long / 2, b = w * size.wide / 2, x = c.x + way.x * a - way.y * b - at.x, y = c.y + way.y * a + way.x * b - at.y;
          if (bent) { for (const q of close) if (Math.hypot(x - q.x, y - q.y) < WIDE) need(q.o); continue; } // round a bend or a dead end
          const o = x * toward.x + y * toward.y, to = side[Math.round((o + REACH) / 0.25)];
          if (to !== undefined && Math.abs(y * toward.x - x * toward.y - to) < WIDE) need(o);
        }
        list[k] = still;
      }
      sweep[n] = list;
      if (l.waits) still = undefined; // till then it stands clear of the lane
    }
    const before = into.get(lane.path.from)?.[0] ?? leaving.get(lane.path.from)?.[0];
    return { legs, lane, ...(before ? { before } : {}), chain, over: [], slow: out && !find(lane.path, lane.s + size.long / 2 + 0.6), sweep };
  };
  // The lane through a cell that goes this way.
  const laneOf = (cell: number, way: Point) => plain(lanes.paths.get(`${cell - way.x - way.y * cols}>${cell}>${cell + way.x + way.y * cols}`));

  const streets = new Map(scenery.streets.map(s => [s.cy * cols + s.cx, s]));
  for (const bay of view.bays ?? []) {
    const s = streets.get(bay.cell);
    if (!s || !/^made-bay-\d/.test(s.piece.id)) continue; // its street has changed since
    const side = TO[bay.side], way = { x: side.y, y: -side.x }, truck = bay.use === 'loading', mid = { x: (s.cx + 0.5) * CELL + side.x * ASIDE, y: (s.cy + 0.5) * CELL + side.y * ASIDE };
    const place: Place = { id: 'bay-' + bay.cell, kerb: true, spaces: [] }, lane = laneOf(bay.cell, way);
    for (const u of truck ? [0] : [-0.67, 0.67]) {
      const at = { x: mid.x + way.x * u, y: mid.y + way.y * u }, space: Space = { id: `${place.id}/${u}`, place, at, way, truck }, slide = SLIDE[truck ? 'truck' : 'car'];
      const from = lane && find(lane, CELL / 2 + u - slide), to = lane && find(lane, CELL / 2 + u + slide);
      const into = from && wayOf(new Pen(along(from.path, from.s), tangent(from)).over(at, way).done(), from, way, truck, false), legs = to && new Pen(at, way).over(along(to.path, to.s), tangent(to)).done();
      if (legs) legs[0]!.waits = true;
      const back = to && wayOf(legs!, to, way, truck, true);
      if (into && back) { space.in = into; space.out = back; }
      place.spaces.push(space);
    }
    places.push(place);
  }

  const look = surfaceOf(scenery.streets, cols), lots = [...view.sites.map(s => ({ id: s.id, design: s.design, turn: TURN_OF[s.front], rect: { x: s.rect.x * CELL, y: s.rect.y * CELL, w: s.rect.w * CELL, h: s.rect.h * CELL } })),
    ...scenery.stations.map(s => ({ id: `${s.id}@${s.x},${s.y}`, design: s.id, turn: s.turn, rect: s.rect }))].filter(l => l.design in STALLS).map(l => ({ ...l, design: look(l.design, l.rect, l.turn) }));
  for (const { id, design, turn, rect } of lots) {
    const { d, stalls } = STALLS[design]!, mid = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }, place: Place = { id, kerb: false, spaces: [] };
    const out = (p: Point) => { const q = spin(p, turn); return { x: mid.x + q.x, y: mid.y + q.y }; }, home = (p: Point) => spin({ x: p.x - mid.x, y: p.y - mid.y }, (4 - turn) % 4);
    const placed = (legs: Leg[]) => legs.map(l => ({ ...l, line: l.line.map(out) }));
    const turnBack = (p: Point) => spin(p, (4 - turn) % 4), homeJoin = (l: Lane): Join => ({ at: home(along(l.path, l.s)), way: turnBack(tangent(l)) });
    // Where on the lanes past the front a space's way in leaves, or its way out joins: the smoothest there is.
    // Round a bend, at a dead end, beside a kerb bay: whatever the lane does there.
    const edge = d * CELL / 2, known = new Map<string, Lane | undefined>();
    const joinOf = (stall: Stall, first: boolean): Lane | undefined => {
      const key = `${stall.drive},${stall.court},${first}`;
      if (known.has(key)) return known.get(key);
      const front = out({ x: stall.drive, y: edge + HALF }), cell = Math.floor(front.y / CELL) * cols + Math.floor(front.x / CELL);
      if (!streets.has(cell)) { known.set(key, undefined); return undefined; } // its drive ends in the grass
      let best: Lane | undefined, least = 9;
      const look = (path: Path, s: number): void => {
        if (s < 0.05 || s > path.long) return;
        const lane = { path, s }, j = homeJoin(lane), side = Math.abs(j.at.x - stall.drive), deep = j.at.y - edge;
        if (side > 1.6 || deep < 0.5 || deep > (path.cell === cell ? 3.2 : 2.2)) return; // not across a junction
        if (!first && !find(path, s + BODY.car.long / 2 - OVER)) return;
        const pen = first ? stall.in(j) : stall.out(j), l = first ? pen.done()[0]! : pen.done().at(-1)!, r = tightest(l);
        if (r < NARROW) return;
        const cost = Math.max(0, (stall.court ? 1.05 : REVERSE) - r) * 3 + l.long * 0.1 + (path.cell === cell ? 0 : 0.05);
        if (cost < least && !crosses(placed([l])[0]!, lane)) { least = cost; best = lane; }
      };
      for (const c of near4(cell)) for (const path of through.get(c) ?? []) for (let s = 0.15; s < path.long; s += 0.3) look(path, s);
      if (best) { const { path, s } = best; look(path, s - 0.1); look(path, s + 0.1); }
      known.set(key, best);
      return best;
    };
    stalls.forEach((stall, n) => {
      const space: Space = { id: `${id}/${n}`, place, at: out({ x: stall.x, y: stall.z }), way: spin(stall.way, turn), truck: false };
      place.spaces.push(space);
      const make = (draw: (j: Join) => Pen, first: boolean): Way | undefined => {
        const lane = joinOf(stall, first);
        return lane && wayOf(placed(draw(homeJoin(lane)).done()), lane, tangent(lane), false, !first);
      };
      const way = make(stall.in, true), back = make(stall.out, false);
      if (way && back) { space.in = way; space.out = back; }
    });
    places.push(place);
  }

  // Over from the street to a forecourt beside it, or back: the smoothest way there is from the lanes near by, never
  // across another. `room`: how far it may go along the forecourt past where it stands (ahead) and behind it (behind), for
  // where the street ends at the front or a junction lies there. Then it drives past and backs into its place, or backs
  // up first and then drives off; or it stops in the street just past its place and backs in, as into a kerb bay.
  const swing = (at: Point, way: Point, truck: boolean, cell: number, first: boolean, room?: { ahead: number; behind: number }): Way | undefined => {
    let best: Way | undefined, least = Infinity;
    const shunts = [0], most = room ? first ? room.ahead : room.behind : 0;
    for (let d = SHUNT; d <= most; d += SHUNT) shunts.push(d);
    for (const c of streets.has(cell) ? new Set([cell, cell + 1, cell - 1, cell + cols, cell - cols, cell + 2 * way.x + 2 * way.y * cols, cell - 2 * way.x - 2 * way.y * cols]) : []) for (const path of through.get(c) ?? []) for (let s = 0.1; s < path.long; s += 0.3) {
      const p = along(path, s), t = tangent({ path, s }), same = t.x * way.x + t.y * way.y;
      if (same < (room && path.kind === 'back' ? -0.9 : -0.1)) continue; // at a street's end it may turn right round
      const consider = (legs: Leg[], curve: Leg | undefined, on: number, more: number): void => {
        const r = curve ? tightest(curve) : 0, cost = Math.max(0, 1.6 - r) * 3 + Math.abs(on - 3) + (path.kind === 'back' ? 1 : 0) + more;
        if (!curve || r < NARROW || cost >= least || crosses(curve, { path, s })) return;
        if (!first) curve.waits = true;
        const made = wayOf(legs, { path, s }, t, truck, !first);
        if (made) { best = made; least = cost; }
      };
      for (const d of shunts) {
        if (d >= least) break;
        const to = first ? d : -d, x = at.x + way.x * to, y = at.y + way.y * to, on = ((x - p.x) * way.x + (y - p.y) * way.y) * (first ? 1 : -1);
        if (on < (room ? 0.8 : 1.8) || on > 5) continue;
        const legs = (first ? new Pen(p, t).over({ x, y }, way).gear(true).go(d) : new Pen(at, way).gear(true).go(d).gear(false).over(p, t)).done();
        if (legs.length === (d ? 2 : 1)) consider(legs, legs[first ? 0 : legs.length - 1], on, d);
      }
      const past = (p.x - at.x) * way.x + (p.y - at.y) * way.y;
      if (room && first && same > 0.9 && past >= 1.8 && past <= 4) { const legs = new Pen(p, t).gear(true).over(at, way).done(); if (legs.length === 1) consider(legs, legs[0], past, 1); }
    }
    return best;
  };
  for (const s of view.sites) {
    const yard = YARDS[s.design];
    if (!yard) continue;
    const turn = TURN_OF[s.front], side = TO[s.front], plot = { x: s.rect.x * CELL, y: s.rect.y * CELL, w: s.rect.w * CELL, h: s.rect.h * CELL }, mid = { x: plot.x + plot.w / 2, y: plot.y + plot.h / 2 }, half = (side.x ? plot.w : plot.h) / 2;
    const behind = { x: plot.x - Math.min(0, side.x) * DEEP, y: plot.y - Math.min(0, side.y) * DEEP, w: plot.w - Math.abs(side.x) * DEEP, h: plot.h - Math.abs(side.y) * DEEP };
    const out = (x: number, y: number) => { const q = spin({ x, y }, turn); return { x: mid.x + q.x, y: mid.y + q.y }; }, way = spin(W, turn), truck = yard.kind === 'fire-engine';
    const place: Place = { id: s.id, kerb: false, spaces: [], own: { kind: yard.kind, plot, behind } }, long = side.x ? plot.h : plot.w;
    yard.at.forEach((first, n) => {
      // The place it is drawn for, or else the nearest to it along the front that a car can drive into and out of.
      const free = (x: number) => place.spaces.every(o => Math.abs(o.at.x - out(x, 0).x) * Math.abs(way.x) + Math.abs(o.at.y - out(x, 0).y) * Math.abs(way.y) > (truck ? 2.3 : 1.65));
      const tries = [first * CELL, ...Array.from({ length: Math.floor((long - 3.3) / SIDLE) + 1 }, (_, k) => -long / 2 + 1.25 + k * SIDLE).sort((a, b) => Math.abs(a - first * CELL) - Math.abs(b - first * CELL))].filter(free);
      // `shunts`: only where nothing simpler works. Then the one that is nearest and has the least backing up.
      const find = (x: number, shunts: boolean): Space | undefined => {
        const at = out(x, half - BACK), kerb = out(x, half + HALF), cell = Math.floor(kerb.y / CELL) * cols + Math.floor(kerb.x / CELL), end = long / 2 - (truck ? 1.1 : 0.7), room = shunts ? { ahead: end + x, behind: end - x } : undefined; // its nose is to the left
        const go = swing(at, way, truck, cell, true, room), back = go && swing(at, way, truck, cell, false, room);
        return go && back && { id: `${s.id}/${n}`, place, at, way, truck, in: go, out: back };
      };
      let space: Space | undefined;
      for (const x of tries) if (space = find(x, false)) break;
      if (!space) {
        let least = Infinity;
        for (const x of tries) { const one = find(x, true), cost = one ? driven(one) + Math.abs(x - first * CELL) * 0.5 : Infinity; if (cost < least) { least = cost; space = one; } }
      }
      space ??= tries.length ? { id: `${s.id}/${n}`, place, at: out(tries[0]!, half - BACK), way, truck } : undefined;
      if (space) place.spaces.push(space); // without a way it just stands there
    });
    places.push(place);
  }

  // Which spaces a way sweeps across: those have to be empty.
  const near = new Map<string, Space[]>(), key = (p: Point) => `${Math.floor(p.x / 6)},${Math.floor(p.y / 6)}`;
  for (const p of places) for (const s of p.spaces) near.set(key(s.at), [...near.get(key(s.at)) ?? [], s]);
  for (const p of places) for (const s of p.spaces) for (const way of [s.in, s.out]) {
    if (!way) continue;
    const size = BODY[s.truck ? 'truck' : 'car'], close: Space[] = [];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const o of near.get(key({ x: s.at.x + i * 6, y: s.at.y + j * 6 })) ?? []) if (o !== s) close.push(o);
    for (const l of way.legs) for (let k = 0; k <= l.long; k += 0.12) {
      const me = poseOn(l, k);
      for (const o of close) if (!way.over.includes(o) && Math.hypot(o.at.x - me.at.x, o.at.y - me.at.y) < 2 && touching(me, size, o, BODY[o.truck ? 'truck' : 'car'])) way.over.push(o);
    }
  }
  return places;
}

// Where a car is, this far along a leg, and where its nose points.
export function poseOn(l: Leg, s: number): { at: Point; way: Point } {
  let i = 1;
  while (i < l.at.length - 1 && l.at[i]! < s) i++;
  const t = Math.max(0, Math.min(1, (s - l.at[i - 1]!) / (l.at[i]! - l.at[i - 1]! || 1))), a = l.line[i - 1]!, b = l.line[i]!;
  // Smoothly between the directions of the pieces before and after.
  const dir = (k: number) => { const p = l.line[Math.max(0, k - 1)]!, q = l.line[Math.min(l.line.length - 1, k + 1)]!, d = Math.hypot(q.x - p.x, q.y - p.y) || 1; return { x: (q.x - p.x) / d, y: (q.y - p.y) / d }; };
  const u = dir(i - 1), v = dir(i), x = u.x + (v.x - u.x) * t, y = u.y + (v.y - u.y) * t, d = (Math.hypot(x, y) || 1) * (l.back ? -1 : 1);
  return { at: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, way: { x: x / d, y: y / d } };
}

// Do two cars overlap, by more than a hair?
export function touching(a: { at: Point; way: Point }, sa: { long: number; wide: number }, b: { at: Point; way: Point }, sb: { long: number; wide: number }, by = 0.03): boolean {
  const dx = b.at.x - a.at.x, dy = b.at.y - a.at.y;
  for (const w of [a.way, { x: -a.way.y, y: a.way.x }, b.way, { x: -b.way.y, y: b.way.x }]) {
    const reach = (c: { way: Point }, s: { long: number; wide: number }) => (Math.abs(c.way.x * w.x + c.way.y * w.y) * s.long + Math.abs(-c.way.y * w.x + c.way.x * w.y) * s.wide) / 2;
    if (Math.abs(dx * w.x + dy * w.y) > reach(a, sa) + reach(b, sb) - by) return false;
  }
  return true;
}
