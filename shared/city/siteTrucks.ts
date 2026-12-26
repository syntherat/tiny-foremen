// The lorries of the large building sites (docs/building-works.md): tippers take soil away, mixers bring concrete,
// flatbeds bring steel. They drive with everybody else (traffic.ts) and stop at the kerb by the gate as any lorry does
// (freight.ts). While a site is under way it has a few of its own, more of them where the way is long. Worked out in
// the page and never saved.
import { BOWLS } from './stands.ts';
import { secondsFor, stepAt, within, type Now } from './bigWorks.ts';
import type { Haul, Job } from './freight.ts';
import { spotAt, type Path } from './lanes.ts';
import type { Car, Traffic } from './traffic.ts';

export type Load = { goods: string; by: 'tipper' | 'mixer' | 'flatbed' | 'delivery'; sends?: boolean }; // sends: it goes away from the site
export type SiteWork = { id: string; design: string } & Now; // how far along it is

// What a site needs brought or taken away now.
export function loadsAt(design: string, p: number, down?: number): Load[] {
  const festive = /^(xmas|newyear)-/.test(design); // a tree on a square, or the year in golden numbers
  if (down !== undefined) return [...festive ? [{ goods: 'Lights and beams', by: 'flatbed', sends: true } as const] : [], { goods: 'Rubble', by: 'tipper', sends: true }]; // of the old building
  const step = stepAt(p), k = within(p, 'frame'), list: Load[] = [];
  if (step === 'digging') return [{ goods: 'Soil', by: 'tipper', sends: true }];
  if (step === 'footing') return [{ goods: 'Concrete', by: 'mixer' }, { goods: 'Steel rods', by: 'flatbed' }];
  if (step === 'clearing') return [{ goods: 'Rubble', by: 'tipper', sends: true }];
  if (k < 0.8) list.push({ goods: 'Concrete', by: 'mixer' }, { goods: 'Steel beams', by: 'flatbed' });
  if (k > 0.35) list.push({ goods: design in BOWLS ? 'Seats' : festive ? 'Lights and stars' : 'Windows and panels', by: 'delivery' });
  return list;
}

const EVERY = 2, APART = 14; //    seconds: between two looks; between two that set out for one site
const EACH = 50, PACE = 3, STOP = 30, MOST = 4; // seconds from one lorry to the next at the gate; tiles a second; seconds at both ends; and the most a site has
const NEAR = 18, FAR = 90; //      tiles of road from the site where one may appear
const STUCK = 60; //               seconds

export class SiteTrucks {
  works: () => SiteWork[] = () => [];
  private readonly road: Traffic;
  private now = new Map<string, Load[]>();
  private readonly last = new Map<string, number>();
  private next = 0;
  constructor(road: Traffic) { this.road = road; }

  get all(): Car[] { return this.road.cars.filter(c => c.works); }

  // What comes to a site and leaves it now, for its card.
  jobsOf(id: string): Job[] | undefined { return this.now.get(id)?.flatMap(l => this.road.freight.siteJob(id, l) ?? []); }

  // On with its errand, or the next one for its site; with nothing left to do it drives away.
  send(car: Car): void {
    const { freight, clock, trips, lanes } = this.road, h = car.haul, w = car.works!;
    delete car.to;
    if (h && !h.done && freight.aim(car, h)) return;
    if (h?.done && h.leg === 'get') { h.leg = 'bring'; h.done = false; h.since = clock; if (freight.aim(car, h)) return; }
    delete car.haul;
    const load = this.now.get(w.site)?.find(l => l.by === car.kind.id), job = load && freight.siteJob(w.site, load);
    if (job) {
      const next: Haul = { job, leg: 'get', halt: 0, of: 1, done: false, since: clock, left: h?.left ?? h?.kerb };
      if (freight.aim(car, next)) { car.haul = next; return; }
    }
    w.home = true;
    const outs = [...lanes.paths.values()].filter(p => p.kind === 'out'), far = outs.length ? trips.to(this, outs) : undefined;
    if (far?.has(car.path)) car.to = { far, near: false };
    car.astray = 0;
  }

  tick(): void {
    const { road } = this;
    if (road.clock < this.next) return;
    this.next = road.clock + EVERY;
    const works = this.works().filter(w => secondsFor(w.design) && w.p < 1);
    this.now = new Map(works.map(w => [w.id, loadsAt(w.design, w.p, w.down)]));
    road.freight.closed = new Set(this.now.keys());
    // The next step has begun: whoever comes for what is no longer there turns away.
    for (const c of this.all) { const h = c.haul; if (h && h.leg === 'get' && !h.done && !h.halt && !(c.away > 0) && !this.now.get(c.works!.site)?.some(l => l.goods === h.job.goods)) { delete c.haul; road.replan(c); } }
    for (const c of this.all) if (c.works!.home || c.still > STUCK) {
      if (c.away > 0 || (!road.tied(c) && !(c.haul && c.haul.halt > 0) && road.unseen(road.pose(c).at))) road.remove(c);
    }
    if (road.parkers.want) for (const [id, loads] of this.now) this.start(id, loads);
  }

  // One more for this site, where nobody looks: a full one with what it brings, or an empty one to fetch.
  private start(id: string, loads: Load[]): void {
    const { road } = this, { freight, lanes } = road;
    if (road.clock < (this.last.get(id) ?? -APART) + APART) return;
    const mine = this.all.filter(c => c.works!.site === id && !c.works!.home && loads.some(l => l.by === c.kind.id)), many = (l: Load) => mine.filter(c => c.kind.id === l.by).length;
    const load = [...loads].sort((a, b) => many(a) - many(b))[0]!, job = freight.siteJob(id, load), far = job && freight.wayTo(id);
    if (!far) return;
    const trip = 2 * freight.farOf(job) / PACE + STOP, want = Math.min(MOST, Math.max(loads.length, Math.ceil(trip / EACH)));
    if (mine.length >= want && many(load)) return; // but at least one for everything it needs
    const at: Path[] = [];
    for (const p of lanes.paths.values()) { const d = far.get(p) ?? 0; if (d > NEAR && d < FAR && p.kind === 'street' && !lanes.junctions.has(p.cell) && !lanes.blind.has(p.to) && road.unseen(spotAt(p, p.long / 2))) at.push(p); }
    for (let tries = 0; tries < 6 && at.length; tries++) {
      const path = at.splice(Math.floor(road.luck() * at.length), 1)[0]!;
      if (!road.quiet(path)) continue;
      const haul: Haul = { job, leg: load.sends ? 'get' : 'bring', halt: 0, of: 1, done: false, since: road.clock };
      road.lorry(load.by, path, id, haul);
      this.last.set(id, road.clock);
      return;
    }
  }
}

// Which picture it has: with its load or without. Half way through its stop the load is off, or on.
export function lookOf(car: Pick<Car, 'kind' | 'works' | 'haul'>): string {
  const { kind: { id }, haul: h } = car;
  if (!car.works || (id !== 'tipper' && id !== 'flatbed')) return id;
  const over = !!h && (h.done || (h.halt > 0 && h.halt < h.of / 2)), full = !!h && (h.leg === 'get') === over;
  return id === 'tipper' ? full ? 'tipper-full' : id : full ? id : 'flatbed-empty';
}
