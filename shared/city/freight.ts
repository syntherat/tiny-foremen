// Who brings what to whom in a new city (docs/goods.md): farms send to food plants, those and the makers to
// warehouses, warehouses to the shops; the harbour and the road out of town bring in the rest and take what
// is left over. Each lorry has a sender, a load and a receiver. Worked out in the page and never saved.
//
// trade() says who trades with whom, from the buildings alone; Freight gives the lorries of traffic.ts their
// errands. At a door a lorry stops at the kerb as a bus does (buses.ts), or uses a loading bay close by.
import type { Dir } from '../masterPlan.ts';
import type { Point, Rect } from '../town.ts';
import { DOORWAYS } from './doorways.ts';
import { straight } from './buses.ts';
import type { When } from './day.ts';
import type { Lanes, Path } from './lanes.ts';
import type { Place } from './parking.ts';
import { CELL } from './planGrid.ts';
import type { Scenery } from './scenery.ts';
import type { Load } from './siteTrucks.ts';
import type { Car } from './traffic.ts';
import type { Trips } from './trips.ts';
import { WORKS } from './utilities.ts';
import type { CityView, ViewSite } from './view.ts';

type Step = 'farm' | 'food' | 'makers' | 'trade' | 'shops' | 'round' | 'site'; // site: for a large building site (siteTrucks.ts)
type Ware = { goods: string; by: string[] }; // by: the lorries that carry it (the flatbed always has pipes on it: only for makers and builders)
export type End = { id: string; name: string; at: Point; door: number }; // door: a street cell; -1: out of town
export type Job = Ware & { step: Step; from: End; to: End };

export const OUT: End = { id: 'out', name: 'Out of town', at: { x: 0, y: 0 }, door: -1 };
const HARBOUR = 'harbour', LANDING = 'landing-';
const SMALL = 'delivery', FLAT = 'flatbed', TANK = 'tanker', LONG = 'container', VAN = 'van';
const RUBBISH = 'rubbish', ROUND = 4; // houses and shops a rubbish truck calls at before it drives to the recycling centre
const LORRIES = new Set([SMALL, FLAT, TANK, LONG, RUBBISH]);
export const carries = (c: Pick<Car, 'id' | 'kind'>): boolean => LORRIES.has(c.kind.id) || (c.kind.id === VAN && c.id % 2 === 0); // every other van

const ware = (goods: string, ...by: string[]): Ware => ({ goods, by });
// What each kind of farm building sends, and the food plant that wants it most.
const FARM: Record<string, Ware & { plant: string }> = {
  Barn: { ...ware('Milk', TANK, SMALL), plant: 'Creamery' }, Silo: { ...ware('Grain', LONG, SMALL), plant: 'Flour mill' },
  Greenhouse: { ...ware('Vegetables', SMALL), plant: 'Cannery' }, Farmhouse: { ...ware('Fruit and eggs', SMALL, VAN), plant: 'Cannery' },
};
const MADE: Record<string, Ware> = { // by the building's name
  'Flour mill': ware('Flour', SMALL, LONG), Creamery: ware('Butter and cheese', SMALL), Cannery: ware('Tinned food', LONG, SMALL),
  'Textile works': ware('Cloth', LONG, SMALL), 'Assembly plant': ware('Machines', FLAT, LONG), 'Process plant': ware('Chemicals', TANK),
  'Mill yard': ware('Cloth', LONG, SMALL), 'Solar works': ware('Solar panels', FLAT, LONG), 'Tank terminal': ware('Fuel', TANK),
};
const PARTS = ware('Tools and parts', SMALL, FLAT, VAN);
const SOLD: Record<string, Ware> = { // what a warehouse sends to each kind
  Shop: ware('Groceries', SMALL, VAN), 'Shopping mall': ware('Goods for the shops', SMALL, LONG), 'Mixed use': ware('Goods for the shops', SMALL, VAN),
  Restaurant: ware('Food and drink', SMALL, VAN), Hotel: ware('Food and drink', SMALL, VAN), Motel: ware('Food and drink', SMALL, VAN), Hospital: ware('Medical supplies', SMALL, VAN),
};
const COLLECTED = ware('Paper, glass and tins', RUBBISH);
const MAKERS = new Set(['Factory', 'Industrial campus']);

type Ends = Pick<CityView, 'harbour' | 'cols'> & Partial<Pick<CityView, 'ferries'>>;
const spotOf = (i: number, cols: number): Point => ({ x: (i % cols + 0.5) * CELL, y: (Math.floor(i / cols) + 0.5) * CELL });
const endOf = (s: ViewSite): End => ({ id: s.id, name: s.name, at: { x: (s.rect.x + s.rect.w / 2) * CELL, y: (s.rect.y + s.rect.h / 2) * CELL }, door: s.door });
const harbourOf = (v: Ends): End | undefined => v.harbour && { id: HARBOUR, name: 'The harbour', at: v.harbour.landing, door: -2 };
const landingsOf = (v: Ends): End[][] => (v.ferries ?? []).map((f, n) => [f.from, f.to].map((door, k): End => ({ id: LANDING + n + '-' + k, name: 'The ferry landing', at: spotOf(door, v.cols), door })));

const between = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Who trades with whom, always with the nearest that fits; what the city hasn't got is out of town.
// `net`: which streets an end is on; no lorry gets from one island to another without a bridge.
// Then the goods change hands at the ferry landings.
export function trade(v: Pick<CityView, 'sites' | 'harbour' | 'cols'> & Partial<Pick<CityView, 'ferries'>>, net: (e: End) => number | undefined = () => 0): Job[] {
  const nearest = (e: End, list: End[]): End | undefined => list.filter(o => net(o) === net(e)).reduce<End | undefined>((m, o) => !m || between(e.at, o.at) < between(e.at, m.at) ? o : m, undefined);
  const jobs: Job[] = [];
  const ends = new Map(v.sites.map(s => [s, endOf(s)])), all = (kind: string) => v.sites.filter(s => s.kind === kind).map(s => ends.get(s)!);
  const stores = all('Warehouse'), plants = all('Food plant'), depots = all('Depot'), sorting = all(WORKS.recycling);
  const harbour = harbourOf(v);
  const add = (step: Step, w: Ware, from: End, to: End) => { if (from.id !== to.id && net(from) !== undefined && net(from) === net(to)) jobs.push({ step, goods: w.goods, by: w.by, from, to }); };
  const landings = landingsOf(v);
  const beyond = (e: End) => net(e) === net(OUT) ? OUT : nearest(e, landings.flat()) ?? OUT; // the way off this island
  const port = (e: End) => harbour && net(harbour) === net(e) ? harbour : beyond(e);
  const store = (e: End) => nearest(e, stores) ?? beyond(e);
  let turn = 0;
  for (const [s, e] of ends) {
    const grown = FARM[s.kind], sold = SOLD[s.kind];
    if (grown) add('farm', grown, e, nearest(e, plants.filter(p => p.name === grown.plant)) ?? store(e));
    else if (s.kind === 'Food plant') add('food', MADE[s.name] ?? ware('Food', SMALL), e, store(e));
    else if (MAKERS.has(s.kind)) { const w = MADE[s.name] ?? PARTS; add('makers', w, e, store(e)); add('trade', w, e, port(e)); }
    else if (s.kind === 'Workshop or garage') add(turn++ % 3 ? 'makers' : 'trade', turn % 3 === 1 ? ware('Fuel', TANK) : PARTS, turn % 3 === 1 ? beyond(e) : e, turn % 3 === 1 ? e : store(e));
    else if (sold) add('shops', sold, store(e), e);
    const centre = s.people?.residents || sold ? nearest(e, sorting) : undefined;
    if (centre) add('round', COLLECTED, e, centre);
  }
  for (const s of stores) { const from = beyond(s); add('trade', ware(from === OUT ? 'Goods from out of town' : 'Goods from the other islands', LONG, SMALL), from, s); if (harbour) add('trade', ware('Goods from overseas', LONG), harbour, s); }
  for (const pair of landings) for (const l of pair) if (net(l) === net(OUT)) { add('trade', ware('Goods for the islands', LONG, SMALL), store(l), l); add('trade', ware('Goods from the islands', LONG, SMALL), l, store(l)); }
  for (const d of depots) add('trade', ware('Building materials', FLAT), port(d), d);
  return jobs;
}

// What a building sends and gets, for its card.
export function tradeOf(id: string, jobs: Job[]): [string, string][] {
  const lines = (list: Job[], other: 'from' | 'to') => {
    const by = new Map<string, string[]>();
    for (const j of list) { const names = by.get(j.goods) ?? []; names.push(j[other].name); by.set(j.goods, names); }
    const place = (n: string) => /^(Out of|The )/.test(n) ? n[0]!.toLowerCase() + n.slice(1) : n;
    return [...by].slice(0, 3).map(([goods, names]): [string, string] => [other === 'to' ? 'Sends' : 'Gets', `${goods} ${names[0] === OUT.name && names.length === 1 && other === 'from' ? 'from out of town' : `${other} ${names.length > 1 ? `${names.length} places` : place(names[0]!)}`}`.replace('Goods from out of town from', 'Goods from').replace('Goods from overseas from', 'Goods from overseas, by')]);
  };
  return [...lines(jobs.filter(j => j.to.id === id), 'from'), ...lines(jobs.filter(j => j.from.id === id), 'to')];
}

// ---------- on the road ----------

// A lorry's errand. halt: seconds it still stands at the door; of: how long that takes; kerb: the lane it stops
// in; left: the one it stopped in last; bay: it heads for a loading bay; done: it has been there;
// calls: how many places a rubbish truck has been to on this round.
export type Haul = { job: Job; leg: 'get' | 'bring'; halt: number; of: number; done: boolean; since: number; kerb?: Path | undefined; walk?: Walk; left?: Path | undefined; bay?: boolean; calls?: number };
// points: from the back of the lorry to the door; open: to a boat, and nobody goes in anywhere; plot: the building's land, in tiles.
export type Walk = { points: Point[]; long: number; rest: number; face: Point; open: boolean; tank: boolean; plot?: Rect };
export type Doing = { goods: string; from: string; to: string; now: string };

const SHARE: Record<Step, number> = { farm: 0.25, food: 0.18, makers: 0.15, trade: 0.17, shops: 0.25, round: 1, site: 0 }; // of the errands
const NEAR = 90;  //          tiles: errands much further off than this are rarer
const PACE = 1.5, STRIDE = 0.62; // tiles a second the worker walks, and for one step of the picture's walk
const REST = 0.7, HOSE = 5, INSIDE = 0.8, TWICE = 4.5; // seconds at the lorry, with a tanker's hose, and indoors; tiles to the door for a second crate
const CHECK = 4; //                  seconds a builder is with the lorry at a building site
const AT = 0.14, SWING = 0.24; // as a bus does
const ALONG = 2, HEAD = 3; //         cells beside the door's own where a lorry may stop; before the end of a street
const PAVED = 1.3, GRAVEL = 0.95, BAYED = 1.65, DOOR = 1.85; // tiles from a street's middle: where people walk, beside a bay, and a plot's gate
const STEP: Record<Dir, Point> = { N: { x: 0, y: -1 }, E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 } };
// Where a lorry stops for an end, and how its goods get there. mid: the middle of the door's cell; to: which way the
// building is; goal: the door, or a place on the way to a boat; head: the street runs straight up to it.
type Dock = { kerb: Path; mid: Point; to: Point; goal: Point; head: boolean; open: boolean; bay?: Place; plot?: Rect };
const GATE = 'gate:';
const LATE = 420, TIRED = 14; //      seconds till it gives up; tiles from a bay where it looks for a free space
type Road = {
  cars: Car[]; clock: number; lanes: Lanes; when?: When | undefined; trips: Trips;
  parkers: { places: Place[]; free(place: Place, car: Car): boolean };
  luck(): number; pose(car: Car): { at: Point; way: Point }; leftTo(car: Car): number | undefined; send(car: Car): void; replan(car: Car): void;
};

export class Freight {
  jobs: Job[] = [];
  private readonly road: Road;
  private docks = new Map<string, Dock>();
  private readonly plain = new Set<Path>(); // where there is room to pull over
  private outs: Path[] = [];
  private nets = new Map<Path, number>(); // the streets that hang together
  closed: ReadonlySet<string> = new Set(); // large building sites: nobody trades there yet
  shut: (cell: number) => boolean = () => false; //  the street is dug up: no lorry stops there
  private readonly siteJobs = new Map<string, Job | undefined>();
  private sources: End[] = []; //          where what a site needs can come from, and its soil go to
  private has: (e: End) => boolean = () => false;
  private gate: (id: string) => End | undefined = () => undefined; // the end at a building site's gate
  constructor(road: Road) { this.road = road; }

  // The city as it is now. Whoever is on an errand carries on, if both its ends are still there.
  set(view: CityView, scenery: Pick<Scenery, 'streets'>): void {
    const { lanes, parkers } = this.road, { cols } = view, at = (i: number): Point => ({ x: (i % cols + 0.5) * CELL, y: (Math.floor(i / cols) + 0.5) * CELL }), all = scenery as Partial<Scenery>;
    const streets = new Map(scenery.streets.map(s => [s.cy * cols + s.cx, s])), good = new Map<number, Path[]>(), used = new Set(all.buses?.stops.map(s => s.cell)), lane = new Set([...lanes.paths.values()].map(p => p.cell)), crossing = new Set(all.railCells?.filter(i => lane.has(i)));
    for (const p of lanes.paths.values()) if (straight(p, streets.get(p.cell), lanes, true) && !used.has(p.cell) && ![1, -1, cols, -cols].some(d => crossing.has(p.cell + d))) good.set(p.cell, [...good.get(p.cell) ?? [], p]);
    this.docks.clear(); this.plain.clear();
    for (const list of good.values()) for (const p of list) if (!streets.get(p.cell)!.piece.id.startsWith('made-bay-')) this.plain.add(p);
    this.outs = lanes.entries.length ? [...lanes.paths.values()].filter(p => p.kind === 'out') : [];
    this.nets.clear();
    const into = new Map<string, Path[]>();
    for (const p of lanes.paths.values()) into.set(p.to, [...into.get(p.to) ?? [], p]);
    for (const p of lanes.paths.values()) if (!this.nets.has(p)) for (const list = [p], n = this.nets.size, seen = this.nets.set(p, n); list.length;) {
      const o = list.pop()!;
      for (const q of [...(o.to ? lanes.gates.get(o.to) ?? [] : []), ...(o.from ? into.get(o.from) ?? [] : [])]) if (!seen.has(q)) { seen.set(q, n); list.push(q); }
    }
    const spaces = parkers.places.flatMap(bay => { const s = bay.spaces.find(s => s.truck && s.in); return s ? [{ bay, at: s.at }] : []; });
    const bays = new Map((view.bays ?? []).map(b => [b.cell, b.side])); // cars stand there, on that side
    const known = new Map<string, boolean>(), sites = new Map(view.sites.map(s => [s.id, s])), calm = (i: number) => lane.has(i) && !lanes.junctions.has(i);
    const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y, less = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y });
    // In line with the door, on its own side of the street, so nobody carries anything over the road. Or, where the
    // street ends in front of it, just before that end.
    const dockAt = (door: number, to: Point, goal: Point, open: boolean): Dock | undefined => {
      const mid = at(door), side = { x: -to.y, y: to.x }, put = (kerb: Path, head: boolean): Dock => ({ kerb, mid, to, goal, head, open });
      const right = (p: Path) => { const a = p.line[0]!, b = p.line.at(-1)!, n = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: -(b.y - a.y) / n, y: (b.x - a.x) / n }; };
      const go = (by: Point, k: number) => door + (by.x + by.y * cols) * k, free = (by: Point, k: number) => { for (let i = 0; i <= k; i++) if (!calm(go(by, i))) return false; return true; };
      const near = [side, { x: -side.x, y: -side.y }], bay = spaces.find(s => { const d = less(s.at, mid), k = Math.round(Math.abs(dot(d, side)) / CELL); return dot(d, to) > 0.5 && dot(d, to) < CELL / 2 && k <= ALONG && free(near[dot(d, side) < 0 ? 1 : 0]!, k); })?.bay;
      for (let k = 0; k <= ALONG; k++) for (const by of near) if (free(by, k)) { const i = go(by, k), b = bays.get(i), p = b && dot(STEP[b], to) > 0.9 ? undefined : good.get(i)?.find(p => dot(right(p), to) > 0.9); if (p) return { ...put(p, false), ...(bay ? { bay } : {}) }; }
      const back = { x: -to.x, y: -to.y };
      for (let k = 1; k <= HEAD; k++) if (free(back, k)) { const p = good.get(go(back, k))?.find(p => Math.abs(dot(right(p), to)) < 0.1); if (p) return put(p, true); }
      return undefined;
    };
    // The wall of a building where you can walk up to it, the nearest to this place.
    const doorOf = (s: ViewSite, by: Point): Point | undefined => {
      const f = STEP[s.front], { x, y, w, h } = s.rect, c = { x: (x + w / 2) * CELL, y: (y + h / 2) * CELL }, away = (p: Point) => Math.abs(dot(less(p, by), { x: f.y, y: -f.x }));
      return (DOORWAYS[s.design] ?? []).flatMap(d => d ? [{ x: c.x + f.y * d[0] + f.x * d[1], y: c.y - f.x * d[0] + f.y * d[1] }] : []).sort((a, b) => away(a) - away(b))[0];
    };
    // From a street on foot to a boat: the first street cell beside the way there, and a place a little along it.
    const toBoat = (way: Point[]): Dock | undefined => {
      const cell = (p: Point) => Math.floor(p.y / CELL) * cols + Math.floor(p.x / CELL), n = way.findLastIndex(p => lane.has(cell(p))), goal = way[Math.min(way.length - 1, n + 3)];
      if (n < 0 || !goal) return undefined;
      const d = less(goal, at(cell(way[n]!))), to = Math.abs(d.x) > Math.abs(d.y) ? { x: Math.sign(d.x), y: 0 } : { x: 0, y: Math.sign(d.y) };
      return dockAt(cell(way[n]!), to, goal, true);
    };
    const find = (e: End): boolean => {
      if (e.id === OUT.id) return this.outs.length > 0;
      const s = sites.get(e.id);
      let dock: Dock | undefined;
      if (s) { const f = STEP[s.front], m = at(s.door); dock = dockAt(s.door, { x: -f.x, y: -f.y }, doorOf(s, m) ?? { x: m.x - f.x * DOOR, y: m.y - f.y * DOOR }, false); if (dock) dock.plot = { x: s.rect.x * CELL, y: s.rect.y * CELL, w: s.rect.w * CELL, h: s.rect.h * CELL }; }
      else if (e.id === HARBOUR) { // from where the street stops, over the paving
        const quay = (all.stone ?? []).map(p => ({ x: p.x + 0.5, y: p.y + 0.5 }));
        let best: [number, Point] | undefined, least = Infinity;
        for (const i of lane) for (const p of quay) { const c = at(i), d = Math.hypot(p.x - c.x, p.y - c.y); if (d < least && d < CELL * 1.5) { least = d; best = [i, p]; } }
        if (best) dock = toBoat([at(best[0]), best[1]]);
      } else { const [, n, k] = e.id.split('-'), l = all.landings?.find(l => l.ferry === Number(n) && l.end === Number(k)); if (l) dock = toBoat(l.path); }
      if (dock) this.docks.set(e.id, dock);
      return !!dock;
    };
    const has = (e: End) => { let ok = known.get(e.id); if (ok === undefined) known.set(e.id, ok = find(e)); return ok; };
    // By a building site they stop at its gate, in the middle of its front; with no room there, anywhere along it.
    this.siteJobs.clear();
    this.has = has;
    this.sources = [...this.outs.length ? [OUT] : [], ...[harbourOf(view)].flatMap(e => e ? [e] : []), ...landingsOf(view).flat(), ...view.sites.filter(s => s.kind === 'Depot').map(endOf)];
    const gates = new Map<string, End | undefined>();
    this.gate = id => {
      if (gates.has(id)) return gates.get(id);
      const s = sites.get(id);
      let end: End | undefined;
      if (s) {
        const { x, y, w, h } = s.rect, order = [s.front, ...(['S', 'E', 'N', 'W'] as Dir[]).filter(d => d !== s.front)];
        for (const d of order) {
          const o = STEP[d], long = o.x ? h : w, places = Array.from({ length: long }, (_, i) => i).sort((a, b) => Math.abs(a + 0.5 - long / 2) - Math.abs(b + 0.5 - long / 2));
          for (const i of places) {
            const cx = o.x ? o.x > 0 ? x + w : x - 1 : x + i, cy = o.y ? o.y > 0 ? y + h : y - 1 : y + i, cell = cy * cols + cx, to = { x: -o.x, y: -o.y };
            if (cx < 0 || cx >= cols || !lane.has(cell)) continue;
            const m = at(cell), middle = d === s.front ? { x: (x + w / 2) * CELL, y: (y + h / 2) * CELL } : m, goal = { x: (o.x ? m.x : middle.x) + to.x * DOOR, y: (o.y ? m.y : middle.y) + to.y * DOOR }, dock = dockAt(cell, to, goal, false);
            if (!dock || dock.head) continue;
            delete dock.bay;
            this.docks.set(GATE + id, { ...dock, plot: { x: x * CELL, y: y * CELL, w: w * CELL, h: h * CELL } });
            end = endOf(s);
            break;
          }
          if (end) break;
        }
      }
      gates.set(id, end);
      return end;
    };
    this.jobs = trade(view, e => !has(e) ? undefined : this.nets.get(e.id === OUT.id ? this.outs[0]! : this.docks.get(e.id)!.kerb)).filter(j => this.docks.get(j.from.id)?.kerb !== this.docks.get(j.to.id)?.kerb);
    for (const c of this.road.cars) if (c.haul) {
      const was = c.haul.job, now = was.step === 'site' ? [was.from, was.to].every(e => e.id === c.works?.site ? this.gate(e.id) : has(e)) && was : this.jobs.find(j => j.goods === was.goods && j.from.id === was.from.id && j.to.id === was.to.id);
      if (now) { c.haul.job = now; c.haul.kerb = c.haul.kerb && lanes.paths.get(c.haul.kerb.key); delete c.haul.left; } else delete c.haul;
    }
  }

  // What a building site gets or sends: from or to the place that is nearest by road. Soil goes to a depot only if there is nowhere else.
  siteJob(id: string, load: Load): Job | undefined {
    const key = `${id}:${load.goods}`;
    if (this.siteJobs.has(key)) return this.siteJobs.get(key);
    const site = this.gate(id), here = this.docks.get(GATE + id)?.kerb, { trips } = this.road;
    let job: Job | undefined;
    if (site && here) {
      const away = (e: End) => { const kerb = this.docks.get(e.id)?.kerb; return e.id === OUT.id ? trips.to(this.outs, this.outs).get(here) : kerb === here ? undefined : kerb && trips.to(kerb, [kerb]).get(here); };
      const known = this.sources.filter(e => e.id !== id && this.has(e)).flatMap(end => { const far = away(end); return far === undefined ? [] : [{ end, far: far + (load.sends && end.door >= 0 ? 1e4 : 0) }]; }).sort((a, b) => a.far - b.far)[0];
      if (known) job = { step: 'site', goods: load.goods, by: [load.by], from: load.sends ? site : known.end, to: load.sends ? known.end : site };
      if (known) this.fars.set(job!, known.far % 1e4);
    }
    this.siteJobs.set(key, job);
    return job;
  }
  private readonly fars = new WeakMap<Job, number>();
  farOf(job: Job): number { return this.fars.get(job) ?? 0; } // tiles by road from the site
  // How far every street is from a site's gate.
  wayTo(id: string): Map<Path, number> | undefined { const kerb = this.gate(id) && this.docks.get(GATE + id)?.kerb; return kerb && this.road.trips.to(kerb, [kerb]); }
  // Where the lorry on this errand stops next.
  private dockOf(h: Haul): Dock | undefined { const { id } = h.leg === 'get' ? h.job.from : h.job.to; return h.job.step === 'site' && this.docks.get(GATE + id) || this.docks.get(id); }

  // Where a lorry goes now: on with its errand, or on a new one. False: it isn't one, or there is nothing to bring.
  send(car: Car): boolean {
    if (!carries(car) || !this.road.when || !this.jobs.length) return false;
    const h = car.haul;
    if (h && !h.done && this.aim(car, h)) return true;
    // A rubbish truck calls at a few places near each other first.
    if (h?.done && h.leg === 'get' && h.job.step === 'round' && (h.calls ?? 1) < ROUND) {
      const job = this.pick(car, false, h.left ?? h.kerb);
      if (job && job.to.id === h.job.to.id) { const next: Haul = { job, leg: 'get', halt: 0, of: 1, done: false, since: this.road.clock, left: h.left ?? h.kerb, calls: (h.calls ?? 1) + 1 }; if (this.aim(car, next)) { car.haul = next; return true; } }
    }
    if (h?.done && h.leg === 'get') { h.leg = 'bring'; h.done = false; h.since = this.road.clock; if (this.aim(car, h)) return true; }
    const left = h?.left ?? h?.kerb;
    delete car.haul;
    // One that comes in from out of town has something with it.
    const comes = this.road.lanes.entries.includes(car.path) && car.s < 1;
    for (let tries = 0; tries < 5; tries++) {
      const job = this.pick(car, comes && tries < 4, left);
      if (!job) continue;
      const haul: Haul = { job, leg: (comes && job.from.id === OUT.id) || (!this.road.clock && this.road.luck() < 0.6) ? 'bring' : 'get', halt: 0, of: 1, done: false, since: this.road.clock, left };
      if (this.aim(car, haul)) { car.haul = haul; return true; }
    }
    return false;
  }

  private pick(car: Car, comes: boolean, stood: Path | undefined): Job | undefined {
    // Not back to the door it stands at.
    const net = this.nets.get(car.path), at = (e: End) => e.id === OUT.id ? this.outs[0] : this.docks.get(e.id)?.kerb, list = this.jobs.filter(j => j.by.includes(car.kind.id) && !this.closed.has(j.from.id) && !this.closed.has(j.to.id) && ![j.from, j.to].some(e => { const dock = this.docks.get(e.id); return dock && this.shut(dock.kerb.cell); }) && this.nets.get(at(j.from) ?? at(j.to)!) === net && (!comes || j.from.id === OUT.id) && (!stood || (this.docks.get(j.from.id)?.kerb !== stood && this.docks.get(j.to.id)?.kerb !== stood)));
    if (!list.length) return undefined;
    const busy = new Map<Job, number>(), many = new Map<Step, number>(), here = car.path.line[0]!;
    for (const c of this.road.cars) if (c.haul) busy.set(c.haul.job, (busy.get(c.haul.job) ?? 0) + 1);
    for (const j of list) many.set(j.step, (many.get(j.step) ?? 0) + 1);
    const far = (j: Job) => j.from.id === OUT.id ? NEAR : between(here, j.from.at), w = list.map(j => SHARE[j.step] / many.get(j.step)! * (0.05 + Math.exp(-(far(j) + (j.from.id === OUT.id || j.to.id === OUT.id ? 0 : between(j.from.at, j.to.at) / 2)) / NEAR)) * 0.1 ** (busy.get(j) ?? 0));
    let r = this.road.luck() * w.reduce((a, b) => a + b, 0);
    return list[w.findIndex(n => (r -= n) < 0)] ?? list.at(-1);
  }

  // Send it to the end it has to go to next.
  aim(car: Car, h: Haul): boolean {
    const { road } = this, end = h.leg === 'get' ? h.job.from : h.job.to, { bay: dock, kerb } = this.dockOf(h) ?? {};
    const place = !car.works && h.bay !== false && !h.halt && dock && road.parkers.free(dock, car) ? dock : undefined;
    if (!place && end.id !== OUT.id && kerb && this.shut(kerb.cell)) return false;
    const far = end.id === OUT.id ? road.trips.to(this.outs, this.outs) : place ? road.trips.to(place, new Set(place.spaces.flatMap(s => s.in ? [s.in.lane.path] : []))) : kerb && road.trips.to(kerb, [kerb]);
    if (!far?.has(car.path)) return false;
    h.kerb = place || end.id === OUT.id ? undefined : kerb;
    if (place) h.bay = true; else delete h.bay;
    car.to = { far, near: false, ...(place ? { place } : {}) };
    car.due = Infinity; car.astray = 0;
    return true;
  }

  // On the way: is there still a way, and is the bay it wanted still free?
  watch(car: Car): void {
    const { road } = this, h = car.haul!, left = car.to && road.leftTo(car);
    if (h.halt > 0) return;
    if (road.clock > h.since + LATE * (car.works ? 2 : 1)) { delete car.haul; road.send(car); return; }
    if (left === undefined) { road.send(car); return; }
    if (!h.bay) return;
    if (left < TIRED) car.to!.near = true;
    if (!car.goal && (!road.parkers.free(car.to!.place!, car) || (car.to!.near && left > TIRED * 2))) { h.bay = false; road.send(car); } // taken: at the kerb, then
  }

  // It is off the map: it has been out of town.
  gone(car: Car): void { const h = car.haul; if (h && (h.leg === 'get' ? h.job.from : h.job.to).id === OUT.id) h.done = true; else delete car.haul; }

  // Tiles from its middle to where it stops, if that's near.
  ahead(car: Car): number | undefined {
    const h = car.haul;
    if (!h?.kerb || h.done) return undefined;
    let far = -car.s;
    for (const p of [car.path, ...car.next]) { const d = far + p.long / 2; if (p === h.kerb && d > -0.3) return d; far += p.long; }
    return undefined;
  }
  over(car: Car, p: Path, s: number): number {
    const h = car.haul!;
    if (p !== h.left && (p !== h.kerb || h.done)) return 0;
    const t = Math.max(0, Math.min(1, (p.long / 2 - Math.abs(s - p.long / 2)) / 0.85));
    return (this.plain.has(p) ? SWING : 0) * t * t * (3 - 2 * t);
  }
  signal(car: Car): -1 | 0 | 1 {
    const { halt } = car.haul!, d = halt ? undefined : this.ahead(car);
    return halt > 0 ? halt < 1.5 ? -1 : 0 : d !== undefined && d < 4 ? 1 : 0;
  }

  tick(dt: number): void {
    const { road } = this;
    for (const c of road.cars) {
      const h = c.haul;
      if (!h) continue;
      if (h.halt > 0) {
        if ((h.halt -= dt) > 0) continue;
        h.halt = 0; h.done = true; delete h.walk;
        if (c.spot) { c.spot.left = 0; continue; } // out of its bay, and on (Traffic.join)
        h.left = h.kerb;
        road.replan(c);
      } else if (c.spot) { if (h.bay && !h.done && c.spot.doing === 'parked') { this.stand(c, h); c.spot.left = h.halt + 1; } } else if (!h.done) {
        const d = this.ahead(c);
        if (d !== undefined && d <= AT && c.v <= 0.2) this.stand(c, h);
      }
    }
  }
  // It stands: from its back doors to the building's, so many times as fits.
  private stand(c: Car, h: Haul): void {
    const dock = this.dockOf(h), site = h.job.step === 'site';
    if (!dock) { h.halt = h.of = 1; return; }
    const { mid, to, goal } = dock, { at, way } = this.road.pose(c), side = { x: -to.y, y: to.x }, on = (a: number, b: number): Point => ({ x: mid.x + to.x * a + side.x * b, y: mid.y + to.y * a + side.y * b });
    const off = c.spot ? BAYED : dock.kerb.level ? PAVED : GRAVEL, back = { x: at.x - way.x * c.long * 0.42 - mid.x, y: at.y - way.y * c.long * 0.42 - mid.y }, along = (p: Point) => p.x * side.x + p.y * side.y, up = (p: Point) => p.x * to.x + p.y * to.y;
    const end = { x: goal.x - mid.x, y: goal.y - mid.y }, lane = Math.sign(along(back)) || 1;
    const points = dock.head ? [on(up(back), lane * off), on(PAVED, lane * off), on(PAVED, along(end)), goal] : [on(off, along(back)), on(off, along(end)), goal];
    const long = points.slice(1).reduce((n, p, i) => n + gapOf(points[i]!, p), 0), tank = site || c.kind.id === TANK, rest = site ? CHECK : tank ? HOSE : REST, face = { x: at.x - points[0]!.x, y: at.y - points[0]!.y };
    h.walk = { points, long, rest, face, open: dock.open, tank, ...(dock.plot ? { plot: dock.plot } : {}) };
    h.halt = h.of = (2 * long / PACE + rest + INSIDE) * (long < TWICE && !tank ? 2 : 1);
  }
}

// The worker who carries the goods, from the building's door to the back of the lorry or the other way: where, which
// way they look, and what they do. seen: 0 to 1, as they come out of the door and go in again; plot: they are
// on this land, in front of the building, and came from this place on the pavement.
export type Hand = { at: Point; way: Point; show: 'walk' | 'carry' | 'stand'; step: number; seen: number; plot?: { rect: Rect; from: Point } };
export function handOf(h: Haul): Hand | undefined {
  if (!(h.halt > 0) || !h.walk) return undefined;
  const { long, rest, points, tank } = h.walk, one = 2 * long / PACE + rest + INSIDE, t = (h.of - h.halt) % one, there = long / PACE;
  const back = t > there + rest, at = Math.max(0, t < there ? t * PACE : back ? long - (t - there - rest) * PACE : long); // tiles from the door
  let left = at, k = points.length - 1; // points: from the lorry to the door
  for (; k > 1 && left > gapOf(points[k]!, points[k - 1]!); k--) left -= gapOf(points[k]!, points[k - 1]!);
  const a = points[k]!, b = points[k - 1]!, d = gapOf(a, b) || 1, way = { x: (b.x - a.x) / d, y: (b.y - a.y) / d }, stands = t >= there && !back;
  const has = !tank && (h.leg === 'get' ? t < there : back);
  return { at: { x: a.x + way.x * left, y: a.y + way.y * left }, way: stands ? h.walk.face : back ? { x: -way.x, y: -way.y } : way, show: has ? 'carry' : stands ? 'stand' : 'walk', step: at / STRIDE, seen: h.walk.open ? 1 : Math.min(1, at / 0.4), ...(k === points.length - 1 && h.walk.plot ? { plot: { rect: h.walk.plot, from: b } } : {}) };
}
// What stands by the way to a boat while a lorry is there: what is still to go gets less, what is brought gets more.
export function waiting(h: Haul): { at: Point; n: number; seen: number } | undefined {
  if (!(h.halt > 0) || !h.walk?.open || h.walk.tank) return undefined;
  const k = 1 - h.halt / h.of, at = h.walk.points.at(-1);
  return { at: { x: at!.x + 0.45, y: at!.y + 0.45 }, n: h.leg === 'get' ? k < 0.3 ? 3 : 2 : k > 0.75 ? 3 : 2, seen: Math.min(1, h.halt / 0.6, (h.of - h.halt) / 0.6) };
}
const gapOf = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// What a lorry is doing, in words.
export function doing(h: Haul): Doing {
  const { goods, from, to } = h.job, the = (e: End) => e.id === OUT.id ? 'out of town' : /^The /.test(e.name) ? e.name[0]!.toLowerCase() + e.name.slice(1) : `the ${e.name}`;
  return { goods, from: from.name, to: to.name, now: h.halt > 0 ? h.leg === 'get' ? 'Loading' : 'Unloading' : h.leg === 'get' && !h.done ? `Empty, on its way to ${the(from)}` : h.done && h.leg === 'bring' ? 'Delivered' : `On its way to ${the(to)}` };
}
