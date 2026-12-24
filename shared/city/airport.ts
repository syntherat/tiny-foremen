// The airports (docs/airport.md). No two cities need have the same one: its kind (how it is laid out), its size,
// how many runways, terminals, hangars and stands, its terminals' shape and its colours all go by the city. One airport
// has one shape of terminal. The main building stands out; what is added as it grows are long low wings out of its side,
// in the same style but never the same building again.
// Each grows through six levels, and every level keeps what stood there or replaces it on the spot. The main building
// comes first and is always the middle one: one side is added at level 5, the other at level 6, and the airfield behind
// grows at the same levels (longer runways, then more of them, taxiways, aprons and hangars).
//
//   shore      two runways side by side towards the sea, terminals in a row, piers out to the planes   55 by 33.4 cells
//   midfield   terminals between runways on both sides, a third later                      54.3 by 43.1
//   cross      a second runway across the first one's end: land in an L                    61.8 by 30.4
//   satellite  one runway; planes stand round discs out on the apron                       58.4 by 27.6
//
// and four whose terminal is a shape of its own, whatever the kind of roof elsewhere (GRAND, scripts/render/grandModels.ts):
//
//   curve      a long bow with three piers         star      arms round one hall
//   horseshoe  bent round a garden                 canopy    one great roof, a long concourse behind
//
// The first level is a village airfield, close together in the middle of all that land: a strip of cut grass with an old
// barn, a shelter and a hut right beside it, a log gate over the track, small propeller planes on the grass
// (scripts/render/villageModels.ts). All of it is taken down when the airport is built.
//
// The street's side works as at a real airport: a one-way road comes in, passes the doors with bays along the kerb to
// stop in, and leaves by its own way out. The car park is a block of its own beyond a planted strip, with its own way
// in and out, crossings on the ground and, once it has storeys, a skywalk to the terminal.
//
// The planes' side keeps real distances: a plane on a taxiway clears one on the runway and the tails of those parked
// (half a span is 1.53), and between tails and taxiway runs the marked road of the fuel trucks, carts and buses. The
// control tower stands on the apron between the gates, with the runways before it.
//
// All of it in the airport's own cells: x along the first runway, y from the sea's side to the street's.
import { noise } from '../noise.ts';
import type { Point } from '../town.ts';

export type AirportLevel = 1 | 2 | 3 | 4 | 5 | 6;
export type PlaneKind = 'light' | 'courier' | 'commuter' | 'jet' | 'airliner' | 'cargo';
export type GrandKind = 'curve' | 'star' | 'horseshoe' | 'canopy';
export type AirportKind = 'shore' | 'midfield' | 'cross' | 'satellite' | GrandKind;
export const KINDS: AirportKind[] = ['shore', 'midfield', 'cross', 'satellite'], GRANDS: GrandKind[] = ['curve', 'star', 'horseshoe', 'canopy'];
export const LEVEL_NAMES = ['Airstrip', 'Airfield', 'Town airport', 'City airport', 'International airport', 'Great hub'] as const;
export const SHAPES = ['garden', 'bird', 'sails', 'crystal', 'bloom', 'ribbon'] as const; // scripts/render/terminalModels.ts
export type TerminalShape = typeof SHAPES[number];
// From a terminal's front towards the street: where the kerb is, the middle of the road past it, the car park, the street.
export const WING_REACH = [1.7, 3.4, 5.7]; // how far a wing comes to meet the main terminal, beyond its own 9.7
export const FRONT = { kerb: 0.8, road: 1.5, wide: 0.8, park: 2.75, deep: 2, street: 5.4 };

type Span = { from: number; to?: number }; // the levels it is there at
export type Runway = Span & { a: Point; b: Point; wide: number; names: [string, string]; at: Partial<Record<AirportLevel, [number, number]>> }; // at: how far along it reaches, from that level on
export type Way = Span & { points: Point[]; wide: number; oneway?: boolean }; // a taxiway, or a road
export type Stand = Span & { id: string; at: Point; turn: number; takes: (level: AirportLevel) => PlaneKind[]; bridge?: number }; // at: its nose; turn: a quarter for each one, 0 with its nose towards +y. bridge: from which level
export type Piece = Span & { id: string; design: string; x: number; y: number; w: number; d: number; turn: number; tilt?: number; dx?: number }; // dx: moved along x once the airport has its size
export type Slab = Span & { x: number; y: number; w: number; h: number; round?: number; dome?: number }; // dome: its two corners towards the sea are this round
export type Airport = { kind: AirportKind; wide: number; deep: number; land: Slab[]; runways: Runway[]; taxi: Way[]; aprons: Slab[]; service: Way[]; stands: Stand[]; pieces: Piece[]; roads: Way[]; parks: Slab[]; gardens: Slab[]; walks: Slab[]; bays: Slab[]; zebras: Slab[]; trees: (Span & Point)[]; street: 'S' | 'W' };
export const now = (s: Span, level: number) => s.from <= level && level <= (s.to ?? 6);

const at = (x: number, y: number): Point => ({ x, y });
const JETS = (level: AirportLevel): PlaneKind[] => level < 3 ? ['commuter'] : level === 3 ? ['jet', 'commuter'] : ['airliner', 'jet'];
export const GATES = [-3.25, 0, 3.25]; // from a terminal's middle

class Field {
  out: Airport;
  private gates = 1; private small = 0; private freight = 1; private n = 0; private parked = 0; edge: number; // edge: where the street begins
  constructor(kind: AirportKind, wide: number, deep: number, street: 'S' | 'W') { this.edge = deep; this.out = { kind, wide, deep, street, land: [], runways: [], taxi: [], aprons: [], service: [], stands: [], pieces: [], roads: [], parks: [], gardens: [], walks: [], bays: [], zebras: [], trees: [] }; }
  // More room at these places (roomier, below). What is added after it is in the new cells.
  room(xs: Cuts, ys: Cuts) { this.out = roomier(this.out, xs, ys); }
  land(from: number, x: number, y: number, w: number, h: number) { this.out.land.push({ from, x, y, w, h }); }
  runway(from: number, a: Point, b: Point, wide: number, names: [string, string], reach: Runway['at'] = {}) { this.out.runways.push({ from, a, b, wide, names, at: reach }); }
  taxi(from: number, ...points: Point[]) { this.out.taxi.push({ from, points, wide: 0.86 }); }
  taxiTo(from: number, to: number, ...points: Point[]) { this.out.taxi.push({ from, to, points, wide: 0.86 }); }
  road(from: number, wide: number, ...points: Point[]) { this.out.roads.push({ from, points, wide }); }
  // Where the apron's own vehicles drive.
  serve(from: number, to: number, ...points: Point[]) { this.out.service.push({ from, to, points, wide: 0.42 }); }
  // The road past the doors, there from one level to another.
  loop(from: number, to: number, ...points: Point[]) { this.out.roads.push({ from, to, points, wide: FRONT.wide, oneway: true }); }
  // What lies before a terminal. front: its face; s: which way the street is.
  before(from: number, x: number, front: number, s: number, first: boolean) {
    const o = this.out, slab = (list: Slab[], f: number, x0: number, y0: number, w: number, h: number, to?: number) => list.push({ from: f, x: x0, y: s > 0 ? front + y0 : front - y0 - h, w, h, ...(to ? { to } : {}) });
    if (first) { slab(o.walks, 2, x - 2.6, -1.7, 5.2, 1.7 + FRONT.kerb, 2); slab(o.walks, 3, x - 3.7, -1.65, 7.4, 1.65 + FRONT.kerb, 3); slab(o.walks, 4, x - 4.85, -1.65, 9.7, 1.65 + FRONT.kerb, 4); }
    const f = first ? 5 : from, b = first ? 2 : from; slab(o.walks, f, x - 4.85, -0.05, 9.7, 0.05 + FRONT.kerb); slab(o.bays, first ? 4 : from, x - 4.4, FRONT.kerb, 8.8, 0.32); if (first) slab(o.bays, 2, x - 2.2, FRONT.kerb, 4.4, 0.32, 3);
    for (const k of first ? [0] : [0, -2.7]) { slab(o.zebras, b, x + k - 0.17, FRONT.kerb, 0.34, FRONT.road + FRONT.wide / 2 - FRONT.kerb); slab(o.walks, b, x + k - 0.17, FRONT.road + FRONT.wide / 2, 0.34, FRONT.park - FRONT.road - FRONT.wide / 2 + 0.05); }
    for (let i = 0; i < 11; i++) { const k = -4.6 + i * 0.92; if (Math.min(Math.abs(k), Math.abs(k + 2.7), Math.abs(k - 1.3)) > 0.4) o.trees.push({ from: b, x: x + k, y: front + s * 2.3 }); }
  }
  // A car park between two x, s: which way the street is from it. storeys: from which level it is a house.
  park(from: number, x: number, y: number, w: number, s: number, storeys: number) {
    const o = this.out; o.parks.push({ from, ...(storeys > from ? { to: storeys - 1 } : {}), x: x - w / 2, y, w, h: FRONT.deep }); if (storeys <= from) o.parks.pop();
    if (storeys < 7) this.piece(Math.max(from, storeys), 'airport-park' + this.parked++, x, y + FRONT.deep / 2, 7.2, FRONT.deep, s > 0 ? 0 : 2);
    if (s) for (const k of [-w / 2 + 0.45, w / 2 - 0.45]) this.road(from, 0.44, at(x + k, s > 0 ? y + FRONT.deep : y), at(x + k, s > 0 ? this.edge : y - 0.6));
  }
  skywalk(from: number, x: number, front: number, s: number) { this.piece(from, 'airport-skywalk', x + 1.3, front + s * 1.49, 0.7, 2.9, s > 0 ? 0 : 2); }
  apron(from: number, x: number, y: number, w: number, h: number, to?: number) { this.out.aprons.push({ from, x, y, w, h, ...(to ? { to } : {}) }); }
  piece(from: number, design: string, x: number, y: number, w: number, d: number, turn = 0, to?: number, tilt?: number) { this.out.pieces.push({ id: `p${this.n++}`, from, design, x, y, w: turn % 2 ? d : w, d: turn % 2 ? w : d, turn, ...(to ? { to } : {}), ...(tilt ? { tilt } : {}) }); }
  // A terminal with its three gates. wall: where the covered ways start; up: its planes towards -y (else +y).
  terminal(from: number, x: number, wall: number, up: boolean, shape: string, first = false, right = true, reach = 1, piers = false) {
    const s = up ? 1 : -1, turn = up ? 0 : 2, put = (f: number, design: string, deep: number, half: number, w: number, to?: number) => this.piece(f, design, x, wall + s * half, w, deep, turn, to);
    if (first) { put(2, 'airport-house', 1.36, 0.68, 3.16, 2); put(3, 'airport-terminal', 1.6, 0.6, 7, 3); put(4, 'airport-great', 1.6, 0.6, 10, 4); }
    if (first) put(5, 'airport-' + shape, 3, 1.5, 9.7); else this.wing(from, x, wall, up, shape, right, reach);
    this.before(from, x, wall + s * 3, s, first); this.skywalk(first ? 5 : from, x, wall + s * 3, s);
    if (!piers) for (const g of GATES) {
      this.out.stands.push({ id: String(this.gates++), from: first && g === 0 ? 2 : Math.max(from, first ? 3 : from), at: at(x + g * s, wall - s * 0.2), turn, takes: JETS, bridge: first && g > 0 ? 4 : Math.max(from, 3) });
      this.piece(first && g > 0 ? 4 : Math.max(from, 3), 'airport-bridge', x + (g + 0.8) * s, wall, 1, 1, turn);
    }
  }
  // right: it goes off to the right (larger x), so it meets the main terminal on its left. reach: which of WING_REACH.
  wing(from: number, x: number, wall: number, up: boolean, shape: string, right: boolean, reach: number) {
    const long = 9.7 + WING_REACH[reach]!, local = up ? right : !right;
    this.piece(from, `airport-${shape}-${local ? 'r' : 'l'}${reach}`, x, wall + (up ? 1.5 : -1.5), long, 3, up ? 0 : 2); this.out.pieces.at(-1)!.dx = (right ? -1 : 1) * WING_REACH[reach]! / 2;
  }
  // Where a covered way reaches a plane with its nose at this place.
  gate(from: number, nose: Point, turn: number) {
    const [x, y] = [[0.8, 0.2], [-0.2, 0.8], [-0.8, -0.2], [0.2, -0.8]][turn]!;
    this.out.stands.push({ id: String(this.gates++), from, at: nose, turn, takes: JETS, bridge: from }); this.piece(from, 'airport-bridge', nose.x + x!, nose.y + y!, 1, 1, turn);
  }
  // A pier out from the terminal at x: two planes on each side, one at its head, a road for the carts behind their tails.
  pier(from: number, x: number, wall: number) {
    this.piece(from, 'airport-pier', x, wall - 3.8, 1.72, 7.6);
    for (const y of [2.2, 5.5]) { const w = 0.42 + 0.2 + (y > 5 ? 0.12 : 0); this.gate(from, at(x - w, wall - y), 3); this.gate(from, at(x + w, wall - y), 1); }
    this.gate(from, at(x, wall - 7.82), 0); for (const s of [-1, 1]) this.serve(from, 6, at(x + s * 4.2, wall - 7), at(x + s * 4.2, wall - 0.8));
  }
  // Places for the small planes, before a hangar.
  // first: the airport's oldest, with a way of its own to the runway (at strip) until there are taxiways.
  hangar(from: number, x: number, wall: number, up: boolean, planes: number, first = false, strip = 0) {
    const s = up ? 1 : -1, turn = up ? 0 : 2; if (first) this.taxiTo(2, 2, at(x, wall - 1.5), at(x, strip));
    this.piece(from, 'airport-hangar', x, wall + s * 0.9, 3.2, 1.8, turn);
    for (let i = 0; i < planes; i++) this.out.stands.push({ id: 'ABCDEGHJKLMNPQRS'[this.small++]!, from, at: at(x + (i - (planes - 1) / 2) * 1.62, wall - s * 0.35), turn, takes: () => ['courier', 'light'] });
  }
  cargo(from: number, x: number, wall: number, up: boolean, planes = 1) {
    const s = up ? 1 : -1, turn = up ? 0 : 2; this.piece(from, 'airport-cargo', x, wall + s * 0.72, 3.76, 1.42, turn);
    for (let i = 0; i < planes; i++) this.out.stands.push({ id: 'F' + this.freight++, from, at: at(x + (i - (planes - 1) / 2) * 3.7, wall - s * 0.16), turn, takes: () => ['cargo'] });
  }
  tower(x: number, y: number, turn = 0) { this.out.aprons.push({ from: 2, x: x - 0.85, y: y - 0.85, w: 1.7, h: 1.7 }); this.piece(2, 'airport-lookout', x, y, 1, 1, turn, 2); this.piece(3, 'airport-tower', x, y, 1.14, 1.14, turn, 4); this.piece(5, 'airport-high', x, y, 1.14, 1.14, turn); }
  // A plane at a wall, backing out this many degrees from the runways' side, and the covered way to it.
  stand(from: number, wall: Point, out: number, to?: number) {
    const a = out * Math.PI / 180, end = to ? { to } : {}; this.out.stands.push({ id: String(this.gates++), from, ...end, at: at(wall.x + Math.sin(a) * 0.2, wall.y - Math.cos(a) * 0.2), turn: out / 90, takes: JETS, bridge: to ? Math.max(from, 3) : from });
    this.piece(to ? Math.max(from, 3) : from, 'airport-bridge', wall.x + Math.cos(a) * 0.8, wall.y + Math.sin(a) * 0.8, 1, 1, 0, to, -a);
  }
  // Paving before the doors, with bays along its kerb to stop in.
  forecourt(from: number, x: number, y: number, w: number, kerb: number) { this.out.walks.push({ from, x, y, w, h: kerb - y }); }
  // Over the road and on to the car park, front: a terminal's face, 1.5 before the middle of the road.
  crossing(from: number, x: number, front: number, only = 0) {
    this.out.zebras.push({ from, x: x - 0.17, y: front + FRONT.kerb + 0.24, w: 0.34, h: FRONT.road + FRONT.wide / 2 - FRONT.kerb - 0.24 }); this.out.walks.push({ from, x: x - 0.17, y: front + FRONT.road + FRONT.wide / 2, w: 0.34, h: (only ? 0.6 : FRONT.park - FRONT.road - FRONT.wide / 2) + 0.05 });
    if (!only) for (let i = 0; i < 9; i++) { const k = -3.7 + i * 0.92; if (Math.min(Math.abs(k), Math.abs(k - 1.3)) > 0.4) this.out.trees.push({ from, x: x + k, y: front + 2.3 }); }
  }
  // Planes round a disc out on the apron, and the glass way to it.
  disc(from: number, x: number, y: number, link: number) {
    this.piece(from, 'airport-disc', x, y, 3.3, 3.3); this.piece(from, 'airport-link' + link, x, y + 1.45 + link / 2, 0.4, link);
    [-100, -35, 35, 100].forEach(deg => { const a = deg * Math.PI / 180, turn = deg / 90; this.out.stands.push({ id: String(this.gates++), from, at: at(x + Math.sin(a) * 1.76, y - Math.cos(a) * 1.76), turn, takes: JETS, bridge: from }); this.piece(from, 'airport-bridge', x + Math.sin(a) * 1.56 + Math.cos(a) * 0.8, y - Math.cos(a) * 1.56 + Math.sin(a) * 0.8, 1, 1, 0, undefined, -a); });
  }
}

// More room: at each [where, how much] along x and y, everything beyond moves out, and ways and paving across it grow.
type Cuts = [number, number][];
function roomier(a: Airport, xs: Cuts, ys: Cuts): Airport {
  const by = (cuts: Cuts) => (v: number) => v + cuts.reduce((n, [c, more]) => n + (Math.abs(v - c) < 0.01 ? more / 2 : v > c ? more : 0), 0), X = by(xs), Y = by(ys), to = (q: Point) => at(X(q.x), Y(q.y));
  const slab = <T extends Slab>(s: T): T => ({ ...s, x: X(s.x), y: Y(s.y), w: X(s.x + s.w) - X(s.x), h: Y(s.y + s.h) - Y(s.y) }), way = (w: Way): Way => ({ ...w, points: w.points.map(to) });
  const runway = (r: Runway): Runway => { const level = r.a.y === r.b.y, along = (v: number) => level ? X(r.a.x + v) - X(r.a.x) : Y(r.a.y + v) - Y(r.a.y); return { ...r, a: to(r.a), b: to(r.b), at: Object.fromEntries(Object.entries(r.at).map(([l, [p, q]]) => [l, [along(p), along(q)]])) }; };
  return { ...a, wide: X(a.wide), deep: Y(a.deep), land: a.land.map(slab), runways: a.runways.map(runway), taxi: a.taxi.map(way), aprons: a.aprons.map(slab), service: a.service.map(way), roads: a.roads.map(way), stands: a.stands.map(s => ({ ...s, at: to(s.at) })), pieces: a.pieces.map(p => ({ ...p, x: X(p.x) + (p.dx ?? 0), y: Y(p.y), dx: 0 })), trees: a.trees.map(t => ({ ...t, ...to(t) })), parks: a.parks.map(slab), gardens: a.gardens.map(slab), walks: a.walks.map(slab), bays: a.bays.map(slab), zebras: a.zebras.map(slab) };
}

// ---------- the four kinds ----------

function shore(s: TerminalShape): Airport {
  const wall = 24.1, T = wall + 3, road = T + FRONT.road, S = T + FRONT.street + 0.9, X = 11.4, L = 15.1, C = 28.2, R = 41.3, H = 51.8, line = wall - 5.5, back = wall - 3.7, f = new Field('shore', 55, S, 'S');
  f.land(2, 19, 5.6, 36, S - 5.6); f.land(3, 9.6, 5.4, 45.4, S - 5.4); f.land(4, 0, 5.4, 55, S - 5.4); f.land(5, 0, 0, 55, S);
  f.runway(2, at(1.2, 7.3), at(53.8, 7.3), 1.7, ['09R', '27L'], { 2: [21, 51.6], 3: [10, 52.6], 5: [0, 52.6] }); f.runway(5, at(0.5, 1.75), at(54.5, 1.75), 1.8, ['09L', '27R']);
  f.taxi(3, at(12.4, X), at(52.8, X)); f.taxi(4, at(2.6, X), at(12.4, X)); f.taxi(3, at(12.4, X), at(12.4, 7.3)); f.taxi(5, at(2.6, X), at(2.6, 1.75)); f.taxi(3, at(52.8, X), at(52.8, 7.3)); f.taxi(5, at(52.8, 7.3), at(52.8, 1.75)); f.taxi(2, at(C, line), at(C, 7.3)); f.taxi(4, at(20.2, X), at(24, 7.3)); f.taxi(4, at(36.2, X), at(32.4, 7.3)); f.taxi(5, at(16.4, 7.3), at(20, 1.75)); f.taxi(5, at(40, 7.3), at(36.4, 1.75));
  // The lanes before the gates and beside the piers.
  f.taxiTo(3, 4, at(24, line), at(33, line)); f.taxi(5, at(35.1, line), at(21.3, line)); f.taxi(5, at(21.3, wall - 2.2), at(21.3, X)); f.taxi(5, at(35.1, wall - 2.2), at(35.1, X)); f.taxi(5, at(47.6, wall - 2.2), at(47.6, X)); f.taxi(6, at(8.8, wall - 2.2), at(8.8, X)); f.taxi(3, at(H, wall - 4), at(H, X)); f.taxi(4, at(3.8, wall - 4.6), at(3.8, X));
  f.apron(2, 23.4, line - 0.6, 9.6, 6.4, 4); f.apron(5, 19.4, line - 0.8, 17.6, 6.6); f.apron(5, 36.6, 13.1, 12.6, 11.3); f.apron(6, 7.2, 13.1, 12.6, 11.3); f.apron(4, 0.7, wall - 4.9, 6.3, 5.2); f.apron(2, 49.3, wall - 4.3, 5.2, 4.2);
  f.terminal(2, C, wall, true, s, true); f.terminal(5, R, wall, true, s, false, true, 1, true); f.terminal(6, L, wall, true, s, false, false, 1, true); f.pier(5, R, wall); f.pier(6, L, wall);
  f.serve(3, 3, at(23.6, back), at(54, back)); f.serve(4, 4, at(1.2, back), at(54, back)); f.serve(5, 5, at(1.2, back), at(37.1, back)); f.serve(6, 6, at(1.2, back), at(10.9, back)); f.serve(6, 6, at(19.3, back), at(37.1, back)); f.serve(5, 6, at(45.5, back), at(54, back));
  f.loop(2, 4, at(22.4, S), at(22.4, road), at(34, road), at(34, S)); f.loop(5, 5, at(22.4, S), at(22.4, road), at(47, road), at(47, S)); f.loop(6, 6, at(9.4, S), at(9.4, road), at(47, road), at(47, S));
  f.park(2, C, T + FRONT.park, 7.4, 1, 5); f.park(5, R, T + FRONT.park, 7.4, 1, 5); f.park(6, L, T + FRONT.park, 7.4, 1, 6);
  f.hangar(2, H, wall - 0.5, true, 3, true, 7.3); f.cargo(4, 3.8, wall, true); f.tower(31.7, 15); f.piece(2, 'apron-tanks', 50.6, wall + 3, 1.1, 0.62); f.piece(4, 'apron-radar', 53.8, 28.4, 0.3, 0.3); f.piece(2, 'apron-windsock', 45, 9.3, 0.2, 0.2);
  f.road(2, 0.6, at(53.4, S), at(53.4, wall + 1.5)); f.road(4, 0.7, at(3.8, S), at(3.8, wall + 1.6));
  f.room([], []); return f.out;
}

function midfield(s: TerminalShape): Airport { // the street comes in between the terminals, from the left
  const f = new Field('midfield', 36, 37.5, 'W'), up = 13.7, T = up + 3, B = T + FRONT.park * 2 + FRONT.deep, low = B + 3, D = low - 20.1, top = T + FRONT.road, back = B - FRONT.road, mid = (T + B) / 2;
  f.land(2, 0, 3.4, 27, 18.4); f.land(2, 0, 3.4, 36, 18.4 + 1.8); f.land(5, 0, 3.4, 36, 27 + D); f.land(6, 0, 0, 36, 30.4 + D);
  f.runway(2, at(0.5, 5.1), at(35.5, 5.1), 1.7, ['12C', '30C'], { 2: [1.6, 26], 3: [0, 31], 4: [0, 35] }); f.runway(5, at(0.5, 28.6 + D), at(35.5, 28.6 + D), 1.7, ['12R', '30L']); f.runway(6, at(0.5, 1.75), at(35.5, 1.75), 1.7, ['12L', '30R']);
  f.taxi(3, at(2.4, 8.3), at(33.6, 8.3)); f.taxi(3, at(2.4, 8.3), at(2.4, 5.1)); f.taxi(4, at(33.6, 8.3), at(33.6, 5.1)); f.taxi(2, at(12, 9.4), at(12, 5.1)); f.taxi(4, at(17.4, 8.3), at(14.6, 5.1)); f.taxi(4, at(21, 8.3), at(23.8, 5.1)); f.taxi(6, at(2.4, 5.1), at(2.4, 1.75)); f.taxi(6, at(33.6, 5.1), at(33.6, 1.75)); f.taxi(6, at(20, 5.1), at(17.4, 1.75));
  f.taxi(5, at(2.4, 25.4 + D), at(34.6, 25.4 + D)); f.taxi(5, at(2.4, 25.4 + D), at(2.4, 28.6 + D)); f.taxi(5, at(33.6, 25.4 + D), at(33.6, 28.6 + D)); f.taxi(5, at(17.4, 25.4 + D), at(14.6, 28.6 + D)); f.taxi(5, at(33.6, 8.3), at(34.6, 8.3), at(34.6, 25.4 + D));
  f.apron(2, 7.6, 9.4, 8.8, 4.6, 2); f.apron(3, 6.9, 8.6, 10.2, 5.4); f.apron(5, 17.1, 8.6, 10.6, 5.4); f.apron(5, 6.9, low - 0.3, 10.2, 5.4); f.apron(6, 17.1, low - 0.3, 10.6, 5.4); f.apron(2, 1, 9.6, 5, 4.1); f.apron(4, 28.2, 8.8, 5.4, 5.2); f.apron(5, 28.2, low - 0.3, 5.4, 5.2); f.apron(6, 1, low, 5, 4.6);
  const lane = up - 3.7, under = low + 3.7; f.serve(3, 3, at(1.4, lane), at(16.8, lane)); f.serve(4, 6, at(1.4, lane), at(33.2, lane)); f.serve(5, 5, at(7.2, under), at(33.2, under)); f.serve(6, 6, at(1.4, under), at(33.2, under)); f.serve(5, 6, at(28.1, lane), at(28.1, under)); f.serve(3, 6, at(6.4, lane), at(6.4, 14.4));
  f.terminal(2, 12, up, true, s, true); f.terminal(5, 22.4, up, true, s); f.cargo(5, 12, low + 0.3, false, 2); f.hangar(6, 22.4, low + 0.2, false, 4);
  f.loop(2, 4, at(0, top), at(17.8, top), at(17.8, back), at(0, back)); f.loop(5, 6, at(0, top), at(27.6, top), at(27.6, back), at(0, back)); f.road(2, 0.6, at(0, top), at(5.4, top)); f.out.roads.at(-1)!.to = 1;
  f.park(2, 12, mid - 1, 7.4, 0, 5); f.park(5, 22.4, mid - 1, 7.4, 0, 5); f.road(2, 0.44, at(7.4, mid), at(8.6, mid)); f.road(2, 0.44, at(7.2, top), at(7.2, back)); f.road(5, 0.44, at(17.2, top), at(17.2, back));
  f.hangar(2, 3.4, 13.5, true, 3, true, 5.1); f.cargo(4, 30.8, 13.7, true); f.hangar(5, 30.8, low + 0.2, false, 3); f.hangar(6, 3.4, low + 0.2, false, 3); f.tower(17.2, 12.8);
  f.piece(2, 'apron-tanks', 31.2, mid, 1.1, 0.62); f.piece(2, 'apron-windsock', 6.4, 7.2, 0.2, 0.2); f.piece(4, 'apron-radar', 32.8, mid + 1.6, 0.3, 0.3);
  f.room([[6.65, 14.1], [17.2, 2.7], [27.95, 1.5]], [[3.4, 2], [6.8, 1.2], [9, 0.6], [low + 4.6, 0.6], [26.9 + D, 1.2]]);
  // The other side of the terminal, last of all.
  const x = 13, y = up + 3.8, front = y + 3; f.terminal(6, x, y, true, s, false, false); f.apron(6, 7.4, y - 5.1, 13.7, 5.4); f.park(6, x, front + mid - 1 - T, 7.4, 0, 6); f.room([], []); return f.out;
}

function cross(s: TerminalShape): Airport {
  const f = new Field('cross', 42, 27.5, 'S'), wall = 10.6, T = wall + 3, road = T + FRONT.road, S = T + FRONT.street;
  f.edge = S; f.land(2, 14, 0, 28, S); f.land(3, 5, 0, 37, S); f.land(5, 0, 0, 42, S); f.land(5, 0, S - 1, 4.8, 28.5 - S);
  f.runway(2, at(0.5, 1.75), at(41.5, 1.75), 1.75, ['04', '22'], { 2: [13, 38.4], 3: [6, 41], 5: [0, 41] }); f.runway(5, at(2.4, 0.4), at(2.4, 27.1), 1.6, ['13', '31']);
  f.taxi(3, at(7.6, 5.1), at(39.6, 5.1)); f.taxi(3, at(39.6, 5.1), at(39.6, 1.75)); f.taxi(3, at(7.6, 5.1), at(7.6, 1.75)); f.taxi(5, at(7.6, 5.1), at(2.4, 5.1)); f.taxi(2, at(18, 6), at(18, 1.75)); f.taxi(4, at(23.4, 5.1), at(20.8, 1.75)); f.taxi(4, at(27, 5.1), at(29.6, 1.75)); f.taxi(5, at(5.2, 5.1), at(5.2, 13.6), at(2.4, 15.4));
  f.apron(2, 13.6, 6.1, 8.8, 4.8, 2); f.apron(3, 12.9, 5.4, 10.2, 5.5); f.apron(5, 23.1, 5.4, 10.6, 5.5); f.apron(4, 6.6, 5.6, 6, 5.3); f.apron(2, 34.2, 6.2, 7.3, 4.3);
  const lane = wall - 3.7; f.serve(3, 3, at(13.2, lane), at(41, lane)); f.serve(4, 6, at(7, lane), at(41, lane)); f.serve(3, 6, at(34.1, lane), at(34.1, 12.7));
  f.terminal(2, 18, wall, true, s, true); f.terminal(5, 28.4, wall, true, s); f.cargo(4, 9.6, 10.6, true); f.hangar(2, 37.9, 10.2, true, 4, true, 1.75); f.piece(4, 'airport-hangar', 40.4, 14, 3.2, 1.8, 3); f.piece(6, 'airport-hangar', 37.6, 14, 3.2, 1.8, 3);
  f.loop(2, 4, at(12.7, S), at(12.7, road), at(23.6, road), at(23.6, S)); f.loop(5, 5, at(12.7, S), at(12.7, road), at(34, road), at(34, S)); f.park(2, 18, T + FRONT.park, 7.4, 1, 5); f.park(5, 28.4, T + FRONT.park, 7.4, 1, 5);
  f.tower(23.2, 9.7); f.piece(2, 'apron-tanks', 35.4, 17, 1.1, 0.62); f.piece(4, 'apron-radar', 7.4, 14.4, 0.3, 0.3);
  f.road(2, 0.6, at(36.2, S), at(36.2, 13)); f.road(4, 0.7, at(9.6, S), at(9.6, 12.3));
  f.room([[6.1, 1.5], [12.65, 14.1], [23.2, 2.7], [33.95, 1.5]], [[3.4, 1.4], [6, 0.6], [S - 0.4, 0.9]]); f.piece(2, 'apron-windsock', 52.4, 4.15, 0.2, 0.2);
  const x = 20.5, y = wall + 2, end = S + 2.9, r = y + 3 + FRONT.road; f.edge = end; f.terminal(6, x, y, true, s, false, false); f.apron(6, 14.9, y - 5.2, 13.8, 5.5); f.taxi(6, at(20.5, 6.5), at(17.9, 1.75)); f.park(6, x, y + 3 + FRONT.park, 7.4, 1, 6);
  f.loop(6, 6, at(14.9, end), at(14.9, r), at(52.3, r), at(52.3, end)); f.room([], []); return f.out;
}

function satellite(s: TerminalShape): Airport {
  const f = new Field('satellite', 41, 24.3, 'S'), wall = 15.9, T = wall + 3, road = T + FRONT.road, S = 24.3;
  f.land(2, 3, 0, 32, S); f.land(3, 0, 0, 35, S); f.land(5, 0, 0, 41, S);
  f.runway(2, at(0.5, 1.75), at(40.5, 1.75), 1.9, ['18', '36'], { 2: [5, 33.2], 3: [0, 34], 5: [0, 40] });
  f.taxi(3, at(2.4, 5.1), at(32.4, 5.1)); f.taxi(5, at(32.4, 5.1), at(38.6, 5.1)); f.taxi(3, at(2.4, 5.1), at(2.4, 1.75)); f.taxi(5, at(38.6, 5.1), at(38.6, 1.75)); f.taxi(3, at(32.4, 5.1), at(32.4, 1.75)); f.taxi(4, at(16, 5.1), at(13.2, 1.75)); f.taxi(4, at(19.4, 5.1), at(22.2, 1.75)); f.taxi(2, at(10, 12), at(10, 1.75)); f.taxi(5, at(16.7, 11.9), at(16.7, 5.1)); f.taxi(5, at(28.3, 11.9), at(28.3, 5.1)); f.taxi(3, at(32.4, 12.2), at(32.4, 5.1));
  f.apron(2, 5.6, 11.8, 8.8, 4.3, 2); f.apron(3, 4.6, 11, 10.8, 5.2, 4); f.apron(5, 4.25, 5.5, 14.15, 10.6); f.apron(5, 18.2, 5.5, 13.4, 10.6); f.apron(2, 30.2, 10.6, 4.8, 4.8); f.apron(5, 34.8, 8.6, 5.6, 5.6);
  f.serve(3, 4, at(5, 12.2), at(34.6, 12.2)); f.serve(5, 6, at(4.6, 15.3), at(29.6, 15.3), at(29.6, 13.4), at(39.8, 13.4)); f.serve(5, 6, at(11, 15.3), at(11, 13.3)); f.serve(5, 6, at(24.4, 15.3), at(24.4, 13.3));
  // Before the discs are built, planes stand at the terminal itself.
  f.piece(2, 'airport-house', 10, wall + 0.68, 3.16, 1.36, 0, 2); f.piece(3, 'airport-terminal', 10, wall + 0.6, 7, 1.6, 0, 3); f.piece(4, 'airport-great', 10, wall + 0.6, 10, 1.6, 0, 4); f.piece(5, 'airport-' + s, 10, wall + 1.5, 9.7, 3); f.wing(5, 23.4, wall, true, s, true, 2);
  f.before(2, 10, T, 1, true); f.before(5, 23.4, T, 1, false); f.skywalk(5, 10, T, 1); f.skywalk(5, 23.4, T, 1);
  GATES.forEach((g, i) => { f.out.stands.push({ id: String(i + 1), from: i === 1 ? 2 : 3, to: 4, at: at(10 + g, wall - 0.2), turn: 0, takes: JETS, bridge: i === 2 ? 4 : 3 }); f.piece(i === 2 ? 4 : 3, 'airport-bridge', 10.8 + g, wall, 1, 1, 0, 4); });
  f.disc(5, 10, 11.4, 3); f.disc(5, 23.4, 11.4, 3);
  f.loop(2, 4, at(4.4, S), at(4.4, road), at(15.6, road), at(15.6, S)); f.loop(5, 5, at(4.4, S), at(4.4, road), at(29, road), at(29, S)); f.park(2, 10, T + FRONT.park, 7.4, 1, 5); f.park(5, 23.4, T + FRONT.park, 7.4, 1, 5);
  f.hangar(2, 32.4, 15.1, true, 3, true, 1.75); f.cargo(5, 37.6, 14, true); f.piece(4, 'airport-hangar', 32.7, 19.2, 3.2, 1.8, 2); f.tower(16.7, 14.3);
  f.piece(5, 'apron-tanks', 39.6, 17, 1.1, 0.62); f.piece(2, 'apron-windsock', 26, 3.9, 0.2, 0.2); f.piece(4, 'apron-radar', 30.4, 21.8, 0.3, 0.3);
  f.road(2, 0.6, at(34.7, S), at(34.7, 17.4)); f.road(5, 0.6, at(38, S), at(38, 15.8));
  f.room([[4.2, 15.4], [16.7, 2]], [[3.4, 1.4], [6.3, 1], [S - 0.4, 0.9]]);
  f.taxi(5, at(17.7, 14.3), at(17.7, 6.5)); f.apron(5, 16.2, 7.9, 3.7, 9.2); // halfway to where the third disc comes, so that a plane passes the tails on both sides
  const x = 10, y = wall + 2.4, end = S + 3.3, r = y + 3 + FRONT.road, m = 13.8; f.edge = end; f.wing(6, x, y, true, s, false, 2); f.before(6, x, y + 3, 1, false); f.skywalk(6, x, y + 3, 1); f.disc(6, x, m, 3); f.apron(6, 1.9, 7.4, 18, 11.1); f.taxi(6, at(2.4, 14.3), at(2.4, 6.5));
  f.serve(6, 6, at(2.6, y - 0.6), at(20, y - 0.6)); f.serve(6, 6, at(11, y - 0.6), at(11, y - 2.6)); f.park(6, x, y + 3 + FRONT.park, 7.4, 1, 6); f.loop(6, 6, at(4.4, end), at(4.4, r), at(46.4, r), at(46.4, end)); f.room([], []); return f.out;
}

// ---------- the four with a terminal of their own ----------

export type Line = (k: number) => [number, number]; // along it from 0 to 1, from the terminal's middle: x, and y towards the street
const tip = (k: number, from: number) => k < from ? 1 : Math.sqrt(Math.max(0, 1 - ((k - from) / (1 - from)) ** 2)) * 0.995 + 0.005, bump = (k: number, wide: number) => Math.exp(-(((k - 0.5) / wide) ** 2)), both = (from: number) => (k: number) => Math.min(tip(k, from), tip(1 - k, from));
export const BOW = { half: 16, apart: 12.6, long: 10.4, short: 9.2, ends: both(0.95), line: (k => { const x = (2 * k - 1) * 16; return [x, 1.4 - 2.6 * (1 - (x / 16) ** 2)]; }) as Line, deep: (k: number) => (1.25 + 0.75 * bump(k, 0.2)) * both(0.95)(k) }; // apart: from pier to pier
export const STAR = { arms: { ul: -42, ur: 42, r: 114, l: -114 }, start: 2.2, long: 15.7, half: 0.62, places: [10.2, 13.6] }; // degrees from the runways' side
const LEG = 9.6, TURN = 6.4, ROUND = LEG * 2 + Math.PI * TURN;
export const BEND = { r: TURN, leg: LEG, cut: LEG / ROUND, ends: both(0.965), high: (k: number) => bump(k, 0.17), deep: (k: number) => (1.15 + 0.35 * bump(k, 0.17)) * both(0.965)(k), line: (k => { const d = k * ROUND; if (d < LEG) return [-TURN, LEG - d]; if (d > ROUND - LEG) return [TURN, d - ROUND + LEG]; const a = (d - LEG) / TURN; return [-Math.cos(a) * TURN, -Math.sin(a) * TURN]; }) as Line };
export const CANOPY = { half: 15.3, mid: 7, back: -3.4 };
// The parts in the order they are built, each with its middle and its ground.
export type Part = { id: string; from: AirportLevel; x: number; y: number; w: number; d: number };
const arm = (id: keyof typeof STAR.arms, from: AirportLevel): Part => { const a = STAR.arms[id] * Math.PI / 180, m = (STAR.start + STAR.long) / 2; return { id, from, x: Math.sin(a) * m, y: -Math.cos(a) * m, w: Math.abs(Math.sin(a)) * 13.5 + 1, d: Math.abs(Math.cos(a)) * 13.5 + 1 }; };
export const GRAND: Record<GrandKind, Part[]> = {
  curve: [{ id: 'mid', from: 4, x: 0, y: -0.9, w: 12.6, d: 5 }, { id: 'pier-long', from: 4, x: 0, y: -7.2, w: 1.9, d: 10.6 }, { id: 'r', from: 5, x: 11.15, y: 0, w: 9.7, d: 5.4 }, { id: 'pier', from: 5, x: BOW.apart, y: -5, w: 1.9, d: 9.4 }, { id: 'l', from: 6, x: -11.15, y: 0, w: 9.7, d: 5.4 }],
  star: [{ id: 'hall', from: 4, x: 0, y: 0, w: 9, d: 9 }, arm('ur', 4), arm('ul', 4), arm('r', 5), arm('l', 6)],
  horseshoe: [{ id: 'mid', from: 4, x: 0, y: -4, w: 16, d: 8.6 }, { id: 'r', from: 5, x: TURN, y: 4.8, w: 3, d: 9.8 }, { id: 'l', from: 6, x: -TURN, y: 4.8, w: 3, d: 9.8 }],
  canopy: [{ id: 'hall', from: 4, x: 0, y: 1, w: 19.6, d: 7.6 }, { id: 'mid', from: 4, x: 0, y: CANOPY.back, w: 14, d: 2.3 }, { id: 'r', from: 5, x: 11.15, y: CANOPY.back, w: 8.3, d: 2.3 }, { id: 'l', from: 6, x: -11.15, y: CANOPY.back, w: 8.3, d: 2.3 }],
};
// tails: how far towards the runways the parked planes reach; reach: how far to each side planes and lanes do; road: the
// middle of the road past the doors; street: where the street begins; yard: the front of the hangars.
const SPAN: Record<GrandKind, { tails: number; reach: number; road: number; street: number; yard: number }> = { curve: { tails: 17.9, reach: 20.6, road: 4.9, street: 9.8, yard: 0.4 }, star: { tails: 17.5, reach: 22.2, road: 6.15, street: 12.8, yard: 1.6 }, horseshoe: { tails: 13.45, reach: 15, road: -3.95, street: 14.2, yard: 4 }, canopy: { tails: 10, reach: 22, road: 6.2, street: 11.2, yard: 1.4 } };

function grand(kind: GrandKind): Airport {
  const { tails, reach, road, street, yard } = SPAN[kind], X = 11.4, C = reach + 6.2, wide = 2 * C, O = X + tails, S = O + street, H = C + reach + 3, K = C - reach - 3, hy = O + yard, f = new Field(kind, wide, S, 'S'), at2 = (x: number, y: number) => at(C + x, O + y), R = (from: number, x: number, y: number, w: number, h: number, to?: number) => f.apron(from, C + x, O + y, w, h, to);
  f.land(2, H - 19, 5.6, wide - H + 19, S - 5.6); f.land(2, C - 9, 5.4, wide - C + 9, S - 5.4); f.land(3, C - 18.6, 5.4, C + 18.6, S - 5.4); f.land(4, 0, 5.4, wide, S - 5.4); f.land(5, 0, 0, wide, S);
  f.runway(2, at(1.2, 7.3), at(wide - 1.2, 7.3), 1.7, ['09R', '27L'], { 2: [Math.min(C - 8, H - 24), H - 0.2], 3: [C - 18.2, wide - 2.4], 5: [0, wide - 2.4] }); f.runway(5, at(0.5, 1.75), at(wide - 0.5, 1.75), 1.8, ['09L', '27R']);
  const l = C - 15.8, r = wide - 2.2; f.taxi(3, at(l, X), at(r, X)); f.taxi(4, at(2.6, X), at(l, X)); f.taxi(3, at(l, X), at(l, 7.3)); f.taxi(5, at(2.6, X), at(2.6, 1.75)); f.taxi(3, at(r, X), at(r, 7.3)); f.taxi(5, at(r, 7.3), at(r, 1.75));
  f.taxi(4, at(C - 8, X), at(C - 4.2, 7.3)); f.taxi(4, at(C + 8, X), at(C + 4.2, 7.3)); f.taxi(5, at(C - 11.8, 7.3), at(C - 8.2, 1.75)); f.taxi(5, at(C + 11.8, 7.3), at(C + 8.2, 1.75));
  // Levels 2 and 3: a small house where the middle will stand.
  const T = O + road - FRONT.road, wall = T - 3; f.piece(2, 'airport-house', C, wall + 0.68, 3.16, 1.36, 0, 2); f.piece(3, 'airport-terminal', C, wall + 0.6, 7, 1.6, 0, 3); const lane = Math.max(wall - 5.5, X), top = Math.max(wall - 6.1, X + 0.6); f.taxiTo(2, 3, at(C, lane), at(C, 7.3)); if (lane > X) f.taxiTo(3, 3, at(C - 4.2, lane), at(C + 4.8, lane)); f.apron(2, C - 4.8, top, 9.6, wall + 0.3 - top, 3);
  for (const [x, w, n] of [[2.6, 5.2, 2], [3.7, 7.4, 3]] as const) f.out.walks.push({ from: n, to: n, x: C - x, y: T - 1.65, w, h: 1.65 + FRONT.kerb }); f.serve(3, 3, at(C - 4.6, wall - 3.7), at(C + 4.7, wall - 3.7));
  GATES.forEach((g, i) => { f.stand(i === 1 ? 2 : 3, at(C + g, wall), 0, 3); });
  // The terminal itself, and its planes: from where on its wall, which way they back out (degrees from the runways' side).
  for (const p of GRAND[kind]) { f.piece(p.from, `airport-${kind}-${p.id}`, C + p.x, O + p.y, p.w, p.d); if (p.id === 'pier') f.piece(6, `airport-${kind}-pier`, C - p.x, O + p.y, p.w, p.d); }
  const gate = (from: number, x: number, y: number, out: number) => f.stand(from, at2(x, y), out), path = (list: [number, number][]) => list.map(([x, y]) => at2(x, y)), sides = [[5, 1], [6, -1]] as const;
  if (kind === 'curve') {
    for (const [from, s] of [[4, 0], ...sides] as [number, number][]) { const x = s * BOW.apart, z = BOW.line(0.5 + x / 2 / BOW.half)[1] - 0.8, long = s ? BOW.short : BOW.long; for (const d of s ? [4.1, 7.5] : [5.2, 8.6]) { gate(from, x - 0.62, z - d, -90); gate(from, x + 0.62, z - d, 90); } gate(from, x, z - long, 0); }
    f.taxi(4, at2(-6.3, -4.6), at(C - 6.3, X)); f.taxi(4, at2(6.3, -4.6), at(C + 6.3, X)); for (const [n, s] of sides) f.taxi(n, at2(s * 18.9, -2), at(C + s * 18.9, X));
    R(4, -8, -16.6, 16, 16.4); R(5, 5.6, -16.6, 14.8, 17.4); R(6, -20.4, -16.6, 14.8, 17.4); const h = -16.2; f.serve(4, 6, ...path([[-4.3, -4.4], [-4.3, h], [4.3, h], [4.3, -4.4]])); f.serve(4, 6, at2(4.3, h), at(H - 2.1, O + h), at(H - 2.1, hy - 0.4)); f.serve(4, 6, at2(-4.3, h), at(K + 2.6, O + h), at(K + 2.6, hy - 1)); for (const [n, s] of sides) { f.serve(n, 6, at2(s * 8.3, h), at2(s * 8.3, -2.6)); f.serve(n, 6, at2(s * 16.9, h), at2(s * 16.9, -1.4)); }
    f.forecourt(4, C - 6.3, O - 1.2, 12.6, O + 4.1); f.forecourt(5, C + 6.3, O + 0.5, 9.2, O + 4.1); f.forecourt(6, C - 15.5, O + 0.5, 9.2, O + 4.1); f.loop(2, 4, ...path([[-6.8, street], [-6.8, road], [6.8, road], [6.8, street]])); f.loop(5, 5, ...path([[-6.8, street], [-6.8, road], [17.6, road], [17.6, street]])); f.loop(6, 6, ...path([[-17.6, street], [-17.6, road], [17.6, road], [17.6, street]]));
    for (const [n, x] of [[2, 0], [5, 11.6], [6, -11.6]] as const) { f.crossing(n, C + x, T); f.park(n, C + x, T + FRONT.park, 7.4, 1, Math.max(n, 4)); f.skywalk(Math.max(n, 4), C + x, T, 1); }
  } else if (kind === 'star') {
    for (const [id, from, both] of [['ur', 4, true], ['ul', 4, true], ['r', 5, false], ['l', 6, false]] as const) { const deg = STAR.arms[id], a = deg * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a), s = Math.sign(deg); for (const d of STAR.places) for (const e of both ? [-1, 1] : [-s]) gate(from, dx * d - dy * e * STAR.half, dy * d + dx * e * STAR.half, deg + e * 90); gate(from, dx * STAR.long, dy * STAR.long, deg); }
    f.taxi(4, at2(0, -9), at(C, X)); for (const s of [-1, 1]) f.taxi(4, at2(s * 9.6, -2), at2(s * 20, -4.2), at(C + s * 20, X)); R(4, -21.6, -16.2, 43.2, 18.2); R(5, 10.8, 1, 10.8, 8.4); R(6, -21.6, 1, 10.8, 8.4);
    f.serve(4, 6, at(K + 2.6, hy - 1), at(K + 2.6, O - 15.7), at(H - 2.1, O - 15.7), at(H - 2.1, hy - 0.4)); f.forecourt(4, C - 6, O + 2.4, 12, O + 5.4); f.loop(2, 6, ...path([[-9.5, street], [-9.5, 8.2], [-7, 6.9], [-3.5, 6.3], [0, 6.15], [3.5, 6.3], [7, 6.9], [9.5, 8.2], [9.5, street]])); f.park(2, C, T + 3.8, 7.4, 1, 4); f.crossing(2, C, T, 1); f.skywalk(4, C, T, 1);
  } else if (kind === 'horseshoe') {
    const ring = (q: number, y: number) => Array.from({ length: 25 }, (_, i): [number, number] => { const a = i / 24 * Math.PI; return [-Math.cos(a) * q, y - Math.sin(a) * q]; }), arc = Math.PI * TURN / ROUND;
    for (const d of [-72, -36, 0, 36, 72]) { const q = TURN + BEND.deep(0.5 + d / 180 * arc), a = d * Math.PI / 180; gate(4, Math.sin(a) * q, -Math.cos(a) * q, d); } for (const [n, s] of sides) for (const y of [1.3, 4.7, 8.1]) gate(n, s * (TURN + 1.17), y, s * 90);
    f.taxi(4, ...path(ring(13.4, 0))); for (const [n, s] of sides) f.taxi(n, at2(s * 13.4, 0), at2(s * 13.4, 8.4)); f.out.aprons.push({ from: 4, x: C - 12.3, y: O - 12.3, w: 24.6, h: 12.6, dome: 12.3 }); R(5, 6, 0, 6.3, 9.8); R(6, -12.3, 0, 6.3, 9.8);
    f.serve(4, 6, ...path(ring(11.4, 0))); f.serve(5, 6, at2(11.4, 0), at2(11.4, 9.3), at(H - 2.1, O + 9.3), at(H - 2.1, hy - 0.4)); f.serve(6, 6, at2(-11.4, 0), at2(-11.4, 9.3), at(K + 2.6, O + 9.3), at(K + 2.6, hy - 1));
    f.out.walks.push({ from: 4, x: C - 6.4, y: O - 6.4, w: 12.8, h: 6.8, dome: 6.4 }); f.forecourt(5, C + 4.42, O + 0.3, 1.9, O + 9.8); f.forecourt(6, C - 6.32, O + 0.3, 1.9, O + 9.8); f.out.gardens.push({ from: 2, x: C - 3.4, y: O - 3.4, w: 6.8, h: 3.4 + street - 0.8, dome: 3.4 }); f.loop(2, 6, ...path([[-3.95, street], ...ring(3.95, 0), [3.95, street]]));
    f.out.parks.push({ from: 2, to: 3, x: C - 2.9, y: O + 5, w: 5.8, h: 2 }); f.road(2, 0.44, at2(0, 7), at2(0, street)); f.out.roads.at(-1)!.to = 3; f.piece(4, 'airport-park2', C, O + 6.4, 7.2, FRONT.deep, 1); f.road(4, 0.44, at2(0, 10), at2(0, street));
    for (let i = 0; i < 22; i++) { const a = i * 2.399, q = 1.7 + ((i * 0.754) % 1) * 1.3; if (Math.cos(a) * q < 2) f.out.trees.push({ from: 2, ...at2(Math.sin(a) * q, Math.cos(a) * q) }); } f.crossing(2, C, T + 0.1, 1);
  } else {
    for (const x of [1.75, 5.25]) for (const s of [-1, 1]) gate(4, s * x, CANOPY.back - 1.05, 0); for (const [n, s] of sides) { for (const x of [8.75, 12.25]) gate(n, s * x, CANOPY.back - 1.05, 0); gate(n, s * CANOPY.half, CANOPY.back, s * 90); gate(n, s * 12.7, CANOPY.back + 1.05, 180); f.taxi(n, at2(s * 12.7, 3.1), at2(s * 20.4, 3.1), at(C + s * 20.4, X)); }
    R(4, -9, -8.6, 18, 7); R(5, 7, -8.6, 15, 13.2); R(6, -22, -8.6, 15, 13.2); const h = -8.2; f.serve(4, 6, at(K + 2.6, hy - 1), at(K + 2.6, O + h), at(H - 2.1, O + h), at(H - 2.1, hy - 0.4));
    f.forecourt(4, C - 10, O - 2.2, 20, O + 5.4); f.loop(2, 3, ...path([[-6.2, street], [-6.2, road], [6.2, road], [6.2, street]])); f.loop(4, 6, ...path([[-13, street], [-13, road], [13, road], [13, street]])); for (const [n, x] of [[2, 0], [5, 8.6], [6, -8.6]] as const) { f.crossing(n, C + x, T); f.park(n, C + x, T + FRONT.park, 7.4, 1, Math.max(n, 4)); f.skywalk(Math.max(n, 4), C + x, T, 1); }
  }
  f.hangar(2, H, hy, true, 3, true, 7.3); f.apron(2, H - 2.5, hy - 3.8, 5.2, 4.2); f.taxi(3, at(H, hy - 3.5), at(H, X)); f.cargo(4, K, hy, true); f.apron(4, K - 2.5, hy - 4.9, 6.3, 5.2); f.taxi(4, at(K, hy - 4.6), at(K, X)); f.tower(H + 1.9, X + 3.4); f.road(2, 0.6, at(H + 1.6, S), at(H + 1.6, hy + 2)); f.road(4, 0.7, at(K, S), at(K, hy + 1.6));
  f.piece(2, 'apron-tanks', H - 1.2, hy + 3.2, 1.1, 0.62); f.piece(4, 'apron-radar', K + 2.6, hy + 2.6, 0.3, 0.3); f.piece(2, 'apron-windsock', H - 6.8, 9.4, 0.2, 0.2);
  return f.out;
}

// The village airfield, in the middle of the land. Its track comes from where the airport's own roads will.
function village(a: Airport): Airport {
  const f = new Field(a.kind, a.wide, a.deep, a.street), x = Math.round(a.wide / 2), y = Math.round(a.deep / 2) - 1, west = a.street === 'W', edge = Math.max(...a.roads.flatMap(r => r.points.map(p => p.y))), T = west ? y + 3.3 : x + 1.7, o = f.out;
  f.land(1, x - 11, y - 3.9, 22, 8.2); f.runway(1, at(x - 9.6, y - 1.9), at(x + 9.6, y - 1.9), 1.2, ['09', '27']);
  f.piece(1, 'airport-shelter', x, y + 1.2, 1.7, 1.5); f.piece(1, 'airport-barn', x - 4, y + 1.35, 3.2, 1.8); f.piece(1, 'airport-hut', x + 3.6, y + 1.2, 1.7, 1); f.piece(1, 'apron-windsock', x + 5.8, y - 0.3, 0.2, 0.2);
  for (const [i, k] of [-5.6, -4, -2.4].entries()) o.stands.push({ id: 'ABC'[i]!, from: 1, at: at(x + k, y + 0.1), turn: 0, takes: () => ['light'] });
  f.taxi(1, at(x - 4, y - 0.6), at(x - 4, y - 1.9));
  if (west) { f.road(1, 0.6, at(0, T), at(x + 1.7, T), at(x + 1.7, y + 0.9)); f.piece(1, 'airport-gate', x - 6.4, T, 3.2, 0.2, 1); }
  else { f.road(1, 0.6, at(T, edge), at(T, y + 0.9)); f.piece(1, 'airport-gate', T, y + 3.6, 3.2, 0.2); }
  const add = <T extends Span>(own: T[], list: T[]) => [...own, ...list.map(s => ({ ...s, to: 1 }))];
  return { ...a, land: add(a.land, o.land), runways: add(a.runways, o.runways), taxi: add(a.taxi, o.taxi), roads: add(a.roads, o.roads), stands: add(a.stands, o.stands), pieces: add(a.pieces, o.pieces.map(p => ({ ...p, id: 'v' + p.id }))) };
}

const own = (kind: GrandKind) => () => grand(kind);
const LAYOUT: Record<AirportKind, (s: TerminalShape) => Airport> = { shore, midfield, cross, satellite, curve: own('curve'), star: own('star'), horseshoe: own('horseshoe'), canopy: own('canopy') };
const made = new Map<string, Airport>();
export function airportOf(kind: AirportKind, shape: TerminalShape): Airport { const key = kind + shape; let a = made.get(key); if (!a) made.set(key, a = village(LAYOUT[kind](shape))); return a; }

// Which kind and which shape of terminal are a city's own: ten designs, the four great ones and the six shapes, all as likely.
export const kindOf = (seed: number): AirportKind => { const n = Math.floor(noise(seed % 9973, Math.floor(seed / 9973), 870) * 10); return GRANDS[n] ?? KINDS[Math.floor(noise(seed % 9973, Math.floor(seed / 9973), 871) * KINDS.length)]!; };
export const shapeOf = (seed: number): TerminalShape => SHAPES[Math.floor(noise(seed % 9973, Math.floor(seed / 9973), 872) * SHAPES.length)]!;

// How far along its runway reaches at this level.
export function reachOf(r: Runway, level: AirportLevel): { a: Point; b: Point } {
  const long = Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y), ux = (r.b.x - r.a.x) / long, uy = (r.b.y - r.a.y) / long; let span: [number, number] = [0, long];
  for (let l = 1; l <= level; l++) span = r.at[l as AirportLevel] ?? span;
  return { a: { x: r.a.x + ux * span[0], y: r.a.y + uy * span[0] }, b: { x: r.a.x + ux * span[1], y: r.a.y + uy * span[1] } };
}

// Trees on land not built on yet: in groves, clear of all that is paved and of the ends of the runways.
export function treesOf(a: Airport, level: AirportLevel): (Point & { large: boolean })[] {
  const on = <T extends Span>(list: T[]) => list.filter(s => now(s, level)), land = on(a.land), full = [...on(a.aprons).map(s => ({ x: s.x - 0.5, y: s.y - 0.5, w: s.w + 1, h: s.h + 1 })), ...on(a.parks), ...on(a.gardens), ...on(a.walks), ...on(a.pieces).map(e => ({ x: e.x - e.w / 2, y: e.y - e.d / 2, w: e.w, h: e.d }))], out: (Point & { large: boolean })[] = [];
  const lines = [...on(a.runways).map(r => { const e = reachOf(r, level); const l = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y), ux = (e.b.x - e.a.x) / l * 5, uy = (e.b.y - e.a.y) / l * 5; return { points: [{ x: e.a.x - ux, y: e.a.y - uy }, { x: e.b.x + ux, y: e.b.y + uy }], off: 2.7 }; }), ...on(a.taxi).map(t => ({ points: t.points, off: 2.6 })), ...on(a.service).map(t => ({ points: t.points, off: 0.6 })), ...on(a.stands).map(s => { const v = s.turn * Math.PI / 2, l = s.bridge || s.id[0] === 'F' ? 7 : 4; return { points: [s.at, { x: s.at.x + Math.sin(v) * l, y: s.at.y - Math.cos(v) * l }], off: l > 5 ? 2.3 : 1.3 }; }), ...on(a.roads).map(t => ({ points: t.points, off: 0.75 }))];
  for (let i = 0; i < a.wide / 0.8; i++) for (let j = 0; j < a.deep / 0.8; j++) {
    const x = (i + 0.2 + 0.6 * noise(i, j, 885)) * 0.8, y = (j + 0.2 + 0.6 * noise(i, j, 886)) * 0.8; if (noise(Math.floor(x / 3.1), Math.floor(y / 2.3), 887) < (level < 4 ? 0.74 : 0.64) || noise(i, j, 888) < 0.42) continue;
    if (!land.some(s => x > s.x + 0.5 && x < s.x + s.w - 0.5 && y > s.y + 0.5 && y < s.y + s.h - 0.5) || full.some(s => x > s.x - 0.55 && x < s.x + s.w + 0.55 && y > s.y - 0.55 && y < s.y + s.h + 0.55)) continue;
    if (!lines.some(l => l.points.some((q, k) => k > 0 && far({ x, y }, l.points[k - 1]!, q) < l.off)) && !on(a.trees).some(q => Math.hypot(q.x - x, q.y - y) < 0.8)) out.push({ x, y, large: noise(i, j, 889) > 0.45 });
  }
  return [...out, ...on(a.trees).map((q, i) => ({ x: q.x, y: q.y, large: i % 3 > 0 }))];
}
export function far(q: Point, a: Point, b: Point): number { const dx = b.x - a.x, dy = b.y - a.y, k = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(q.x - a.x - dx * k, q.y - a.y - dy * k); }
