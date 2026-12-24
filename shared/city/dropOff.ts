// The street's side of an airport (docs/airport.md): cars and taxis come in at one end of its one-way road, stop in a bay at
// the kerb, let people out or take them in, and leave at the other end; others only pass, in the lane further from the
// doors. Whoever comes from the car park walks over the crossings, and the cars wait for them. Nothing of it is saved.
import { noise } from '../noise.ts';
import type { Point } from '../town.ts';
import type { Paint } from '../vehicles.ts';
import { GRANDS, now, type Airport, type AirportLevel } from './airport.ts';
import { FOLK_IDS, type Folk } from './folk.ts';
import { smooth } from './taxiways.ts';

export type Caller = { id: number; kind: string; paint: Paint; s: number; v: number; off: number; bay?: number; stays: number; until?: number; brake: boolean; turn: -1 | 0 | 1 }; // s: along the road; off: to its right; until: it stands till then
export type Walker = { id: number; who: Folk; from: Point; to: Point; walked: number; long: number; zebra?: number };
type Bay = { s: number; side: 1 | -1; by?: number | undefined };

const EVERY = [0, 0, 26, 17, 11, 7, 5]; //    seconds between two cars at the busiest time, by level
const FAST = 1.25, EASY = 0.65, PULL = 0.8, STOP = 1.1; // on the road, and into and out of a bay; cells a second, and each second
const LANE = 0.2, IN = 0.56, SWING = 0.74; // cells: from the road's middle to a lane's, and to a bay's; how long it takes to pull over
const GAP = 0.62, WALK = 0.32; //            cells between the middles of two cars that stand in line; a second on foot
const CARS: [string, Paint[]][] = [['taxi', ['yellow']], ['taxi', ['yellow']], ['taxi', ['yellow']], ['sedan', ['white', 'silver', 'black', 'blue', 'red']], ['hatchback', ['white', 'red', 'graphite']], ['suv', ['white', 'graphite', 'blue']], ['suv-large', ['black', 'silver']], ['van', ['white', 'graphite']]];

// Where the road before a great airport bends along with it, its bays do too: this far to both sides of its middle, by level.
const BEND = [0, 0, 1.9, 2.7, 4.1, 5.2, 6.3], CAR = 0.74;
export const BAY = { long: CAR, wide: 0.32, off: IN };
type Road = ReturnType<typeof smooth>;
const roadOf = (airport: Airport, level: AirportLevel): Road => { const way = airport.roads.find(r => r.oneway && now(r, level)); return way ? smooth(way.points, 0.55) : []; };
const along = (road: Road, s: number, off: number): Point & { head: number } => {
  const f = Math.max(0, Math.min(road.length - 1.001, s * 10)), i = Math.floor(f), a = road[i]!, b = road[i + 1] ?? a, m = f - i, h = a.head + Math.atan2(Math.sin(b.head - a.head), Math.cos(b.head - a.head)) * m;
  return { x: a.x + (b.x - a.x) * m - Math.cos(h) * off, y: a.y + (b.y - a.y) * m + Math.sin(h) * off, head: h };
};
export function bentBays(airport: Airport, level: AirportLevel, road = roadOf(airport, level)): (Point & { head: number; s: number; side: 1 | -1 })[] {
  if (!(GRANDS as string[]).includes(airport.kind) || !road.length) return [];
  const mid = (road.length - 1) / 20, side = along(road, mid, 1).y < along(road, mid, 0).y ? 1 : -1, n = Math.floor(BEND[level]! / CAR), out = []; // the doors are away from the street
  for (let i = -n; i <= n; i++) if (Math.abs(i) > 0) { const s = mid + (i - Math.sign(i) * 0.3) * CAR; out.push({ ...along(road, s, side * IN), s, side } as const); } // the crossing is in the middle
  return out;
}

export class DropOff {
  readonly cars: Caller[] = [];
  readonly walkers: Walker[] = [];
  readonly long: number;
  private readonly road: Road;
  private readonly bays: Bay[] = [];
  private readonly zebras: { s: number; from: Point; to: Point }[] = [];
  private readonly level: AirportLevel;
  private readonly seed: number;
  private count = 0;
  private tick = 0;
  private comes = 0;
  private strolls = 3;

  constructor(airport: Airport, level: AirportLevel, seed: number) {
    this.level = level; this.seed = seed;
    const road = this.road = roadOf(airport, level); this.long = Math.max(0, road.length - 1) * 0.1;
    if (!road.length) return;
    // A bay a car long, wherever there is one beside the road.
    const bays = airport.bays.filter(b => now(b, level)), inside = (p: Point) => bays.some(b => p.x > b.x + 0.02 && p.x < b.x + b.w - 0.02 && p.y > b.y && p.y < b.y + b.h), zebras = airport.zebras.filter(z => now(z, level));
    for (const side of [1, -1] as const) for (let s = 1.6, last = -1; s < this.long - 1.6; s += 0.1) if (s - last >= 0.74 && [-0.3, 0, 0.3].every(d => inside(this.at(s + d, side * IN)))) { if (!zebras.some(z => { const p = this.at(s, side * IN); return Math.abs(p.x - z.x - z.w / 2) < z.w / 2 + 0.34 && Math.abs(p.y - z.y - z.h / 2) < z.h / 2 + 0.34; })) { this.bays.push({ s, side }); last = s; } }
    for (const { s, side } of bentBays(airport, level, road)) this.bays.push({ s, side });
    for (const z of zebras) {
      const c = { x: z.x + z.w / 2, y: z.y + z.h / 2 }, near = road.reduce((b, q, i) => Math.hypot(q.x - c.x, q.y - c.y) < Math.hypot(road[b]!.x - c.x, road[b]!.y - c.y) ? i : b, 0), door = this.bays.length ? this.bays[0]!.side : 1;
      this.zebras.push({ s: near / 10, from: this.at(near / 10, -door * 1.15), to: this.at(near / 10, door * 1.25) });
    }
    // It is a day like any other: some are there already.
    for (let i = 0; i < 40; i++) this.update(0.5, 12);
  }

  private any(): number { return noise(this.seed % 9973, ++this.tick, 911); }
  private get inner(): number { return this.bays[0]?.side ?? 1; }

  // A place so far along the road and so far to its right, and which way it goes there.
  at(s: number, off: number): Point & { head: number } {
    return along(this.road, s, off);
  }
  // Where this car is, and which way it points: a little to the side while it pulls over.
  pose(c: Caller): Point & { head: number } { const p = this.at(c.s, c.off), d = (this.over(c, c.s + 0.05) - this.over(c, c.s - 0.05)) / 0.1; return { ...p, head: p.head - Math.atan(d) }; }
  seen(c: Caller): number { return Math.max(0, Math.min(1, c.s / 0.9, (this.long - c.s) / 0.9)); }
  private over(c: Caller, s: number): number {
    const bay = c.bay === undefined ? undefined : this.bays[c.bay]!; if (!bay) return (c.id % 3 ? -1 : 1) * this.inner * LANE;
    const k = Math.max(0, 1 - Math.abs(s - bay.s) / SWING), e = k * k * (3 - 2 * k); return bay.side * (LANE + (IN - LANE) * e);
  }
  on(w: Walker): Point { const k = w.walked / w.long; return { x: w.from.x + (w.to.x - w.from.x) * k, y: w.from.y + (w.to.y - w.from.y) * k }; }

  update(dt: number, hour: number): void {
    if (!this.long) return;
    const busy = hour < 5 ? 0.25 : hour < 7 ? 0.7 : hour < 21 ? 1 : 0.5;
    if ((this.comes -= dt) < 0 && !this.cars.some(c => c.s < 1.5)) {
      this.comes = (EVERY[this.level] ?? 20) / busy * (0.5 + this.any());
      const free = this.bays.flatMap((b, i) => b.by === undefined ? [i] : []), [kind, paints] = CARS[Math.floor(this.any() * CARS.length)]!, id = ++this.count, bay = this.any() < 0.75 ? free[Math.floor(this.any() * free.length)] : undefined;
      const c: Caller = { id, kind, paint: paints[Math.floor(this.any() * paints.length)]!, s: 0, v: FAST * 0.8, off: 0, stays: 7 + this.any() * 13, brake: false, turn: 0, ...(bay === undefined ? {} : { bay }) }; if (bay !== undefined) this.bays[bay]!.by = id;
      c.off = this.over(c, 0); this.cars.push(c);
    }
    if ((this.strolls -= dt) < 0 && this.zebras.length) { this.strolls = (EVERY[this.level] ?? 20) * 1.6 / busy * (0.5 + this.any()); const n = Math.floor(this.any() * this.zebras.length), z = this.zebras[n]!; this.walk(...(this.any() < 0.5 ? [z.from, z.to] as const : [z.to, z.from] as const), n); }
    for (const c of this.cars) this.drive(c, dt);
    for (let i = this.cars.length - 1; i >= 0; i--) if (this.cars[i]!.s >= this.long - 0.02) this.cars.splice(i, 1);
    for (const w of this.walkers) w.walked += WALK * dt * (this.waits(w) ? 0 : 1);
    for (let i = this.walkers.length - 1; i >= 0; i--) if (this.walkers[i]!.walked >= this.walkers[i]!.long) this.walkers.splice(i, 1);
  }
  private walk(from: Point, to: Point, zebra?: number): void { const beside = (this.any() - 0.5) * 0.16, l = Math.hypot(to.x - from.x, to.y - from.y) || 1, x = (to.y - from.y) / l * beside, y = -(to.x - from.x) / l * beside; this.walkers.push({ id: ++this.count, who: FOLK_IDS[Math.floor(this.any() * FOLK_IDS.length)]!, from: { x: from.x + x, y: from.y + y }, to: { x: to.x + x, y: to.y + y }, walked: 0, long: l, ...(zebra === undefined ? {} : { zebra }) }); }

  // On foot nobody steps in front of a car that can't stop any more.
  private waits(w: Walker): boolean {
    if (w.zebra === undefined) return false; const z = this.zebras[w.zebra]!, first = w.long / 2 - 0.62; if (w.walked < first - 0.03 || w.walked > first + 0.02) return false;
    return this.cars.some(c => c.until === undefined && c.v > 0.05 && z.s - c.s > -0.35 && z.s - c.s < 0.62 + c.v * c.v / (2 * STOP));
  }
  private drive(c: Caller, dt: number): void {
    const bay = c.bay === undefined ? undefined : this.bays[c.bay]!; c.turn = 0;
    if (c.until !== undefined) {
      c.until -= dt; c.v = 0; if (c.until > 0) return;
      // Out again when its lane is free.
      c.turn = bay!.side > 0 ? -1 : 1; if (this.cars.some(o => o !== c && o.until === undefined && Math.sign(o.off) === bay!.side && o.s > c.s - 1.9 && o.s < c.s + 1)) return;
      delete c.until; c.stays = -1; bay!.by = undefined;
    }
    let room = Infinity; const near = (at: number) => { room = Math.min(room, at - c.s); };
    if (bay && c.stays >= 0) { near(bay.s); if (bay.s - c.s < 2.4) c.turn = bay.side > 0 ? 1 : -1; } else if (bay && c.s - bay.s < 0.8) c.turn = bay.side > 0 ? -1 : 1;
    for (const o of this.cars) if (o !== c && o.s > c.s && o.until === undefined && (Math.abs(o.off - c.off) < 0.3 || o.stays < 0 && Math.sign(o.off) === Math.sign(c.off))) near(o.s - GAP);
    this.zebras.forEach((z, n) => { if (z.s - 0.48 >= c.s - 0.02 && this.walkers.some(w => w.zebra === n && Math.abs(w.walked - w.long / 2) < 0.6)) near(z.s - 0.48); });
    const can = Math.sqrt(2 * STOP * Math.max(0, room)), bend = Math.max(...[0, 0.25, 0.5].map(d => this.road[Math.min(this.road.length - 1, Math.round((c.s + d) * 10))]!.bend)), wish = Math.min(FAST, can, bend ? Math.sqrt(0.9 / bend) : FAST, bay ? Math.sqrt(EASY ** 2 + 2 * STOP * Math.max(0, bay.s - SWING - c.s, (c.s - bay.s - SWING) * 99)) : FAST), v = wish > c.v ? Math.min(wish, c.v + PULL * dt) : Math.max(wish, c.v - STOP * 2.5 * dt);
    c.brake = v < c.v - 0.004 || v < 0.03; c.v = v; c.s += Math.min(v * dt, Math.max(0, room)); c.off = this.over(c, c.s);
    if (bay && c.stays >= 0 && bay.s - c.s < 0.02) {
      c.until = c.stays; c.v = 0; const kerb = this.at(c.s, bay.side * (IN + 0.2)), door = this.at(c.s, bay.side * 1.25);
      for (let n = this.any() < 0.4 ? 2 : 1; n > 0; n--) this.any() < 0.6 ? this.walk(kerb, door) : this.walk(door, kerb);
    }
  }
}
