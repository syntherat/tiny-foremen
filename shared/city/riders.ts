// The townspeople who go by bus or by train (docs/riders.md): where they wait, what they get on, and where
// they get off. strollers.ts walks them like everybody else. Only in the page: nothing is saved.
//
//   a wait   a bus stop, or one direction's side of a platform, with a few spots to stand on
//   a trip   from one wait to another on the same line, with a walk at both ends
//
// Nobody is drawn on the way between a station's doors and its platforms, nor aboard.
import type { Point, Rect } from '../town.ts';
import type { Ride } from './buses.ts';
import { afootAt, type When } from './day.ts';
import { CELL } from './planGrid.ts';
import type { Scenery } from './scenery.ts';
import { isHouse, pieceKey, type StationPiece } from './stations.ts';
import type { Car, Traffic } from './traffic.ts';
import type { Halt, Train, Trains } from './trains.ts';
import type { CityView, ViewSite } from './view.ts';
import type { Place, Walking } from './walking.ts';

// at: where they stand; on: from there to where they get on; way: from the platform's way in to `at` (trains only).
export type Spot = { at: Point; on: Point[]; way?: Point[]; floor?: Rect };
export type Wait = {
  id: string; by: 'bus' | 'train'; cell: number; spots: Spot[]; look: Point; // look: what they face; cell: the street cell they come by
  doors: ViewSite[]; site?: string; //  the ones near it; site: the school it is for
  off: Point[]; //                      out of a bus, on to the pavement
  gate?: Place; hall?: Point; house?: string; // a station's: on the pavement before it, inside its doors, and its name
  halt?: { way: Trains['ways'][number]; at: Halt };
  roof?: Point; //                      the shelter behind them
};
export type Stage = 'to' | 'through' | 'in' | 'wait' | 'on' | 'ride' | 'off' | 'out' | 'from'; // through, out: inside a station
export type Trip = { from: Wait; to: Wait; spot: number; dest: ViewSite; stage: Stage; left: number; car?: Car; train?: Train; school?: boolean };

const BUS_GOAL = 1.3, TRAIN_GOAL = 4.5; // parties at a stop, and on a platform, at the busiest hour
const NEAR = { bus: 5, train: 14 }; //      cells people walk to a stop, and to a station
const ALONG = [0.1, -0.45, 0.6, -1, -1.45]; // spots at a stop: tiles ahead of its middle
const DOOR = 0.75, REAR = -0.4, KERB = 1.02; // where they get on and off a bus: tiles ahead of its middle, and from the street's
const TOUCH = 1.75, EDGE = 0.55, TRAIN = 0.3; // tiles from a track to a platform beside it; from its edge to who waits; from the track's middle to a train's doors
const SPOTS = 7, FURTHEST = 0.65; //       on a platform; how much of the way round somebody rides at the most
const OPEN = /-(open|island)$/, PLATFORM = /-(open|island|roofed|wing|stairs)$/;
const TURN: Point[] = [{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: 0, y: -1 }, { x: -1, y: 0 }]; // where a piece's front looks
export const PATIENCE = 260; //            seconds somebody waits at the most

const mod = (a: number, n: number) => ((a % n) + n) % n;
const outside = (r: Rect, p: Point) => Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.w), Math.max(r.y - p.y, 0, p.y - r.y - r.h));

export class Riders {
  waits: Wait[] = [];
  private named = new Map<string, Wait>(); // the same, by their ids
  private readonly traffic: Traffic | undefined;
  private readonly trains: Trains | undefined;
  private pieces: StationPiece[] = [];
  private floors = new Map<number, StationPiece[]>(); // by street cell
  private cols = 1;

  constructor(traffic: Traffic | undefined, trains: Trains | undefined) { this.traffic = traffic; this.trains = trains; }

  // ---------- where they wait ----------

  // The city as it is now, once its buses and trains run.
  set(view: CityView, scenery: Pick<Scenery, 'stations' | 'buses'>, walking: Walking, doors: ViewSite[]): void {
    this.cols = view.cols; this.pieces = scenery.stations.filter(p => !p.over); this.floors.clear();
    for (const p of this.pieces) for (let y = Math.floor(p.rect.y / CELL); y * CELL < p.rect.y + p.rect.h; y++) for (let x = Math.floor(p.rect.x / CELL); x * CELL < p.rect.x + p.rect.w; x++) { const i = y * view.cols + x, at = this.floors.get(i); if (at) at.push(p); else this.floors.set(i, [p]); }
    this.waits = [...this.stops(scenery), ...this.platforms(view, walking)];
    for (const w of this.waits) {
      const x = w.cell % view.cols, y = Math.floor(w.cell / view.cols);
      w.doors = doors.filter(s => view.isle[s.door] === view.isle[w.cell] && s.door !== w.cell && Math.abs(s.door % view.cols - x) + Math.abs(Math.floor(s.door / view.cols) - y) <= NEAR[w.by]);
    }
    this.waits = this.waits.filter(w => w.doors.length);
    this.named = new Map(this.waits.map(w => [w.id, w]));
  }

  private stops({ buses }: Pick<Scenery, 'buses'>): Wait[] {
    if (!this.traffic?.buses.runs.length) return [];
    return buses.stops.map(s => {
      const mid = { x: (s.cell % this.cols + 0.5) * CELL, y: (Math.floor(s.cell / this.cols) + 0.5) * CELL }, on = (ahead: number, side: number): Point => ({ x: mid.x + s.way.x * ahead - s.way.y * side, y: mid.y + s.way.y * ahead + s.way.x * side });
      const side = (s.wait.y - mid.y) * s.way.x - (s.wait.x - mid.x) * s.way.y, school = buses.lines.find(l => l.school && l.keys[0] === s.id);
      return { id: s.id, by: 'bus' as const, cell: s.cell, spots: ALONG.map(a => ({ at: on(a, side), on: [on(DOOR, 1.25), on(DOOR, KERB)] })), look: { x: s.way.y, y: -s.way.x }, ...(s.shelter ? { roof: s.shelter } : {}), doors: [], off: [on(REAR, KERB), on(REAR, 1.3)], ...(school ? { site: school.id.slice('school-'.length) } : {}) };
    });
  }

  // Beside each track a train stops at, where a platform touches it and a street comes to the station's doors.
  private platforms(view: CityView, walking: Walking): Wait[] {
    const { trains } = this, out: Wait[] = [];
    if (!trains) return out;
    const gates = view.stations.map(s => {
      const r = { x: s.rect.x * CELL, y: s.rect.y * CELL, w: s.rect.w * CELL, h: s.rect.h * CELL }, house = this.pieces.find(p => isHouse(p.id) && outside(r, p) < CELL);
      if (!house) return undefined;
      const d = TURN[house.turn]!, deep = Math.min(house.rect.w, house.rect.h) / 2;
      for (let k = 0.5; k < 4; k++) {
        const x = Math.floor((house.x + d.x * (deep + k * CELL) - 0.01) / CELL), y = Math.floor((house.y + d.y * (deep + k * CELL) - 0.01) / CELL), cell = y * view.cols + x;
        if (!walking.isStreet(cell)) continue;
        const front = d.y ? d.y > 0 ? 'S' : 'N' : d.x > 0 ? 'E' : 'W', { at } = walking.door({ rect: s.rect, door: cell, front });
        return { cell, gate: { cell, at }, hall: d.x ? { x: house.x + d.x * (deep - 0.45), y: at.y } : { x: at.x, y: house.y + d.y * (deep - 0.45) }, house: pieceKey(house) };
      }
      return undefined;
    });
    for (const [n, way] of trains.ways.entries()) for (const at of way.halts) {
      const g = at.station === undefined ? undefined : gates[at.station];
      if (!g) continue;
      const spots = this.beside(way, at.at);
      if (spots.list.length) out.push({ id: `${way.line}/${n}/${at.at.toFixed(1)}`, by: 'train', cell: g.cell, spots: spots.list, look: spots.look, doors: [], off: [], gate: g.gate, hall: g.hall, house: g.house, halt: { way, at } });
    }
    return out;
  }

  // Spots on the open part of a platform, near where the train's doors will be: under a roof nobody could be seen.
  private beside(way: Trains['ways'][number], halt: number): { list: Spot[]; look: Point } {
    const trains = this.trains!, half = Math.min(way.half, trains.lengths.line / 2), list: Spot[] = [];
    let look: Point = { x: 0, y: 1 };
    for (const side of [1, -1]) {
      const by = (o: number, d: number): Point => { const { at, way: w } = trains.on(way, halt, o); return { x: at.x - w.y * d * side, y: at.y + w.x * d * side }; };
      // The platform at so many tiles along, and how far its edge is from the track.
      const edge = (o: number) => { for (let d = 0.3; d < TOUCH; d += 0.05) { const p = by(o, d), piece = this.piece(p); if (piece && PLATFORM.test(piece.id)) return { d, piece }; } return undefined; };
      const run: { o: number; d: number; piece: StationPiece }[][] = [];
      let was = false;
      for (let o = -half - 3; o <= half + 3; o += 0.25) { const e = edge(o), open = !!e && OPEN.test(e.piece.id); if (open) { if (!was) run.push([]); run.at(-1)!.push({ o, ...e }); } was = open; }
      for (const r of run) {
        const a = r[0]!, b = r.at(-1)!, nearest = Math.max(a.o, Math.min(b.o, 0));
        if (b.o - a.o < 1 || Math.abs(nearest) > half - 1) continue; // no door of a train comes by it
        const inner = Math.abs(a.o) < Math.abs(b.o) ? a : b;
        for (let k = 0; k * 0.75 + 0.4 < b.o - a.o - 0.2; k++) {
          const o = inner.o + (inner === a ? 1 : -1) * (0.4 + k * 0.75), e = r.reduce((m, q) => Math.abs(q.o - o) < Math.abs(m.o - o) ? q : m), slim = Math.min(e.piece.rect.w, e.piece.rect.h) < 2;
          const stand = e.d + (slim ? 0.36 : EDGE + (k % 2) * 0.3), door = Math.max(-half + 0.9, Math.min(half - 0.9, o)), lane = e.d + (slim ? 0.5 : 1.5), start = by(inner.o, lane);
          if (door < a.o - 0.1 || door > b.o + 0.1) continue;
          list.push({ at: by(o, stand), on: [by(door, stand), by(door, TRAIN)], way: [start, by(o, lane)], floor: e.piece.rect });
        }
      }
      if (list.length) { const { way: w } = trains.on(way, halt); look = { x: w.y * side, y: -w.x * side }; break; }
    }
    return { list: list.sort((a, b) => outside({ x: a.at.x, y: a.at.y, w: 0, h: 0 }, a.way![0]!) - outside({ x: b.at.x, y: b.at.y, w: 0, h: 0 }, b.way![0]!)).slice(0, SPOTS), look };
  }

  // The shelter somebody waits before, and which way the road is: a picture as wide as that has to know (townspeople.ts).
  roof(t: Trip): { at: Point; road: Point } | undefined { return t.from.roof && (t.stage === 'wait' || t.stage === 'on') ? { at: t.from.roof, road: t.from.look } : undefined; }
  private piece(p: Point): StationPiece | undefined { return this.floors.get(Math.floor(p.y / CELL) * this.cols + Math.floor(p.x / CELL))?.find(s => outside(s.rect, p) === 0); }
  // What somebody on a trip stands on at a station: its ground, and how much of a platform's height they are up.
  floor(p: Point, t: Trip): { rect: Rect; up: number } | undefined {
    const on = this.piece(p);
    if (on && !isHouse(on.id)) return { rect: on.rect, up: PLATFORM.test(on.id) ? 1 : 0 };
    const edge = t.stage === 'on' || t.stage === 'in' || t.stage === 'wait' ? t.from.spots[t.spot]?.floor : t.stage === 'off' ? t.to.spots[t.spot]?.floor : undefined;
    return edge && { rect: edge, up: Math.max(0, Math.min(1, 1.5 - 2 * outside(edge, p))) }; // between it and the train
  }

  // ---------- who goes where ----------

  // Does anything call there now?
  private served(w: Wait): boolean { return w.halt ? this.trains!.all.some(t => t.way === w.halt!.way && !t.goods && !t.leaving) : this.lines(w).length > 0; }
  private lines(w: Wait) { const { buses } = this.traffic!; return buses.runs.filter(r => r.at.has(w.id) && buses.on(r).some(c => !c.bus!.ends)); }
  // Where one can get to from there, not much further than half way round.
  reach(w: Wait, when: When): { to: Wait; school: boolean }[] {
    if (w.halt) { const { way, at } = w.halt; return this.waits.filter(o => { const d = o.halt?.way === way ? mod(o.halt.at.at - at.at, way.round) : 0; return o.house !== w.house && d > 12 && d < way.round * FURTHEST; }).map(to => ({ to, school: false })); }
    const out: { to: Wait; school: boolean }[] = [];
    for (const r of this.lines(w)) {
      const from = r.at.get(w.id)!, all = r.paths.length;
      for (const { n, stop } of r.stops) {
        const ahead = mod(n - from, all), to = this.named.get(stop);
        if (!to || to === w) continue;
        // The school's: there in the morning, home in the afternoon.
        if (r.school ? when.hour < 12 ? n === 0 : from === 0 : ahead < all * FURTHEST) out.push({ to, school: r.school });
      }
    }
    return out;
  }
  // How many parties belong at each now, as long as somebody comes for them.
  goals(when: When, closed: (id: string) => boolean): Map<Wait, number> {
    const now = afootAt(when), out = new Map<Wait, number>();
    for (const w of this.waits) if (!(w.house && closed(w.house)) && this.served(w) && this.reach(w, when).length) out.set(w, Math.min(w.spots.length, (w.by === 'bus' ? BUS_GOAL : TRAIN_GOAL) * now));
    return out;
  }

  // ---------- getting on and off ----------

  // Something that goes there stands at the stop, long enough to get on.
  board(t: Trip): boolean {
    if (t.from.halt) {
      const train = this.trains!.standing(t.from.halt.way, t.from.halt.at);
      if (!train || train.halted < 2.5) return false;
      t.train = train;
      return true;
    }
    const car = this.traffic!.cars.find(c => c.bus && !c.bus.ends && c.bus.halt > 2 && at(c.bus) === t.from.id && c.bus.run.stops.some(s => s.stop === t.to.id) && c.bus.run.school === !!t.school);
    if (!car) return false;
    t.car = car;
    return true;
  }
  // It waits for somebody who is getting on.
  keep(t: Trip): void { if (t.car?.bus && t.car.bus.halt > 0) t.car.bus.halt = Math.max(t.car.bus.halt, 1.6); if (t.train && t.train.halted > 0) t.train.halted = Math.max(t.train.halted, 0.8); }
  // Are they there? 'gone': what they were in has left the city, with them.
  arrived(t: Trip): boolean | 'gone' {
    if (t.to.halt) return !t.train || t.train.gone || !this.trains!.all.includes(t.train) ? 'gone' : this.trains!.standing(t.to.halt.way, t.to.halt.at) === t.train;
    return !t.car?.bus || !this.traffic!.cars.includes(t.car) ? 'gone' : t.car.bus.halt > 0.3 && at(t.car.bus) === t.to.id;
  }
  // The same trip in the city as it is after it grew, or nothing if it can't be made any more.
  again(t: Trip): boolean {
    const same = (w: Wait) => this.waits.find(o => o.id === w.id && o.by === w.by && o.cell === w.cell), from = same(t.from), to = same(t.to), before = (t.stage === 'off' ? t.to : t.from).spots[t.spot], after = (t.stage === 'off' ? to : from)?.spots[t.spot];
    if (t.stage === 'from') return true;
    if (!from || !to || t.stage === 'on' || (t.stage === 'ride' && (!t.train || !this.trains?.all.includes(t.train)))) return false;
    if (t.stage !== 'ride' && t.stage !== 'out' && (!before || !after || Math.hypot(before.at.x - after.at.x, before.at.y - after.at.y) > 0.05)) return false;
    t.from = from; t.to = to;
    return true;
  }
}
// The stop a bus stands at.
const at = (r: Ride): string | undefined => r.halt > 0 && r.done === r.n ? r.run.paths[r.n]!.key : undefined;
