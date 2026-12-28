// Lays a city's railway again, once its buildings are known, and fits its streets to it
// (docs/railway-layout.md). A plan and its city in, the same city on a better plan out: no building,
// address or level changes. A station moves to its line where the track doesn't come straight past it.
//
// First the lines trade stretches until few or none cross (untangle.ts). Then rounds: each lays every line past its
// stations on the free land (tracks.ts), from the second on with the others already on the map, and learns from what went
// wrong. At the end the line with most trouble is laid again, a few times. The best layout of all counts. It works things
// out and saves nothing; the same city always gives the same railway.
import { withStreets } from '../spread.ts';
import { OPEN, type CityPlan, type CityPlot } from '../../../shared/city/cityPlan.ts';
import { dense, bedCells, drawnTrack } from '../../../shared/city/drawnTrack.ts';
import { CELL, dist, gridOf, neighbours, ROAD, STEPS } from '../../../shared/city/planGrid.ts';
import { Placed, ROAD_UNDER } from '../../../shared/city/airportSite.ts';
import { sceneryOf } from '../../../shared/city/scenery.ts';
import { cells, frontage } from '../../../shared/city/siteFit.ts';
import { smoothed } from '../../../shared/city/smoothTrack.ts';
import type { CityView } from '../../../shared/city/view.ts';
import { terrainOf, type Terrain } from '../../../shared/terrain.ts';
import type { Point, Rect, TownMap } from '../../../shared/town.ts';
import { planWorld } from '../../../shared/city/planWorld.ts';
import { levelCrossingsOf, noDoorsOf, placementOf, resultOf } from '../grow.ts';
import { upgrade } from '../rebuild/carry.ts';
import type { City } from '../rebuild/rebuild.ts';
import { viewOf } from '../view.ts';
import { badness, faultsOf, SLANT, type Faults } from './faults.ts';
import { centralOf, landOf, overlap, type Land } from './land.ts';
import { offRoads } from './offRoads.ts';
import { slide, type Laid } from './slide.ts';
import { placeStations, type Stations } from './stations.ts';
import { layStreets, type Streets } from './streets.ts';
import { layTracks, type Again, type Costs, type Route } from './tracks.ts';
import { CLOSE, crossingsOf, outside, railsOver, untangled, type Loop } from './untangle.ts';

export const RELAID_RULES = 5; // the plan's rules once its railway is laid this way (PLAN_RULES is 3; 4: laid round the city, but lines ran across each other)

const BASE = { stray: 0.12, street: 9, near: 25 };
// What suits one city doesn't suit the next, so each of these is tried.
export const TRIES: Omit<Costs, 'avoid'>[] = [
  { ...BASE, own: 2.2, over: 120, bad: 250, plot: 12, miss: 250, turn: 3, join: 12 },
  { ...BASE, own: 1.8, over: 180, bad: 200, plot: 12, miss: 220, turn: 4, join: 18 },
  { ...BASE, own: 2.8, over: 90, bad: 200, plot: 14, miss: 200, turn: 4, join: 12 },
];

const MENDS = 2; //   lines laid again at the end, for each round after the first
const FINISHED = 3; // layouts of the rounds that are finished: the best as first laid
const SLANT_LAID = 100; // how much a slanted crossing counts among those
const TROUBLE = 4; // cells from a line: its own trouble
type Ground = Land & { long: number; fixed?: boolean }; // long: all the track the lines had. fixed: a saved city, where no building can make way
const FIXED = 400; // what track on a building's land costs there, on top (a home's can: offTrack.ts)
const MOST = 300; // how much dearer a bad spot can get

export type Lay = { stations: Stations; routes: Route[]; laid: Laid[]; streets: Streets; view: CityView; faults: Faults; detour: number; rings: number; crossed: Point[]; over: Point[]; wall?: number[] | undefined; badness: number; least: number; finish: () => Lay }; // least: how good finishing it could make it at best

const long = (c: Point[]) => c.reduce((n, p, i) => i ? n + dist(p, c[i - 1]!) : 0, 0);

// One layout, and how good it is. The rounds learn from it as it is first laid; only the ones that may be the best are finished.
export function lay(old: Ground, costs: Costs, again?: Again): Lay {
  const { plan } = old, routes = layTracks(old, costs, again), stations = placeStations(old, routes);
  const view: CityView = { ...old.view, stations: [...stations.rects].map(([i, rect]) => ({ name: plan.sites[i]!.name ?? 'Station', rect })) };
  const land: Land = { ...old, ...old.stand(view.stations), view }, standing = [...view.sites, ...view.stations];
  // A freight track waits for its yard: until then it would stop in a field.
  const shown = routes.filter(r => r.line.kind === 'loop' || standing.some(s => overlap(s.rect, plan.sites[r.line.stops[0]!]!.rect)));
  // Cells of track beyond a quarter more than the lines had: a detour nobody would build.
  const detour = Math.max(0, routes.reduce((n, r) => n + long(r.curve), 0) - 1.25 * old.long);
  const rings = routes.reduce((n, r) => n + r.rings, 0), kept = routes.filter(r => r.kept).length;
  const crossed = crossingsOf(routes.map(r => ({ path: r.path, kind: r.line.kind }))), central = centralOf(plan).rect, idle = routes.filter(r => r.line.kind === 'loop' && r.line.stops.length < 2).length;
  const bad = (f: Fit, slant?: number) => (f.wall ? 100 : 0) + crossed.length * 8 + f.over.reduce((n, p) => n + (outside(central, p) < CLOSE ? 90 : 45), 0) + idle * 60 + rings * 40 + detour * 0.6 + (old.fixed ? touchedBy(f.faults) * FIXED : 0) + stations.stranded.length * 100 + stations.unserved * 15 + badness(f.faults, kept, f.streets.cutOff, slant);
  const first = fitted(land, routes, shown, layStreets(land, shown), true);
  const made = ({ later, ...fit }: Fit, slant?: number): Lay => {
    for (const [r, curve] of later) r.curve = curve;
    const l: Lay = { stations, routes, ...fit, detour, rings, crossed, badness: bad({ later, ...fit }, slant), least: bad({ later, ...fit }, 0), finish: () => l };
    return l;
  };
  // Finished: the track off the roads it only touches and, where sliding it bent a crossing, the streets fitted once more to the
  // track as it lies now. What counts in the end is how the city looks then.
  const finish = () => {
    if (!first.faults.slanted.length) return made(first);
    const moved = fitted(land, routes, shown, first.streets);
    if (!moved.faults.slanted.length) return made(moved);
    const other = fitted(land, routes, shown, layStreets(land, moved.laid.map(l => ({ line: l, curve: l.curve }))));
    return made(bad(other) < bad(moved) ? other : moved);
  };
  return { ...made(first, SLANT_LAID), finish };
}

// The track on these streets, slid clear of what is beside it, and what is wrong with it. first: not off the roads yet. later: track that isn't drawn yet.
type Fit = Pick<Lay, 'streets' | 'laid' | 'view' | 'faults' | 'over' | 'wall'> & { later: [Route, Point[]][] };
function fitted(land: Land, routes: Route[], shown: Route[], streets: Streets, first = false): Fit {
  const { view, plan, cols } = land, raised = new Set(streets.flyovers.flatMap(f => f.way));
  const ground = [...streets.built, ...land.outside].filter(i => !raised.has(i)), plots = view.sites.map(s => s.rect), platforms = view.stations.map(s => s.rect);
  const clear = (lines: Laid[]) => slide(lines, plots, platforms, ground, cols);
  const slid = clear(shown.map(r => ({ curve: r.curve, tracks: r.line.tracks, line: plan.lines.indexOf(r.line) }))), laid = first ? slid : offRoads(slid, plots, platforms, ground, cols);
  // The land of a track that isn't drawn yet is kept clear of buildings just the same.
  const later = routes.filter(r => !shown.includes(r)).map((r): [Route, Point[]] => { const runs = clear([{ curve: r.curve, tracks: r.line.tracks }]); return [r, runs.length === 1 ? runs[0]!.curve : smoothed(dense(r.curve))]; });
  const rail = new Uint8Array(view.rail.length), road = view.road.slice();
  for (const r of shown) for (const p of r.path) rail[land.at(p.x, p.y)] = 1;
  // Streets not in use yet: none over the track unless it can be crossed well there, none beside a
  // flyover, so nothing ever joins one half way.
  for (const i of streets.track) if (!streets.open.has(i)) road[i] = 0;
  for (const i of raised) for (const j of neighbours(i, cols, road.length)) road[j] = 0;
  for (const i of streets.built) road[i] = view.road[i] || ROAD.street;
  for (const i of land.outside) road[i] = view.road[i]!;
  for (const s of view.stations) for (const i of cells(s.rect, cols)) road[i] = 0;
  const next: CityView = { ...view, road, rail, lines: laid.map(l => ({ ...l, path: [], laid: true })), streets: { ...view.streets, built: [...streets.built].sort((a, b) => a - b) },
    crossings: streets.flyovers.map(f => ({ cells: f.way.slice(f.climb[0], -f.climb[1]), verdict: 'bridge', ...f })) };
  const faults = faultsOf(next, plan.plots, land.terrain, first), kept = drawnTrack({ cols, lines: later.map(([r, curve]) => ({ ...r.line, curve })) });
  for (const s of view.sites) if (!faults.under.includes(s.id) && cells(s.rect, cols).some(i => kept.has(i))) faults.under.push(s.id);
  return { streets, laid, view: next, faults, over: railsOver(laid), wall: sealed(plan, next, land.terrain, kept), later };
}

// Whether the track shuts off the land of a new city's airport: no way from its street to one that is built, over free land and planned streets,
// and not right behind a runway. The cells of track that shut it off, or nothing.
function sealed(plan: CityPlan, view: CityView, terrain: Terrain, track: Set<number>): number[] | undefined {
  const a = plan.airport; if (!a || !('kind' in a)) return undefined;
  const { cols } = plan, { buildable } = gridOf(terrain), built = new Set(view.streets.built), taken = new Set(view.sites.flatMap(s => cells(s.rect, cols)));
  const wall = new Set<number>();
  const placed = new Placed({ kind: a.kind, shape: a.shape, turn: a.turn, rect: { x: a.x, y: a.y, w: a.w, h: a.h } }), seen = new Set(placed.street(cols)), own = new Set([...cells(a, cols), ...placed.low(cols, plan.rows, ROAD_UNDER)]);
  for (const i of seen) for (const j of neighbours(i, cols, view.road.length)) {
    if (built.has(j)) return undefined;
    if (view.road[j] || !own.has(j) && (buildable[j] && !track.has(j) && !view.rail[j] && !taken.has(j))) seen.add(j);
    else if (track.has(j) || view.rail[j]) wall.add(j);
  }
  return [...wall];
}

const dryOn = ({ isle, cols }: CityPlan) => (p: Point) => [-3, 0, 3].every(b => [-3, 0, 3].every(a => (isle[(p.y + b) * cols + p.x + a] ?? -1) >= 0));

// A line as it was laid, with where it comes past its stations.
function asLaid({ line, path, stops, kept }: Route): Loop {
  if (line.kind !== 'loop' || kept) return line;
  const ring = path.slice(0, path.length > 1 && dist(path[0]!, path.at(-1)!) < 0.5 ? -1 : undefined);
  return { ...line, path: ring, calls: [...stops].map(([site, k]) => ({ site, k: Math.min(k, ring.length - 1) })).sort((a, b) => a.k - b.k) };
}

// Lays it, makes the spots that turned out badly dearer, and lays it again. The best round counts.
export class Search {
  private avoid = new Map<number, number>();
  private land: Ground;
  private costs: Omit<Costs, 'avoid'>;
  private rounds: number;
  private tidy = false;
  best: Lay | undefined; // once settled, the best one finished
  private laid: Lay[] = []; // the few best as first laid

  constructor(land: Land & { fixed?: boolean }, costs: Omit<Costs, 'avoid'>, which = 0) {
    this.rounds = which * 100; // each trades in its own order
    this.land = { ...land, long: land.plan.lines.reduce((n, l) => n + long(l.curve), 0) };
    this.costs = costs;
  }

  round(): Lay {
    const l = lay(this.land, { ...this.costs, tidy: this.tidy, avoid: this.avoid });
    if (!this.best || l.badness < this.best.badness - 0.01) this.best = l;
    this.laid = [...this.laid, l].sort((a, b) => a.least - b.least).slice(0, FINISHED);
    // Where the lines cross in what was laid they trade once more, and the next round starts from that; from the best one if this one went wrong.
    const from = l.badness > this.best.badness * 2 ? this.best : l, lines = from.routes.map(asLaid);
    this.land = { ...this.land, plan: { ...this.land.plan, lines: from.crossed.length ? untangled(lines, this.land.plan.sites, dryOn(this.land.plan), ++this.rounds) : lines } };
    this.tidy = true;
    this.learn(l);
    return l;
  }

  // The rounds are over: finishes the few best and takes the best of those.
  settle(): void {
    const [first, ...others] = this.laid;
    this.best = first!.finish();
    for (const l of others) if (l.least < this.best.badness) { const done = l.finish(); if (better(done, this.best)) this.best = done; }
    this.laid = [];
  }

  // Takes up one line of the best layout, the one with the most trouble along it, and lays it again with all the others
  // where they are; kept if that is better. False once no line is left to try.
  private tried = new Set<number>();
  mend(): boolean {
    const best = this.best!, { cols } = this.land, { faults: f, routes } = best;
    const spots = [...best.over, ...best.stations.stranded.map(r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })), ...[...f.slanted, ...f.close].flatMap(p => p.cells.slice(0, 1).map(c => ({ x: c % cols, y: Math.floor(c / cols) }))), ...f.under.map(id => { const { rect: r } = this.land.view.sites.find(s => s.id === id)!; return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; })];
    let line = -1, most = 0;
    routes.forEach((r, i) => {
      if (r.line.kind !== 'loop' || this.tried.has(i)) return;
      const n = spots.filter(s => r.path.some(p => dist(p, s) < TROUBLE)).length;
      if (n > most) { most = n; line = i; }
    });
    if (line < 0) return false;
    const lines = routes.map(asLaid), l = lay({ ...this.land, plan: { ...this.land.plan, lines } }, { ...this.costs, avoid: this.avoid }, { line, routes: routes.map((r, i) => ({ ...r, line: lines[i]! })) }), done = l.least < best.badness ? l.finish() : l;
    if (done !== l && better(done, best)) { this.best = done; this.tried.clear(); } else this.tried.add(line);
    this.learn(l);
    return true;
  }

  // The spots that turned out badly are dearer from now on.
  private learn(l: Lay): void {
    const { cols, inside, at, view } = this.land, f = l.faults;
    const dearer = (x: number, y: number, by: number) => { if (inside(x, y)) this.avoid.set(at(x, y), Math.min(MOST, (this.avoid.get(at(x, y)) ?? 0) + by)); };
    for (const p of new Set([...f.slanted, ...f.close])) for (const c of p.cells) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const x = c % cols + a, y = Math.floor(c / cols) + b, grazed = !l.view.rail[c] && inside(x, y) && !!l.view.rail[at(x, y)]; // a bend beside it only touches it
      dearer(x, y, (a || b) && !grazed ? 6 : f.slanted.includes(p) ? 25 : 12);
    }
    const waiting = new Set(l.routes.filter(r => r.line.kind !== 'loop').flatMap(r => r.path.map(p => at(p.x, p.y))));
    const onTrack = (r: Rect, margin: number, by: number) => {
      for (let y = r.y - margin; y < r.y + r.h + margin; y++) for (let x = r.x - margin; x < r.x + r.w + margin; x++) if (inside(x, y) && (l.view.rail[at(x, y)] || waiting.has(at(x, y)))) dearer(x, y, by);
    };
    for (const id of f.under) onTrack(view.sites.find(s => s.id === id)!.rect, 1, 40);
    for (const r of f.later) onTrack(r, 0, 2);
    for (const p of l.over) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) dearer(Math.floor(p.x) + a, Math.floor(p.y) + b, a || b ? 6 : 15);
    for (const c of l.wall ?? []) dearer(c % cols, Math.floor(c / cols), 40);
    // The line itself ran over the spot it meant a station to have.
    for (const r of l.stations.stranded) for (const c of cells(r, cols)) dearer(c % cols, Math.floor(c / cols), 25);
  }
}

export const better = (a: { badness?: number }, b: { badness?: number }): boolean => (a.badness ?? 0) < (b.badness ?? 0) - 0.01;
const touchedBy = (f: Faults) => f.under.filter(id => !id.startsWith('support-')).length;
// Of railways that are done: in a saved city one that touches no folder's building always goes first.
export const bestOf = (all: Relaid[], movable: boolean): Relaid => all.reduce((a, b) => { const more = movable ? 0 : touchedBy(a.faults) - touchedBy(b.faults); return more > 0 || (!more && better(b, a)) ? b : a; });

export type Relaid = { plan: CityPlan; city: City; faults: Faults; plots: { kept: number; trimmed: number; lost: number }; moved: number; unserved: number; stranded: number; rings: number; crossed: number; over: number; badness?: number };

// rounds: for each of TRIES. A fixed number, so the same city always gets the same railway. only: one of TRIES, when
// each has a thread of its own (layer.ts); the best of those is what all of them here would give. fresh: a new city, whose
// buildings may still move.
export function relay(saved: CityPlan, city: City, town: TownMap, rounds = 6, only?: number, fresh = false): Relaid {
  const drawn = withStreets(saved, city), plan = { ...drawn, lines: untangled(drawn.lines, drawn.sites, dryOn(drawn)) };
  if (!plan.lines.length) return { plan, city, faults: faultsOf(viewOf(plan, city, town), plan.plots, terrainOf(planWorld(plan))), plots: { kept: plan.plots.length, trimmed: 0, lost: 0 }, moved: 0, unserved: 0, stranded: 0, rings: 0, crossed: 0, over: 0 };
  if (plan.laid && plan.rules >= RELAID_RULES) throw Error('this railway was laid again already');
  const world = planWorld(plan), terrain = terrainOf(world), shown = viewOf(plan, city, town);
  // The land kept for a town hall isn't in the view, since nothing stands there yet, but no track or street may take it.
  const view: CityView = { ...shown, sites: [...shown.sites, ...city.sites.filter(s => s.reserved).map(({ id, use, design, kind, name, rect, front, door, district }) => ({ id, use, design, kind, name, rect, front, door, district, level: 0 }))] };
  // Kept for the harbour and the ferries' footpaths. The rest of what was kept clear was the old track and its gravel.
  const oldTrack = new Set([...drawnTrack(plan), ...bedCells(plan)]), tile = (i: number) => Math.floor(Math.floor(i / world.width) / CELL) * plan.cols + Math.floor(i % world.width / CELL);
  const paths = city.ferries.flatMap(f => [...f.approach, ...f.exit]).map(tile), keep = new Set([...city.kept.cells.filter(i => !oldTrack.has(i)), ...paths]);
  const land = { ...landOf(view, plan, terrain, [...keep].filter(i => !plan.road[i])), fixed: !fresh };
  const tries = (only === undefined ? TRIES.map((_, k) => k) : [only]).map(k => new Search(land, TRIES[k]!, k));
  for (const t of tries) {
    for (let n = 0; n < rounds; n++) t.round();
    t.settle();
    for (let n = 0; n < (rounds - 1) * MENDS && t.mend(); n++);
  }
  const search = tries.reduce((a, b) => better(b.best!, a.best!) ? b : a);
  const { stations, routes, laid, streets, view: made, faults } = search.best!;

  const next: CityPlan = { ...plan, rules: RELAID_RULES, road: made.road, rail: made.rail, laid, flyovers: streets.flyovers,
    // A line that called twice at a station, going out and coming back, calls once: where its new track comes to it.
    lines: routes.map(({ line: { calls: _, ...line }, path, curve }: { line: Loop; path: Point[]; curve: Point[] }) => ({ ...line, path, curve, stops: line.kind === 'loop' ? line.stops.filter((s, i, all) => !i || all.lastIndexOf(s) === i) : line.stops })), sites: plan.sites.map((s, i) => ({ ...s, rect: stations.rects.get(i) ?? s.rect })), open: plan.open.slice() };
  // A station's land goes with it.
  const moved = [...stations.rects].filter(([i, r]) => r !== plan.sites[i]!.rect);
  for (const [i] of moved) for (const c of cells(plan.sites[i]!.rect, plan.cols)) next.open[c] = OPEN.none;
  for (const [, r] of moved) for (const c of cells(r, plan.cols)) next.open[c] = OPEN.reserved;
  const track = drawnTrack(next), { plots, ...count } = clearPlots(next, city, new Set([...streets.track, ...track, ...moved.flatMap(([, r]) => cells(r, plan.cols))]));
  next.plots = plots;
  const after: City = { ...city, streets: { built: made.streets.built, upgrades: {} } };
  after.kept = { cells: [...new Set([...keep, ...track])].sort((a, b) => a - b), doors: [...noDoorsOf(next)].sort((a, b) => a - b) };
  // The same rules as ever for the streets' upgrades, on the streets as they are now.
  after.streets.upgrades = upgrade(town, world, next, placementOf(next, after), resultOf(after), after.bridges, after.harbour?.landing, undefined, after.streets.built).at;
  after.crossings = levelCrossingsOf(next, after);
  // Where each station's house goes, for good: streets and buildings to come don't move it.
  next.sites = housed(next, viewOf(next, after, town, true), terrain);
  return { plan: next, city: after, faults, plots: count, moved: moved.length, unserved: stations.unserved, stranded: stations.stranded.length, rings: search.best!.rings, crossed: search.best!.crossed.length, over: search.best!.over.length, badness: search.best!.badness };
}

export function housed(plan: CityPlan, view: CityView, terrain: Terrain): CityPlan['sites'] {
  const spots = [...sceneryOf(view, terrain).houses], stations = plan.sites.filter(s => s.kind === 'station');
  return plan.sites.map(s => { const spot = s.kind === 'station' && spots.find(([v]) => v === view.stations[stations.indexOf(s)]); return spot ? { ...s, house: spot[1] } : s; });
}

// Land for later: a plot with track, a flyover or a new street on it keeps its largest clear part
// that still has a street in front, or goes. Plots somebody has built on stay as they are.
function clearPlots(plan: CityPlan, city: City, track: Set<number>) {
  const { cols } = plan, shut = noDoorsOf(plan), count = { kept: 0, trimmed: 0, lost: 0 }, plots: CityPlot[] = [];
  const faces = (r: Rect, front: CityPlot['front']) => cells(frontage(r, front), cols).some(i => plan.road[i] && !shut.has(i));
  for (const p of plan.plots) {
    const { rect: r } = p, built = city.sites.some(s => overlap(s.rect, r) || overlap(s.lot, r)), blocked = (i: number) => track.has(i) || !!plan.road[i] || !!plan.rail[i];
    if (built || (!cells(r, cols).some(blocked) && faces(r, p.front))) { plots.push(p); count.kept++; continue; }
    let best: CityPlot | undefined;
    const fronts = [p.front, ...STEPS.map(s => s[0]).filter(d => d !== p.front)];
    for (let h = r.h; h >= Math.min(2, r.h); h--) for (let w = r.w; w >= Math.min(2, r.w); w--) for (let y = r.y; y + h <= r.y + r.h; y++) for (let x = r.x; x + w <= r.x + r.w; x++) {
      const rect = { x, y, w, h };
      if (w * h <= (best ? best.rect.w * best.rect.h : 0) || cells(rect, cols).some(blocked)) continue;
      const front = fronts.find(d => faces(rect, d));
      if (front) best = { ...p, rect, front };
    }
    if (best) { plots.push(best); count.trimmed++; } else count.lost++;
  }
  return { plots, ...count };
}
