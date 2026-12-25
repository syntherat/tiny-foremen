// The agents' own cars (docs/traffic.md). An agent is in a hurry: its real work doesn't wait. So its car
// goes as an ambulance does: in its lane, but far faster than the rest. Whoever is in front of it pulls over,
// and it goes round them over the middle of the road, then back into its lane; whoever comes the other way
// there pulls over too. No other car drives into a junction it is about to cross. It still never drives through
// anybody: it brakes for whatever stands in its way. Kept out of its way for too long, the agent gets out and runs.
//
//   coming -> waiting at the kerb -> going -> there (it gets out) -> empty, and gone
//
// A police car, fire engine or ambulance with its lights on drives the same way (rush), only less fast, and it waits
// however long it takes (emergencies.ts).
import type { Point } from '../town.ts';
import { VEHICLES, type Paint, type VehicleKind } from '../vehicles.ts';
import type { Barriers, Live } from './barriers.ts';
import type { Junction } from './junctions.ts';
import type { Lifts } from './lifts.ts';
import type { Lanes, Path } from './lanes.ts';
import { touching } from './parking.ts';
import type { Pose } from './traffic.ts';
import type { Trips } from './trips.ts';

const QUEUE = 10; //        tiles before a closed level crossing where it isn't stuck, only waiting
export const FAR = 36; //                      tiles: nearer than this it walks
const MIDDLE = 0.5, KERB = -0.2, EASE = 4; //  how far left of its lane it goes at most, at the kerb, and tiles from one to the other
const SLOWEST = 7, TIME = [1.2, 4.6] as const; // tiles a second; seconds for the shortest trip and the longest, at full speed
const WIDE = 0.65, ROOM = 0.03; //             its width, and what it keeps free on each side together
const CLEAR = 4, WARN = 1.7; //              seconds ahead that junctions are kept free, and that others pull over
const STUCK = 3, WAIT = 2; //                seconds it stands before the agent runs, on the way and for a free kerb
const EMPTY = 1, FADE = 0.3; //                seconds the empty car stands, and takes to come or go
const BEFORE = 2.4, AFTER = 2, SWING = 2.6; // tiles before and after the middle of a car it goes round that it is all the way out, and tiles to get there
const STEP = 0.4;
const LIGHTS = { top: 7.5, pull: 5 }; //      with its lights on: tiles a second, and how fast it gets there
const BACK = 2.2; //                           tiles it stops before a junction with somebody in it, so they can get out past it

const KINDS = ['sedan', 'hatchback', 'suv', 'suv-large', 'sports'];
const PAINTS: Record<Paint, number> = { white: 0xf2f2ee, silver: 0xb9c0c6, graphite: 0x555c66, black: 0x23262b, blue: 0x3c78c8, red: 0xcf3a32, green: 0x3f8a55, sand: 0xd2b98a, yellow: 0xf0b92c, orange: 0xe9792b };
// A car in about the agent's own colour, the same one every time.
export function carFor(key: string, colour: number): { kind: VehicleKind; paint: Paint } {
  const off = (p: Paint) => [16, 8, 0].reduce((n, k) => n + ((PAINTS[p] >> k & 255) - (colour >> k & 255)) ** 2, 0), luck = [...key].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
  const all = VEHICLES.filter(k => KINDS.includes(k.id)).flatMap(kind => kind.paints.map(paint => ({ kind, paint, off: off(paint) }))), least = Math.min(...all.map(a => a.off)), near = all.filter(a => a.off === least);
  return near[luck % near.length]!;
}

type Dot = { x: number; y: number; z: number; at: number; left: Point; mid: number; path: Path; from: number }; // from: where its path begins; mid: tiles from the lane to the middle here
type Other = { at: Point; way: Point; long: number; wide: number; path?: Path; s?: number }; // path, s: where it is in its lane
type Works = { on(p: Path): boolean; over(p: Path, s: number): number; may(d: Drive, p: Path): boolean }; // where one lane is closed (roadWorks.ts)
type Roads = { lanes: Lanes; trips: Trips; places: Map<number, object>; works?: Works | undefined };

const EDGE = 0.17, WIDER = 0.14; // tiles
export class Drive {
  readonly kind: VehicleKind; readonly paint: Paint; readonly long: number;
  stage: 'coming' | 'waiting' | 'going' | 'there' | 'empty' | 'gone' = 'coming';
  cell: number; //           where it is going
  brake = true;
  v = 0; s = 0; still = 0;
  private was = 0; private side = KERB; private lean = 0; // where it was a step ago; tiles left of its lane; how much it moves over, for each tile
  private shy = 0; //        seconds it still keeps to its lane, for somebody who came at it head on
  private rounds: number[] = []; // where on its line the cars are that it goes round
  private keep = 1; //       1 it may go round them, 0 it stays in its lane, for another agent's car
  private since = 0; //      seconds in this stage
  private dots: Dot[] = []; private parts: { path: Path; from: number }[] = [];
  private began = 0; private end = 0; private top = SLOWEST;
  private roads: Roads;
  rush?: { path: Path; at: number }; //   its lights are on: the lane it goes to, and how far along it stops, 0 to 1
  private wide = WIDE;

  private constructor(roads: Roads, car: { kind: VehicleKind; paint: Paint }, long: number, cell: number) { this.roads = roads; this.kind = car.kind; this.paint = car.paint; this.long = long; this.cell = cell; }

  // From one street cell to another, or undefined where no car can go.
  static make(roads: Roads, car: { kind: VehicleKind; paint: Paint }, long: number, from: number, to: number): Drive | undefined {
    const d = new Drive(roads, car, long, to), far = d.way(to); let best: Path | undefined;
    for (const p of roads.lanes.paths.values()) if (p.cell === from && stops(p) && (far.get(p) ?? Infinity) < (best ? far.get(best)! : Infinity)) best = p;
    if (!best || !d.lay([best], far)) return undefined;
    d.s = d.was = d.began = rest(best);
    d.hurry();
    return d;
  }

  // A car that is on the street already, from where it is now.
  static rush(roads: Roads, car: { kind: VehicleKind; paint: Paint; long: number; path: Path; s: number; v: number; before?: Path }, wide: number, to: { path: Path; at: number }): Drive | undefined {
    const d = new Drive(roads, car, car.long, to.path.cell), { before } = car;
    d.rush = to; d.wide = wide; d.stage = 'going';
    if (!d.lay([...(before ? [before] : []), car.path], d.way(to.path.cell))) return undefined;
    d.s = d.was = car.s + (before?.long ?? 0); d.v = car.v;
    d.began = d.s - EASE; d.side = 0; // in its lane, not at the kerb
    d.hurry();
    return d.end > d.s + d.v * d.v / (2 * d.pull) ? d : undefined;
  }
  // Which lane it is on, and how far along.
  get lane(): { path: Path; s: number; before?: Path } { const n = this.part(this.s), before = this.parts[n - 1]?.path; return { path: this.parts[n]!.path, s: this.s - this.parts[n]!.from, ...(before ? { before } : {}) }; }

  private way(to: number): Map<Path, number> {
    const { lanes, trips, places } = this.roads;
    if (this.rush) { const path = lanes.paths.get(this.rush.path.key); return path ? trips.to(path, [path]) : new Map(); }
    let place = places.get(to);
    if (!place) places.set(to, place = {});
    return trips.to(place, [...lanes.paths.values()].filter(p => p.cell === to && stops(p)));
  }
  // The line it follows: these paths, and on from the last to where it is going.
  private lay(paths: Path[], far: Map<Path, number>): boolean {
    let last = paths.at(-1)!;
    if (!far.has(last)) return false;
    while (far.get(last)! > 0) {
      const on = (this.roads.lanes.gates.get(last.to) ?? []).filter(p => far.has(p)), next = on.length ? on.reduce((a, b) => far.get(b)! < far.get(a)! ? b : a) : undefined;
      if (!next || paths.length > 4000) return false;
      paths.push(last = next);
    }
    this.string(paths);
    this.end = this.parts.at(-1)!.from + (this.rush ? this.rush.at * last.long : rest(last));
    return true;
  }
  private string(paths: Path[]): void {
    let from = 0;
    this.parts = []; this.dots = [];
    paths.forEach((path, n) => {
      const a = this.apart(paths[n - 1], path), b = this.apart(path, paths[n + 1]);
      this.parts.push({ path, from });
      path.line.forEach((p, i) => {
        if (n && !i) return; // where the one before it ended
        const q = path.line[Math.max(0, i - 1)]!, r = path.line[Math.min(path.line.length - 1, i + 1)]!, d = Math.hypot(r.x - q.x, r.y - q.y) || 1, part = path.at[i]! / path.long, k = a < b ? Math.min(1, part * 2.2) : Math.max(0, 1 - (1 - part) * 2.2);
        this.dots.push({ x: p.x, y: p.y, z: p.z, at: from + path.at[i]!, left: { x: (r.y - q.y) / d, y: -(r.x - q.x) / d }, mid: a + (b - a) * k * k * (3 - 2 * k), path, from });
      });
      from += path.long;
    });
  }
  // How far the middle of the road is to the left where one path meets the next: half way to the lane that comes the other way.
  private apart(a: Path | undefined, b: Path | undefined): number {
    if ([a, b].some(p => p && (p.kind === 'round' || p.kind === 'back'))) return 0;
    const gate = a?.to ?? b?.from ?? '', [m, n] = gate.split('>'), gates = this.roads.lanes.gates, here = gates.get(gate)?.[0]?.line[0], there = gates.get(`${n}>${m}`)?.[0]?.line[0];
    return here && there ? Math.min(MIDDLE, Math.hypot(here.x - there.x, here.y - there.y) / 2) : 0;
  }
  private hurry(): void { if (this.rush) { this.top = LIGHTS.top; return; } const far = this.end - this.s; this.top = Math.max(SLOWEST, far / Math.min(TIME[1], TIME[0] + far / 55)); }
  private get pull(): number { return this.rush ? LIGHTS.pull : Math.max(14, this.top * 1.7); }
  private part(s: number): number { let lo = 0, hi = this.parts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.parts[m]!.from <= s) lo = m; else hi = m - 1; } return lo; }

  // ---------- what the agent does ----------

  board(): void { if (this.stage === 'waiting') this.turn('going'); }
  out(): void { if (this.stage !== 'empty' && this.stage !== 'gone') this.turn(this.stage === 'coming' ? 'gone' : 'empty'); }
  // Somewhere else, without stopping. False: not from here; then it stops as soon as it can.
  divert(cell: number): boolean {
    const n = this.part(this.s), from = this.parts[Math.max(0, n - 1)]!.from, paths = this.parts.slice(Math.max(0, n - 1), n + 1).map(p => p.path), old = { parts: this.parts, dots: this.dots, end: this.end };
    if (this.here && this.stage !== 'there' && this.stage !== 'empty' && this.lay(paths, this.way(cell)) && this.end > this.s - from + this.v * this.v / (2 * this.pull) + 0.3) {
      this.s -= from; this.was -= from; this.began -= from;
      this.cell = cell;
      this.hurry();
      return true;
    }
    Object.assign(this, old);
    this.end = Math.min(this.end, this.s + this.v * this.v / (2 * this.pull) + 0.3);
    return false;
  }
  // The streets as they are now. False: its own are gone.
  onto(roads: Roads): boolean {
    this.roads = roads;
    const n = this.part(this.s), from = this.parts[Math.max(0, n - 1)]!.from, paths = this.parts.slice(Math.max(0, n - 1), n + 1).map(p => roads.lanes.paths.get(p.path.key));
    if (paths.some(p => !p) || !this.lay(paths as Path[], this.way(this.cell)) || this.end < this.s - from) return false;
    this.s -= from; this.was -= from; this.began -= from;
    return true;
  }
  private barred = false; // it stands at a level crossing
  get lost(): boolean { return this.stage === 'coming' ? this.since > WAIT : this.stage === 'going' && this.still > STUCK; }
  private turn(stage: Drive['stage']): void { this.stage = stage; this.since = 0; this.still = 0; }

  // ---------- what the others see ----------

  // Is it on such a path, or will it be within so many tiles?
  nears(is: (p: Path) => boolean, by: number): boolean {
    for (let n = this.part(Math.max(0, this.s - this.long / 2)); n < this.parts.length; n++) { const p = this.parts[n]!; if (p.from > this.s + this.long / 2 + by || p.from > this.end) return false; if (is(p.path)) return true; }
    return false;
  }
  get here(): boolean { return this.stage !== 'coming' && this.stage !== 'gone'; }
  get body(): Other { return { ...this.pose(), long: this.long, wide: this.wide }; }
  // Is it about to come by here?
  comesBy(path: Path): boolean {
    if (!this.here || (this.stage !== 'going' && this.stage !== 'waiting' && this.side < 0.1)) return false;
    for (let n = this.part(Math.max(0, this.s - 3)); n < this.parts.length; n++) { const p = this.parts[n]!; if (p.from > this.s + Math.max(this.v, SLOWEST) * WARN + 5) return false; if (p.path.cell === path.cell || (path.kind === 'over' && p.path.kind === 'over' && p.path.from === back(path.to))) {
      if (p.path === path || p.path.from === path.from || p.path.to === path.to) return !this.narrow(n) || (!!this.rush && this.side > 0.1); // in front of it, in its lane, or right beside it
      if (this.side > 0.1 || this.rounds.some(at => at > p.from - 14 && at < p.from + p.path.long + 14)) return true; // the other way, where it goes round somebody
    } }
    return false;
  }
  // No room to go round anybody: a roundabout or the end of the street comes right after. With its lights on it can't
  // get out and run, so it also stays behind them before a bend or a turn, where it could get wedged in beside them.
  private narrow(n: number): boolean { return this.parts.slice(n, n + 3).some(({ path, path: { kind, turn } }) => this.roads.works?.on(path) || kind === 'round' || kind === 'back' || (!!this.rush && (kind === 'bend' || (kind === 'junction' && !!turn)))); }
  // In front of it, where it can't go round them: they go first.
  behind(path: Path): boolean { const n = this.part(this.s); return this.parts.slice(n, n + 6).some((p, i) => p.path === path && this.narrow(n + i)); }
  wants(j: Junction): boolean {
    if (!this.here || (this.rush && this.still > 2 && this.still % 6 > 2)) return false; // held up: by turns the others go, who may be what is in its way
    const ahead = this.stage === 'waiting' || (this.stage === 'going' && this.still < 1.2) ? Math.max(this.v, this.top * 0.6) * CLEAR : this.long / 2 + (this.stage === 'going' ? BACK + 1 : 0.3);
    for (let n = this.part(Math.max(0, this.s - this.long)); n < this.parts.length; n++) { const p = this.parts[n]!; if (p.from > this.s + ahead) return false; if (p.path.kind !== 'over' && this.roads.lanes.junctions.get(p.path.cell) === j) return true; }
    return false;
  }

  // Can it not stop before this level crossing any more?
  bound(c: Live, bars: Barriers): boolean {
    if (this.stage !== 'going' || this.v < 0.5) return false;
    const to = this.s + this.long / 2 + this.v * this.v / (2 * this.pull) + BACK + 0.2;
    for (let n = this.part(this.s); n < this.parts.length; n++) { const { path, from } = this.parts[n]!; if (from > to + 5) return false; if (path.kind !== 'over' && bars.on(path.cell) === c && from < to + bars.back(path.from)) return true; }
    return false;
  }
  // The street cells it will be on within so many seconds.
  soon(seconds: number): number[] {
    if (this.stage !== 'going' && this.stage !== 'waiting') return [];
    const to = this.s + this.long / 2 + Math.max(this.v, this.top * 0.6) * seconds, out: number[] = [];
    for (let n = this.part(Math.max(0, this.s - this.long / 2)); n < this.parts.length && this.parts[n]!.from < to; n++) if (this.parts[n]!.path.kind !== 'over') out.push(this.parts[n]!.path.cell);
    return out;
  }

  // ---------- driving ----------

  private dot(s: number, side: number): Dot & Point {
    const { dots } = this;
    let lo = 0, hi = dots.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (dots[m]!.at <= s) lo = m; else hi = m; }
    const a = dots[lo]!, b = dots[hi]!, t = Math.max(-1, Math.min(1, (s - a.at) / (b.at - a.at || 1))), mix = (p: number, q: number) => p + (q - p) * t, left = { x: mix(a.left.x, b.left.x), y: mix(a.left.y, b.left.y) }, { works } = this.roads;
    if (works) side += s > b.from ? works.over(b.path, s - b.from) : works.over(a.path, s - a.from);
    return { x: mix(a.x, b.x) + left.x * side, y: mix(a.y, b.y) + left.y * side, z: mix(a.z, b.z), at: s, left, mid: works?.on(a.path) ? 0 : mix(a.mid, b.mid), path: a.path, from: a.from };
  }
  // How much it is out to go round somebody here, 0 to 1.
  private round(s: number): number {
    let most = 0;
    for (const at of this.rounds) { const k = Math.max(0, Math.min(1, 1 - (at - BEFORE - s) / SWING, 1 - (s - at - AFTER) / SWING)); most = Math.max(most, k * k * (3 - 2 * k)); }
    return most;
  }
  // How far left of its lane it wants to be: at the kerb where it starts and stops, out towards the middle to go round somebody.
  private edge = 0; // with its lights on and held up: closer to the kerb, to get by somebody who comes the other way; or, less than 0, further out round somebody who stands
  private stuck = 0; // seconds it still swings out further for that
  private aim(s: number, mid: number): number { const k = Math.max(0, Math.min(1, (s - this.began) / EASE, (this.end - s) / EASE)); return KERB + (mid * this.keep * this.round(s) - this.edge - KERB) * k * k * (3 - 2 * k); }
  private poseAt(s: number, side: number, lean = 0): Pose {
    const half = this.long * 0.3, f = this.dot(s + half, side + lean * half), b = this.dot(s - half, side - lean * half), d = Math.hypot(f.x - b.x, f.y - b.y) || 1;
    return { at: { x: (f.x + b.x) / 2, y: (f.y + b.y) / 2 }, way: { x: (f.x - b.x) / d, y: (f.y - b.y) / d }, z: (f.z + b.z) / 2, climb: (f.z - b.z) / d };
  }
  // `late`: how far it is into the next step, 0 to 1, so it glides between two.
  pose(late = 1): Pose { return this.poseAt(this.was + (this.s - this.was) * late, this.side, this.lean); }
  glide = 1; //              how far into the next step the page is now
  get now(): Pose { return this.pose(this.glide); }
  get seen(): number { return this.stage === 'coming' || this.stage === 'gone' ? 0 : this.stage === 'waiting' ? Math.min(1, this.since / FADE) : this.stage === 'empty' ? Math.max(0, Math.min(1, (EMPTY - this.since) / FADE)) : 1; }

  // Its paths through a junction, from this one on.
  private inside(n: number, j: Junction): Path[] { const out: Path[] = []; for (let i = n; i < this.parts.length && this.roads.lanes.junctions.get(this.parts[i]!.path.cell) === j; i++) out.push(this.parts[i]!.path); return out; }
  // Do the two drive towards each other on the same street?
  private against(o: Drive): boolean {
    const soon = (d: Drive, back: number) => d.parts.slice(d.part(Math.max(0, d.s - back)), d.part(d.s + Math.max(d.v, SLOWEST) * 0.9 + 6) + 1).map(p => p.path.to), theirs = new Set(soon(o, 2));
    return soon(this, 2).some(g => theirs.has(back(g)));
  }

  tick(dt: number, others: Other[], rest: Drive[], busy: (j: Junction, paths: Path[]) => boolean, bars?: Barriers, lifts?: Lifts): void {
    this.since += dt;
    this.was = this.s;
    if (this.stage === 'empty' && this.since > EMPTY) { this.turn('gone'); return; }
    if (this.stage === 'coming') {
      const me = this.pose(), wide = { long: this.long + 2.4, wide: WIDE + 0.1 };
      if (![...others, ...rest.filter(d => d !== this && d.here).map(d => d.body)].some(o => near(o, me.at, 5) && touching(me, wide, o, o))) this.turn('waiting');
      return;
    }
    if (this.stage !== 'going') { this.v = 0; this.brake = true; return; }
    const { pull } = this, reach = this.v * this.v / (2 * pull) + this.v * dt * 2 + 1.6, me = this.pose();
    // Another agent's car that comes the other way: both keep to their lanes.
    const meets = rest.some(d => d !== this && d.stage === 'going' && near(d.pose(), me.at, (this.v + d.v) * 0.9 + 6) && this.against(d));
    this.shy -= dt;
    this.stuck -= dt;
    if (this.rush) { const to = this.shy > 0 && (this.edge > 0 || this.still > 1) ? EDGE : this.stuck > 0 ? -WIDER : 0; this.edge += Math.max(-dt * 0.2, Math.min(dt * 0.2, to - this.edge)); }
    this.rounds = [];
    for (let n = this.part(Math.max(0, this.s - 4)); n < this.parts.length; n++) {
      const { path, from } = this.parts[n]!;
      if (from > this.s + Math.max(this.v, SLOWEST) * WARN + 8) break;
      if (!this.narrow(n)) for (const o of others) if (o.path === path) this.rounds.push(from + o.s!);
    }
    this.keep = Math.max(0, Math.min(1, this.keep + (meets || this.shy > 0 ? -1 : 1) * dt * 4));
    const close = [...others, ...rest.filter(d => d !== this && d.here).map(d => d.body)].filter(o => near(o, me.at, reach + 3)), size = { long: this.long, wide: this.wide + ROOM };
    let top = Math.min(this.top, Math.sqrt(2 * pull * Math.max(0, this.end - this.s)) + 0.05);
    for (let n = this.part(this.s) + 1; n < this.parts.length; n++) {
      const { path, from } = this.parts[n]!, j = this.roads.lanes.junctions.get(path.cell), d = from - this.s - this.long / 2 - BACK;
      if (d > reach) break;
      if (d > -BACK && j && path.kind !== 'over' && this.roads.lanes.junctions.get(this.parts[n - 1]!.path.cell) !== j && busy(j, this.inside(n, j))) { top = Math.min(top, Math.sqrt(2 * pull * Math.max(0, d))); break; }
    }
    // One lane is closed ahead, and somebody comes the other way.
    const { works } = this.roads;
    if (works) for (let n = this.part(this.s) + 1; n < this.parts.length; n++) {
      const { path, from } = this.parts[n]!, d = from - this.s - this.long / 2 - 0.3;
      if (d > reach) break;
      if (!works.on(path) || works.on(this.parts[n - 1]!.path)) continue;
      if (d > -0.3 && !works.may(this, path)) top = Math.min(top, Math.sqrt(2 * pull * Math.max(0, d)), Math.max(0, d) / dt);
      break;
    }
    // A level crossing that closes: it stops there if it still can.
    this.barred = false;
    if (bars) for (let n = this.part(this.s) + 1; n < this.parts.length; n++) {
      const { path, from } = this.parts[n]!, d = from - this.s - this.long / 2 - BACK - bars.back(path.from);
      if (d > Math.max(reach, QUEUE)) break;
      if (path.kind === 'over' || !bars.bars(path.cell) || bars.on(this.parts[n - 1]!.path.cell) === bars.on(path.cell) || (this.v < 1 ? from < this.s + this.long / 2 : d < this.v * this.v / (2 * pull) - this.v * dt - 0.3)) continue;
      top = Math.min(top, Math.sqrt(2 * pull * Math.max(0, d)), Math.max(0, d) / dt); this.barred = d < QUEUE;
      break;
    }
    // A bridge that opens for a ship.
    if (lifts?.all.length) for (let n = this.part(this.s); n < this.parts.length; n++) {
      const { path, from } = this.parts[n]!;
      if (from > this.s + Math.max(reach, QUEUE)) break;
      const l = path.span && lifts.of(path.span.bridge); if (!l) continue;
      const k = path.long / l.bridge.long, over = (l.to - l.from) * k, d = from + (path.span!.back ? path.long - l.to * k : l.from * k) - this.s - this.long / 2;
      if (d > Math.max(reach, QUEUE) || (this.v < 1 ? d < -0.3 : d < this.v * this.v / (2 * pull) - this.v * dt - 0.3) || lifts.lets(l, (Math.max(0, d) + over + this.long) / Math.max(4, Math.min(this.v + 3, this.top)))) continue;
      top = Math.min(top, Math.sqrt(2 * pull * Math.max(0, d)), Math.max(0, d) / dt); this.barred = d < QUEUE;
      break;
    }
    for (let d = STEP; d < reach && this.s + d < this.end + STEP; d += STEP) {
      const at = Math.min(this.s + d, this.end), p = this.dot(at, 0), side = this.side + Math.max(-0.28 * d, Math.min(0.28 * d, this.aim(at, p.mid) - this.side));
      if (p.path.tight < 9 || p.path.kind === 'round' || p.path.kind === 'back') top = Math.min(top, Math.sqrt(Math.max(p.path.kind === 'round' ? 4 : p.path.kind === 'back' ? 3 : 5.5, this.top * 0.4) ** 2 + 2 * pull * d));
      if (!close.length) continue;
      const mine = this.poseAt(at, side);
      const met = close.find(o => near(o, mine.at, 2.6) && touching(mine, size, o, o));
      if (met) { if (this.still > 0.3 && met.way.x * mine.way.x + met.way.y * mine.way.y < -0.3) this.shy = 1.5; else if (this.still > 1 && this.rounds.length) this.stuck = 2; top = Math.min(top, Math.sqrt(2 * pull * Math.max(0, d - STEP - 0.25))); break; }
    }
    const v = Math.max(0, Math.min(top, this.v + pull * dt));
    this.brake = v < this.v - 0.01 || v < 0.05;
    this.s = Math.min(this.end, this.s + v * dt); this.v = v;
    const step = this.s - this.was, to = this.aim(this.s, this.dot(this.s, 0).mid), free = (side: number, lean = 0) => { const now = this.poseAt(this.s, side, lean); return !close.some(o => touching(now, size, o, o)); };
    let over = Math.max(-0.28 * step, Math.min(0.28 * step, to - this.side));
    if (over && !free(this.side + over, over / step) && free(this.side)) over = 0; // somebody is right beside it
    if (this.still > 0.2) { // stands behind somebody who has pulled over: out to the middle, if there is room
      const side = this.side + Math.max(-dt, Math.min(dt, (this.rounds.some(at => at > this.s - AFTER && at < this.s + 5) ? this.dot(this.s, 0).mid * this.keep : 0) - this.edge - this.side)) * 0.8;
      if (free(side)) this.side = side;
    }
    this.side += over; this.lean = step > 0.001 ? over / step : 0;
    this.still = v < 0.1 && !this.barred ? this.still + dt : 0;
    if (this.end - this.s < 0.06 || (!this.rush && this.end - this.s < 5 && this.still > 0.3)) { this.v = 0; this.turn('there'); }
  }
}

const back = (gate: string) => gate.split('>').reverse().join('>'); // the same place, the other way
const stops = (p: Path) => p.kind === 'street' || p.kind === 'bend' || p.kind === 'back' || p.kind === 'junction';
const rest = (p: Path) => p.long * (p.kind === 'back' ? 0.2 : 0.5);
const near = (o: { at: Point }, p: Point, by: number) => Math.abs(o.at.x - p.x) < by && Math.abs(o.at.y - p.y) < by;

export class Drivers {
  readonly all: Drive[] = [];
  private roads: Roads;
  private readonly length: (kind: string, paint: Paint) => number;
  set works(works: Works | undefined) { this.roads.works = works; }
  get works(): Works | undefined { return this.roads.works; }
  constructor(lanes: Lanes, trips: Trips, length: (kind: string, paint: Paint) => number) { this.length = length; this.roads = { lanes, trips, places: new Map() }; }

  // A car for this agent, from one street cell to another.
  call(key: string, colour: number, from: number, to: number): Drive | undefined {
    const car = carFor(key, colour), d = Drive.make(this.roads, car, this.length(car.kind.id, car.paint), from, to);
    if (d) this.all.push(d);
    return d;
  }
  // One with its lights on, from where it is on the street.
  rush(car: Parameters<typeof Drive.rush>[1], wide: number, to: { path: Path; at: number }): Drive | undefined {
    const d = Drive.rush(this.roads, car, wide, to);
    if (d) this.all.push(d);
    return d;
  }
  set(lanes: Lanes, trips: Trips): void {
    this.roads = { lanes, trips, places: new Map(), works: this.works };
    for (const d of this.all) if (!d.onto(this.roads)) d.stage = 'gone';
  }
  tick(dt: number, others: () => Other[], busy: (j: Junction, paths: Path[]) => boolean, bars?: Barriers, lifts?: Lifts): void {
    if (!this.all.length) return;
    const list = others();
    for (const d of this.all) d.tick(dt, list, this.all, busy, bars, lifts);
    for (let i = this.all.length; i--;) if (this.all[i]!.stage === 'gone') this.all.splice(i, 1);
  }
  comeBy(path: Path): boolean { return this.all.some(d => d.comesBy(path)); }
  // `path`: where the one stands who would like to go in.
  want(j: Junction, path: Path): boolean { return this.all.some(d => d.wants(j) && !d.behind(path)); }
}
