// The ships of a city under way (docs/sea.md). Those of the harbour go out and come back to their own berth: fishing boats
// to a ground, sailing boats and yachts for a tour by day, tugs to the ships at anchor, barges and coasters to other
// islands, the container ship to the open sea. Others pass by, some of them through a bridge that opens. fleetOf works out
// their ways once, in a painter's thread. Sea says when each goes: far enough ahead that a bridge can open in time, and only
// where it stays clear of every other ship. So nothing ever has to stop. Only for the page: nothing of it is saved.
import { noise } from '../noise.ts';
import type { Terrain } from '../terrain.ts';
import type { Point } from '../town.ts';
import { Chart, RADIUS, roomOf, STEP, type Course, type Knot } from './chart.ts';
import type { Pass } from './lifts.ts';
import type { Scenery } from './scenery.ts';
import { longOf, paintOf, wideOf, type Moored, type ShipKind } from './ships.ts';
import type { CityView } from './view.ts';

export type Leg = { course: Course; pace: number; astern?: boolean; flying?: 'in' | 'out' } | { from: number; to: number; seconds: number } | { waits: number; away?: boolean }; // astern: backwards; flying: from or to the open sea, at full speed; from, to: it swings round, in radians
export type Hull = { id: string; kind: ShipKind; paint: number; home?: Moored; trips: Leg[][]; rest: number }; // home: where it lies when it rests; without one it only passes by. rest: seconds between two trips by day
export type Fleet = Hull[];
export type Pose = { at: Point; way: Point; v: number; seen: number; away: boolean; soon: number }; // way: where its bow points; v: tiles a second; soon: where it points a little later, in radians

export const PACE: Record<ShipKind, number> = { foot: 2.4, car: 2, fast: 3.6, big: 1.8, coaster: 1.6, container: 1.4, barge: 1.2, tug: 1.7, fishing: 1.7, sail: 1.25, yacht: 2.5 };
const GAINS = 14; //     seconds to full speed
const OUT = 26; //       tiles it goes on past the edge of the map, and fades
const SEA = 90; //       seconds a ship stays away at sea
const TRIES = 10;

// ---------- their ways ----------

export function fleetOf(v: CityView, terrain: Pick<Terrain, 'isWater'>, s: Pick<Scenery, 'moored' | 'harbour' | 'landings' | 'seaBridges' | 'roadBridges'>): Fleet {
  const shut = [...[...s.harbour?.quay ?? [], ...s.harbour?.pier ?? []].map(p => ({ x: p.x + 0.5, y: p.y + 0.5, r: 0.8 })), ...s.landings.flatMap(l => [{ x: l.x, y: l.y, r: 3 }, { ...l.boat, r: 6 }]), ...s.moored.flatMap(m => footprint(m))];
  const chart = new Chart(v.width, v.height, (x, y) => terrain.isWater(x, y), shut, s.seaBridges, s.roadBridges), { width, height } = v;
  let n = 0; const luck = () => noise(v.world.seed % 9973, ++n, 931);
  // Places by the edge of the map where ships come from the open sea.
  const edges: (Point & { out: Point })[] = [];
  for (let d = 20; d < Math.max(width, height) - 20; d += 14) for (const e of [{ x: d, y: 6, out: { x: 0, y: -1 } }, { x: d, y: height - 6, out: { x: 0, y: 1 } }, { x: 6, y: d, out: { x: -1, y: 0 } }, { x: width - 6, y: d, out: { x: 1, y: 0 } }]) if (e.x < width - 5 && e.y < height - 5 && chart.room(e) > 14) edges.push(e);
  const any = <T>(list: T[]): T | undefined => list[Math.floor(luck() * list.length)];
  const water = (near: Point, least: number, most: number, room: number): Point | undefined => { for (let k = 0; k < 60; k++) { const a = luck() * Math.PI * 2, d = least + (most - least) * luck(), p = { x: near.x + Math.cos(a) * d, y: near.y + Math.sin(a) * d }; if (chart.inside(p) && p.x > 8 && p.y > 8 && p.x < width - 8 && p.y < height - 8 && chart.room(p) >= room) return p; } return undefined; };
  // Through these places one after the other.
  const through = (points: Knot[], kind: ShipKind): Knot[] | undefined => {
    const out: Knot[] = [points[0]!];
    for (let i = 1; i < points.length; i++) { const to = points[i]!, way = to.through ? [points[i - 1]!, to] : chart.route(points[i - 1]!, to, kind); if (!way) return undefined; out.push(...way.slice(1, -1), to); }
    return out;
  };
  const beyond = (e: Point & { out: Point }): Point => ({ x: e.x + e.out.x * (OUT + 6), y: e.y + e.out.y * (OUT + 6) });
  const wide = (c: Course | undefined, kind: ShipKind) => c && (longOf(kind) < 9 || c.tight > RADIUS[kind] * 0.35) ? c : undefined; // no big ship turns on the spot

  const fleet: Fleet = [];
  for (const [i, home] of s.moored.entries()) {
    const { kind, at, way } = home, long = longOf(kind), trips: Leg[][] = [], room = roomOf(kind), pace = PACE[kind], ahead = (d: number): Point => ({ x: at.x + way.x * d, y: at.y + way.y * d });
    const h = s.harbour!, anchored = Math.abs(way.x * h.out.x + way.y * h.out.y) < 0.5, head = Math.atan2(way.y, way.x), roads = s.moored.filter(m => Math.abs(m.way.x * h.out.x + m.way.y * h.out.y) < 0.5);
    if (anchored) {
      // Off forwards, and back to its anchor from behind.
      const off = long / 2 + room + 3, first = ahead(off + 0.5), last = ahead(-off - 0.5);
      if (chart.room(first) >= room && chart.room(last) >= room) for (let k = 0; k < TRIES && trips.length < 2; k++) {
        if (kind === 'container') {
          const a = any(edges), b = any(edges); if (!a || !b) break;
          const out = through([first, a], kind), back = through([b, last], kind); if (!out || !back) continue;
          const go = wide(chart.course([at, ...out, beyond(a)], kind, off, OUT + 8), kind), come = wide(chart.course([beyond(b), ...back, at], kind, OUT + 8, off), kind);
          if (go && come) trips.push([{ course: go, pace, flying: 'out' }, { waits: SEA, away: true }, { course: come, pace, flying: 'in' }]);
        } else {
          // Round by one or two other shores; every other time through a bridge that opens for it.
          const gate = trips.length ? undefined : any(chart.gatesOf(kind)), turned = luck() < 0.5, p = gate?.ends[turned ? 1 : 0], q = gate?.ends[turned ? 0 : 1];
          const calls = gate ? [{ ...p!, hold: gate.hold }, { ...q!, hold: gate.hold, through: gate.bridge.key }] : [water(at, 90, 260, 9), water(at, 90, 260, 9)];
          if (calls.some(c => !c)) continue;
          const round = through([first, ...calls as Knot[], last], kind), course = round && wide(chart.course([at, ...round, at], kind, off, off), kind);
          if (course && course.line.length < 1500) trips.push([{ course, pace }]);
        }
      }
    } else {
      // Straight out from its pier (f), and on to where it has room to swing round (p). Back from there the same way, stern first.
      const turns = long / 2 + 1, spare = wideOf(kind) / 2 - 0.1;
      let far = long / 2 + 1.5; while (far < 34 && chart.room(ahead(far)) < room) far++;
      const f = ahead(far), clear = far < 34 && Array.from({ length: Math.ceil(far) }, (_, k) => ahead(k)).every(p => terrain.isWater(Math.floor(p.x), Math.floor(p.y)) && s.moored.every((m, j) => j === i || !inFoot(m, p, spare)));
      const off = clear ? swingsAt(f, way, turns, kind) : undefined, p = off?.at(-1);
      if (off && p) for (let k = 0; k < TRIES && trips.length < 2; k++) {
        const ship = kind === 'tug' ? any(roads) : undefined, by = wideOf(ship?.kind ?? kind) / 2 + room + 1;
        const calls = ship ? [{ x: ship.at.x + h.out.x * by * (k % 2 ? 1 : -1), y: ship.at.y + h.out.y * by * (k % 2 ? 1 : -1) }] : kind === 'fishing' ? ground(water(p, 40, 170, 14)) : kind === 'barge' ? [water(p, 70, 260, turns)] : kind === 'tug' ? [water(p, 25, 70, 8), water(p, 25, 70, 8)] : [water(p, 50, 190, 9), water(p, 50, 190, 9), water(p, 30, 120, 9)];
        if (!calls.length || calls.some(c => !c)) continue;
        const stops = kind === 'barge' || !!ship, out = through([p, ...calls as Knot[]], kind), back = through([calls.at(-1)!, p], kind); if (!out || !back) continue;
        const own = Math.ceil(far) + 2, leave = chart.course([at, { ...f, hold: 1.5 }, ...off.slice(1), ...out.slice(1)], kind, own), come = chart.course(back, kind), berth = chart.course([...off.toReversed().map((q, n, all) => n === all.length - 1 ? { ...q, hold: 1.5 } : q), at], kind, 0, own);
        if (!leave || !come || !berth || leave.line.length + come.line.length > 1100) continue;
        const swings = (from: number, to: number): Leg => ({ from, to: from + turnOf(from, to), seconds: 1.5 + Math.abs(turnOf(from, to)) * (long > 9 ? 5 : 3) });
        trips.push([{ course: leave, pace }, ...(stops ? [{ waits: 24 }] : []), swings(heads(leave, true), heads(come, false)), { course: come, pace }, swings(heads(come, true), heads(berth, false) + Math.PI), { course: berth, pace: 0.7, astern: true }]);
      }
    }
    fleet.push({ id: `${kind} ${Math.round(at.x)},${Math.round(at.y)}`, kind, paint: home.paint, home, trips, rest: kind === 'container' ? 260 : anchored ? 150 : 170 });
  }

  // Those that pass by: two for each bridge that opens, one for each other, and one or two past the city.
  const tall: ShipKind[] = v.townLevel >= 3 ? ['coaster', 'container', 'big', 'sail', 'coaster', 'car'] : ['coaster', 'sail', 'coaster'];
  const near = (c: Course) => c.line.filter(p => chart.inside(p) && chart.room(p) < 45).length; // how much of it can be seen from land
  const pass = (kind: ShipKind, key?: string) => {
    const gates = key ? chart.gatesOf(kind).filter(g => g.bridge.key === key) : [], found: { legs: Leg[]; seen: number }[] = [], pace = PACE[kind];
    if (key && !gates.length) return;
    for (let k = 0; k < TRIES && found.length < (key ? 2 : 6); k++) {
      const gate = any(gates), side = luck() < 0.5 ? 1 : 0, a = any(edges), b = any(edges); if (!a || !b) break;
      if (!gate) {
        const way = Math.hypot(a.x - b.x, a.y - b.y) > 200 ? through([a, b], kind) : undefined, course = way && wide(chart.course([beyond(a), ...way, beyond(b)], kind, OUT + 8, OUT + 8), kind);
        if (course && course.line.length < 1400) found.push({ legs: [{ course, pace, flying: 'in' }], seen: near(course) });
        continue;
      }
      // Through the bridge and on; or, where there is no other way out, in to a place off the shore, round, and back through it.
      const under = (turned: boolean): Knot[] => { const [p, q] = turned ? [gate.ends[1 - side]!, gate.ends[side]!] : [gate.ends[side]!, gate.ends[1 - side]!]; return [{ ...p, hold: gate.hold }, { ...q, hold: gate.hold, through: gate.bridge.key }]; };
      const on = through([a, ...under(false), b], kind), straight = on && wide(chart.course([beyond(a), ...on, beyond(b)], kind, OUT + 8, OUT + 8), kind);
      if (straight && straight.line.length < 1400) { found.push({ legs: [{ course: straight, pace, flying: 'in' }], seen: near(straight) }); continue; }
      const round = longOf(kind) / 2 + 2.5, call = water(gate.ends[1 - side]!, 12, 70, round), into = call && through([a, ...under(false), call], kind), out = into && through([call!, ...under(true), b], kind);
      const come = into && chart.course([beyond(a), ...into], kind, OUT + 8), go = out && chart.course([...out, beyond(b)], kind, 0, OUT + 8);
      if (!come || !go) continue;
      const from = heads(come, true), to = heads(go, false);
      found.push({ legs: [{ course: come, pace, flying: 'in' }, { waits: 12 }, { from, to: from + turnOf(from, to), seconds: 4 + Math.abs(turnOf(from, to)) * longOf(kind) * 0.7 }, { waits: 6 }, { course: go, pace, flying: 'out' }], seen: 0 });
    }
    const trips = found.sort((p, q) => q.seen - p.seen).slice(0, 2).map(f => f.legs);
    if (trips.length) fleet.push({ id: `passing ${kind} ${fleet.length}`, kind, paint: paintOf(kind, luck()), trips, rest: key ? 130 : 200 });
  };
  s.roadBridges.filter(b => b.kind === 'opening').forEach((b, i) => { pass(tall[(i * 2) % tall.length]!, b.key); pass(tall[(i * 2 + 1) % tall.length]!, b.key); });
  // One that is low enough goes under each of the others.
  s.roadBridges.filter(b => b.kind !== 'opening').forEach((b, i) => { const low = (['barge', 'yacht', 'fishing'] as const).filter(k => chart.gatesOf(k).some(g => g.bridge.key === b.key)); if (low.length) pass(low[i % low.length]!, b.key); });
  if (edges.length) { pass(tall[Math.floor(luck() * tall.length)]!); if (v.townLevel >= 2) pass(tall[Math.floor(luck() * tall.length)]!); }
  return fleet;

  // From f to the nearest place with this much room all round: the way there.
  function swingsAt(f: Point, way: Point, room: number, kind: ShipKind): Knot[] | undefined {
    if (chart.room(f) >= room) return [f];
    for (let d = 6; d < 70; d += 4) for (const a of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) {
      const q = { x: f.x + (way.x * Math.cos(a) - way.y * Math.sin(a)) * d, y: f.y + (way.x * Math.sin(a) + way.y * Math.cos(a)) * d }, to = chart.inside(q) && chart.room(q) >= room ? chart.route(f, q, kind) : undefined;
      if (to) return to;
    }
    return undefined;
  }
  // To and fro over the place where the fish are.
  function ground(p: Point | undefined): (Point | undefined)[] {
    if (!p) return [undefined];
    const a = luck() * Math.PI * 2, at = (d: number, o: number) => { const q = { x: p.x + Math.cos(a) * d - Math.sin(a) * o, y: p.y + Math.sin(a) * d + Math.cos(a) * o }; return chart.inside(q) && chart.room(q) > 6 ? q : undefined; };
    return [at(-9, -4), at(9, -4), at(9, 4), at(-9, 4), at(-9, -4), at(6, 0)];
  }
}

// What a ship at its berth covers, in round places.
function footprint(m: Moored): { x: number; y: number; r: number }[] { const long = longOf(m.kind) / 2, r = wideOf(m.kind) / 2 + 0.4, n = Math.max(1, Math.ceil(long / r)); return Array.from({ length: 2 * n + 1 }, (_, k) => ({ x: m.at.x + m.way.x * (k / n - 1) * (long - r / 2), y: m.at.y + m.way.y * (k / n - 1) * (long - r / 2), r })); }
const inFoot = (m: Moored, p: Point, by: number) => { const dx = p.x - m.at.x, dy = p.y - m.at.y; return Math.abs(dx * m.way.x + dy * m.way.y) < longOf(m.kind) / 2 + by && Math.abs(dx * m.way.y - dy * m.way.x) < wideOf(m.kind) / 2 + by; };
// Where a ship points at the beginning of its way, or at the end.
const heads = (c: Course, end: boolean): number => { const h = heading(c, end ? c.line.length * 2 : 0, 'tug'); return Math.atan2(h.y, h.x); };
const turnOf = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

// ---------- one trip, from its start ----------

type Part = { leg: Leg; from: number; seconds: number; long: number; gain: number; loss: number }; // gain, loss: tiles it takes to its full speed, and to stop
export class Voyage {
  readonly hull: Hull; readonly start: number; readonly end: number;
  readonly passes: { key: string; from: number; to: number }[] = []; // when it is between the leaves or the piers of a bridge
  private readonly parts: Part[] = [];
  constructor(hull: Hull, legs: Leg[], start: number) {
    this.hull = hull; this.start = start;
    let t = start;
    for (const leg of legs) {
      let seconds: number, long = 0, gain = 0, loss = 0;
      if ('course' in leg) {
        long = (leg.course.line.length - 1) * stepOf(leg.course);
        const each = Math.min(leg.pace * GAINS / 2, long / 2); gain = leg.flying === 'in' ? 0 : each; loss = leg.flying === 'out' || leg.flying && leg === legs.at(-1) ? 0 : each;
        seconds = (2 * gain + 2 * loss + (long - gain - loss)) / leg.pace;
      } else seconds = 'waits' in leg ? leg.waits : leg.seconds;
      this.parts.push({ leg, from: t, seconds, long, gain, loss });
      if ('course' in leg) for (const g of leg.course.through) { const by = longOf(hull.kind) / 2 + 2; this.passes.push({ key: g.key, from: this.when(this.parts.at(-1)!, g.s - by), to: this.when(this.parts.at(-1)!, g.s + by) }); }
      t += seconds;
    }
    this.end = t;
  }
  private when(p: Part, s: number): number { let a = 0, b = p.seconds; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (gone(p, m).s < s) a = m; else b = m; } return p.from + a; }
  at(t: number): Pose {
    const p = this.parts.findLast(q => q.from <= t) ?? this.parts[0]!, { leg } = p, u = Math.max(0, Math.min(p.seconds, t - p.from));
    if ('course' in leg) {
      const { s, v } = gone(p, u), at = spot(leg.course, s), way = heading(leg.course, s, this.hull.kind, leg.astern), later = heading(leg.course, Math.min(p.long, s + v * 2.5), this.hull.kind, leg.astern);
      return { at, way, v, seen: Math.min(leg.flying === 'in' ? Math.min(1, s / OUT) : 1, p.loss === 0 ? Math.min(1, (p.long - s) / OUT) : 1), away: false, soon: Math.atan2(later.y, later.x) };
    }
    if ('waits' in leg) { const k = this.parts.indexOf(p), last = this.at(this.parts[k]!.from - 0.001); return { ...last, v: 0, away: !!leg.away }; }
    const last = this.parts[this.parts.indexOf(p) - 1]!, near = this.parts.slice(0, this.parts.indexOf(last) + 1).findLast(q => 'course' in q.leg)!, a = leg.from + (leg.to - leg.from) * soft(u / p.seconds), l = leg.from + (leg.to - leg.from) * soft(Math.min(1, (u + 2) / p.seconds));
    return { at: spot((near.leg as Leg & { course: Course }).course, near.long), way: { x: Math.cos(a), y: Math.sin(a) }, v: 0, seen: 1, away: false, soon: l };
  }
}
const soft = (t: number) => t * t * (3 - 2 * t);
const stepOf = (c: Course): number => c.line.length > 1 ? Math.hypot(c.line[1]!.x - c.line[0]!.x, c.line[1]!.y - c.line[0]!.y) || STEP : STEP;
function gone(p: Part, u: number): { s: number; v: number } {
  const { pace } = p.leg as { pace: number }, up = 2 * p.gain / pace, down = 2 * p.loss / pace, left = p.seconds - u;
  if (u < up) return { s: p.gain * (u / up) ** 2, v: pace * u / up };
  if (left < down) return { s: p.long - p.loss * (left / down) ** 2, v: pace * left / down };
  return { s: p.gain + (u - up) * pace, v: pace };
}
function spot(c: Course, s: number): Point { const f = Math.max(0, Math.min(c.line.length - 1, s / stepOf(c))), i = Math.min(Math.max(0, c.line.length - 2), Math.floor(f)), a = c.line[i]!, b = c.line[i + 1] ?? a, t = f - i; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
// Its bow and its stern both lie on its line, more or less: so it swings slowly into a bend.
function heading(c: Course, s: number, kind: ShipKind, astern?: boolean): Point {
  const by = Math.max(1.2, longOf(kind) * 0.3), long = (c.line.length - 1) * stepOf(c), a = spot(c, Math.max(0, s - by)), b = spot(c, Math.min(long, s + by)), d = Math.hypot(b.x - a.x, b.y - a.y) || 1, k = astern ? -1 : 1;
  return { x: (b.x - a.x) / d * k, y: (b.y - a.y) / d * k };
}

// ---------- who sails when ----------

export type SeaDay = { hour: number; storm: boolean };
export const LEAD = 100; // seconds a trip is known before it begins: time for a bridge to open, and for ferries to keep clear
const APART = 1.8; //       tiles between two hulls, at least
// How often it sails now, 0 to 1.
function keen(kind: ShipKind, { hour, storm }: SeaDay): number {
  if (kind === 'sail' || kind === 'yacht') return storm || hour < 8 || hour > 19.5 ? 0 : 1;
  if (kind === 'fishing') return storm || hour > 21 || hour < 3.5 ? 0 : 1;
  return (hour < 5.5 || hour > 22.5 ? 0.35 : 1) * (storm ? 0.6 : 1);
}

export class Sea {
  clock: number;
  private ships: { hull: Hull; now?: Voyage | undefined; due: number }[] = [];
  private readonly luck: () => number;
  private next = 0;
  constructor(clock: number, luck: () => number = Math.random) { this.clock = clock; this.luck = luck; }

  // The ships there are now. One that was there already sails on.
  set(fleet: Fleet, day: SeaDay): void {
    const had = new Map(this.ships.map(s => [s.hull.id + JSON.stringify(s.hull.trips), s])), before = this.ships.length > 0;
    this.ships = fleet.map(hull => had.get(hull.id + JSON.stringify(hull.trips)) ?? { hull, due: this.clock + (hull.home ? 5 + this.luck() * hull.rest : this.luck() * 90) });
    if (before) return;
    // As the page opens, those that pass by are on their way: but none that a bridge would have no time for.
    for (const s of this.ships) {
      const trip = s.hull.trips[Math.floor(this.luck() * s.hull.trips.length)]; if (s.hull.home || !trip || this.luck() > keen(s.hull.kind, day)) continue;
      const long = new Voyage(s.hull, trip, 0), first = long.passes[0]?.from, gone = first !== undefined && first > 70 ? (first - 70) * (0.55 + 0.45 * this.luck()) : long.end * 0.6 * this.luck(), now = new Voyage(s.hull, trip, this.clock - gone);
      if (now.passes.every(p => p.from > this.clock + 60 || p.to < this.clock - 20) && this.clear(now)) { s.now = now; s.due = now.end; }
    }
  }

  update(dt: number, day: SeaDay): void {
    this.clock += dt;
    if (this.clock < this.next) return; this.next = this.clock + 1;
    for (const s of this.ships) {
      if (s.now && this.clock >= s.now.end) { s.now = undefined; s.due = this.clock + s.hull.rest * (0.6 + 0.8 * this.luck()) / Math.max(0.35, keen(s.hull.kind, day)); }
      if (s.now || this.clock < s.due || !s.hull.trips.length) continue;
      if (!keen(s.hull.kind, day)) { s.due = this.clock + 60; continue; }
      if (!this.plan(s, LEAD)) s.due = this.clock + 15;
      return; // one at a time
    }
  }
  private plan(s: Sea['ships'][number], lead: number): boolean {
    const trip = s.hull.trips[Math.floor(this.luck() * s.hull.trips.length)]!;
    for (let wait = 0; wait <= 60; wait += 12) { const v = new Voyage(s.hull, trip, this.clock + lead + wait); if (this.clear(v)) { s.now = v; return true; } }
    return false;
  }
  // Something was sent for from outside: the next free boat for it goes out to the ships at anchor at once.
  fetch(): void {
    const free = this.ships.filter(s => ['tug', 'barge', 'fishing'].includes(s.hull.kind) && s.hull.home && s.hull.trips.length && (!s.now || s.now.start > this.clock + 3)).sort((a, b) => ['tug', 'barge', 'fishing'].indexOf(a.hull.kind) - ['tug', 'barge', 'fishing'].indexOf(b.hull.kind));
    for (const s of free) { const was = s.now; s.now = undefined; const trip = s.hull.trips.find(t => t.every(l => !('course' in l) || !l.course.through.length)), v = trip && new Voyage(s.hull, trip, this.clock + 2); if (v && this.clear(v)) { s.now = v; return; } s.now = was; }
  }

  private clear(v: Voyage): boolean { return this.ships.every(({ now, hull }) => !now || hull === v.hull || apart(v, now)); }
  // When is a ship between the leaves of this bridge? The next that isn't through by then.
  pass(key: string, after: number): Pass | undefined {
    let best: Pass | undefined;
    for (const { now } of this.ships) for (const p of now?.passes ?? []) if (p.key === key && p.to > after && (!best || p.from < best.from)) best = p;
    return best;
  }
  all(): { hull: Hull; pose: Pose }[] {
    return this.ships.flatMap(({ hull, now }) => {
      if (now && this.clock >= now.start && this.clock < now.end) return [{ hull, pose: now.at(this.clock) }];
      return hull.home ? [{ hull, pose: { at: hull.home.at, way: hull.home.way, v: 0, seen: 1, away: false, soon: Math.atan2(hull.home.way.y, hull.home.way.x) } }] : [];
    });
  }
  // Would somebody who is at these places at these moments keep clear of every ship? round: tiles from its middle to its ends.
  keeps(places: { t: number; at: Point }[], round: number): boolean {
    return this.ships.every(({ now }) => !now || places.every(({ t, at }) => { if (t < now.start || t > now.end) return true; const p = now.at(t); return p.away || off(at, at, ...ends(p, now.hull.kind)) > round + wideOf(now.hull.kind) / 2 + APART; }));
  }
  voyages(): Voyage[] { return this.ships.flatMap(s => s.now ?? []); }
}

const ends = (p: Pose, kind: ShipKind): [Point, Point] => { const by = Math.max(0, longOf(kind) - wideOf(kind)) / 2; return [{ x: p.at.x - p.way.x * by, y: p.at.y - p.way.y * by }, { x: p.at.x + p.way.x * by, y: p.at.y + p.way.y * by }]; };
// Do they stay clear of each other all the time?
export function apart(a: Voyage, b: Voyage): boolean {
  const round = (longOf(a.hull.kind) + longOf(b.hull.kind)) / 2 + APART, need = (wideOf(a.hull.kind) + wideOf(b.hull.kind)) / 2 + APART, fast = PACE[a.hull.kind] + PACE[b.hull.kind], end = Math.min(a.end, b.end);
  for (let t = Math.max(a.start, b.start); t < end;) {
    const p = a.at(t), q = b.at(t), d = Math.hypot(p.at.x - q.at.x, p.at.y - q.at.y);
    if (d > round || p.away || q.away) { t += Math.max(1, p.away || q.away ? 1 : (d - round) / fast); continue; }
    if (off(...ends(p, a.hull.kind), ...ends(q, b.hull.kind)) < need) return false;
    t += 1;
  }
  return true;
}
// Between two straight lines, at the nearest.
function off(a: Point, b: Point, c: Point, d: Point): number {
  const side = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return 0;
  const to = (p: Point, q: Point, r: Point) => { const dx = r.x - q.x, dy = r.y - q.y, t = Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.y - q.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(q.x + dx * t - p.x, q.y + dy * t - p.y); };
  return Math.min(to(a, c, d), to(b, c, d), to(c, a, b), to(d, a, b));
}
