// What an older town already earned, carried into its rebuild. Rules approved 2026-12-22:
//   harbour            the pier takes the spot on the reserved shore where nothing shrinks
//   yards, depot,      keep their size and model, on free land near the same thing as before
//   structures
//   bridges            may be up to EARNED_BRIDGE cells long (shared/city/cityPlan.ts)
//   street upgrades    earned again on the new streets, from the kept district levels
//   railway            a building under the drawn track moves, and no other (offTheTrack)
// The folders, their sites and their parking are placed first and never move for the rest.
import { withAvenues } from '../../town/avenues.ts';
import type { Design } from '../../../shared/city/catalogue.ts';
import { CELL, OPEN, type BridgeSite, type CityPlan, type Isles, type Site, type Zone } from '../../../shared/city/cityPlan.ts';
import type { Choice, Placement } from '../../../shared/city/placement.ts';
import { Heap } from '../../../shared/city/planGrid.ts';
import { walks } from '../../../shared/city/selection.ts';
import { cells } from '../../../shared/city/siteFit.ts';
import { grownTo, harbourOf, pavedOf, PIER_LENGTH, planHarbour, type Harbour } from '../../../shared/harbour.ts';
import { cellMiddle, cellOf, planOf, ROAD, type Character, type MasterPlan } from '../../../shared/masterPlan.ts';
import { LANDMARKS_FOR, STRUCTURES_FOR } from '../../../shared/modernLooks.ts';
import { terrainOf, type Terrain } from '../../../shared/terrain.ts';
import { isLandmark, yardsOf, type Point, type Rect, type TownMap, type Way } from '../../../shared/town.ts';
import { drawnTrack } from '../../../shared/city/drawnTrack.ts';
import { CHARACTER } from '../../../shared/city/scenery.ts';
import { railCrossings, treatments, verdictOf } from '../../../shared/city/railCrossings.ts';
import { crossings, neighbours, type Crossing } from './ferries.ts';
import { recount } from './districts.ts';
import { frontageLots } from './frontage.ts';
import { parking } from './parking.ts';
import type { compare, Draft } from './addresses.ts';

const DETOUR = 17; // cells further to reach land that suits it (the older towns' 50 tiles)
const OUT = { N: { x: 0, y: -1 }, E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 } };

// The plan's bridges the agents have really built: every cell of the crossing has a street.
export function builtBridges(town: TownMap): Isles[] {
  if (!town.world.modern) return [];
  const built = new Set(town.roads.flatMap(w => w.points.map(p => { const c = cellOf(p); return c.x + ',' + c.y; })));
  return planOf(town, terrainOf(town)).bridges.filter(b => span(b.from, b.to).every(c => built.has(c.x + ',' + c.y))).map(b => b.isles);
}

function span(from: Point, to: Point) {
  const n = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  return Array.from({ length: n + 1 }, (_, k) => ({ x: from.x + (to.x - from.x) * k / n, y: from.y + (to.y - from.y) * k / n }));
}

// As many as were built, each from an island already joined to home: between the same islands
// where the plan has that bridge, else the plan's next one.
export function keepBridges(old: Isles[], plan: Pick<CityPlan, 'bridges'>) {
  const now: BridgeSite[] = [], joined = new Set([0]);
  const same = (b: BridgeSite) => old.some(o => b.isles.every(i => o.includes(i)));
  while (now.length < old.length) {
    const open = plan.bridges.filter(b => !now.includes(b) && joined.has(b.isles[0]));
    const next = open.find(same) ?? open[0];
    if (!next) break;
    now.push(next);
    joined.add(next.isles[1]);
  }
  return { old, now, lost: old.length - now.length };
}

type Result = ReturnType<typeof compare>;
export type Place = { id: string; name: string; old: string; suits: Zone[]; site?: Choice };

export function carry({ town, world, plan }: Pick<Draft, 'world' | 'plan'> & { town: TownMap }, result: Result) {
  const city = result.city.copy(), terrain = terrainOf(world);
  const harbour = placeHarbour(town, plan, terrain, city, result.links);
  const places = placeAll(town, plan, city, result);
  const bridges = keepBridges(builtBridges(town), plan);
  const links = harbour?.ferries ?? result.links;
  const { moved, final } = offTheTrack(town, plan, terrain, city, result, places);
  const streets = upgrade(town, world, plan, city, { ...final, links }, bridges.now, harbour?.landing);
  const meetings = railCrossings(plan, terrain, doorsOf(city), streets.built);
  return { city, harbour, links, places, bridges, streets, moved, final, crossings: treatments(plan, meetings) };
}

// ---- The railway -----------------------------------------------------------

const doorsOf = (city: Placement) => new Set([...city.sites.values()].map(s => s.door));

// Approved 2026-12-22. Only buildings under the drawn track move. An address that already opens
// onto a crossing keeps it, but no new one may, nor onto a road bridge over the track or its ramps.
function offTheTrack(town: TownMap, plan: CityPlan, terrain: Terrain, city: Placement, result: Result, places: Place[]) {
  const track = drawnTrack(plan), moved: { id: string; name: string; from: Choice; to?: Choice }[] = [];
  const under = [...city.sites].filter(([, s]) => cells(s.rect, plan.cols).some(i => track.has(i)))
    .sort(([a], [b]) => Number(b.startsWith('structure-')) - Number(a.startsWith('structure-'))); // they free land for folders
  for (const i of track) city.protectedCells.add(i);
  plan.road.forEach((r, i) => { if (r && (plan.rail[i] || track.has(i))) city.noDoors.add(i); });
  for (const m of railCrossings(plan, terrain, doorsOf(city), new Set())) if (verdictOf(m) === 'bridge') for (const i of m.over) city.noDoors.add(i);
  const plots = city.lots;
  city.lots = [...plots, ...frontageLots(city, terrain)]; // the small street-front lots, as before
  for (const [id, from] of under) {
    const to = city.move(id), place = places.find(p => p.id === id);
    if (to && place) place.site = to;
    moved.push({ id, name: place?.name ?? result.folders.find(f => f.id === id)?.path ?? id, from, to });
  }
  city.lots = plots;
  const at = new Set(moved.filter(m => m.to).map(m => m.id));
  const folders = result.folders.map(f => {
    if (!at.has(f.host)) return f;
    const site = city.sites.get(f.host)!;
    return { ...f, target: site.lot.district, destination: f.destination.id === f.host ? { ...f.destination, door: site.door } : f.destination };
  });
  // A moved building's parking is found again. Everyone else's stays.
  const old = result.parkingReview!, stay = old.links.filter(l => !at.has(l.building)), lots = new Map(old.lots);
  const demand = result.folders.filter(f => f.host === f.id && at.has(f.id)).map(f => ({ id: f.id, level: f.level,
    edits: result.folders.reduce((n, g) => n + (g.host === f.id && g.status !== 'Parent' ? g.edits : 0), 0) }));
  const again = parking(city, terrain, demand, lots);
  const links = [...stay, ...again.links], integrated = new Set([...old.integrated, ...again.integrated]);
  for (const id of lots.keys()) if (!links.some(l => l.lot === id)) { city.release(id); lots.delete(id); }
  const parkingReview = { links, lots, integrated, missing: [...old.missing.filter(id => !at.has(id)), ...again.missing],
    waiting: new Set([...[...old.waiting].filter(id => !at.has(id)), ...again.waiting]) };
  return { moved, final: { ...result, city, folders, parkingReview, progress: recount(town.levels?.districts ?? {}, folders) } };
}

// ---- Harbour ---------------------------------------------------------------

export const sizeOf = (h: Harbour) => ({ piers: h.piers.length, berths: h.berths.length });

export function placeHarbour(town: TownMap, plan: CityPlan, terrain: Terrain, city: Placement, links: Crossing[]) {
  const design = town.harbour, site = plan.sites.find(s => s.kind === 'harbour');
  if (!town.harbourAt || !design || !site?.facing) return undefined;
  const out = OUT[site.facing], level = town.levels!.harbour;
  const old = [level, 4].map(l => sizeOf(harbourOf({ ...town, levels: { ...town.levels!, harbour: l } })!));
  const r = { x: site.rect.x * CELL, y: site.rect.y * CELL, w: site.rect.w * CELL, h: site.rect.h * CELL };
  const width = out.x ? r.h : r.w, middle = Math.floor(width / 2);
  const options = [];
  for (let k = 0; k < width; k++) {
    const landing = out.x ? { x: r.x + Math.floor(r.w / 2), y: r.y + k } : { x: r.x + k, y: r.y + Math.floor(r.h / 2) };
    for (let n = 0; n < r.w + r.h && !terrain.isSea(landing.x + out.x, landing.y + out.y); n++) { landing.x += out.x; landing.y += out.y; }
    if (!terrain.isSea(landing.x + out.x * PIER_LENGTH, landing.y + out.y * PIER_LENGTH)) continue;
    const grown = [level, 4].map(l => planHarbour(terrain, terrain, landing, out, grownTo(design, l)));
    const taken = footprint(grown[1]!, site, plan, terrain, city);
    if (!taken) continue;
    const now = grown.map(sizeOf);
    const lost = now.reduce((n, s, i) => n + Math.max(0, old[i]!.berths - s.berths) + Math.max(0, old[i]!.piers - s.piers), 0);
    options.push({ landing, out, old, now, lost, taken, off: Math.abs(k - middle) });
  }
  // Nothing lost first, then the biggest at level 4, then nearest the middle of the site.
  options.sort((a, b) => a.lost - b.lost || b.now[1]!.berths - a.now[1]!.berths || a.off - b.off);
  const home = plan.centres[0]!.cell, cellAt = (i: number) => Math.floor(i / terrain.width / CELL) * plan.cols + Math.floor(i % terrain.width / CELL);
  for (const best of options) {
    // A ferry whose route runs through the harbour goes round it, clear of every building.
    const moved = links.some(l => [...l.approach, ...l.water, ...l.exit].some(i => best.taken.has(i)));
    const ferries = moved ? crossings(plan, terrain, home.y * plan.cols + home.x, (i, cell) => best.taken.has(i) || city.occupied.has(cell)) : links;
    if (ferries.length < links.length) continue;
    for (const i of best.taken) if (!terrain.isWater(i % terrain.width, Math.floor(i / terrain.width))) city.protectedCells.add(cellAt(i));
    for (const l of ferries) for (const i of [...l.approach, ...l.exit]) city.protectedCells.add(cellAt(i));
    return { ...best, ferries, moved };
  }
}

// Every tile of the full-grown harbour and its ships' water, or none if a street, the railway, a
// building or another site is in the way.
function footprint(h: Harbour, site: Site, plan: CityPlan, terrain: Terrain, city: Placement) {
  const out = new Set<number>(), s = site.rect, paved = pavedOf(h, true);
  for (let y = h.area.y; y < h.area.y + h.area.h; y++) for (let x = h.area.x; x < h.area.x + h.area.w; x++) {
    if (!paved.has(x + ',' + y) && !terrain.isSea(x, y)) continue; // spare land behind the quay
    if (x < 0 || y < 0 || x >= plan.cols * CELL || y >= plan.rows * CELL) return undefined;
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), i = cy * plan.cols + cx;
    if (plan.road[i] || plan.rail[i] || city.occupied.has(i)) return undefined;
    if (!(cx >= s.x && cy >= s.y && cx < s.x + s.w && cy < s.y + s.h) && plan.open[i] === OPEN.reserved) return undefined;
    out.add(y * terrain.width + x);
  }
  return out;
}

// ---- Yards, depot and structures -------------------------------------------

const hallOf = (result: Pick<Result, 'folders'>) => result.folders.find(f => !f.path)!.host;
const cellsOf = (r: Rect) => [Math.ceil((r.w + 2) / CELL), Math.ceil((r.h + 2) / CELL)] as const; // with the tile of lot round it

// only: the ids to place, when a saved city gets what its town has built since.
export function placeAll(town: TownMap, plan: CityPlan, city: Placement, result: Pick<Result, 'folders'>, only?: Set<string>) {
  const hall = city.sites.get(hallOf(result))!;
  const wanted: { place: Place; size: number; go: () => Choice | undefined }[] = [];
  const industrial: string[] = STRUCTURES_FOR.industrial;
  const add = (id: string, name: string, rect: Rect, sideways: boolean, from: number, suits: Zone[], yard = false, heavy = false, apart = false) => {
    if (only && !only.has(id)) return;
    const [w, h] = cellsOf(rect);
    const design = { id, name, kind: name, collection: 'carried', width: sideways ? h : w, depth: sideways ? w : h } as Design;
    const place: Place = { id, name, old: w + ' × ' + h, suits };
    wanted.push({ place, size: w * h, go: () => {
      const d = walks(plan, from);
      return city.facility(id, design, c => d[c.door]! < 0 || (yard && c.lot.front !== 'S') ? undefined :
        // A yard may settle for nearer land. Anything else takes land that suits it if there is any,
        // and industrial things have only farmland to fall back on.
        heavy && c.lot.zone !== 'farmland' && !suits.includes(c.lot.zone) ? undefined : [yard || suits.includes(c.lot.zone) ? 0 : 1, d[c.door]! + (suits.includes(c.lot.zone) ? 0 : DETOUR) + (apart ? crowding(city, name, c.rect) : 0), c.lot.rect.w * c.lot.rect.h]);
    } });
  };
  const zones = (fits: (c: Character) => boolean) => (Object.keys(CHARACTER) as Zone[]).filter(z => fits(CHARACTER[z]));
  // Yards near the hall. Their gates are on the south side, so their street is too.
  for (const { kind, rect } of yardsOf(town)) if (rect.w) {
    add('yard-' + kind, { testing: 'Testing ground', farmland: 'Farm yard', pasture: 'Pasture' }[kind], rect, false, hall.door,
      zones(c => (c === 'farmland') !== (kind === 'testing')), true);
  }
  // The depot where the outside road comes in, on any land but homes.
  const head = plan.outside[0];
  if (town.depot) add('depot', 'Depot', town.depot.rect, 'EW'.includes(town.depot.front), head ? head.y * plan.cols + head.x : hall.door,
    zones(c => c !== 'suburb'));
  // Each structure near the folder that earned it: every third, in the order they went up.
  const byPath = new Map(result.folders.map(f => [f.path, f])), built = town.buildings;
  town.structures.forEach((s, i) => {
    const folder = byPath.get(built[Math.min(built.length - 1, i * 3)]?.folder ?? '') ?? byPath.get('')!; // the hall, if that folder is gone
    const near = city.sites.get(folder.host)!;
    const kinds = (isLandmark(s.kind) ? LANDMARKS_FOR : STRUCTURES_FOR) as Record<Character, string[]>;
    add('structure-' + i, words(s.kind), s.rect, 'EW'.includes(s.front ?? 'S'), near.door, zones(c => kinds[c].includes(s.kind)), false, industrial.includes(s.kind), true);
  });
  // The biggest first: they have the fewest places to go.
  for (const w of wanted.slice().sort((a, b) => b.size - a.size)) w.place.site = w.go();
  return wanted.map(w => w.place);
}

// Two fountains side by side look silly: how much further one may walk to a place with none like it near by.
const APART = 14, SPREAD = 8; // cells between two of a kind; cells of walking for each one it lacks
function crowding(city: Placement, name: string, r: Rect): number {
  let sum = 0;
  for (const [id, s] of city.sites) if (id.startsWith('structure-') && s.design.kind === name) sum += Math.max(0, APART - Math.hypot(r.x - s.rect.x, r.y - s.rect.y)) * SPREAD;
  return sum;
}

const words = (kind: string) => { const s = kind.replace(/^modern/, '').replace(/([A-Z])/g, ' $1').trim().toLowerCase(); return s[0]!.toUpperCase() + s.slice(1); };

// ---- Streets ---------------------------------------------------------------

export function tallyUpgrades(town: Pick<TownMap, 'streetUpgrades'>) {
  const out: Record<string, number> = {};
  for (const u of Object.values(town.streetUpgrades ?? {})) out[u.kind] = (out[u.kind] ?? 0) + 1;
  return out;
}

// From the roots to every street cell: which one it is reached from.
function shortest(plan: CityPlan, roots: number[]): Map<number, number> {
  const parent = new Map(roots.map(i => [i, i]));
  for (const i of parent.keys()) for (const j of neighbours(i, plan.cols, plan.road.length)) if (plan.road[j] && !parent.has(j)) parent.set(j, i);
  return parent;
}

// The same, but a cell in use counts for little and one that opens a new crossing for a lot.
function alongStreets(plan: CityPlan, roots: number[], used: Set<number>): Map<number, number> {
  const parent = new Map<number, number>(), cost = new Map(roots.map(i => [i, 0])), heap = new Heap(), track = drawnTrack(plan);
  for (const i of roots) { parent.set(i, i); heap.push(0, i); }
  while (heap.size) {
    const [c, i] = heap.pop();
    if (c > cost.get(i)!) continue;
    for (const j of neighbours(i, plan.cols, plan.road.length)) {
      const next = c + (used.has(j) ? 0.2 : track.has(j) || plan.rail[j] ? 13 : 1);
      if (!plan.road[j] || next >= (cost.get(j) ?? Infinity)) continue;
      cost.set(j, next); parent.set(j, i); heap.push(next, j);
    }
  }
  return parent;
}

// Where the railway was laid round the city (railway/relay.ts), a new way follows streets in use as
// long as it can, so it seldom opens another crossing.
const waysFrom = (plan: CityPlan, roots: number[], used: number[]) => plan.laid ? alongStreets(plan, roots, new Set(used)) : shortest(plan, roots);

// The street cells from new doors to the hall, or to the ferry on an island.
export function streetsTo(plan: CityPlan, roots: number[], doors: number[], used: number[]): Set<number> {
  const parent = waysFrom(plan, roots, used), out = new Set<number>();
  for (const door of doors) for (let i: number | undefined = door; i !== undefined && !out.has(i); i = parent.get(i)) out.add(i);
  return out;
}

// The streets the rebuilt town uses, then the same upgrade rules the older towns have (server/town/avenues.ts).
// earlier: upgrades already built. They stay, whatever has become busier since. used: streets in
// use before.
export function upgrade(town: TownMap, world: Draft['world'], plan: CityPlan, city: Placement, result: Pick<Result, 'folders' | 'links' | 'progress'>, bridges: BridgeSite[], landing?: Point,
  earlier?: TownMap['streetUpgrades'], used: number[] = []) {
  const at = (i: number) => ({ x: i % plan.cols, y: Math.floor(i / plan.cols) });
  const index = (p: Point) => p.y * plan.cols + p.x;
  const hall = city.sites.get(hallOf(result))!;
  const parent = waysFrom(plan, [hall.door, ...result.links.map(l => l.to)], used);
  const roads: Way[] = [], built = new Set<number>();
  const street = (from: number) => {
    const way = [from];
    while (!built.has(from) && parent.get(from) !== from && parent.has(from)) { built.add(from); from = parent.get(from)!; way.push(from); }
    built.add(from);
    if (way.length > 1) roads.push({ points: way.map(i => cellMiddle(at(i))) });
  };
  const doors = [...city.sites.values()].map(s => s.door);
  for (const door of doors) street(door);
  // And to the ferry of every island somebody is on, at both ends: a boat nobody can walk to takes nobody.
  const lived = new Set(doors.map(d => plan.isle[d]!));
  for (const l of result.links) if (lived.has(plan.isle[l.to]!)) { street(l.from); street(l.to); }
  for (const b of bridges) { street(index(b.to)); street(index(b.from)); }
  if (plan.outside[0]) street(index(plan.outside[0]));
  if (landing) {
    const p = cellOf(landing), gap = (i: number) => Math.hypot(i % plan.cols - p.x, Math.floor(i / plan.cols) - p.y);
    street([...parent.keys()].reduce((a, b) => gap(b) < gap(a) ? b : a));
  }
  const tiles = (r: Rect) => ({ x: r.x * CELL, y: r.y * CELL, w: r.w * CELL, h: r.h * CELL });
  // No widening or junction upgrade on a level crossing: only main roads get them.
  const raised = plan.flyovers?.flatMap(f => f.way) ?? [], road = plan.road.map((r, i) => r && plan.rail[i] ? ROAD.street : r);
  for (const i of raised) road[i] = ROAD.street;
  const kept = [...plan.parks, ...raised.map(i => ({ ...at(i), w: 1, h: 1 })), ...plan.sites.map(s => s.rect), ...[...plan.rail.keys()].filter(i => plan.rail[i]).map(i => ({ ...at(i), w: 1, h: 1 })),
    ...[...city.sites.values()].map(s => s.rect), ...[...city.protectedCells].map(i => ({ ...at(i), w: 1, h: 1 }))];
  const master: MasterPlan = {
    cols: plan.cols, rows: plan.rows, flavour: 'mixed', start: plan.centres[0]!.cell, district: plan.district, isle: plan.isle,
    districts: plan.districts.map(d => ({ id: d.id, isle: d.isle, character: CHARACTER[d.zone], seed: d.seed, cells: d.cells })),
    road, bridges: plan.bridges, ferried: plan.ferried, outside: plan.outside,
    plots: [...plan.plots.map(p => p.rect), ...kept].map(r => ({ rect: tiles(r), district: 0, character: 'city', front: 'S' })),
  };
  const nowhere = { x: 0, y: 0, w: 0, h: 0 };
  const next = withAvenues({
    ...town, world: world.world, width: world.width, height: world.height, buildings: [], structures: [], cleared: [], testingGround: nowhere, farmland: nowhere, pasture: nowhere,
    depot: undefined, roads, paths: doors.map(d => ({ points: [cellMiddle(at(d))] })), streetUpgrades: earlier,
    levels: { ...town.levels!, districts: Object.fromEntries(result.progress.districts.map(d => [d.id, d.level])) },
  }, master);
  return { built, old: tallyUpgrades(town), now: tallyUpgrades(next), at: next.streetUpgrades ?? {} };
}
