// The snowploughs (docs/weather.md): once enough snow lies on the lanes they come out, drive to where most of it lies
// and clear what they pass; when it is gone they go. Like all traffic: worked out in the page, never saved.
import type { Path } from './lanes.ts';
import { spotAt } from './lanes.ts';
import type { Far } from './trips.ts';
import { lying, type Sky } from './sky.ts';
import type { Point } from '../town.ts';
import type { Car, Traffic } from './traffic.ts';
import type { CityView } from './view.ts';

const OUT = 0.35, IN = 0.12; //   so much on the lanes and they come out; so little, and they go home
const EACH = 110, MOST = 8; //    street cells to a plough, and the most there are
const LITTLE = 2; //              streets full of snow: for less than this none comes out
const LEFT = 0.04; //             what a blade leaves
const SWEEP = 1.1; //             how much it clears a second where it is
const TRIES = 8, WORTH = 60; //   streets it chooses from; tiles it drives further for one full of snow
const APART = 45; //              tiles between two of them, and between where they head: no single file
const FADE = 1.2, STUCK = 60, EVERY = 3; // seconds: to come and go; standing still for good; between two looks

const mid = (p: Path) => spotAt(p, p.long / 2), away = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

type Weather = Pick<Sky, 'snow' | 'fall' | 'warm' | 'storm'>;

export class Ploughs {
  private readonly road: Traffic;
  private snow = 0; //                               how much lies where no plough has been
  private readonly cleared = new Map<number, number>(); // and where one has, by cell
  private streets: Path[] = [];
  private starts: Path[] = []; //                    where one can appear
  private yards: Path[] = []; //                     the streets at the depots
  private readonly part = new Map<Path, number>(); // which streets hang together: an island may have its own
  private cells = 0;
  private next = 0;
  constructor(road: Traffic) { this.road = road; }

  set(view: CityView): void {
    const { lanes } = this.road, doors = new Set(view.sites.filter(s => s.use === 'depot').map(s => s.door));
    this.streets = [...lanes.paths.values()].filter(p => p.kind !== 'in' && p.kind !== 'out' && (p.kind !== 'over' || !!p.span));
    this.starts = this.streets.filter(p => p.kind === 'street' && !lanes.junctions.has(p.cell));
    this.yards = this.starts.filter(p => doors.has(p.cell));
    // Two paths hang together if one leads to the other.
    const root = new Map<Path, Path>(), top = (p: Path): Path => { let q = p; while (root.has(q)) q = root.get(q)!; if (q !== p) root.set(p, q); return q; };
    for (const p of lanes.paths.values()) for (const q of lanes.gates.get(p.to) ?? []) { const a = top(p), b = top(q); if (a !== b) root.set(a, b); }
    const names = new Map<Path, number>();
    this.part.clear();
    for (const p of lanes.paths.values()) { const t = top(p); if (!names.has(t)) names.set(t, names.size); this.part.set(p, names.get(t)!); }
    this.cells = new Set([...lanes.paths.values()].map(p => p.cell)).size;
  }

  // How much lies now, and what falls: on cleared streets it gathers again.
  weather(amount: number, sky: Weather, dt: number): void {
    this.snow = amount;
    for (const [cell, n] of this.cleared) {
      const now = lying(n, sky, dt);
      if (now >= amount) this.cleared.delete(cell); else this.cleared.set(cell, now);
    }
  }

  // On the lanes of this cell, 0 to 1.
  on(cell: number): number { return Math.min(this.snow, this.cleared.get(cell) ?? 1); }
  // Where a plough has been, by cell: how much lies there now.
  get marks(): ReadonlyMap<number, number> { return this.cleared; }
  // Of all streets together.
  get mean(): number { return this.streets.length ? this.streets.reduce((n, p) => n + this.on(p.cell), 0) / this.streets.length : 0; }
  get all(): Car[] { return this.road.cars.filter(c => c.plough); }
  private get want(): number { return Math.min(MOST, Math.max(1, Math.round(this.cells / EACH))); }

  // The way to the street that is most worth it: full of snow and not far. With none left where it can drive, it goes.
  send(car: Car): void {
    const { trips } = this.road, others = this.all.filter(c => c !== car), taken = others.map(c => c.plough!.to), spots = others.flatMap(c => [mid(c.path), ...(c.plough!.at ? [c.plough!.at] : [])]);
    let best: { path: Path; far: Far; worth: number } | undefined;
    const here = this.part.get(car.path), from = this.streets.filter(p => this.part.get(p) === here && this.on(p.cell) > IN && !taken.includes(p.cell));
    if (!from.length && !this.road.tied(car)) car.plough!.home = true;
    for (let n = 0; n < TRIES && from.length; n++) {
      const path = from[Math.floor(this.road.luck() * from.length)]!, far = trips.to(path, [path]), d = far.get(car.path);
      if (d === undefined || d <= car.path.long) continue;
      const close = spots.reduce((n, s) => n + Math.max(0, 1 - away(s, mid(path)) / APART), 0), worth = this.on(path.cell) * WORTH - d - close * WORTH;
      if (!best || worth > best.worth) best = { path, far, worth };
    }
    if (best) { car.to = { far: best.far, near: false }; car.plough!.to = best.path.cell; car.plough!.at = mid(best.path); } else delete car.to;
    car.astray = 0;
  }

  tick(dt: number): void {
    const { road } = this;
    for (const c of this.all) {
      const p = c.plough!;
      if (!c.spot && !(c.away > 0)) this.cleared.set(c.path.cell, Math.max(LEFT, this.on(c.path.cell) - SWEEP * dt));
      if (c.still > STUCK) p.home = true;
      p.seen = Math.max(0, Math.min(1, p.seen + (p.home && !road.tied(c) ? -dt : dt) / FADE));
      if (p.home && p.seen === 0) road.remove(c);
    }
    if (road.clock < this.next || !road.parkers.want) return;
    this.next = road.clock + EVERY;
    const { all } = this;
    if (!this.streets.some(p => this.on(p.cell) > IN)) { for (const c of all) c.plough!.home = true; return; } // not before the last dead end is done
    if (all.length >= this.want || this.snow < OUT) return;
    // Where most lies for each that is there already: out of a depot, or where nobody looks, or else anywhere quiet.
    const load = new Map<number, number>();
    for (const p of this.streets) load.set(this.part.get(p)!, (load.get(this.part.get(p)!) ?? 0) + Math.max(0, this.on(p.cell) - IN));
    const busy = (part: number) => all.filter(c => this.part.get(c.path) === part).length + 1;
    const [part, most] = [...load].sort(([a, n], [b, m]) => m / busy(b) - n / busy(a))[0]!;
    if (most < LITTLE) return;
    const free = (list: Path[]) => list.filter(p => this.part.get(p) === part && road.quiet(p)), unseen = (list: Path[]) => list.filter(p => road.unseen(spotAt(p, p.long / 2)));
    const every = free(this.starts), open = every.filter(p => !road.lanes.blind.has(p.to)), quiet = open.length ? open : every, lone = (list: Path[]) => list.filter(p => all.every(c => away(mid(c.path), mid(p)) > APART));
    const at = [lone(free(this.yards)), lone(unseen(quiet)), unseen(quiet), lone(quiet), quiet].find(l => l.length), path = at?.[Math.floor(road.luck() * at.length)];
    if (path) road.plough(path);
  }
}
