// Where a city's airport goes, and how it grows (docs/airport.md).
//
//   its land    kept from the start, for the biggest it can ever be: beside streets the town can
//               reach, clear of everything that stands, the railway, ships and other islands. The main island
//               is made bigger and rounder, so that it lies inside the island (shared/terrain.ts); nothing that is there moves
//   its level   from the project's size, its work and its flights (shared/work.ts, airportLevel): it opens, then grows on the spot
import fs from 'node:fs';
import type { Placement } from '../../shared/city/placement.ts';
import { airportOf, GRANDS, kindOf, KINDS, shapeOf, type AirportKind } from '../../shared/city/airport.ts';
import { Placed, ROAD_UNDER, ROUND_IT, roundOf, sizeOf, widerFor, type AirportSite, type Coast } from '../../shared/city/airportSite.ts';
import { CELL, type CityPlan } from '../../shared/city/cityPlan.ts';
import { bedCells, drawnTrack } from '../../shared/city/drawnTrack.ts';
import { gridOf, Heap, neighbours, type Grid } from '../../shared/city/planGrid.ts';
import { planWorld } from '../../shared/city/planWorld.ts';
import { roadBridgesOf } from '../../shared/city/roadBridges.ts';
import { cells } from '../../shared/city/siteFit.ts';
import { airportLevel } from '../../shared/work.ts';
import { isOnIsle, terrainOf, type Terrain, type World } from '../../shared/terrain.ts';
import type { Rect } from '../../shared/town.ts';
import { clearOfTrack, placementOf } from './grow.ts';
import { hallOf, wayTo, withAirport, withStreets } from './spread.ts';
import { travel } from './rebuild/ferries.ts';
import { gentlePlan } from './railway/gentle.ts';
import { backupStore } from './persistence/backup.ts';
import { loadCity, updateCity } from './persistence/cities.ts';
import { backupDir, inTransaction, openStore, storeFile } from './persistence/store.ts';
import { allWorlds, eventsOf, loadPlan } from './persistence/worlds.ts';
import type { City } from './rebuild/rebuild.ts';

type Grown = { city: City; changes: { kind: string; data: Record<string, unknown> }[] };

const EDGE = 9, ISLES = 11, SHIPS = 5; // cells kept, at least, from the edge of the map, another island, and where ships and ferries go
const RING = 9; //       tiles of land all round it that a good place has
const LOOKED = 70, CHECKED = 8; // places whose island is looked at for one kind of airport, and those looked at closely, best first
const NEXT = 6; //       cells between two such places
const ROUNDER = 220; //  what an island that misses its round shape counts against a place, in cells
const GOOD = 0.84; //    an island this near to its round shape is good enough: no other kind of airport is tried

// Everything that may not lie under it, by cell; and the water that has to stay water.
function takenIn(plan: CityPlan, city: City, g: Grid, terrain: Terrain): { land: Uint8Array; water: Set<number> } {
  const { cols } = plan, land = new Uint8Array(plan.road.length), built = new Set([...city.streets.built, ...plan.outside.map(p => p.y * cols + p.x), ...plan.flyovers?.flatMap(f => f.way) ?? []]), water = new Set<number>(), put = (r: Rect, more = 0) => { for (let y = Math.max(0, r.y - more); y < Math.min(plan.rows, r.y + r.h + more); y++) for (let x = Math.max(0, r.x - more); x < Math.min(cols, r.x + r.w + more); x++) land[y * cols + x] = 1; };
  for (let i = 0; i < land.length; i++) if (built.has(i) || plan.rail[i]) land[i] = 1; // hills and lakes there are levelled
  for (const s of city.sites) { put(s.rect, 1); put(s.lot); }
  for (const s of plan.sites) if (s.kind !== 'airport') put(s.rect, s.kind === 'harbour' ? 6 : 1);
  for (const i of [...drawnTrack(plan), ...bedCells(plan)]) put({ x: i % cols, y: Math.floor(i / cols), w: 1, h: 1 }, 2);
  for (const i of city.kept.cells) land[i] = 1;
  const wet = (x: number, y: number) => { const i = Math.floor(y / CELL) * cols + Math.floor(x / CELL); if (g.sea[i]) water.add(i); };
  for (const f of city.ferries) for (const t of f.water) wet(t % terrain.width, Math.floor(t / terrain.width));
  for (const { from, to } of [...plan.bridges, ...city.bridges]) for (let k = 0; k <= 40; k++) wet((from.x + (to.x - from.x) * k / 40 + 0.5) * CELL, (from.y + (to.y - from.y) * k / 40 + 0.5) * CELL);
  for (const b of roadBridgesOf(city.roadBridges ?? [], cols, terrain, plan.seed)) for (const p of b.line) wet(p.x, p.y);
  if (city.harbour) for (let k = 0; k < 14; k++) wet(city.harbour.landing.x + city.harbour.out.x * k * CELL, city.harbour.landing.y + city.harbour.out.y * k * CELL);
  return { land, water };
}

// The way a ship takes from the harbour out to the edge of the map, well clear of the coasts where it can.
function lane(g: Grid, harbour: number | undefined): number[] {
  if (harbour === undefined || !g.sea[harbour]) return [];
  const { cols, rows } = g, shore = g.distanceTo(i => !g.sea[i]), cost = new Float64Array(g.sea.length).fill(Infinity), from = new Int32Array(g.sea.length).fill(-1), todo = new Heap();
  cost[harbour] = 0; todo.push(0, harbour);
  while (todo.size) {
    const [, i] = todo.pop();
    const x = i % cols, y = Math.floor(i / cols);
    if (!x || !y || x === cols - 1 || y === rows - 1) { const out: number[] = []; for (let k = i; k >= 0; k = from[k]!) out.push(k); return out; }
    for (const j of neighbours(i, cols, cost.length)) { const c = cost[i]! + 1 + 40 / (1 + shore[j]!) ** 2; if (g.sea[j] && c < cost[j]!) { cost[j] = c; from[j] = i; todo.push(c, j); } }
  }
  return [];
}

// The bays that stay open sea: where the ferries and ships go and the road bridges cross. Narrow at the old shore, wider further out.
function baysOf(g: Grid, water: Set<number>): Coast['keep'] {
  const shore = g.distanceTo(i => g.isle[i] === 0), out: Coast['keep'] = [];
  for (const i of [...water].sort((a, b) => shore[b]! - shore[a]!)) {
    const x = (i % g.cols + 0.5) * CELL, y = (Math.floor(i / g.cols) + 0.5) * CELL, r = Math.round(Math.min(64, 7 + shore[i]! * CELL * 0.85));
    if (!out.some(([a, b, q]) => Math.hypot(a - x, b - y) < Math.max(3, Math.min(q, r) * 0.45))) out.push([x, y, r]);
  }
  return out;
}

// How much of its round shape the island fills, 0 to 1, and how far its land goes round the airport. Only the coast is worked out, which is quick.
function filled(world: World, rect: Rect, coast: Coast, map: { width: number; height: number }): number {
  const isle = { ...world, wider: widerFor({ ...rect, ...coast }, { w: map.width, h: map.height }) }, { x, y, r } = coast.round, step = r / 24;
  let all = 0, dry = 0;
  for (let b = -r; b <= r; b += step) for (let a = -r; a <= r; a += step) if (Math.hypot(a, b) < r - 6) { all++; const X = x + a, Y = y + b; if (X > 0 && Y > 0 && X < map.width && Y < map.height && isOnIsle(isle, X, Y)) dry++; }
  // And there is land all round the airport itself.
  let round = 0, lies = 0;
  const X = rect.x * CELL - RING, Y = rect.y * CELL - RING, W = rect.w * CELL + RING * 2, H = rect.h * CELL + RING * 2;
  for (let k = 0; k <= 1.001; k += 0.04) for (const [a, b] of [[X + W * k, Y], [X + W * k, Y + H], [X, Y + H * k], [X + W, Y + H * k]] as const) { round++; if (a > 0 && b > 0 && a < map.width && b < map.height && isOnIsle(isle, a, b)) lies++; }
  return dry / all * (lies / round) ** 4;
}

type Spot = { rect: Rect; turn: number; score: number };
function spotsFor(kind: AirportKind, plan: CityPlan, city: City, g: Grid, taken: ReturnType<typeof takenIn>, near: Float64Array, ships: Float64Array, others: Float64Array, world: World): Spot[] {
  const airport = airportOf(kind, 'garden'), size = sizeOf(airport), { cols, rows } = plan, out: Spot[] = [];
  const sums = (f: (i: number) => number) => { const s = new Int32Array((cols + 1) * (rows + 1)); for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) s[(y + 1) * (cols + 1) + x + 1] = f(y * cols + x) + s[y * (cols + 1) + x + 1]! + s[(y + 1) * (cols + 1) + x]! - s[y * (cols + 1) + x]!; return ({ x, y, w, h }: Rect) => s[(y + h) * (cols + 1) + x + w]! - s[y * (cols + 1) + x + w]! - s[(y + h) * (cols + 1) + x]! + s[y * (cols + 1) + x]!; };
  const block = sums(i => Number(taken.land[i]! || ships[i]! < 1 || others[i]! < ISLES)), lane = sums(i => Number(ships[i]! < SHIPS)), home = plan.centres[0]!.cell;
  const plots = new Uint8Array(plan.road.length); for (const l of plan.plots) for (const i of cells(l.rect, cols)) plots[i] = 1;
  plan.road.forEach((r, i) => { if (r) plots[i] = 1; });
  const planned = sums(i => plots[i]!);
  for (let turn = 0; turn < 4; turn++) {
    const w = turn % 2 ? size.h : size.w, h = turn % 2 ? size.w : size.h;
    for (let y = EDGE; y + h <= rows - EDGE; y++) for (let x = EDGE; x + w <= cols - EDGE; x++) {
      const rect = { x, y, w, h };
      if (block(rect) || lane(rect)) continue;
      const line = new Placed({ kind, shape: 'garden', rect, turn }).street(cols), mid = line[line.length >> 1]!, gap = Math.min(near[line[0]!] ?? Infinity, near[mid] ?? Infinity, near[line.at(-1)!] ?? Infinity);
      if (gap === Infinity) continue;
      // Its street side towards the town, close to it but not in the way of what is planned, and the island no bigger than it must be.
      const cx = x + w / 2, cy = y + h / 2, away = Math.hypot(home.x - cx, home.y - cy) || 1, corner = Math.hypot(Math.abs(cx - world.cx / CELL) + w / 2, Math.abs(cy - world.cy / CELL) + h / 2) + ROUND_IT / CELL, sx = mid % cols - cx, sy = Math.floor(mid / cols) - cy, faces = ((home.x - cx) * sx + (home.y - cy) * sy) / away / (Math.hypot(sx, sy) || 1);
      out.push({ rect, turn, score: gap * 0.5 + Math.max(0, corner - world.radius / CELL) * 1.1 + (0.8 - faces) * 28 + planned(rect) * 0.1 });
    }
  }
  return out.sort((a, b) => a.score - b.score);
}

// Can a ship still get from the harbour out to the edge of the map?
function wayOut({ sea, cols, rows }: Grid, harbour: number | undefined): boolean {
  if (harbour === undefined || !sea[harbour]) return true;
  const seen = new Set([harbour]);
  for (const i of seen) { const x = i % cols, y = Math.floor(i / cols); if (!x || !y || x === cols - 1 || y === rows - 1) return true; for (const j of [i - 1, i + 1, i - cols, i + cols]) if (sea[j]) seen.add(j); }
  return false;
}

// The planned streets from where a way joins them to the first that is built.
function onward({ road, cols }: CityPlan, distance: ArrayLike<number>, used: Set<number>, way: number[]): number[] {
  const sides = (i: number) => [i - 1, i + 1, i - cols, i + cols].filter(j => road[j] && distance[j]! >= 0), out: number[] = [];
  let [at] = way.flatMap(sides).sort((a, b) => distance[a]! - distance[b]!);
  while (at !== undefined && !used.has(at)) { out.push(at); const [next] = sides(at).filter(j => distance[j]! < distance[at!]!).sort((a, b) => distance[a]! - distance[b]!); at = next; }
  return out;
}

// How far a new street would have to go to each cell, over free land and over sea that may become land; never over a track.
function strides(g: Grid, from: (i: number) => boolean, land: Uint8Array, stays: Set<number>): Float64Array {
  const out = new Float64Array(land.length).fill(Infinity), queue: number[] = [];
  for (let i = 0; i < out.length; i++) if (from(i)) { out[i] = 0; queue.push(i); }
  for (const i of queue) for (const j of neighbours(i, g.cols, out.length)) if (out[j] === Infinity && !land[j] && !stays.has(j)) { out[j] = out[i]! + 1; queue.push(j); }
  return out;
}

// Where no way goes round: a street may pass under the planes, where they are high enough (ROAD_UNDER).
function underPlanes(p: Placement, plan: CityPlan, site: Pick<AirportSite, 'kind' | 'shape' | 'rect' | 'turn'>): Placement {
  const placed = new Placed(site), near = new Set(placed.low(plan.cols, plan.rows, ROAD_UNDER));
  for (const i of placed.low(plan.cols, plan.rows)) if (!near.has(i)) p.protectedCells.delete(i);
  clearOfTrack(p, plan);
  return p;
}

// The way from its street side to the streets that are built: its own street, what joins that to a planned one, and on from there.
function wayFrom(plan: CityPlan, city: City, site: Pick<AirportSite, 'kind' | 'shape' | 'rect' | 'turn'>, distance = travel(plan, hallOf(city), city.ferries)): number[] | undefined {
  const line = new Placed(site).street(plan.cols), terrain = terrainOf(planWorld(plan)), after = gridOf(terrain), p = placementOf(plan, city);
  if (!line.every(i => after.buildable[i] && !p.occupied.has(i))) return undefined;
  clearOfTrack(p, plan);
  p.distance = distance;
  const own = (wayTo(p, terrain, site.rect, false, line) ?? wayTo(underPlanes(p, plan, site), terrain, site.rect, false, line))?.way, way = own && [...own, ...onward(plan, p.distance, new Set(city.streets.built), own.length ? own : line)];
  return way?.length ? [...new Set([...way, ...line])] : undefined;
}

// Its land in this city: planned with a new one (shared/city/cityPlan.ts). In an older city it is of the design its seed gives, or, where that finds no room, the next one that does.
export function airportSite(saved: CityPlan, city: City, only?: AirportKind): AirportSite | undefined { // only: the kind somebody wants
  const plan = withStreets(saved, city);
  if (saved.airport && 'kind' in saved.airport) {
    const { x, y, w, h, kind, shape, turn, round, keep } = saved.airport, site = { kind, shape, turn, rect: { x, y, w, h }, coast: { round, keep } }, way = wayFrom(plan, city, site);
    return way && { ...site, way, level: 0, flights: 0 };
  }
  const terrain = terrainOf(planWorld(plan)), g = gridOf(terrain), taken = takenIn(plan, city, g, terrain), hall = hallOf(city);
  const reach = travel(plan, hall, city.ferries), used = new Set(city.streets.built), others = g.distanceTo(i => g.isle[i]! > 0);
  const own = kindOf(plan.seed), shape = shapeOf(plan.seed), all: AirportKind[] = [...KINDS, ...GRANDS], from = all.indexOf(own);
  const { harbour } = city, gate = harbour ? [...taken.water].find(i => i === Math.floor((harbour.landing.y + harbour.out.y * 18) / CELL) * plan.cols + Math.floor((harbour.landing.x + harbour.out.x * 18) / CELL)) : undefined;
  const open = new Set([...taken.water, ...lane(g, gate)]);
  const { world, width, height } = planWorld(plan), ships = g.distanceTo(i => open.has(i)), keep = baysOf(g, open), stays = [...g.sea.keys()].filter(i => g.sea[i] && (ships[i]! < 3 || others[i]! < 7));
  let best: { site: AirportSite; score: number; full: number } | undefined;
  const near = strides(g, i => !!plan.road[i] && reach[i]! >= 0 && plan.isle[i] === 0, taken.land, new Set(stays));
  for (const kind of only ? [only] : [...all.slice(from), ...all.slice(0, from)]) {
    const tried: (Spot & { coast: Coast; full: number })[] = [];
    for (const s of spotsFor(kind, plan, city, g, taken, near, ships, others, world)) {
      if (tried.length >= LOOKED) break;
      if (tried.some(t => t.turn === s.turn && Math.abs(t.rect.x - s.rect.x) + Math.abs(t.rect.y - s.rect.y) < NEXT)) continue; // much the same place
      const coast = { round: roundOf(world, s.rect), keep }, full = filled(world, s.rect, coast, { width, height });
      tried.push({ ...s, coast, full, score: s.score + (1 - full) * ROUNDER });
    }
    let n = 0;
    for (const { rect, turn, coast, full, score } of tried.sort((a, b) => a.score - b.score)) {
      if (n >= CHECKED || (best && best.score <= score)) break;
      n++;
      const site = { kind, shape, rect, turn, coast }, wide = withAirport({ ...plan }, site), way = wayOut(gridOf(terrainOf(planWorld(wide))), gate) ? wayFrom(wide, city, site) : undefined;
      if (way && !(best && best.score <= score + way.length * 0.5)) best = { score: score + way.length * 0.5, full, site: { ...site, way, level: 0, flights: 0 } };
    }
    if (best && best.full >= GOOD) break;
  }
  return best?.site;
}

const filesOf = (city: City) => city.addresses.reduce((n, a) => n + a.files, 0);

// The city with the airport its work, its flights and its size have earned by now. The same city if nothing changed. now: when it begins to
// build, in ms; left out, it stands there already.
export function withAirportLevel(plan: CityPlan, city: City, now?: number): Grown {
  const { airport: had, work } = city;
  if (!had) return { city, changes: [] };
  const flights = Math.max(had.flights, work.flights ?? 0), level = Math.max(had.level, airportLevel({ ...work, flights }, filesOf(city)));
  if (flights === had.flights && level === had.level) return { city, changes: [] };
  if (level === had.level) return { city: { ...city, airport: { ...had, flights } }, changes: [] };
  const { since: _, was: __, ...rest } = had, airport: AirportSite = { ...rest, flights, level, ...(now ? { since: now, was: had.level } : {}) }, next = { ...city, airport };
  if (!had.level) { // it opens: its street is laid
    const { built, added = [] } = city.streets, sorted = (list: number[]) => [...new Set(list)].sort((a, b) => a - b);
    next.streets = { ...city.streets, built: sorted([...built, ...had.way]), added: sorted([...added, ...had.way.filter(i => !plan.road[i])]) };
  }
  return { city: next, changes: [{ kind: 'airport', data: { level, from: had.level } }] };
}

// The city with land kept for its airport from now on.
export function withAirportLand(plan: CityPlan, city: City, only?: AirportKind): City {
  const airport = city.airport ?? airportSite(plan, city, only);
  if (!airport || city.airport) return city;
  return { ...city, airport, kept: { ...city.kept, cells: [...new Set([...city.kept.cells, ...fresh(plan, airport)])].sort((a, b) => a - b) } };
}
const fresh = (plan: CityPlan, { way }: AirportSite) => way.filter(i => !plan.road[i]);

const ON = 'airport-on', OFF = 'airport-off'; // in a city's history
export type AirportTurned = { backup: string; worlds: { name: string; level: number; land: boolean }[] };

// The user's own command: every city gets land for an airport, and a big one its airport at once; or they go again.
export function setAirports(dir: string, on: boolean): AirportTurned {
  const file = storeFile(dir);
  if (!fs.existsSync(file)) throw Error('there are no cities yet: start a project first');
  const db = openStore(file);
  try {
    const backup = backupStore(db, backupDir(dir), { label: on ? 'before-airports' : 'before-airports-off' });
    return { backup, worlds: inTransaction(db, () => allWorlds(db).flatMap(({ id, name }) => {
      const city = loadCity(db, id)!, saved = loadPlan<CityPlan>(db, id)!, plan = gentlePlan(saved, city.sites);
      if (!!city.airport === on) return [];
      if (on) {
        const land = withAirportLand(plan, city), { city: now, changes } = withAirportLevel(plan, land);
        if (now !== city) updateCity(db, id, city, now, [{ kind: ON, data: { kept: city.kept.cells, streets: city.streets } }, ...changes]);
        return [{ name, level: now.airport?.level ?? 0, land: !!now.airport }];
      }
      const { airport, ...rest } = city, before = eventsOf(db, id).findLast(e => e.kind === ON)?.data as { kept: number[]; streets?: City['streets'] } | undefined, own = new Set(fresh(plan, airport!)), had = new Set(before?.kept), low = new Set(withAirport(plan, airport!).low);
      // What was built since on the land that came with it would stand in the sea.
      const sea = gridOf(terrainOf(planWorld(plan))).sea;
      if (city.sites.some(s => own.has(s.door) || cells(s.rect, plan.cols).some(i => sea[i])) || (city.streets.added ?? []).some(i => sea[i] && !own.has(i))) throw Error(`${name} has built on its airport's land or street since: restore the copy in ${backupDir(dir)} instead`);
      // Its street, with the planned streets that were built to reach it, unless somebody has opened onto those since.
      const built = new Set(before?.streets?.built), doors = new Set(city.sites.map(s => s.door)), led = before?.streets ? airport!.way.filter(i => !built.has(i)) : [];
      const went = new Set([...own, ...led.some(i => doors.has(i)) ? [] : led]), gone = (list: number[]) => list.filter(i => !went.has(i));
      updateCity(db, id, city, { ...rest, kept: { ...city.kept, cells: city.kept.cells.filter(i => !own.has(i) && !low.has(i) || had.has(i)) }, streets: { ...city.streets, built: gone(city.streets.built), ...(city.streets.added ? { added: gone(city.streets.added) } : {}) } }, [{ kind: OFF, data: { level: airport!.level } }]);
      return [{ name, level: airport!.level, land: true }];
    })) };
  } finally { db.close(); }
}
