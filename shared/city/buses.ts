// The buses of a new city (docs/buses.md): their lines and stops, worked out from the streets and the
// people along them, and who drives where now. Never saved.
//
//   a stop      a straight street cell, at the kerb on the right
//   a line      a round trip, lane by lane: from Central to work, back by Central, out to homes and in again
//   a school's  round the homes near it, on school days in the morning and in the afternoon
//
// planBuses() makes the plan; Buses runs it: traffic.ts drives the buses like any other car.
import type { Street } from '../modernRoads.ts';
import type { Point, Rect } from '../town.ts';
import type { Paint } from '../vehicles.ts';
import { OPEN } from './cityPlan.ts';
import { busesAt, schoolRuns, type When } from './day.ts';
import type { Lanes, Path } from './lanes.ts';
import { CELL } from './planGrid.ts';
import type { Scenery } from './scenery.ts';
import type { Car } from './traffic.ts';
import { Trips } from './trips.ts';
import type { CityView } from './view.ts';

// at: its sign; wait: where people stand; way: where its buses head; shelter: the middle of its roof, if it has one.
export type Stop = { id: string; cell: number; at: Point; wait: Point; way: Point; old: boolean; school: boolean; shelter?: Point };
// keys: the lanes of the round trip in order (Path.key), the first at its first stop; stops: which of them have one.
export type Line = { id: string; school: boolean; paint: Paint; keys: string[]; long: number; stops: { n: number; stop: string }[] };
export type BusPlan = { lines: Line[]; stops: Stop[] };

export const BUS_PICTURES = ['made-bus-sign', 'made-bus-sign-old', 'made-bus-sign-school', 'made-bus-shelter', 'made-bus-shelter-old'];

const SMALLEST = 60, PER_LINE = 320, LINES = 6, SCHOOLS = 3; // street cells for a first line, and for one more; the most of each
const HOMES = 5, GATES = 6, FAR = 250; // a school's: stops at homes, places to stop at the school it tries, tiles to the furthest home
const REACH = 4, SERVED = 6; //      cells people walk to a stop, and how far round one another line isn't needed
const APART = 8, WINDOW = 7, CLOSE = 4; // cells between two stops, how much further it looks for the best place, and too close
const SHORT = 120; //                tiles: a shorter round trip is no line
const ROUND = 150, DIRT = 0.7, RAIL = 6; // what a bus would drive to avoid turning at a dead end, a tile of dirt road, a level crossing
const KERB = 1.14, FRONT = 0.95; //  a sign: tiles from the street's middle, and ahead of the stop's
const STEP: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const PAINTS: Paint[] = ['blue', 'red'];

export function planBuses(v: CityView, scenery: Pick<Scenery, 'streets' | 'railCells'>, lanes: Lanes, free: (cell: number) => boolean): BusPlan {
  const none: BusPlan = { lines: [], stops: [] }, { cols } = v;
  if (scenery.streets.length < SMALLEST) return none;
  const streets = new Map(scenery.streets.map(s => [s.cy * cols + s.cx, s])), rail = new Set(scenery.railCells), lots = new Set(v.sites.filter(s => s.use === 'parking').map(s => s.door));
  const at = (i: number) => ({ x: i % cols, y: Math.floor(i / cols) }), far = (a: number, b: number) => Math.abs(at(a).x - at(b).x) + Math.abs(at(a).y - at(b).y);
  const places = [...lanes.paths.values()].filter(p => fits(p, streets.get(p.cell), lanes, cols) && !lots.has(p.cell) && !STEP.some(([x, y]) => rail.has(p.cell + x + y * cols)));
  if (places.length < 4) return none;

  // Who lives and works round each street cell, and how much of that has no bus yet.
  const home = new Map<number, number>(), work = new Map<number, number>();
  for (const s of v.sites) { home.set(s.door, (home.get(s.door) ?? 0) + (s.people?.residents ?? 0)); work.set(s.door, (work.get(s.door) ?? 0) + (s.people?.jobs ?? 0)); }
  const round = (list: Map<number, number>, cell: number, reach: number) => { let n = 0; for (let y = -reach; y <= reach; y++) for (let x = Math.abs(y) - reach; x <= reach - Math.abs(y); x++) n += list.get(cell + x + y * cols) ?? 0; return n; };
  const live = new Map(places.map(p => [p, round(home, p.cell, REACH)])), jobs = new Map(places.map(p => [p, round(work, p.cell, REACH)]));
  const kids = new Map(live);
  const serve = (list: Map<Path, number>, cell: number) => { for (const [p, n] of list) if (n && far(p.cell, cell) <= SERVED) list.set(p, n * 0.1); };

  const trips = new Trips(lanes, q => (q.kind === 'back' ? ROUND : 0) + (q.level ? 0 : DIRT * q.long) + (rail.has(q.cell) && q.kind !== 'over' ? RAIL : 0));
  const cost = (a: Path, b: Path) => a === b ? 0 : trips.to(b, [b]).get(a) ?? Infinity;
  // The lanes from one stop to the next, without the last.
  const drive = (a: Path, b: Path): Path[] | undefined => {
    const to = trips.to(b, [b]), out: Path[] = [];
    for (let p = a; p !== b;) {
      out.push(p);
      const on = (lanes.gates.get(p.to) ?? []).reduce<Path | undefined>((m, q) => (to.get(q) ?? Infinity) < (m ? to.get(m)! : Infinity) ? q : m, undefined);
      if (!on || out.length > 3000) return undefined;
      p = on;
    }
    return out;
  };
  const used = new Map<Path, { city: boolean; school: boolean }>(), lines: Line[] = [];
  // Lines share a stop rather than have two in a row: is there none for the same way right beside it?
  const alone = (p: Path, more: Iterable<Path> = []) => { if (used.has(p)) return true; const w = wayOf(p); for (const list of [used.keys(), more]) for (const q of list) if (q !== p && far(p.cell, q.cell) < CLOSE) { const o = wayOf(q); if (o.x === w.x && o.y === w.y) return false; } return true; };
  const add = (id: string, school: boolean, round: Path[], calls: number[]) => {
    for (const n of calls) { const p = round[n]!, u = used.get(p) ?? { city: false, school: false }; u[school ? 'school' : 'city'] = true; used.set(p, u); }
    lines.push({ id, school, paint: school ? 'yellow' : PAINTS[lines.length % 2]!, keys: round.map(p => p.key), long: round.reduce((n, p) => n + p.long, 0), stops: calls.map(n => ({ n, stop: round[n]!.key })) });
  };

  // By Central, or the middle of a city that has none yet.
  const station = v.stations.find(s => s.name === 'Central') ?? v.stations[0], hub: Rect = station?.rect ?? { ...at([...jobs].reduce((a, b) => b[1] > a[1] ? b : a)[0].cell), w: 1, h: 1 };
  const off = (p: Path) => { const { x, y } = at(p.cell); return Math.max(hub.x - x, x - hub.x - hub.w + 1, 0) + Math.max(hub.y - y, y - hub.y - hub.h + 1, 0); };
  const central = [...places].sort((a, b) => off(a) - off(b)).slice(0, 24), taken = new Map<number, number>(), first = central[0]!;
  const from = trips.to(first, [first]);
  const best = (list: Map<Path, number>) => { let out: Path | undefined, most = 0; for (const [p, n] of list) { const d = from.get(p); if (!n || d === undefined || off(p) < 10) continue; const w = n / (1 + d / 400); if (w > most && alone(p)) { most = w; out = p; } } return out; };
  for (let k = 0; k < Math.min(LINES, 1 + Math.floor(scenery.streets.length / PER_LINE)); k++) {
    const a = best(live), b = best(jobs) ?? (a && first);
    if (!a || !b || a === b) break;
    const by = (x: Path, y: Path, other?: Path) => { const c = central.filter(q => q !== x && q !== y && alone(q, [x, y, ...(other ? [other] : [])])).reduce((m, q) => { const n = cost(x, q) + cost(q, y) + off(q) * CELL + (taken.get(q.cell) ?? 0) * 25; return n < m.n ? { n, q } : m; }, { n: Infinity, q: undefined as Path | undefined }).q; if (c) taken.set(c.cell, (taken.get(c.cell) ?? 0) + 1); return c; };
    const out = by(a, b), back = by(b, a, out), marks = out && back && [out, b, back, a].filter((p, n, all) => p !== all[(n + 3) % 4]);
    const legs = marks?.map((p, n) => drive(p, marks[(n + 1) % marks.length]!));
    serve(live, a.cell); serve(jobs, b.cell);
    if (!legs || legs.some(l => !l)) continue;
    const trip: Path[] = [], calls: number[] = [];
    for (const leg of legs as Path[][]) { calls.push(trip.length); trip.push(...leg); }
    if (trip.reduce((n, p) => n + p.long, 0) < SHORT) continue;
    add('bus-' + a.cell, false, trip, between(trip, calls, (p, calls) => !alone(p, calls) ? 0 : (jobs.get(p) ?? 0) + (live.get(p) ?? 0) * 1.5 + (used.has(p) ? 30 : 0)));
    for (const { n } of lines.at(-1)!.stops) { serve(live, trip[n]!.cell); serve(jobs, trip[n]!.cell); }
  }

  // From a stop at a school round the homes near it, in a circle, whichever way and from wherever is the shortest.
  const homesRound = (gate: Path, door: number): { marks: Path[]; long: number } => {
    const homes: Path[] = [], near = trips.to(gate, [gate]), left = new Map(kids);
    while (homes.length < HOMES) {
      let pick: Path | undefined, most = 0;
      for (const [p, n] of left) { const d = near.get(p); if (!n || d === undefined || d > FAR || p === gate || far(p.cell, door) < 6) continue; const w = n / (1 + d / 80) * (used.has(p) ? 1.3 : 1); if (w > most && alone(p, [gate])) { most = w; pick = p; } }
      if (!pick) break;
      homes.push(pick);
      for (const p of [...left.keys()]) if (far(p.cell, pick.cell) <= SERVED) left.delete(p);
    }
    const angle = (p: Path) => Math.atan2(at(p.cell).y - at(door).y, at(p.cell).x - at(door).x), long = (o: Path[]) => o.reduce((n, p, k) => n + cost(p, o[(k + 1) % o.length]!), 0);
    homes.sort((a, b) => angle(a) - angle(b));
    const orders = homes.flatMap((_, k) => { const o = [...homes.slice(k), ...homes.slice(0, k)]; return [[gate, ...o], [gate, ...o.reverse()]]; });
    return orders.map(marks => ({ marks, long: long(marks) })).reduce((a, b) => b.long < a.long ? b : a, { marks: [] as Path[], long: Infinity });
  };

  // The school buses: the biggest schools, each to the homes round it.
  const schools = v.sites.filter(s => s.design.startsWith('school')).sort((a, b) => (b.people?.serves ?? 0) - (a.people?.serves ?? 0) || a.id.localeCompare(b.id)), given: number[] = [];
  for (const s of schools) {
    if (given.length === SCHOOLS || given.some(d => far(d, s.door) < 12)) continue;
    const gates = places.filter(p => far(p.cell, s.door) < 9 && alone(p)).sort((a, b) => far(a.cell, s.door) - far(b.cell, s.door) || (used.has(b) ? 1 : 0) - (used.has(a) ? 1 : 0)).slice(0, GATES);
    const rounds = gates.map(gate => homesRound(gate, s.door)).filter(r => r.marks.length > 2), long = (r: { long: number; marks: Path[] }) => r.long / r.marks.length;
    if (!rounds.length) continue;
    const { marks } = rounds.reduce((a, b) => long(b) < long(a) * 0.9 ? b : a), legs = marks.map((p, n) => drive(p, marks[(n + 1) % marks.length]!));
    if (legs.some(l => !l)) continue;
    const trip: Path[] = [], calls: number[] = [];
    for (const leg of legs as Path[][]) { calls.push(trip.length); trip.push(...leg); }
    add('school-' + s.id, true, trip, calls);
    given.push(s.door);
    for (const m of marks) serve(kids, m.cell);
  }
  return { lines, stops: [...used].map(([p, u]) => stopAt(p, streets.get(p.cell)!, cols, !u.city, free)) };
}

// Is there room for a stop: a plain piece of street, straight, with nothing on its pavement?
function fits(p: Path, s: Street | undefined, lanes: Lanes, cols: number): boolean {
  if (!straight(p, s, lanes)) return false;
  const w = wayOf(p), x = p.cell % cols * CELL + CELL / 2, y = Math.floor(p.cell / cols) * CELL + CELL / 2;
  return !s.props.some(q => (q.y - y) * w.x - (q.x - x) * w.y > 0.3);
}
// A plain, straight piece of street, where a bus or a lorry can stand at the kerb. `ends`: also on the way to a dead end, or beside a bay.
export const straight = (p: Path, s: Street | undefined, lanes: Lanes, ends = false): s is Street => !!s && p.kind === 'street' && p.long >= 2.5 && p.long <= 3.5 && (ends || !lanes.blind.has(p.to)) && !lanes.junctions.has(p.cell)
  && !s.wet && !s.join && !s.upgrade && (['roads-road-straight', 'made-gravel-straight'].includes(s.piece.id) || (ends && s.piece.id.startsWith('made-bay-')));
const wayOf = (p: Path): Point => { const a = p.line[0]!, b = p.line.at(-1)!; return Math.abs(b.x - a.x) > Math.abs(b.y - a.y) ? { x: Math.sign(b.x - a.x), y: 0 } : { x: 0, y: Math.sign(b.y - a.y) }; };

function stopAt(p: Path, s: Street, cols: number, school: boolean, free: (cell: number) => boolean): Stop {
  const way = wayOf(p), x = s.cx * CELL + CELL / 2, y = s.cy * CELL + CELL / 2, on = (ahead: number, side: number) => ({ x: x + way.x * ahead - way.y * side, y: y + way.y * ahead + way.x * side });
  const roof = !school && free(p.cell - way.y + way.x * cols); // room for one behind the pavement
  return { id: p.key, cell: p.cell, at: on(FRONT, KERB), wait: on(0.1, roof ? 1.46 : 1.42), way, old: s.surface === 'gravel', school, ...(roof ? { shelter: on(0.1, 1.86) } : {}) };
}

// More stops along the way: every so often, where most people are.
function between(trip: Path[], calls: number[], worth: (p: Path, calls: Path[]) => number): number[] {
  const out = [...calls];
  calls.forEach((from, k) => {
    const to = calls[k + 1] ?? trip.length;
    for (let n = from + APART; n < to - APART / 2;) {
      let pick = -1, most = 0;
      for (let i = n; i < Math.min(n + WINDOW, to - APART / 2); i++) { const w = worth(trip[i]!, out.map(n => trip[n]!)); if (w > most) { most = w; pick = i; } }
      if (pick < 0) { n += WINDOW; continue; }
      out.push(pick); n = pick + APART;
    }
  });
  const sorted = [...new Set(out)].sort((a, b) => a - b);
  return sorted.filter((n, k) => !k || (n - sorted[k - 1]! >= CLOSE && trip.length - n >= CLOSE));
}

// Signs and roofs on the streets, like the other posts.
export function postStops(plan: BusPlan, streets: Street[], cols: number): void {
  const at = new Map(streets.map(s => [s.cy * cols + s.cx, s]));
  for (const { cell, at: p, way, old, school, shelter } of plan.stops) {
    const turn = way.y < 0 ? 0 : way.x < 0 ? 1 : way.y > 0 ? 2 : 3, props = at.get(cell)!.props; // it faces who drives up
    props.push({ id: old ? 'made-bus-sign-old' : school ? 'made-bus-sign-school' : 'made-bus-sign', turn, ...p });
    if (shelter) props.push({ id: old ? 'made-bus-shelter-old' : 'made-bus-shelter', turn: (turn + 3) % 4, ...shelter }); // open to the road
  }
}
// Nothing stands there: no building, street, track, water or hill.
export const freeFor = (v: CityView, taken: { has(i: number): boolean }[], wet: (x: number, y: number) => boolean) => (i: number): boolean => {
  if (i < 0 || i >= v.cols * v.rows || v.open[i] !== OPEN.none || v.rail[i] || taken.some(t => t.has(i))) return false;
  const x = i % v.cols * CELL, y = Math.floor(i / v.cols) * CELL;
  for (let b = 0; b < CELL; b++) for (let a = 0; a < CELL; a++) if (wet(x + a, y + b)) return false;
  return true;
};

// ---------- on the road ----------

const PER_BUS = 360, MOST = 3; //    tiles of line to a bus at rush hour, and the most on one
const HALT = 5, FIRST = 9, SCHOOL = 12, BEHIND = 6; // seconds at a stop; at a line's first; at a school; more, close behind another
const AT = 0.14, SWING = 0.24; //    how exactly it stops, and how far it pulls over, in tiles: right against the kerb, so an agent's car gets by
const SOFT = 1.2; //                 seconds to come and go
const JAMMED = 90;

export type Ride = {
  run: Run; n: number; //        its line, and which of its lanes it is on
  done: number; //               the lane with the stop it has been at; -1: none
  halt: number; //               seconds it still stands at one
  seen: number; ends: boolean; // 0 to 1, as it comes and goes; ends: its day is over
};
type Run = Line & { paths: Path[]; calls: Set<number>; at: Map<string, number>; first: Path }; // at: the first of its lanes with each stop
type Road = {
  cars: Car[]; clock: number; when?: When | undefined;
  luck(): number; quiet(p: Path): boolean; tied(car: Car): boolean; unseen(at: Point): boolean; remove(car: Car): void;
  bus(kind: string, paint: Paint, path: Path, s: number, ride: Ride): Car;
};

export class Buses {
  readonly runs: Run[] = [];
  private readonly road: Road;
  private slots: Run[] = []; // the line of the first bus to come, of the second...
  private readonly share: number;
  constructor(road: Road, share: number) { this.road = road; this.share = Math.min(1, share); }

  // The city as it is now; its buses start anew, spread along their lines.
  set(plan: BusPlan | undefined, lanes: Lanes): void {
    this.runs.length = 0; this.slots = [];
    if (!plan || !this.share) return;
    for (const l of plan.lines) {
      const paths = l.keys.map(k => lanes.paths.get(k));
      if (paths.every(p => p !== undefined)) this.runs.push({ ...l, paths: paths as Path[], first: paths[0]!, calls: new Set(l.stops.map(s => s.n)), at: new Map([...l.stops].sort((a, b) => b.n - a.n).map(s => [s.stop, s.n])) });
    }
    const city = this.runs.filter(r => !r.school);
    for (let k = 0; k < MOST; k++) for (const r of city) if (k < Math.max(1, Math.round(r.long / PER_BUS))) this.slots.push(r);
    for (const r of this.runs) {
      const want = this.want(r);
      for (let k = 0; k < want; k++) {
        const n0 = Math.floor(r.paths.length * k / want);
        for (let i = 0; i < r.paths.length; i++) { const n = (n0 + i) % r.paths.length, p = r.paths[n]!; if (p.kind === 'street' && p.long > 2 && !lanes.junctions.has(p.cell) && this.road.quiet(p)) { this.start(r, n, 1); break; } }
      }
    }
  }
  private start(r: Run, n: number, seen: number): void {
    const p = r.paths[n]!;
    this.road.bus(r.school ? 'bus-school' : 'bus', r.paint, p, p.long / 2, { run: r, n, done: -1, halt: 0, seen, ends: false });
  }

  // How many of a line's drive at this hour.
  want(r: Run): number {
    const { when } = this.road;
    if (r.school) return !when || schoolRuns(when) ? 1 : 0;
    return this.slots.slice(0, Math.round(this.slots.length * this.share * (when ? busesAt(when) : 1))).filter(s => s === r).length;
  }
  on(r: Run): Car[] { return this.road.cars.filter(c => c.bus?.run === r); }

  // The lane after so many more.
  after(ride: Ride, more: number): Path { const { paths } = ride.run; return paths[(ride.n + more) % paths.length]!; }

  // Tiles from its middle to where it stops next, if that's near.
  ahead(car: Car): number | undefined {
    const ride = car.bus;
    if (!ride) return undefined;
    let far = -car.s;
    for (let k = 0; k <= car.next.length; k++) {
      const n = (ride.n + k) % ride.run.paths.length, p = ride.run.paths[n]!, d = far + p.long / 2;
      if (ride.run.calls.has(n) && !(k === 0 && (ride.done === n || d < -0.3))) return d;
      far += p.long;
    }
    return undefined;
  }

  // Which way it blinks.
  signal(car: Car): -1 | 0 | 1 {
    if (car.bus!.halt > 0) return car.bus!.halt < 1.5 ? -1 : 0;
    const d = this.ahead(car);
    return d !== undefined && d < 4 ? 1 : 0;
  }

  // Tiles it is out of its lane, towards the kerb: round the middle of a lane it stops in.
  over(ride: Ride, p: Path, s: number, k: number): number {
    if (!ride.run.calls.has((ride.n + k + ride.run.paths.length) % ride.run.paths.length)) return 0;
    const t = Math.max(0, Math.min(1, (p.long / 2 - Math.abs(s - p.long / 2)) / 0.85));
    return SWING * t * t * (3 - 2 * t);
  }

  tick(dt: number): void {
    for (const c of [...this.road.cars]) {
      const ride = c.bus;
      if (!ride) continue;
      if (ride.ends && ride.halt > 0) { ride.seen -= dt / SOFT; if (ride.seen <= 0) { if (this.road.tied(c)) ride.seen = 0.001; else { this.road.remove(c); continue; } } } else ride.seen = Math.min(1, ride.seen + dt / SOFT);
      if (ride.halt > 0) { if (!ride.ends) ride.halt -= dt; continue; }
      const d = this.ahead(c);
      if (d === undefined || d > AT || c.v > 0.2) continue;
      ride.done = ride.n;
      const first = ride.n === 0;
      ride.halt = (first ? ride.run.school ? SCHOOL : FIRST : HALT + 2 * this.road.luck()) + (this.close(c) ? BEHIND : 0);
      ride.ends = first && this.on(ride.run).filter(o => !o.bus!.ends).length > this.want(ride.run);
    }
  }
  // Another of its line is not far ahead: this one lets it get away.
  private close(car: Car): boolean {
    const { run, n } = car.bus!, all = this.on(run), near = run.paths.length / all.length * 0.4;
    return all.some(o => o !== car && (o.bus!.n - n + run.paths.length) % run.paths.length < near);
  }

  // Now and then: a bus that is missing sets out from its line's first stop. (One too many goes there, in tick.)
  turnover(): void {
    for (const c of this.road.cars) if (c.bus && c.still > JAMMED && !this.road.tied(c) && this.road.unseen(c.path.line[0]!)) { this.road.remove(c); return; }
    for (const r of this.runs) if (this.on(r).length < this.want(r) && this.road.quiet(r.first)) { this.start(r, 0, 0); return; }
  }
}
