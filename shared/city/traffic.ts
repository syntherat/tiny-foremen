// The cars on the streets of a new city (docs/traffic.md): which there are, and how each one drives
// its lane. Worked out in the page and never saved; the same seed and steps give the same traffic.
//
// With a time of day (day.ts) every car goes somewhere: to a space where people want to be at that hour, or
// with goods to a door, or out of town; and there are as many as belong to the hour. Without one it wanders:
// at each junction it picks a way on. It keeps its distance from the car in front, slows
// for bends, and turns round at dead ends. It drives into a junction (junctions.ts) only with leave: its
// light is green or its turn has come, nobody is in its way, and there is room for it on the other side.
// With leave it never has to stop in the middle, so a junction can't jam.
import type { Point } from '../town.ts';
import { VEHICLES, type Area, type Paint, type VehicleKind } from '../vehicles.ts';
import type { Barriers, Live } from './barriers.ts';
import type { Lift, Lifts } from './lifts.ts';
import { liftOf } from './roadBridges.ts';
import { Buses, type Ride } from './buses.ts';
import type { Zone } from './cityPlan.ts';
import { busier, parkPull, venuePull } from './crowds.ts';
import { busyAt, careful, goods, outNow, type When } from './day.ts';
import { Drivers, type Drive } from './drivers.ts';
import { Emergencies } from './emergencies.ts';
import { Freight, type Haul } from './freight.ts';
import { lampOf, type Entry, type Junction } from './junctions.ts';
import { spotAt, type Lanes, type Path } from './lanes.ts';
import { Parkers, type Goal, type Spot } from './parkers.ts';
import { touching, type OwnCar, type Place, type Way } from './parking.ts';
import type { Scenery } from './scenery.ts';
import { RoadWorks } from './roadWorks.ts';
import { SiteTrucks } from './siteTrucks.ts';
import { Ploughs } from './ploughs.ts';
import { nextOn, overdue, setOut, type Round } from './patrols.ts';
import { ofStadium } from './stadiumGround.ts';
import { Trips } from './trips.ts';
import type { CityView } from './view.ts';

const PER = [100, 40, 15, 8, 5]; //         street cells to a car at rush hour, by the street's level
export const MOST = 300;
const SPEED = [2.6, 3.5, 4.1, 4.6, 4.6]; // tiles a second, by the street's level
const SLOW: Partial<Record<Path['kind'], number>> = { junction: 3.2, back: 1, round: 1.7 };
const PULL = 2.2, BRAKE = 3; //            tiles a second, each second
const GAP = 0.45, AHEAD = 14; //           tiles left to the car in front, and how far a driver looks
const LINE = 0.28; //                      tiles before a junction where a car's nose stops
const LOOK = 0.7, PATIENCE = 9, OTHER = 6; // seconds: stopped at a sign; waiting before it goes first; before it tries another way
const SIDE = { small: 0.72, big: 0.86, swings: 0.97 }; // tiles between the middles of two lanes for cars to pass; swings: a big one that turns
const AXLES = 0.3; //                      its wheels are this part of its length from its middle
const TICK = 0.05; //                      the longest step, in seconds
const TURNOVER = 1; //                     seconds between two looks at whether there are too many or too few
const LATE = 200, NEAR = 14, STUCK = 60; // seconds till it takes any space; tiles from its place where it starts to look; seconds till one that stands still is taken away
const OVER = 0.32, OVERS = 0.6; //         tiles it pulls over, and seconds that takes
const FOOT = 0.42; //           how near its line somebody on foot is in its way
const AWAY = 0.05, STRAY = 5; //           how many go out of town, and how readily they take a longer way (tiles)
const ACROSS = 0.5; //      of the cars look for something to do on another island, where there is a road bridge

const AREA: Record<Zone, Area> = {
  farmland: 'farm', village: 'village', residential: 'homes', urbanResidential: 'homes', industrial: 'industry',
  downtown: 'city', commercial: 'city', civic: 'city', entertainment: 'city', education: 'city', waterfront: 'city',
};
const BIG = new Set(['delivery', 'flatbed', 'rubbish', 'tanker', 'container', 'bus', 'bus-school', 'fire-engine', 'harvester', 'snowplough', 'tipper', 'mixer']);
const RARE = new Set(['tractor', 'tractor-shovel', 'harvester', 'rubbish', 'sports']); // a quarter as many as the rest
const PACE: Record<string, number> = { tractor: 0.55, 'tractor-shovel': 0.55, harvester: 0.45, rubbish: 0.75, snowplough: 0.7, container: 0.82, tanker: 0.82, tipper: 0.82, mixer: 0.8, flatbed: 0.85, delivery: 0.9, sports: 1.12 };

export type Car = {
  id: number; kind: VehicleKind; paint: Paint; long: number; pace: number; big: boolean;
  path: Path; s: number; v: number; //  where its middle is on its path, and how fast it goes
  next: Path[]; before?: Path; //       the paths it goes on by, and the one it came by
  brake: boolean; away: number; //      its brake lights; seconds till it comes back from off the map
  odo: number; //                       tiles driven, for where it is on the ways it has leave for
  hold?: number; //                     tiles to where it has to stop, while it has no leave
  since?: number; //                    when it stopped at the line
  due: number; //                       when it starts to look for somewhere to park
  tail: number; //                      tiles from its middle back to where those behind it have to stay
  goal?: Goal; //                       the space it heads for
  spot?: Spot; //                       the space it is in, or on its way in or out of: then it's in no lane
  to?: { place?: Place; far: Map<Path, number>; near: boolean }; // where it is going, and how far that is from everywhere
  astray: number; //                    till then it goes any way: the one it wanted was blocked
  still: number; //                     how long it has stood on the street
  gone?: boolean; //                    taken away
  bus?: Ride; //                        it runs on a line (buses.ts)
  haul?: Haul; //                       it is on an errand (freight.ts)
  home?: string; //                     its space at its station (patrols.ts): only its own
  plough?: { to?: number; at?: Point; seen: number; home?: boolean }; // it clears snow (ploughs.ts): the cell it heads for, and where that is; 0 to 1, as it comes and goes
  works?: { site: string; home?: boolean }; // it drives for a building site (siteTrucks.ts); home: it is done there
  round?: Round; //                     what is left of its round
  aside: number; //                     1: pulled over, for an agent's car to pass, or one with its lights on
  lights?: boolean; //                  its blue lights flash (emergencies.ts)
  rush?: Drive; //                      it drives with them on (drivers.ts): then it is in no lane
  stand?: Stand; //                     it stops at the kerb for a while
};
// Where a car stops at the kerb, by its `odo`, and how far over: on its way there, standing, or off again.
export type Stand = { at: number; kerb: number; now: 'to' | 'still' | 'off' };
// Leave to cross a junction: by which paths, and how far it has driven (odo) when it gets to each.
type Leave = { car: Car; gate: string; parts: { path: Path; from: number }[]; from: number; to: number };
type Asks = { car: Car; j: Junction; entry?: Entry; k: number; far: number; rank: number };
export type Pose = { at: Point; way: Point; z: number; climb: number }; // way: where it points, one tile long; climb: how much higher the road is after a tile

const WIDE_ENOUGH = new Set<Path['kind']>(['street', 'bend', 'junction', 'out', 'in']);
const off = (c: Car) => c.away > 0 || !!c.spot || !!c.rush; // in no lane now
const NEAR_AGENT = 30; // tiles
const SWAY = 3; // tiles it takes a car to pull in to the kerb, and out again

export class Traffic {
  readonly cars: Car[] = [];
  lanes: Lanes;
  readonly on = new Map<Path, Car[]>(); // everybody on each path, the furthest along first
  readonly parkers: Parkers;
  private view: CityView;
  private readonly length: (kind: string, paint: Paint) => number;
  private seed: number;
  private left = 0;
  clock = 0; //                          seconds; the traffic lights go by it
  private leaves = new Map<Junction, Leave[]>();
  when?: When | undefined; //            the time of day; without one it is always as busy, and nobody goes anywhere
  unseen: (at: Point) => boolean = () => true; // nobody looks there: cars may come and go
  private readonly full: number; //      cars at rush hour
  trips: Trips;
  readonly drivers: Drivers; //          the agents' own cars
  readonly buses: Buses;
  readonly freight: Freight; //         who brings what to whom
  readonly emergencies: Emergencies;
  readonly ploughs: Ploughs;
  readonly trucks: SiteTrucks;
  readonly works: RoadWorks; //         streets with one lane closed
  people: Point[] = []; //              agents on their way on foot
  crossing: Point[] = []; //            townspeople on the road just now (strollers.ts)
  private stops: { path: Path; goods: number }[] = []; // where goods can go
  bars?: Barriers | undefined; //        the level crossings
  lifts?: Lifts | undefined; //          the bridges that open for ships
  private looked = 0;

  // `share`: how much of rush hour, 0 to 1. `length`: a vehicle's, in tiles.
  constructor(view: CityView, scenery: Pick<Scenery, 'streets' | 'stations'> & Partial<Pick<Scenery, 'buses'>>, lanes: Lanes, share: number, length: (kind: string, paint: Paint) => number, seed = view.world.seed, when?: When) {
    this.view = view; this.lanes = lanes; this.length = length; this.seed = seed >>> 0 || 1; this.when = when; this.trips = new Trips(lanes); this.drivers = new Drivers(lanes, this.trips, length);
    const places = [...lanes.paths.values()].filter(p => (p.kind === 'street' || p.kind === 'over') && !(p.span && liftOf(p.span.bridge)) && p.long > 2 && !lanes.junctions.has(p.cell));
    const weight = (p: Path) => 1 / PER[p.level]! / 2, cells = new Map([...lanes.paths.values()].map(p => [p.cell, p.level]));
    this.full = Math.min(MOST, Math.round([...cells.values()].reduce((n, level) => n + 1 / PER[level]!, 0) * share));
    const want = this.now();
    let total = 0;
    const sums = places.map(p => total += weight(p));
    for (let tries = 0; this.cars.length < want && tries < want * 20; tries++) {
      const r = this.luck() * total, p = places[sums.findIndex(n => n > r)];
      if (p) this.start(p);
    }
    this.parkers = new Parkers(this);
    this.works = new RoadWorks(this);
    this.drivers.works = this.works;
    this.parkers.want = this.cars.length;
    this.parkers.set(view, scenery, true);
    this.doors();
    this.freight = new Freight(this);
    this.freight.shut = cell => this.works.has(cell);
    this.freight.set(view, scenery);
    for (const c of this.cars) if (!c.spot) this.send(c);
    this.buses = new Buses(this, share);
    this.buses.set(scenery.buses, lanes);
    this.emergencies = new Emergencies(this, seed);
    this.emergencies.set(view);
    this.trucks = new SiteTrucks(this);
    this.ploughs = new Ploughs(this);
    this.ploughs.set(view);
  }

  // One lane of these street cells is dug up now, then the other. Lorries on their way there go elsewhere.
  dig(cells: number[]): boolean {
    if (!this.works.begin(cells, this.view.cols)) return false;
    for (const c of this.cars) { const h = c.haul; if (h?.kerb && !h.halt && !h.done && !off(c) && cells.includes(h.kerb.cell)) { delete c.haul; this.replan(c); } }
    return true;
  }

  // How many belong on the streets now.
  private now(): number { return this.full && this.when ? Math.max(1, Math.round(Math.min(this.full, this.full * busyAt(this.when) * busier(this.when)))) : this.full; }

  // The same numbers every time, from the seed.
  luck(): number { let t = this.seed = this.seed + 0x6d2b79f5 >>> 0; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }

  // A car for this street cell, of a kind that belongs there.
  private kindFor(cell: number, ok: (k: VehicleKind) => boolean): Pick<Car, 'kind' | 'paint' | 'long'> | undefined {
    const zone = this.view.zones[this.view.district[cell] ?? -1], area = zone ? AREA[zone] : 'city', all = VEHICLES.filter(k => !k.later && ok(k)), here = all.filter(k => k.areas.includes(area));
    const kinds = (here.length ? here : all).map(k => ({ k, n: (RARE.has(k.id) ? 1 : 4) * (this.when ? outNow(k.id, this.when) : 1) })).filter(q => q.n > 0);
    let r = this.luck() * kinds.reduce((n, q) => n + q.n, 0);
    const kind = (kinds.find(q => (r -= q.n) < 0) ?? kinds.at(-1))?.k;
    if (!kind) return undefined;
    const paint = kind.paints[Math.floor(this.luck() * kind.paints.length)]!;
    return { kind, paint, long: this.length(kind.id, paint) };
  }
  private add(k: Pick<Car, 'kind' | 'paint' | 'long'>, path: Path, s: number): Car {
    const car: Car = { id: this.made++, ...k, pace: (PACE[k.kind.id] ?? 1) * (0.92 + 0.16 * this.luck()), big: BIG.has(k.kind.id), path, s, v: 0, next: [], brake: false, away: 0, odo: 0, due: 60 * this.luck(), tail: k.long / 2, astray: 0, still: 0, aside: 0 };
    this.cars.push(car);
    return car;
  }
  private made = 0;
  // One for a line.
  bus(id: string, paint: Paint, path: Path, s: number, ride: Ride): Car {
    const kind = VEHICLES.find(k => k.id === id)!, car = this.add({ kind, paint, long: this.length(id, paint) }, path, s);
    car.bus = ride; car.due = Infinity; car.pace = 0.92;
    this.enter(car, path);
    this.plan(car);
    return car;
  }
  // One that clears snow.
  plough(path: Path): void {
    const kind = VEHICLES.find(k => k.id === 'snowplough')!, paint = kind.paints[0]!, car = this.add({ kind, paint, long: this.length(kind.id, paint) }, path, path.long / 2);
    car.plough = { seen: 0 }; car.due = Infinity;
    this.enter(car, path);
    this.send(car);
    this.plan(car);
  }
  // One for a building site.
  lorry(id: string, path: Path, site: string, haul: Haul): void {
    const kind = VEHICLES.find(k => k.id === id)!, paint = kind.paints[Math.floor(this.luck() * kind.paints.length)]!, car = this.add({ kind, paint, long: this.length(id, paint) }, path, path.long / 2);
    car.works = { site }; car.haul = haul; car.due = Infinity;
    this.enter(car, path);
    this.send(car);
    this.plan(car);
  }
  private start(path: Path): Car | undefined {
    const blind = this.lanes.blind.has(path.to), k = this.kindFor(path.cell, k => !(blind && BIG.has(k.id))), s = path.long * (0.3 + 0.4 * this.luck());
    if (!k || this.on.get(path)?.some(c => Math.abs(c.s - s) < (c.long + k.long) / 2 + GAP)) return undefined;
    const car = this.add(k, path, s);
    this.enter(car, path);
    return car;
  }
  // One that stands in a space.
  make(cell: number, truck: boolean): Car | undefined {
    const [path] = this.lanes.paths.values(), k = this.kindFor(cell, kind => Parkers.fits({ kind, big: BIG.has(kind.id), long: Math.max(...kind.paints.map(p => this.length(kind.id, p))) }, truck));
    return k && path && this.add(k, path, 0);
  }
  // A station's own.
  service(id: OwnCar, home: string): Car | undefined {
    const [path] = this.lanes.paths.values(), kind = VEHICLES.find(k => k.id === id)!, paint = kind.paints[0]!;
    if (!path) return undefined;
    const car = this.add({ kind, paint, long: this.length(id, paint) }, path, 0);
    car.home = home; car.due = Infinity;
    return car;
  }
  // Out of a space, onto the lane.
  join(car: Car, way: Way, v: number): void {
    car.s = way.lane.s; car.v = v; car.next = []; car.tail = car.long / 2;
    if (way.before) car.before = way.before; else delete car.before;
    this.enter(car, way.lane.path);
    if (car.home) { car.due = Infinity; if (!car.lights) setOut(car, this.clock, this.luck()); }
    this.send(car);
    this.plan(car);
  }

  // ---------- where to ----------

  zoneAt(p: Point): Zone | undefined { return this.view.zones[this.view.district[Math.floor(p.y / 3) * this.view.cols + Math.floor(p.x / 3)] ?? -1]; }

  // The streets at the buildings, for whoever brings goods.
  private doors(): void {
    const at = new Map<number, Path>();
    for (const p of this.lanes.paths.values()) if (p.kind === 'street' && !this.lanes.junctions.has(p.cell)) at.set(p.cell, p);
    this.stops = this.view.sites.flatMap(s => { const path = at.get(s.door); return path ? [{ path, goods: goods(this.view.zones[this.view.district[s.door] ?? -1]) }] : []; });
  }

  // Somewhere to go: of a few places that suit the hour the nearest that is not next door.
  send(car: Car): void {
    delete car.to;
    if (car.plough) { this.ploughs.send(car); return; }
    if (car.works) { this.trucks.send(car); return; }
    const { when } = this;
    if (!when || !this.full) return;
    if (car.home) { car.astray = 0; const to = nextOn(car, this.parkers.spaceOf(car), this.stops, this.trips, () => this.luck()); if (to) car.to = to; return; }
    if (this.freight.send(car)) return;
    car.due = this.clock + LATE; car.astray = 0;
    const park = Parkers.fits(car, false) || Parkers.fits(car, true), out = this.lanes.entries.length ? [...this.lanes.paths.values()].filter(p => p.kind === 'out') : [];
    const any = <T>(list: T[], weigh: (t: T) => number): T | undefined => { let r = this.luck() * list.reduce((n, t) => n + weigh(t), 0); return list.find(t => (r -= weigh(t)) < 0); };
    const drawTo = (p: Place) => { const stadium = ofStadium(p.id), { at } = p.spaces[0]!; return stadium ? venuePull(stadium, when) : parkPull(this.zoneAt(at), at, when); };
    let best: { d: number; to: NonNullable<Car['to']> } | undefined;
    if (out.length && this.luck() < AWAY) { const far = this.trips.to(this.lanes, out); if (far.has(car.path)) { car.to = { far, near: false }; return; } }
    // Some have business on another island: over a road bridge.
    const isle = (p: Path) => this.view.isle[p.cell], over = this.lanes.bridged && this.luck() < ACROSS, there = (p: Path | undefined) => !over || !!p && isle(p) !== isle(car.path);
    for (let n = 0, found = 0; n < 9 && found < 3; n++) {
      const place = park ? any(this.parkers.goals, p => p.spaces.some(s => s.in && Parkers.fits(car, s.truck)) && there(p.spaces.find(s => s.in)?.in!.lane.path) ? (car.big ? goods(this.zoneAt(p.spaces[0]!.at)) : drawTo(p)) * p.spaces.length ** 0.5 : 0) : undefined, stop = park ? undefined : any(this.stops, s => there(s.path) ? s.goods : 0);
      if (!place && !stop) return;
      const far = place ? this.trips.to(place, new Set(place.spaces.flatMap(s => s.in ? [s.in.lane.path] : []))) : this.trips.to(stop!.path, [stop!.path]), d = far.get(car.path);
      if (d === undefined) continue;
      found++;
      const cost = d < 25 ? 400 - d : d;
      if (!best || cost < best.d) best = { d: cost, to: { ...(place ? { place } : {}), far, near: false } };
    }
    if (best) car.to = best.to;
  }

  // It has loaded or unloaded at a door: on by a new way.
  replan(car: Car): void {
    this.send(car);
    if (!this.tied(car)) { car.next = []; this.plan(car); }
  }

  // Tiles it still has to go. Undefined: it goes nowhere, or no way leads there.
  leftTo(car: Car): number | undefined { const d = car.to?.far.get(car.path); return d === undefined ? undefined : d - car.s; }

  // On its way: is it there yet, or past it with no space free? Then it goes somewhere else.
  private arrive(car: Car): void {
    if (car.haul) { this.freight.watch(car); return; }
    if (car.lights || car.stand) return;
    if (!car.to) { if (this.clock > car.due || car.home || car.plough) this.send(car); return; }
    const left = this.leftTo(car);
    if (left === undefined) { this.send(car); return; }
    if (left < NEAR) { car.to.near = true; if (!car.to.place && left < 1) this.send(car); } else if (car.to.near && left > NEAR * 2 && !car.goal) this.send(car);
  }

  // As many cars as belong to the hour. Most come out of a space and go into one; the rest come and go by the
  // road out of town, or where nobody looks.
  private turnover(): void {
    const { when, parkers } = this;
    parkers.settle(this.view.cols);
    if (!when || !this.full) return;
    parkers.want = this.now();
    const about = this.cars.filter(c => !c.bus && !c.plough && !c.works && (!c.spot || c.spot.doing === 'out')).length, over = about - parkers.want;
    for (const c of this.cars) if (!off(c) && !c.bus) this.arrive(c);
    const plain = (c: Car) => !off(c) && !this.halts(c) && !c.goal && !c.bus && !c.plough && !c.works && !c.home && !c.stand && !this.tied(c) && this.unseen(spotAt(c.path, c.s));
    // One that finds no way home, or stands still for good, is back at its station the next time nobody looks.
    for (const c of this.cars) if (c.home && !off(c) && !c.goal && !c.lights && (c.still > STUCK || overdue(c, this.clock)) && !this.tied(c) && this.unseen(spotAt(c.path, c.s))) {
      const space = this.parkers.spaceOf(c);
      if (space && this.unseen(space.at)) { this.quit(c); c.v = 0; c.still = 0; c.next = []; delete c.to; delete c.round; delete c.before; delete c.hold; delete c.since; this.parkers.stand(c, space); }
    }
    const parks = (c: Car) => Parkers.fits(c, false) || Parkers.fits(c, true), slack = Math.max(1, parkers.want * 0.08);
    const drop = this.cars.find(c => c.still > STUCK && plain(c)) ?? this.cars.find(c => !c.bus && !outNow(c.kind.id, when) && (c.away > 0 || plain(c)))
      ?? (over > 0 ? this.cars.find(c => c.away > 0 && !c.works) : undefined) ?? (over > slack ? this.cars.find(c => !parks(c) && !c.haul && plain(c)) ?? (over > slack * 3 ? this.cars.find(plain) : undefined) : undefined);
    if (drop) { this.remove(drop); return; }
    if (over >= -slack) return;
    const [way] = this.lanes.entries;
    if (way && this.luck() < 0.15) { const k = this.kindFor(way.cell, () => true); if (k) { this.add(k, way, 0).away = 0.1; return; } }
    const places = this.stops.filter(s => this.quiet(s.path) && !this.lanes.blind.has(s.path.to) && this.unseen(spotAt(s.path, s.path.long / 2))), at = places[Math.floor(this.luck() * places.length)];
    const car = at && this.start(at.path);
    if (car) { this.send(car); this.plan(car); }
  }
  // Nobody on it, coming up behind, or on the way into or out of a space there.
  quiet(p: Path): boolean { return !this.on.has(p) && !this.works.on(p) && !this.parkers.moving(p) && ![...this.on.keys()].some(q => q.to === p.from); }
  // In a junction, or with leave to drive into one.
  tied(car: Car): boolean { return this.lanes.junctions.has(car.path.cell) || [...this.leaves.values()].some(l => l.some(q => q.car === car)); }
  remove(car: Car): void {
    if (!off(car)) this.quit(car);
    this.cars.splice(this.cars.indexOf(car), 1);
    car.gone = true;
  }

  // Back in its lane after a drive with its lights on: there it stands.
  land(car: Car, { path, s, before }: { path: Path; s: number; before?: Path }): void {
    delete car.rush;
    if (before) car.before = before; else delete car.before;
    car.s = s; car.v = 0; car.next = []; car.still = 0;
    this.enter(car, path);
    this.plan(car);
  }
  private enter(car: Car, path: Path): void {
    car.path = path;
    let list = this.on.get(path);
    if (!list) this.on.set(path, list = []);
    list.push(car);
    list.sort((a, b) => b.s - a.s);
  }
  quit(car: Car): void {
    const list = this.on.get(car.path)!;
    list.splice(list.indexOf(car), 1);
    if (!list.length) this.on.delete(car.path);
  }

  // The way on after a path: rather a bigger street, rather straight on, and back only where nothing else is left.
  private pick(car: Car, path: Path): Path | undefined {
    const all = this.lanes.gates.get(path.to);
    if (!all?.length) return undefined;
    // Not straight back, and never round in a circle inside one junction.
    const been = new Set<number>(), way = [car.path, ...car.next], j = this.lanes.junctions.get(path.cell);
    if (j) for (let i = way.lastIndexOf(path); i >= 0 && this.lanes.junctions.get(way[i]!.cell) === j; i--) been.add(way[i]!.cell);
    const open = all.filter(p => p.from.split('>')[0] !== p.to.split('>')[1]), fresh = j ? open.filter(p => this.leadsOut(j, p, been)) : open, list = fresh.length ? fresh : open.length ? open : all;
    const weigh = (p: Path) => this.lanes.blind.has(p.to) ? (car.big ? 0.001 : 0.12) : (1 + p.level) * (p.turn ? 1 : 2);
    if (car.to && this.clock >= car.astray) { // the shortest way, or one hardly longer
      const { far } = car.to, best = Math.min(...list.map(p => far.get(p) ?? Infinity)), near = (p: Path) => Math.exp((best - (far.get(p) ?? Infinity)) / STRAY);
      if (best < Infinity) { let r = this.luck() * list.reduce((n, p) => n + near(p), 0); return list.find(p => (r -= near(p)) < 0) ?? list.at(-1); }
    }
    let r = this.luck() * list.reduce((n, p) => n + weigh(p), 0);
    return list.find(p => (r -= weigh(p)) < 0) ?? list.at(-1);
  }
  // Does this way lead out of the junction without coming back to where it has been?
  private leadsOut(j: Junction, p: Path, been: Set<number>): boolean {
    const on = Number(p.to.split('>')[1]);
    if (this.lanes.junctions.get(p.cell) !== j || !p.to || !j.cells.includes(on)) return true;
    if (been.has(p.cell) || been.has(on)) return false;
    const now = new Set(been).add(p.cell);
    return (this.lanes.gates.get(p.to) ?? []).some(q => q.kind !== 'back' && this.leadsOut(j, q, now));
  }
  private plan(car: Car): void {
    let far = car.path.long - car.s, last = car.next.at(-1) ?? car.path;
    for (const p of car.next) far += p.long;
    while (far < AHEAD) { const p = this.further(car, last); if (!p) return; far += p.long; last = p; }
  }
  further(car: Car, last = car.next.at(-1) ?? car.path): Path | undefined { const p = car.bus ? this.buses.after(car.bus, car.next.length + 1) : this.pick(car, last); if (p) car.next.push(p); return p; }

  // The city grew: everybody whose street is still there carries on; the others start again somewhere else.
  setCity(view: CityView, scenery: Pick<Scenery, 'streets' | 'stations'> & Partial<Pick<Scenery, 'buses'>>, lanes: Lanes, keep?: Parameters<RoadWorks['set']>[0]): void {
    for (const c of this.cars.filter(c => c.bus)) this.remove(c); // they start anew on their lines
    this.view = view; this.lanes = lanes; this.trips = new Trips(lanes); this.works.set(keep); this.drivers.set(lanes, this.trips);
    this.clashes.clear(); this.shared.clear();
    this.on.clear();
    const lost = this.parkers.set(view, scenery, false);
    for (const c of lost.filter(c => c.home && !this.parkers.spaceOf(c))) { this.cars.splice(this.cars.indexOf(c), 1); lost.splice(lost.indexOf(c), 1); c.gone = true; } // its station is gone
    if (!this.parkers.want) { for (const c of lost) this.cars.splice(this.cars.indexOf(c), 1); this.buses.set(scenery.buses, lanes); return; } // no traffic: only parked cars
    for (const c of this.cars) {
      if (c.rush?.stage === 'gone') { delete c.rush; c.v = 0; lost.push(c); }
      if (off(c) && !(c.away > 0) || lost.includes(c)) continue;
      const now = lanes.paths.get(c.path.key), was = c.before && lanes.paths.get(c.before.key);
      c.next = []; delete c.hold; delete c.since;
      if (was) c.before = was; else delete c.before;
      if (now) { c.s = Math.min(c.s, now.long); if (c.away > 0) c.path = now; else this.enter(c, now); } else lost.push(c);
    }
    const places = [...lanes.paths.values()].filter(p => p.kind === 'street' && !lanes.blind.has(p.to) && !this.on.has(p) && !this.works.on(p) && !lanes.junctions.has(p.cell));
    for (const c of lost) { const p = places.splice(Math.floor(this.luck() * places.length), 1)[0]; if (!p) continue; delete c.before; c.s = p.long / 2; c.v = 0; c.away = 0; this.enter(c, p); }
    this.works.set(); // who is on them now
    // Whoever is in the middle of a junction may drive on.
    this.leaves.clear();
    this.doors();
    this.freight.set(view, scenery);
    for (const c of this.cars) if (!c.spot && !c.rush) this.send(c); else delete c.to;
    for (const c of this.cars) if (!off(c)) { this.plan(c); this.inside(c); }
    this.buses.set(scenery.buses, lanes);
    this.emergencies.set(view);
    this.ploughs.set(view);
  }

  update(dt: number): void {
    for (this.left += Math.min(dt, 0.25); this.left >= TICK; this.left -= TICK) this.tick(TICK);
    for (const d of this.drivers.all) d.glide = this.left / TICK;
  }

  // Is somebody in this junction, or on the way in, who crosses these paths and isn't past them yet?
  private busy(j: Junction, paths: Path[]): boolean {
    return j.kind !== 'round' && !!this.leaves.get(j)?.some(l => l.parts.some(({ path, from }) => paths.some(p => {
      if (p === path && !p.turn) return false; // straight on, the same way: it pulls over
      const c = this.clash(p, path, l.car.big);
      return c && l.car.odo - l.car.long / 2 - from < c.until;
    })));
  }

  private tick(dt: number): void {
    this.clock += dt;
    this.drivers.tick(dt, () => this.cars.filter(c => !(c.away > 0) && !c.rush && c.spot?.doing !== 'parked').map(c => ({ ...this.pose(c), long: c.long, wide: c.kind.id === 'harvester' ? 0.89 : c.plough ? 0.76 : 0.67, ...(c.spot ? {} : { path: c.path, s: c.s }) })), (j, paths) => this.busy(j, paths), this.bars, this.lifts);
    for (const c of this.cars) if (!off(c) && !this.halts(c)) c.aside = Math.max(0, Math.min(1, c.aside + (this.drivers.all.length && !this.works.on(c.path) && (c.path.kind === 'over' || (WIDE_ENOUGH.has(c.path.kind) && !c.path.turn === !(c.path.kind === 'bend'))) && this.drivers.comeBy(c.path) ? dt : -dt) / OVERS));
    for (const c of this.cars) if (!off(c)) this.plan(c);
    this.parkers.look();
    this.rule();
    this.works.tick(dt);
    const pushes = this.cars.map(c => off(c) ? 0 : this.push(c));
    this.cars.forEach((c, i) => {
      if (c.spot) return;
      if (c.rush) { c.path = c.rush.lane.path; c.brake = c.rush.brake; return; }
      if (c.away > 0) {
        const way = this.lanes.entries[0];
        if ((c.away -= dt) > 0 || !way) return;
        if (this.on.get(way)?.some(o => o.s < c.long * 2)) { c.away = 1; return; }
        c.away = 0; c.s = 0; c.v = SPEED[1]!; c.next = []; delete c.before;
        this.enter(c, way);
        this.send(c);
        return;
      }
      const a = pushes[i]!, v = Math.max(0, c.v + a * dt);
      c.brake = a < -0.9 || (v < 0.05 && a <= 0);
      c.odo += (c.v + v) / 2 * dt; c.s += (c.v + v) / 2 * dt; c.v = v; c.still = v < 0.05 ? c.still + dt : 0;
      while (c.s > c.path.long) {
        const on = c.next.shift();
        if (!on) { this.quit(c); this.freight.gone(c); c.away = 4 + 10 * this.luck(); c.brake = false; break; } // off the map
        this.quit(c);
        c.s -= c.path.long; c.before = c.path;
        if (c.bus) { c.bus.n = (c.bus.n + 1) % c.bus.run.paths.length; c.bus.done = -1; }
        this.enter(c, on);
      }
    });
    this.parkers.move(dt);
    this.buses.tick(dt);
    this.freight.tick(dt);
    this.emergencies.tick();
    this.ploughs.tick(dt);
    this.trucks.tick();
    if (this.clock > this.looked + TURNOVER) { this.looked = this.clock; this.turnover(); this.buses.turnover(); }
    this.parkers.opened(this.view.cols);
  }

  private limit(car: Car, p: Path): number {
    return Math.min(this.works.pace(p), SPEED[p.level] ?? 3.5, SLOW[p.kind] ?? 9, p.tight < 9 ? 1.35 * Math.sqrt(p.tight + 0.6) : 9) * car.pace * (this.drivers.all.length && this.nearAgent(car) ? 1 : careful(this.when?.air, this.ploughs.on(p.cell)));
  }
  // The weather never holds an agent up: whoever is near one's car drives as on a dry road.
  private nearAgent(car: Car): boolean {
    const { at } = this.pose(car);
    return this.drivers.all.some(d => { if (d.stage === 'gone') return false; const p = d.pose().at; return Math.abs(p.x - at.x) < NEAR_AGENT && Math.abs(p.y - at.y) < NEAR_AGENT; });
  }

  // It stands at a stop or a door; or how far it still is to the next.
  private halts(car: Car): boolean { return ((car.bus ?? car.haul)?.halt ?? 0) > 0 || car.stand?.now === 'still'; }
  private toStop(car: Car): number | undefined { return car.stand?.now === 'to' ? car.stand.at - car.odo : car.bus ? this.buses.ahead(car) : this.freight.ahead(car); }

  // How hard it speeds up (or brakes): for the road ahead, and for whoever is in front.
  private push(car: Car): number {
    let top = Math.min(this.limit(car, car.path), this.parkers.limit(car)), far = car.path.long - car.s, gap = Infinity, speed = 0;
    const meet = (d: number, v: number) => { if (d < gap) { gap = d; speed = v; } };
    if (car.aside > 0.5 && car.hold !== undefined && this.drivers.all.some(d => d.v > 3)) top = Math.min(top, 1.3);
    if (this.drivers.all.length || this.people.length || this.crossing.length) this.others(car, meet);
    const list = this.on.get(car.path)!, front = list[list.indexOf(car) - 1];
    if (front) meet(front.s - car.s - front.tail - car.long / 2, front.v);
    if (car.path.kind === 'round') for (const q of this.lanes.gates.get(car.path.from) ?? []) if (q !== car.path) for (const o of this.on.get(q) ?? []) if (o.s > car.s && this.together(car.path, o)) meet(o.s - car.s - (o.long + car.long) / 2, o.v);
    for (const at of this.parkers.wallsOn(car.path) ?? []) if (at > car.s) meet(at - car.s - car.long / 2, 0);
    if (car.hold !== undefined) meet(car.hold - LINE + GAP, 0);
    const shut = this.lift(car);
    if (shut !== undefined) { meet(shut + GAP, 0); car.still = 0; } // it only waits
    const wait = this.works.wait(car);
    if (wait !== undefined) meet(wait + GAP, 0);
    const stop = this.toStop(car);
    if (stop !== undefined || this.halts(car)) meet(this.halts(car) ? 0.02 : Math.max(0.02, stop! + GAP), 0);
    for (const p of car.next) {
      if (far > AHEAD) break;
      const slow = this.limit(car, p);
      top = Math.min(top, Math.sqrt(slow * slow + 2 * BRAKE * 0.6 * Math.max(0, far - car.long * AXLES)));
      const last = this.on.get(p)?.at(-1);
      if (last) meet(far + last.s - last.tail - car.long / 2, last.v);
      for (const at of this.parkers.wallsOn(p) ?? []) meet(far + at - car.long / 2, 0);
      // Somebody who has just turned off another way is still partly here.
      for (const q of this.lanes.gates.get(p.from) ?? []) if (q !== p) { const o = this.on.get(q)?.at(-1); if (o && p.kind === 'round' && this.together(p, o)) meet(far + o.s - (o.long + car.long) / 2, o.v); else if (o && o.s < o.long) meet(far + o.s * 0.7 - (o.long + car.long) / 2, o.v); }
      far += p.long;
    }
    const free = PULL * (1 - (car.v / top) ** 4);
    if (gap === Infinity) return Math.max(-BRAKE, free);
    const want = GAP + Math.max(0, car.v * 0.7 + car.v * (car.v - speed) / (2 * Math.sqrt(PULL * BRAKE)));
    return Math.max(-BRAKE * 2.5, Math.min(free, PULL * (1 - (car.v / top) ** 4 - (want / Math.max(gap, 0.05)) ** 2)));
  }

  // Agents ahead in its way, on foot or in their own cars.
  private others(car: Car, meet: (d: number, v: number) => void): void {
    const me = this.pose(car).at, close = (p: Point) => Math.abs(p.x - me.x) < 9 && Math.abs(p.y - me.y) < 9, half = car.long * AXLES, size = { long: car.long, wide: 0.69 };
    for (const list of [this.people, this.crossing]) for (const at of list) if (close(at)) for (let d = car.long / 2; d < 8; d += 0.25) { const p = this.along(car, d); if (Math.hypot(p.x - at.x, p.y - at.y) < FOOT) { meet(Math.max(0.05, d - car.long / 2 - 0.2), 0); break; } }
    for (const o of this.drivers.all) if (o.here && close(o.pose().at)) {
      const body = o.body;
      for (let d = 0; d < 7; d += 0.25) {
        const f = this.along(car, d + half), b = this.along(car, d - half), n = Math.hypot(f.x - b.x, f.y - b.y) || 1;
        if (!touching({ at: { x: (f.x + b.x) / 2, y: (f.y + b.y) / 2 }, way: { x: (f.x - b.x) / n, y: (f.y - b.y) / n } }, size, body, body)) continue;
        if (d) meet(Math.max(0.02, d - 0.3), 0);
        break;
      }
    }
  }

  // Does a moving car come over one of these places within so many seconds? For somebody at the kerb.
  over(spots: Point[], seconds: number): boolean {
    const near = (p: Point, far: number) => spots.some(q => Math.abs(p.x - q.x) < far && Math.abs(p.y - q.y) < far), on = (p: Point) => spots.some(q => Math.hypot(p.x - q.x, p.y - q.y) < 0.8);
    if (this.drivers.all.some(d => d.here && near(d.now.at, 12))) return true; // an agent's car is quick
    for (const car of this.cars) {
      if (off(car) || car.v < 0.15) continue;
      const far = car.v * seconds + car.long / 2 + 0.4;
      if (!near(this.pose(car).at, far + 1)) continue;
      for (let d = -car.long / 2; d <= far; d += 0.5) if (on(this.along(car, d))) return true;
    }
    return false;
  }

  // Two ways round a roundabout run together till the first of them leaves it. Is this one still there?
  private together(p: Path, o: Car): boolean {
    let known = this.shared.get(p);
    if (!known) this.shared.set(p, known = new Map());
    let far = known.get(o.path);
    if (far === undefined) {
      for (far = 0; far < Math.min(p.long, o.path.long); far += 0.2) { const a = spotAt(p, far), b = spotAt(o.path, far); if (Math.hypot(a.x - b.x, a.y - b.y) > SIDE.small) break; }
      known.set(o.path, far);
    }
    return o.s - o.long / 2 < far;
  }
  private readonly shared = new Map<Path, Map<Path, number>>();

  // ---------- junctions ----------

  // Who may drive into which junction now. The first in each lane asks; the one whose turn it is comes first.
  private rule(): void {
    for (const [j, list] of this.leaves) {
      const still = list.filter(l => (l.car.odo - l.car.long / 2 < l.to) && !(l.car.away > 0) && l.car.spot?.doing !== 'parked' && !this.tooLate(j, l) && !this.barred(l)); // also while its tail is still in it as it turns off
      if (still.length) this.leaves.set(j, still); else this.leaves.delete(j);
    }
    const first = new Map<string, Asks>();
    for (const car of this.cars) {
      delete car.hold;
      if (off(car)) continue;
      const a = this.ahead(car);
      if (!a) { delete car.since; continue; }
      car.hold = a.far;
      if (this.halts(car) || (this.toStop(car) ?? Infinity) < a.far + car.long / 2) { delete car.since; continue; } // it stops before that
      if (a.far < 0.7 && car.v < 0.15) car.since ??= this.clock;
      const gate = this.pathOf(car, a.k).from, had = first.get(gate);
      if (!had || had.far > a.far) first.set(gate, a);
    }
    const asks = [...first.values()], waited = (c: Car) => c.since === undefined ? 0 : this.clock - c.since;
    for (const a of asks) {
      const { car, j, entry } = a, left = this.pathOf(car, a.k).turn < 0;
      a.rank = waited(car) > PATIENCE ? 0 : j.kind === 'lights' || (j.kind === 'stop' && !entry?.stops) ? left ? 2 : 1 : 3;
    }
    asks.sort((a, b) => a.rank - b.rank || (a.car.since ?? this.clock + a.far) - (b.car.since ?? this.clock + b.far) || a.car.id - b.car.id);
    const before = new Map<Junction, { gate: string; big: boolean; paths: Path[] }[]>(); // those whose turn comes first, but who can't go yet
    for (const { car, j, entry, k, far, rank } of asks) {
      const soon = far / this.soonest(car), near = far < car.v * 1.1 + car.v * car.v / 5 + 1;
      if (j.kind === 'lights' && entry) { // green now, and not red yet when it gets there; nobody sets off on yellow
        const now = lampOf(j, entry.way, this.clock);
        if (now === 'red' || (now === 'yellow' && car.v < 1.5) || lampOf(j, entry.way, this.clock + soon + 0.6) === 'red') continue;
      }
      if (entry?.stops && waited(car) < LOOK) continue;
      if (!near && !(rank < 3 && soon < 2.6)) continue;
      if (this.drivers.want(j, car.path)) continue; // an agent is about to come through
      const route = this.route(car, j, k), paths = route.parts.map(p => p.path);
      if (far > -LINE && this.closed(car, paths)) continue; // a train is coming
      if (near && !this.room(car, k + paths.length, route)) {
        if (waited(car) > OTHER && !car.bus) { car.next.length = k - 1; car.since = this.clock; car.astray = this.clock + 8; } // another way, then
        continue;
      }
      const waits = before.get(j) ?? [];
      if (near && !waits.some(w => w.gate !== route.gate && paths.some(p => w.paths.some(q => this.clash(p, q, car.big || w.big)))) && this.free(car, j, route)) {
        const list = this.leaves.get(j);
        if (list) list.push(route); else this.leaves.set(j, [route]);
        delete car.hold; delete car.since;
      } else { waits.push({ gate: route.gate, big: car.big, paths }); before.set(j, waits); }
    }
  }

  private pathOf(car: Car, k: number): Path { return k ? car.next[k - 1]! : car.path; }

  // The next junction it has no leave for yet, and how far its nose is from it.
  private ahead(car: Car): Asks | undefined {
    let start = car.odo - car.s;
    for (let k = 0; k <= car.next.length; k++) {
      const path = this.pathOf(car, k), j = this.lanes.junctions.get(path.cell), from = start;
      if (from - car.odo > AHEAD) return undefined;
      start += path.long;
      if (!j || path.kind === 'over' || this.leaves.get(j)?.some(l => l.car === car && l.from < from + 0.01 && l.to > from + 0.01)) continue;
      if (!k) { this.inside(car); continue; }
      return { car, j, entry: j.entries.find(e => e.gate === path.from), k, far: from - car.odo - car.long / 2 - (this.bars?.back(path.from) ?? 0), rank: 0 };
    }
    return undefined;
  }

  private route(car: Car, j: Junction, k: number, from = car.odo - car.s): Leave {
    for (let i = 0; i < k; i++) from += this.pathOf(car, i).long;
    const parts: Leave['parts'] = [], start = from;
    for (let i = k; ; i++) {
      const path = i <= car.next.length ? this.pathOf(car, i) : this.further(car);
      if (!path || this.lanes.junctions.get(path.cell) !== j) break;
      parts.push({ path, from }); from += path.long;
      if (parts.length > 40) break;
    }
    return { car, gate: parts[0]!.path.from, parts, from: start, to: from };
  }

  // Leave for a car that is in a junction already: it was there when the city grew.
  private inside(car: Car): void {
    const add = (j: Junction, l: Leave) => { const list = this.leaves.get(j); if (list) list.push(l); else this.leaves.set(j, [l]); }, was = car.before && this.lanes.junctions.get(car.before.cell), now = this.lanes.junctions.get(car.path.cell);
    if (now) add(now, this.route(car, now, 0));
    if (was && was !== now && car.before && car.s < car.long / 2) { const to = car.odo - car.s, from = to - car.before.long; add(was, { car, gate: car.before.from, parts: [{ path: car.before, from }], from, to }); }
  }

  // The speed to reckon with till it reaches a junction: slower where it can't go faster, as round a dead end.
  private soonest(car: Car): number { return Math.max(car.v, Math.min(1.5, this.limit(car, car.path))); }

  // Its light is red by the time it gets there, and it can still stop.
  private tooLate(j: Junction, l: Leave): boolean {
    if (j.kind !== 'lights') return false;
    const left = l.from - l.car.odo - l.car.long / 2, e = j.entries.find(e => e.gate === l.gate);
    return !!e && left > l.car.v * l.car.v / (2 * BRAKE) + LINE && lampOf(j, e.way, this.clock + left / this.soonest(l.car)) === 'red';
  }

  // ---------- bridges that open ----------

  // Tiles to the barrier it has to stop at: a ship comes before it would be over, or there is no room for it on the other side.
  private lift(car: Car): number | undefined {
    const { path } = car, l = path.span && this.lifts?.of(path.span.bridge);
    if (!l) return undefined;
    const from = path.span!.back ? path.long - path.long * l.to / l.bridge.long : path.long * l.from / l.bridge.long, over = (l.to - l.from) / l.bridge.long * path.long, left = from - car.s - car.long / 2;
    if (left < -0.2 || left > AHEAD || left < car.v * car.v / (2 * BRAKE * 1.5) - 0.3) return undefined; // it is on it already, or can't stop any more
    let need = car.long + GAP;
    for (const o of this.on.get(path) ?? []) if (o.s > car.s) need += o.long + GAP;
    return need > path.long - from - over - 1 || !this.lifts!.lets(l, (left + over + car.long) / this.limit(car, path) * 1.25 + (car.v < 1 ? 2 : 0)) ? Math.max(0, left - 0.5) : undefined;
  }
  // Is a car between the barriers? The agents' cars too.
  onLift(l: Lift): boolean {
    const there = (path: Path, s: number, long: number) => { if (path.span?.bridge.key !== l.bridge.key) return false; const at = (path.span.back ? path.long - s : s) / path.long * l.bridge.long; return at + long / 2 > l.from + 0.3 && at - long / 2 < l.to - 0.3; }; // whoever waits stands right at the barrier
    return this.cars.some(c => !off(c) && there(c.path, c.s, c.long)) || this.drivers.all.some(d => d.here && there(d.lane.path, d.lane.s, d.long));
  }

  // ---------- level crossings ----------

  // Its way leads over one that closes. Whoever is between the arms already drives on.
  private closed(car: Car, paths: Path[]): boolean {
    const { bars } = this;
    if (!bars || !paths.some(p => p.kind !== 'over' && bars.bars(p.cell))) return false;
    const here = bars.at(this.pose(car).at);
    return paths.some(p => p.kind !== 'over' && bars.bars(p.cell) && bars.on(p.cell) !== here);
  }
  // Its way leads over a crossing that closes, and it can still stop.
  private barred(l: Leave): boolean {
    const { car } = l, left = l.from - car.odo - car.long / 2 - (this.bars?.back(l.gate) ?? 0);
    return left > car.v * car.v / (2 * BRAKE) + LINE && this.closed(car, l.parts.map(p => p.path));
  }
  // Is a car between the arms, or on its way there and can't stop? The agents' cars too.
  holds(c: Live, bars: Barriers): boolean {
    for (const list of this.leaves.values()) for (const l of list) if (l.parts.some(({ path, from }) => path.kind !== 'over' && bars.on(path.cell) === c && l.car.odo - l.car.long / 2 < from + path.long)) return true;
    const [gate] = c.plan.gates, near = (p: Point) => !!gate && Math.abs(p.x - gate.edge.x) + Math.abs(p.y - gate.edge.y) < 30;
    const there = ({ at, way }: Pose, long: number) => near(at) && [-0.5, -0.25, 0, 0.25, 0.5].some(k => bars.at({ x: at.x + way.x * long * k, y: at.y + way.y * long * k }) === c);
    return this.cars.some(a => !(a.away > 0) && a.spot?.doing !== 'parked' && !(a.path.kind === 'over' && !a.spot) && there(this.pose(a), a.long)) || this.drivers.all.some(d => d.here && (d.bound(c, bars) || there(d.pose(), d.long)));
  }
  comes(c: Live, bars: Barriers, seconds: number): boolean { return this.drivers.all.some(d => d.soon(seconds).some(i => bars.on(i) === c)); }

  // Is there room for it behind the junction, with everybody who is there or on the way?
  private room(car: Car, k: number, route: Leave): boolean {
    if (route.parts.some(({ path }) => this.parkers.wallsOn(path))) return false; // somebody is parking right behind it
    let need = car.long + GAP + LINE, has = 0;
    const last = route.parts.at(-1)!.path.to;
    for (const list of this.leaves.values()) for (const l of list) if (l.car !== car && l.car.odo < l.to && l.parts.at(-1)!.path.to === last) need += l.car.long + GAP;
    for (let i = k; ; i++) {
      const p = i <= car.next.length ? this.pathOf(car, i) : this.further(car);
      if (!p) return true; // off the map
      if ((this.lanes.junctions.has(p.cell) && p.kind !== 'over') || this.works.on(p)) return has >= need;
      const wall = this.parkers.wallsOn(p);
      if (wall) return has + Math.min(...wall) >= need; // somebody is parking there
      has += p.long;
      for (const o of this.on.get(p) ?? []) if (o !== car) need += o.long / 2 + o.tail + GAP;
      if (has >= need) return true;
    }
  }

  // Nobody with leave is in its way, or still will be.
  private free(car: Car, j: Junction, route: Leave): boolean {
    return !this.leaves.get(j)?.some(l => {
      if (l.car === car) return false;
      // Behind somebody from the same lane it just follows, as far as they go the same way.
      let same = -1;
      if (l.gate === route.gate && !l.car.goal && !l.car.spot) { same = 0; while (same < l.parts.length && l.parts[same]!.path === route.parts[same]?.path) same++; }
      return route.parts.some(({ path }, a) => l.parts.some((q, b) => {
        if (a <= same && b <= same && b - a <= 1) return false;
        const c = this.clash(path, q.path, car.big || l.car.big);
        return c && l.car.odo - l.car.long / 2 - q.from < c.until;
      }));
    });
  }

  private readonly clashes = new Map<Path, Map<Path, { until: number } | null>[]>();
  // Do two ways through a junction come too close, and how far along the second is the last such place?
  private clash(p: Path, q: Path, big: boolean): { until: number } | null {
    let both = this.clashes.get(p);
    if (!both) this.clashes.set(p, both = [new Map(), new Map()]);
    const known = both[big ? 1 : 0]!, had = known.get(q);
    if (had !== undefined) return had;
    const wide = !big ? SIDE.small : p.turn || q.turn ? SIDE.swings : SIDE.big;
    let until = -1;
    q.line.forEach((b, i) => { if (p.line.some(a => Math.hypot(a.x - b.x, a.y - b.y) < wide)) until = q.at[i]!; });
    const out = until < 0 ? null : { until };
    known.set(q, out);
    return out;
  }

  // Where it stands: between its two axles, each on the line, so a long truck cuts its corners as a real one does.
  pose(car: Car): Pose {
    if (car.rush) return car.rush.now;
    if (car.spot) return this.parkers.pose(car.spot);
    const half = car.long * AXLES, front = this.along(car, half), back = this.along(car, -half), d = Math.hypot(front.x - back.x, front.y - back.y) || 1;
    return { at: { x: (front.x + back.x) / 2, y: (front.y + back.y) / 2 }, way: { x: (front.x - back.x) / d, y: (front.y - back.y) / d }, z: (front.z + back.z) / 2, climb: (front.z - back.z) / d };
  }
  private along(car: Car, by: number) {
    let s = car.s + by, p = car.path, n = 0;
    if (s < 0 && car.before) { p = car.before; s += p.long; n = -1; }
    for (let i = 0; s > p.long && car.next[i]; i++) { s -= p.long; p = car.next[i]!; n = i + 1; }
    const near = car.stand ? Math.max(0, 1 - Math.abs(car.odo + by - car.stand.at) / SWAY) : 0;
    const kerb = near ? car.stand!.kerb * near * near * (3 - 2 * near) : car.bus ? this.buses.over(car.bus, p, s, n) : car.haul ? this.freight.over(car, p, s) : 0;
    const over = this.works.over(p, s);
    if (!car.aside && !kerb && !over) return spotAt(p, s);
    const a = spotAt(p, s - 0.1), b = spotAt(p, s + 0.1), at = spotAt(p, s), d = Math.hypot(b.x - a.x, b.y - a.y) || 1, k = Math.max(kerb, car.aside * car.aside * (3 - 2 * car.aside) * OVER) - over;
    return { x: at.x - (b.y - a.y) / d * k, y: at.y + (b.x - a.x) / d * k, z: at.z };
  }

  // Which way it signals, -1 left: only where there is a choice, or when it turns round.
  signal(car: Car): -1 | 0 | 1 {
    const parks = this.parkers.signal(car);
    if (parks || car.spot || car.rush) return parks;
    if (car.stand) return car.stand.now === 'off' ? -1 : car.stand.now === 'to' ? 1 : 0;
    const stops = car.bus ? this.buses.signal(car) : car.haul ? this.freight.signal(car) : 0;
    if (stops) return stops;
    const sign = (p: Path) => p.kind === 'junction' || p.kind === 'back' ? p.turn : p.kind === 'round' ? 1 : 0;
    if (sign(car.path)) return sign(car.path);
    let far = car.path.long - car.s;
    for (const p of car.next) { if (far > 4.5) return 0; if (p.kind === 'junction' || p.kind === 'back') return sign(p); far += p.long; }
    return 0;
  }
}
