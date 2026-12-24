// Who parks in a new city (docs/traffic.md): the cars in its spaces, on their way in or out of one, or
// looking for one. traffic.ts drives them on the streets; this takes over from the lane to the space.
//
// A car that has driven about for a while takes the first free space on its way: it is kept for it, and
// till it is in, or gone past, nobody else moves in that bay or car park. It turns off only when nobody is
// where it swings out, and it comes back out only into a gap. Spaces are limited: without a free one it
// just drives on. As many come out as go in, so the streets stay as full as they were.
import { stayPull, venueFull } from './crowds.ts';
import type { When } from './day.ts';
import type { Lanes, Path } from './lanes.ts';
import { restOf } from './patrols.ts';
import { placesOf, poseOn, STEP, type OwnCar, type Place, type Space, type Stretch, type Way } from './parking.ts';
import type { Scenery } from './scenery.ts';
import { ofStadium } from './stadiumGround.ts';
import type { Zone } from './cityPlan.ts';
import type { Point } from '../town.ts';
import type { Car, Pose } from './traffic.ts';
import type { CityView } from './view.ts';

export type Spot = { space: Space; doing: 'in' | 'parked' | 'out'; leg: number; s: number; v: number; rest: number; left: number; waited: number }; // rest: till it changes gear, left: till it goes, waited: for a gap; all seconds
export type Goal = { space: Space; d: number; stuck: number }; // d: tiles to where it turns off

const FULL = { car: 0.55, truck: 0.4 }; //    how many spaces have somebody in them at the start
const STAY = [30, 150], ABOUT = [15, 60]; //  seconds parked, and driving about in between, at least and at most
const ON = 1.15, BACK = 0.75, PULL = 1.3; //  tiles a second in a car park, in reverse, and how fast it gets there
const EASE = 1.3; //                          how softly it brakes for its space
const KIND = 14; //                           seconds it waits for a proper gap before it takes a small one
const LONG = { car: 1.36, truck: 2.03 };
const SLACK = 0.03, AT_ONCE = 5; //           a stadium's car park: how far from what it should be it may stray; cars a second that come or go unseen
const OUTFLOW = 1.25; //                      how many more may be on the streets while one empties
const FIELD = new Set(['tractor', 'tractor-shovel', 'harvester']);

export type Streets = { drivers: { comeBy(path: Path): boolean }; cars: Car[]; lanes: Lanes; clock: number; on: Map<Path, Car[]>; luck(): number; when?: When | undefined; zoneAt(at: Point): Zone | undefined; service(kind: OwnCar, home: string): Car | undefined; leftTo(car: Car): number | undefined; make(cell: number, truck: boolean): Car | undefined; join(car: Car, way: Way, v: number): void; quit(car: Car): void; remove(car: Car): void; unseen(at: Point): boolean };

export class Parkers {
  want = 0; //                                      cars on the streets, as at the start
  places: Place[] = [];
  goals: Place[] = []; //                           those a car can drive into
  closed: (place: Place) => boolean = () => false; // still being built: nobody parks there yet
  private empty: Space[] = []; //                   the spaces of those
  private readonly streets: Streets;
  private spaces = new Map<string, Space>();
  private doors = new Map<Path, Space[]>(); //      the spaces whose way in leaves each path
  private readonly who = new Map<Space, Car>(); //  who stands in a space, or has it kept
  private readonly mover = new Map<Place, Car>(); // the one that may move there
  private venues = new Map<string, Space[]>(); //  a stadium's own spaces (docs/events.md)
  private readonly walls = new Map<Path, number[]>(); // where a car on its way in or out stops those behind it

  constructor(streets: Streets) { this.streets = streets; }

  // The city as it is now. Everybody parked stays, if the space is still there.
  set(view: CityView, scenery: Pick<Scenery, 'streets' | 'stations'>, first: boolean): Car[] {
    const old = this.spaces, { streets } = this;
    this.places = placesOf(view, scenery, streets.lanes);
    this.goals = this.places.filter(p => !p.own && p.spaces.some(s => s.in));
    this.spaces = new Map(this.places.flatMap(p => p.spaces.map(s => [s.id, s])));
    this.venues.clear();
    for (const p of this.places) { const of = p.own ? undefined : ofStadium(p.id); if (of) this.venues.set(of, [...this.venues.get(of) ?? [], ...p.spaces.filter(s => !s.truck)]); }
    this.who.clear(); this.mover.clear(); this.doors.clear();
    for (const s of this.spaces.values()) if (s.in) { const list = this.doors.get(s.in.lane.path); if (list) list.push(s); else this.doors.set(s.in.lane.path, [s]); }
    const lost: Car[] = [];
    for (const car of streets.cars) {
      delete car.goal;
      const spot = car.spot;
      if (car.home && !this.spaces.has(car.home)) { lost.push(car); delete car.spot; continue; } // its station is gone
      if (!spot) continue;
      const now = this.spaces.get(spot.space.id), same = now && Math.hypot(now.at.x - spot.space.at.x, now.at.y - spot.space.at.y) < 0.01;
      if (!same) { delete car.spot; lost.push(car); continue; }
      if (spot.doing !== 'parked') {
        const was = spot.space[spot.doing]!, way = now[spot.doing];
        if (!way || way.lane.path.key !== was.lane.path.key || way.legs.length !== was.legs.length || way.legs.some((l, i) => Math.abs(l.long - was.legs[i]!.long) > 0.01)) { spot.doing = 'parked'; spot.left = 5; } else this.mover.set(now.place, car);
      }
      spot.space = now;
      this.who.set(now, car);
      if (now.in) car.path = now.in.lane.path;
    }
    const kept = new Set(this.empty.map(s => s.id)), fresh = [...this.spaces.values()].filter(s => { const o = old.get(s.id); return !o || kept.has(s.id) || Math.hypot(o.at.x - s.at.x, o.at.y - s.at.y) > 0.01; }); // or a space that lies differently, now its car park is paved
    this.empty = fresh.filter(s => this.closed(s.place));
    this.fill(fresh.filter(s => !this.closed(s.place)), view.cols, first);
    this.look();
    return lost;
  }

  private fill(spaces: Space[], cols: number, first: boolean): void {
    const { streets } = this;
    for (const s of spaces) if (s.place.own && !streets.cars.some(c => c.home === s.id)) {
      const car = streets.service(s.place.own.kind, s.id);
      if (!car) continue;
      if (s.in) car.path = s.in.lane.path;
      this.stand(car, s);
    }
    const share = (s: Space) => { const of = streets.when && !s.truck && ofStadium(s.place.id); return of ? venueFull(of, streets.when!) : undefined; };
    for (const s of spaces) if (!s.place.own && !this.who.has(s) && streets.luck() < (share(s) ?? (this.want && streets.when && !s.truck ? 0.25 + 0.5 * stayPull(streets.zoneAt(s.at), s.at, streets.when) : FULL[s.truck ? 'truck' : 'car']))) this.put(s, cols, first);
  }
  private put(s: Space, cols: number, first: boolean): void {
    const { streets } = this, car = streets.make(Math.floor(s.at.y / 3) * cols + Math.floor(s.at.x / 3), s.truck);
    if (!car) return;
    if (s.in) car.path = s.in.lane.path;
    car.spot = { space: s, doing: 'parked', leg: 0, s: 0, v: 0, rest: 0, left: (first ? 1 : STAY[0]!) + STAY[1]! * streets.luck(), waited: 0 };
    this.who.set(s, car);
  }

  // More are in this stadium's car park than belong there now (above 0), or fewer.
  private over(stadium: string): number { const all = this.venues.get(stadium) ?? [], { when } = this.streets; return when ? all.filter(s => this.who.has(s)).length - Math.round(venueFull(stadium, when) * all.length) : 0; }
  // Once a second: a stadium's car park empties when it is over and fills for the next, also where nobody looks.
  settle(cols: number): void {
    const { streets } = this;
    if (!streets.when) return;
    for (const [id, all] of this.venues) {
      const over = this.over(id), slack = Math.max(1, SLACK * all.length);
      if (Math.abs(over) <= slack) continue;
      const list = all.filter(s => { const c = this.who.get(s); return streets.unseen(s.at) && !this.closed(s.place) && (over > 0 ? c?.spot?.doing === 'parked' : !c); });
      for (let n = Math.min(AT_ONCE, Math.abs(over)); n > 0 && list.length; n--) {
        const s = list.splice(Math.floor(streets.luck() * list.length), 1)[0]!;
        if (over < 0) { this.put(s, cols, false); continue; }
        streets.remove(this.who.get(s)!); this.who.delete(s);
      }
    }
  }

  // A station's own car, in its own space.
  stand(car: Car, space: Space): void {
    car.spot = { space, doing: 'parked', leg: 0, s: 0, v: 0, rest: 0, left: restOf(car, this.streets.luck()), waited: 0 };
    this.who.set(space, car);
  }
  spaceOf(car: Car): Space | undefined { return car.home === undefined ? undefined : this.spaces.get(car.home); }

  // Car parks that are finished now. Without traffic their cars just stand there; with it they come by themselves.
  opened(cols: number): void {
    if (!this.empty.length) return;
    const now = this.empty.filter(s => !this.closed(s.place));
    if (!now.length) return;
    this.empty = this.empty.filter(s => !now.includes(s));
    this.fill(this.want ? now.filter(s => s.place.own) : now, cols, false);
  }

  static fits(car: Pick<Car, 'long' | 'big' | 'kind'>, truck: boolean): boolean {
    return !FIELD.has(car.kind.id) && car.long <= LONG[truck ? 'truck' : 'car'] && (truck ? car.big || car.kind.id === 'van' : !car.big);
  }

  // Is there a space for it in this place now?
  free(place: Place, car: Car): boolean { return !place.own && !this.mover.has(place) && place.spaces.some(s => s.in && Parkers.fits(car, s.truck) && !this.who.has(s)) && !this.closed(place); }

  // ---------- on the street ----------

  // Before anybody moves: who heads for a space, and how far it still is.
  look(): void {
    const { cars, clock } = this.streets;
    let about = 0;
    for (const c of cars) if (!c.bus && !c.plough && !c.works && (!c.spot || c.spot.doing === 'out')) about++;
    for (const c of cars) {
      if (c.spot || c.bus || c.plough || c.works || c.rush || c.stand || c.away > 0) continue;
      if (c.goal) {
        const d = this.far(c, c.goal.space.in!);
        c.goal.d = d ?? 0;
        if (d === undefined || c.goal.stuck > 8) this.drop(c);
      } else if (this.streets.when ? ((c.to?.near || c.home) && c.to?.place && /* at full speed a station's car would be past its place before it is marked near */ (this.streets.leftTo(c) ?? 99) < 14) || clock > c.due : clock >= c.due) {
        if (!this.streets.when) c.due = clock + 0.5;
        if ((c.home || about > this.want * (this.streets.when ? 0.6 : 0.92)) && this.find(c)) about--;
      }
      c.tail = c.goal ? Math.max(c.long / 2, -(c.goal.d + (c.goal.space.in!.sweep[0]![0]?.from ?? 0))) : c.long / 2;
    }
  }

  private find(car: Car): boolean {
    let from = -car.s;
    const soon = car.v * car.v / (2 * EASE) + 2.2;
    for (const p of [car.path, ...car.next]) {
      const list = this.doors.get(p)?.filter(s => from + s.in!.lane.s > soon && !(s.in!.before?.kind === 'junction' && this.streets.lanes.junctions.has(car.path.cell)) && (car.home || s.place.own ? car.home === s.id : Parkers.fits(car, s.truck)) && this.open(s, s.in!));
      if (list?.length) {
        const near = list.find(s => s.place === car.to?.place)?.place ?? list.reduce((a, b) => b.in!.lane.s < a.in!.lane.s ? b : a).place, own = list.filter(s => s.place === near), space = own[Math.floor(this.streets.luck() * own.length)]!;
        car.goal = { space, d: from + space.in!.lane.s, stuck: 0 };
        this.who.set(space, car);
        this.mover.set(space.place, car);
        return true;
      }
      from += p.long;
    }
    return false;
  }
  private open(s: Space, way: Way): boolean { return !this.closed(s.place) && !this.who.has(s) && !this.mover.has(s.place) && !way.over.some(o => this.who.has(o)); }
  private drop(car: Car): void {
    const { space } = car.goal!;
    this.who.delete(space); this.mover.delete(space.place);
    delete car.goal;
    car.due = this.streets.clock + 6;
  }

  // Tiles from a car to where a way leaves or joins its lane, if it comes by there.
  private far(car: Car, { lane }: Way): number | undefined {
    let from = -car.s;
    for (const p of [car.path, ...car.next]) { const d = from + lane.s; if (p === lane.path && d > -0.3) return d; from += p.long; }
    return undefined;
  }

  // How fast a car may still go, with a space to turn off to.
  limit(car: Car): number {
    if (!car.goal) return Infinity;
    const { d, space } = car.goal, way = space.in!, end = d < 2 && (car.aside || !this.clear(car, way, way.sweep[0]![0])) ? 0 : way.legs[0]!.back ? 0.25 : 0.95;
    return Math.max(0.04, Math.sqrt(end * end + 2 * EASE * Math.max(0, d - 0.03)));
  }
  // Is somebody on the way into or out of a space beside this lane?
  // Is there a way out of it, with nobody in the way?
  canGo({ out, place }: Space): boolean { return !!out && !this.mover.has(place) && !out.over.some(o => this.who.has(o)); }
  // Does a way into a space leave this lane?
  door(p: Path): boolean { return this.doors.has(p); }
  moving(p: Path): boolean { return [...this.mover.values()].some(c => c.spot && c.spot.doing !== 'parked' && c.spot.space[c.spot.doing]!.chain.some(l => l.path === p)); }
  wallsOn(p: Path): readonly number[] | undefined { return this.walls.get(p); }

  // Is nobody on this much of the lane, or on their way out into it?
  private clear(car: Car, way: Way, need: Stretch): boolean {
    if (!need) return true;
    for (const { path, at } of way.chain) for (const c of this.streets.on.get(path) ?? []) if (c !== car && at + c.s + c.long / 2 > need.from - 0.08 && at + c.s - c.long / 2 < need.to + 0.08) return false;
    for (const c of this.mover.values()) {
      if (c === car || !c.spot) continue;
      const other = c.spot.space[c.spot.doing as 'in' | 'out'], needs = other && this.needs(c.spot, other);
      if (!needs) continue;
      const link = way.chain.find(a => other.chain.some(b => b.path === a.path));
      if (!link) continue;
      const by = link.at - other.chain.find(b => b.path === link.path)!.at;
      if (needs.to + by > need.from - 0.1 && needs.from + by < need.to + 0.1) return false;
    }
    return true;
  }
  private needs(spot: Spot, way: Way): Stretch { const list = way.sweep[spot.leg]!; return spot.s === 0 && spot.v === 0 && way.legs[spot.leg]!.waits ? undefined : list[Math.min(list.length - 1, Math.floor(spot.s / STEP))]; }

  // A gap to come out into: nobody has to brake for it, or, after a while, nobody has to brake hard.
  private gap(car: Car, way: Way, waited: number): boolean {
    if (this.streets.drivers.comeBy(way.lane.path)) return false; // an agent comes by
    const need = way.sweep[way.legs.findIndex(l => l.waits)]![0]!;
    if (!this.clear(car, way, { from: need.from, to: need.to + 0.4 })) return false;
    for (const c of this.streets.cars) {
      if (c.spot || c.rush || c.away > 0) continue;
      const d = this.far(c, way);
      if (d === undefined || d < 0) continue;
      const free = d + need.from - c.long / 2;
      if (free < (waited > KIND || car.lights ? c.v * c.v / 3.5 + c.v * 0.7 + 0.5 : c.v * 3 + 1)) return false;
    }
    return true;
  }

  // ---------- off the street ----------

  // After everybody has driven: those who reach their space turn in, and those in one move on.
  move(dt: number): void {
    const { streets } = this;
    let about = 0;
    for (const c of streets.cars) if (!c.spot || c.spot.doing === 'out') about++;
    for (const car of streets.cars) {
      const { goal, spot } = car;
      if (goal && !(car.away > 0)) {
        const way = goal.space.in!, d = this.far(car, way);
        if (d !== undefined && d < 0.05 && !car.aside && this.clear(car, way, way.sweep[0]![0])) {
          streets.quit(car);
          car.spot = { space: goal.space, doing: 'in', leg: 0, s: Math.max(0, way.legs[0]!.back ? 0 : -d), v: way.legs[0]!.back ? 0 : car.v, rest: way.legs[0]!.back ? 0.4 : 0, left: 0, waited: 0 };
          car.v = 0; car.next = []; delete car.goal; delete car.before; delete car.hold; delete car.since;
        } else if (car.v < 0.08 && d !== undefined && d < 0.6) goal.stuck += dt;
        continue;
      }
      if (!spot) continue;
      if (spot.doing === 'parked') {
        car.brake = false;
        if ((spot.left -= dt) > 0) continue;
        const { place } = spot.space, stadium = car.big || car.home ? undefined : ofStadium(place.id), over = stadium && streets.when ? this.over(stadium) : 0;
        if (!this.canGo(spot.space) || (car.home ? !this.want || !streets.when : about >= this.want * (over > 0 ? OUTFLOW : 1) && !car.haul)) { spot.left = 1 + 2 * streets.luck(); continue; }
        if (streets.when && !car.big && !car.home && streets.luck() < (stadium ? over > 0 ? 0 : 0.9 : 0.9 * stayPull(streets.zoneAt(spot.space.at), spot.space.at, streets.when))) { spot.left = 15 + 30 * streets.luck(); continue; } // where people want to be they stay
        about++;
        this.mover.set(place, car);
        Object.assign(spot, { doing: 'out', leg: 0, s: 0, v: 0, rest: 0.8, waited: 0 });
        continue;
      }
      this.drive(car, spot, dt);
    }
    this.walls.clear();
    for (const c of this.mover.values()) {
      const way = c.spot && c.spot.doing !== 'parked' ? c.spot.space[c.spot.doing] : undefined, need = way && this.needs(c.spot!, way);
      if (!need) continue;
      const line = need.from - 0.1, links = way.chain.filter(l => l.at <= line && line < l.at + l.path.long); // several where they come out of a junction
      for (const link of links.length ? links : [way.chain[0]!]) {
        const at = Math.max(0, line - link.at), list = this.walls.get(link.path);
        if (list) list.push(at); else this.walls.set(link.path, [at]);
      }
    }
  }

  private drive(car: Car, spot: Spot, dt: number): void {
    const { space } = spot, way = space[spot.doing as 'in' | 'out']!, leg = way.legs[spot.leg]!, last = spot.leg === way.legs.length - 1;
    car.brake = true;
    if ((spot.rest -= dt) > 0) return;
    if (leg.waits && spot.s === 0 && spot.v === 0) { spot.waited += dt; if (!this.gap(car, way, spot.waited)) return; }
    const left = leg.long - spot.s, end = last && spot.doing === 'out' ? (way.slow ? 0.25 : 1.3) : 0, top = Math.min(leg.back ? BACK : ON + (last && spot.doing === 'out' ? 0.4 : 0), Math.sqrt(end * end + 2 * PULL * left) + 0.03);
    const v = Math.min(top, spot.v + PULL * dt);
    car.brake = v < spot.v - 0.01;
    car.odo += v * dt; spot.s += v * dt; spot.v = v;
    if (spot.s < leg.long) return;
    if (!last) { spot.leg++; spot.s = 0; spot.v = 0; spot.rest = 0.35; return; }
    this.mover.delete(space.place);
    if (spot.doing === 'in') { Object.assign(spot, { doing: 'parked', s: 0, v: 0, left: car.home ? restOf(car, this.streets.luck()) : STAY[0]! + (STAY[1]! - STAY[0]!) * this.streets.luck() }); car.brake = false; return; }
    this.who.delete(space);
    delete car.spot;
    car.due = this.streets.clock + ABOUT[0]! + (ABOUT[1]! - ABOUT[0]!) * this.streets.luck();
    this.streets.join(car, way, v);
  }

  pose(spot: Spot): Pose {
    const { space, doing } = spot, p = doing === 'parked' ? space : poseOn(space[doing]!.legs[spot.leg]!, spot.s);
    return { at: p.at, way: p.way, z: 0, climb: 0 };
  }
  // Which way it signals: right to turn off, and out of a kerb bay to the left.
  signal(car: Car): -1 | 0 | 1 {
    if (car.spot) return car.spot.doing === 'parked' ? 0 : car.spot.doing === 'out' && car.spot.space.place.kerb ? -1 : 1;
    return car.goal && car.goal.d < 5 ? 1 : 0;
  }
}
