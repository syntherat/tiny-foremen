// Small emergencies (docs/emergency.md): a car breaks down, somebody feels ill, a litter bin burns. The right
// vehicle leaves its station with its lights on, others pull over (drivers.ts), its crew helps, and it drives home.
// About one every half hour while the page is open, never two at once. Only at the city's own buildings and
// streets, never beside a project's folder. Worked out in the page and never saved.
//
//   called: it has happened, and the vehicle comes out of its place -> way -> help -> over
import { noise } from '../noise.ts';
import type { Point } from '../town.ts';
import { hasYard, spin, type OwnCar } from './parking.ts';
import { CELL } from './planGrid.ts';
import { FOLK_IDS, TOWNSPEOPLE } from './folk.ts';
import type { Path } from './lanes.ts';
import type { Car, Traffic } from './traffic.ts';
import { TURN_OF } from './turned.ts';
import type { CityView, ViewSite } from './view.ts';

export type Trouble = 'breakdown' | 'ill' | 'fire';
export const TROUBLES: Trouble[] = ['breakdown', 'ill', 'fire'];
const HELPER: Record<Trouble, OwnCar> = { breakdown: 'police', ill: 'ambulance', fire: 'fire-engine' };

const FIRST = [600, 1800] as const, EVERY = [1200, 2400] as const, AGAIN = 5; // seconds to the first, from one to the next, and till it looks again if nothing suits
const ASKS: Record<Trouble, number> = { breakdown: 60, ill: 12, fire: 12 }; // how often it looks before it is something else: few cars suit at any one moment
const NEAR = 0.85; //                        of them look first in the part of the city that is looked at; not every view has a place for one
const DRIVE = [25, 130] as const; //        tiles the vehicle has to come, at least and at most, if there is such a place
const TRIES = 60, FOUND = 4; //             places looked at, and how many of those that suit it picks the best from
const LATE = 150, FADE = 1.5; //            seconds till it is called off if nobody gets there; till it is all gone
const BACK: Record<Trouble, number> = { breakdown: 0, ill: 0.75, fire: 1.1 }; // tiles before the middle of the cell the vehicle stops
const AHEAD: Record<Trouble, number> = { breakdown: 0, ill: 0.75, fire: 1.15 }; // and past it that it has happened
const KERB = 0.2, OUT = 0.32; //            tiles out of its lane: the vehicle, and a car that broke down
const STOPS = 0.25; //                      how far along its cell it stops
const PAVED = 1.3, DOOR = 0.75; //          tiles from the middle of the street: where people walk, and where the crew gets out
const PACE = 1.5, STRIDE = 0.62; //         tiles a second they walk, and for one step of the picture's walk
const WORK: Record<Trouble, number> = { breakdown: 9, ill: 9, fire: 11 }; // seconds they help
const WIDE: Record<OwnCar, number> = { police: 0.63, ambulance: 0.67, 'fire-engine': 0.72 };

export type Emergency = {
  kind: Trouble; car: Car; path: Path; at: number; // the vehicle, and where it stops: a lane, and how far along, 0 to 1
  mid: Point; way: Point; to: Point; //              the middle of the street there, the way the lane goes, and to the kerb
  broken?: Car | undefined; //                       the car that broke down
  who: number; //                                    which of the townspeople it is
  stage: 'called' | 'way' | 'help' | 'over';
  began: number; since: number; //                   when it happened, and when this stage began
  helped: boolean;
};

export class Emergencies {
  now?: Emergency | undefined;
  next: number; //       when something happens again
  ask?: Trouble | undefined; // what it is then; without it, any
  hidden: (at: Point) => boolean = () => false; // a building stands before it, from where the city is seen now
  inView: (at: Point, wide: number) => boolean = () => true; // somebody looks at that part of the city now, or so many times as wide a part
  private close = false; // this one happens there, if it can
  private asked = 0;
  private readonly road: Traffic;
  private readonly seed: number;
  private thrown = 0;
  private places: ViewSite[] = []; private near = new Set<number>(); private stood = new Set<number>(); private cols = 1; // its own buildings; the cells beside a project's folder, and those with parking or a bus stop at the kerb

  constructor(road: Traffic, seed: number) { this.road = road; this.seed = seed | 0; this.next = this.between(FIRST); }
  private luck(): number { return noise(this.thrown++, this.seed, 1304); } // its own, so the traffic stays the same
  private between([a, b]: readonly [number, number]): number { return a + (b - a) * this.luck(); }

  // The city as it is now.
  set(view: CityView): void {
    this.cols = view.cols;
    this.near.clear(); this.stood = new Set(view.bays?.map(b => b.cell));
    for (const { paths, calls } of this.road.buses.runs) for (const n of calls) for (const k of [-1, 0, 1]) this.stood.add(paths[(n + k + paths.length) % paths.length]!.cell);
    for (const { folders, rect: { x, y, w, h } } of view.sites) if (folders?.length) for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) this.near.add(j * view.cols + i);
    this.places = view.sites.filter(s => s.use === 'support' && s.people && !hasYard(s.design) && !this.near.has(s.door));
    const e = this.now, path = e && this.road.lanes.paths.get(e.path.key);
    if (!e || e.stage === 'over') return;
    if (path) e.path = path;
    if (!path || !this.road.cars.includes(e.car) || (e.broken && !this.road.cars.includes(e.broken)) || (e.stage === 'way' && !e.car.rush)) this.end(e);
  }

  tick(): void {
    const { road, now: e } = this, { clock } = road;
    for (const c of road.cars) if (c.stand) { // to the kerb, and off again
      if (c.stand.now === 'to' && c.stand.at - c.odo < 0.14 && c.v < 0.2) c.stand.now = 'still';
      else if (c.stand.now === 'off' && c.odo > c.stand.at + 3 + c.long / 2) delete c.stand;
    }
    if (!e) {
      if (clock < this.next || !road.when || !road.parkers.want) return;
      if (!this.asked) this.close = this.luck() < NEAR;
      const can = TROUBLES.filter(k => this.ready(k).length);
      this.ask ??= can[Math.floor(this.luck() * can.length)];
      if (this.ask && this.start(this.ask)) { delete this.ask; this.asked = 0; } else { this.next = clock + AGAIN; if (++this.asked >= ASKS[this.ask ?? 'ill']) { delete this.ask; this.asked = 0; } }
      return;
    }
    const { car } = e, since = clock - e.since, turn = (stage: Emergency['stage']) => { e.stage = stage; e.since = clock; };
    if (e.stage === 'called') {
      if (e.broken && e.broken.stand?.now !== 'still') { if (since > 20) this.end(e); return; }
      if (!car.lights) { car.lights = true; if (car.spot) car.spot.left = 0; }
      if (!car.spot && !road.tied(car)) {
        const rush = road.drivers.rush(car, WIDE[HELPER[e.kind]], e);
        if (!rush) { this.end(e); return; }
        road.quit(car);
        car.next = []; delete car.to; delete car.hold; delete car.since;
        car.rush = rush;
        turn('way');
      } else if (since > LATE) this.end(e);
    } else if (e.stage === 'way') {
      if (car.rush?.stage === 'there') { this.land(e); turn('help'); } else if (since > LATE) this.end(e);
    } else if (e.stage === 'help') {
      if (since < lasts(e)) return;
      e.helped = true;
      this.end(e);
    } else {
      // Its lights are out: home, from wherever it is.
      if (car.lights && (!road.cars.includes(car) || this.release(car))) delete car.lights; // or its station is gone, and it too
      if (since > FADE && !car.lights) { delete this.now; this.next = clock + this.between(EVERY); }
    }
  }

  private end(e: Emergency): void {
    e.stage = 'over'; e.since = this.road.clock;
    if (e.broken?.stand) { e.broken.stand.now = 'off'; e.broken.stand.at = Math.min(e.broken.stand.at, e.broken.odo); e.broken.still = 0; }
  }
  private land(e: Emergency): void {
    const { car } = e, { lane } = car.rush!;
    car.rush!.stage = 'gone';
    this.road.land(car, lane);
    car.stand = { at: car.odo, kerb: KERB, now: 'still' };
  }
  // False: not just now.
  private release(car: Car): boolean {
    const { road } = this;
    if (car.spot) { if (car.spot.doing !== 'parked') return false; road.parkers.stand(car, car.spot.space); return true; }
    if (car.rush) { // called off on the way
      const { lane } = car.rush;
      if (car.rush.stage !== 'there' && (road.lanes.junctions.has(lane.path.cell) || !['street', 'bend'].includes(lane.path.kind))) return false;
      car.rush.stage = 'gone';
      road.land(car, lane);
    }
    if (car.stand) car.stand.now = 'off';
    car.still = 0;
    car.round = { calls: 0, since: road.clock };
    road.replan(car);
    return true;
  }

  // ---------- what happens, and where ----------

  // The vehicles for it that stand at their station, with nobody in their way out.
  private ready(kind: Trouble): Car[] { return this.road.cars.filter(c => c.home && c.kind.id === HELPER[kind] && c.spot?.doing === 'parked' && this.road.parkers.canGo(c.spot.space)); }
  start(kind: Trouble): boolean {
    const { clock } = this.road, ready = this.ready(kind), found = ready.length ? kind === 'breakdown' ? this.stops(ready) : this.falls(kind, ready) : undefined;
    if (!found) return false;
    this.now = { kind, who: Math.floor(this.luck() * GROWN.length), stage: 'called', began: clock, since: clock, helped: false, ...found };
    return true;
  }

  // Can a vehicle stop here, away from every folder, junction, level crossing, stop and car park?
  private calm(p: Path | undefined): p is Path {
    const { lanes, bars, parkers } = this.road;
    return !!p && p.kind === 'street' && !lanes.junctions.has(p.cell) && !this.near.has(p.cell) && !this.stood.has(p.cell) && !bars?.on(p.cell) && !bars?.back(p.to) && !parkers.door(p) && !this.road.works.on(p) && !lanes.blind.has(p.to)
      && !this.road.cars.some(c => c.haul?.kerb?.cell === p.cell); // nor where a lorry is about to call
  }
  // Of those that can come there and home again, the nearest, and how far it is.
  private from(ready: Car[], path: Path): { car: Car; far: number } | undefined {
    const { trips, parkers } = this.road, far = trips.to(path, [path]);
    let best: { car: Car; far: number } | undefined;
    for (const car of ready) { const d = far.get(car.spot!.space.out!.lane.path); if (d !== undefined && d < (best?.far ?? Infinity)) best = { car, far: d }; }
    const home = best && parkers.spaceOf(best.car)?.in;
    return home && trips.to(best!.car.spot!.space, [home.lane.path]).has(path) ? best : undefined;
  }

  // Rather where it can be seen: the one it has happened to, and both ends of the vehicle that comes.
  private open(kind: Trouble, at: Pick<Emergency, 'mid' | 'way' | 'to'>, spots: [number, number][]): boolean { return this.asked >= ASKS[kind] / 2 || !spots.some(([a, b]) => this.hidden(place(at, a, b))); }

  // How wide a part of the city this one looks in, in times what is in view: first in view, then round it, then everywhere.
  private wide(kind: Trouble): number { const part = this.asked / ASKS[kind]; return !this.close || part >= 2 / 3 ? Infinity : part < 1 / 3 ? 1 : 2; }

  // On the pavement before one of the city's own buildings.
  private falls(kind: Trouble, ready: Car[]): Pick<Emergency, 'car' | 'path' | 'at' | 'mid' | 'way' | 'to'> | undefined {
    const { cols } = this, asked = new Set<ViewSite>(), wide = this.wide(kind), places = wide < Infinity ? this.places.filter(s => this.inView(middle(s.door, cols), wide)) : this.places;
    let best: ReturnType<Emergencies['falls']>, least = Infinity;
    for (let n = 0, found = 0; n < TRIES && found < FOUND && places.length; n++) {
      const s = places[Math.floor(this.luck() * places.length)]!; if (asked.has(s)) continue; asked.add(s);
      const turn = TURN_OF[s.front], way = spin({ x: -1, y: 0 }, turn), to = spin({ x: 0, y: -1 }, turn), step = way.x + way.y * cols;
      const path = this.road.lanes.paths.get(`${s.door - step}>${s.door}>${s.door + step}`);
      if (!this.calm(path) || this.road.lanes.junctions.has(s.door - step)) continue;
      const where = { mid: middle(s.door, cols), way, to };
      if (!this.open(kind, where, [[AHEAD[kind], PAVED], [0.6 - BACK[kind], 0.8], [-0.6 - BACK[kind], 0.8]])) continue;
      const helper = this.from(ready, path);
      if (!helper) continue;
      found++;
      const off = Math.max(0, DRIVE[0] - helper.far, helper.far - DRIVE[1]) + this.luck();
      if (off < least) { least = off; best = { car: helper.car, path, at: 0.5 - BACK[kind] / CELL, ...where }; }
    }
    return best;
  }

  // A car on its way: it rolls to the kerb in a quiet stretch. The police stop a little ahead of it, where the street is empty.
  private stops(ready: Car[]): Pick<Emergency, 'car' | 'path' | 'at' | 'mid' | 'way' | 'to' | 'broken'> | undefined {
    const { road } = this, wide = this.wide('breakdown'), all = road.cars.filter(c => !c.spot && !c.rush && !(c.away > 0) && !c.bus && !c.haul && !c.home && !c.goal && !c.big && c.v > 1.5 && !road.tied(c));
    for (let n = 0; n < TRIES && all.length; n++) {
      const car = all.splice(Math.floor(this.luck() * all.length), 1)[0]!, line = [car.path, ...car.next];
      let from = -car.s;
      for (let i = 0; i + 1 < line.length && !road.lanes.junctions.has(line[i]!.cell); from += line[i++]!.long) {
        const p = line[i]!, r = line[i + 1]!, d = from + p.long * STOPS;
        if (d < car.v * car.v / 2.4 + 1.5 || !this.calm(p) || !this.calm(r) || ![line[i - 1] ?? car.before, i > 1 ? line[i - 2] : i ? car.before : undefined].every((q, n) => q ? q.kind === 'street' : n)) continue; // straight behind it too, or nobody gets round it
        const a = p.line[0]!, b = p.line.at(-1)!, long = Math.hypot(b.x - a.x, b.y - a.y), way = { x: Math.round((b.x - a.x) / long), y: Math.round((b.y - a.y) / long) }, where = { mid: middle(p.cell, this.cols), way, to: { x: -way.y, y: way.x } };
        if (wide < Infinity && !this.inView(where.mid, wide)) continue;
        if (!this.open('breakdown', where, [[BROKE, 0.8], [BROKE, PAVED], [CELL * 0.77 + CELL / 2, 0.8]])) continue;
        const helper = this.from(ready, r);
        if (!helper || (helper.far > DRIVE[1] && this.asked < ASKS.breakdown / 2)) break; // rather one near by
        car.stand = { at: car.odo + d, kerb: OUT, now: 'to' };
        return { car: helper.car, path: r, at: 0.77, ...where, broken: car };
      }
    }
    return undefined;
  }
}
const middle = (cell: number, cols: number): Point => ({ x: (cell % cols + 0.5) * CELL, y: (Math.floor(cell / cols) + 0.5) * CELL });

// ---------- what there is to see ----------

const BROKE = (STOPS - 0.5) * CELL; // where along the street the car stands that broke down
const GROWN = FOLK_IDS.filter(id => TOWNSPEOPLE[id] !== 'child' && id !== 'nurse');
export type Figure = { sheet: 'townspeople' | 'crew' | 'porters'; who: string; at: Point; way: Point; walks: boolean; step: number; seen: number; lies?: boolean };

// The crew's walk: from their vehicle to where they help, `a` along the street and `b` across it, and back.
function walkOf(e: Emergency): { line: [number, number][]; long: number } {
  const half = e.car.long / 2, stop = e.broken ? CELL + (e.at - 0.5) * CELL : -BACK[e.kind], door = e.kind === 'fire' ? stop + half * 0.6 : stop - half - 0.12;
  const line: [number, number][] = e.kind === 'fire' ? [[door, 1.05], [door, PAVED], [AHEAD.fire - 1.05, PAVED]] : [[door, DOOR], [door, PAVED], [e.kind === 'ill' ? AHEAD.ill - 0.4 : BROKE + e.broken!.long / 2 + 0.35, PAVED]];
  return { line, long: line.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - line[i]![0], p[1] - line[i]![1]), 0) };
}
const lasts = (e: Emergency): number => 1 + 2 * walkOf(e).long / PACE + WORK[e.kind];
export const spotOf = (e: Emergency): Point => place(e, AHEAD[e.kind], PAVED);
const place = ({ mid, way, to }: Pick<Emergency, 'mid' | 'way' | 'to'>, a: number, b: number): Point => ({ x: mid.x + way.x * a + to.x * b, y: mid.y + way.y * a + to.y * b });

// How far they are with helping, 0 to 1, and whether they are at it now.
export function work(e: Emergency, clock: number): { done: number; busy: boolean } {
  if (e.stage === 'over') return { done: e.helped ? 1 : 0, busy: false };
  if (e.stage !== 'help') return { done: 0, busy: false };
  const t = (clock - e.since - 0.6 - walkOf(e).long / PACE) / WORK[e.kind];
  return { done: Math.max(0, Math.min(1, t)), busy: t > 0 && t < 1 };
}
// How much of it is still to see, 0 to 1.
export const seen = (e: Emergency, clock: number): number => e.stage === 'over' ? Math.max(0, 1 - (clock - e.since) / FADE) : Math.min(1, (clock - e.began) / FADE);

export function figures(e: Emergency, clock: number): Figure[] {
  const { way, to } = e, out: Figure[] = [], whole = seen(e, clock), back = { x: -way.x, y: -way.y }, turned = { x: -to.x, y: -to.y }, who = GROWN[e.who]!, { done, busy } = work(e, clock);
  const { line, long } = walkOf(e), t = clock - e.since - 0.6, there = long / PACE, gone = Math.max(0, t < there ? t * PACE : long - (t - there - WORK[e.kind]) * PACE), leaves = t > there + WORK[e.kind];
  const crew = e.kind === 'ill' ? ['townspeople', 'nurse'] as const : e.kind === 'fire' ? ['porters', 'overalls'] as const : ['crew', 'hammer'] as const;
  // Somebody this far along the crew's walk.
  const along = (s: number): Pick<Figure, 'at' | 'way'> => {
    let i = 1, left = Math.max(0, Math.min(long, s));
    const gap = (n: number) => Math.hypot(line[n]![0] - line[n - 1]![0], line[n]![1] - line[n - 1]![1]);
    while (i < line.length - 1 && left > gap(i)) left -= gap(i++);
    const [a, b] = line[i - 1]!, [c, d] = line[i]!, k = left / (gap(i) || 1), n = Math.hypot(c - a, d - b) || 1, sign = leaves ? -1 : 1, u = (c - a) / n * sign, v = (d - b) / n * sign;
    return { at: place(e, a + (c - a) * k, b + (d - b) * k), way: { x: way.x * u + to.x * v, y: way.y * u + to.y * v } };
  };
  if (e.stage === 'help' && t > 0 && gone > 0) {
    const s = Math.min(long, gone), stands = gone >= long || busy, one = along(s);
    out.push({ sheet: crew[0], who: crew[1], ...one, ...(stands ? { way: e.kind === 'breakdown' ? back : way } : {}), walks: !stands, step: s / STRIDE, seen: Math.min(1, s / 0.4) });
  }
  if (e.kind === 'ill') {
    if (done < 0.8) out.push({ sheet: 'townspeople', who, at: spotOf(e), way: back, walks: false, step: 0, seen: whole, lies: true });
    else if (!leaves && e.stage === 'help') out.push({ sheet: 'townspeople', who, at: spotOf(e), way: back, walks: false, step: 0, seen: 1 }); // up again
    else if (e.stage === 'help' && gone + 0.4 > 0) { const s = gone + 0.45, p = s > long ? { at: place(e, line.at(-1)![0] + s - long, PAVED), way: back } : along(s); if (s > 0.45) out.push({ sheet: 'townspeople', who, ...p, walks: true, step: s / STRIDE, seen: Math.min(1, (s - 0.45) / 0.4) }); }
  }
  // The driver, out on the pavement beside the car.
  if (e.broken && e.broken.stand?.now === 'still') out.push({ sheet: 'townspeople', who, at: place(e, BROKE - 0.1, PAVED), way: e.stage === 'help' ? way : turned, walks: false, step: 0, seen: Math.min(1, e.stage === 'called' ? clock - e.began - 3 : 1, leaves ? Math.max(0, 1 - (t - there - WORK.breakdown)) : 1) });
  return out.filter(f => f.seen > 0);
}
