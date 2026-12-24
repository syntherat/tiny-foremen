// How a grown city fills up (docs/population.md, "Filling up"): plots along the streets it can reach,
// beside those the plan had, flats round its centres, and a ferry its people can get to for every
// island. Every rule for placing a building still holds, and nothing that stands moves.
import { BUILT_SHARE, CELL, OPEN, ROAD, ZONES, type CityPlan, type CityPlot, type Zone } from '../../shared/city/cityPlan.ts';
import { drawnTrack } from '../../shared/city/drawnTrack.ts';
import type { Placement } from '../../shared/city/placement.ts';
import { gridOf, Heap, type Grid, STEPS } from '../../shared/city/planGrid.ts';
import { cells, frontage } from '../../shared/city/siteFit.ts';
import type { Dir } from '../../shared/masterPlan.ts';
import type { Rect } from '../../shared/town.ts';
import { clearance } from '../../shared/city/clearance.ts';
import { isDeepStrictEqual } from 'node:util';
import { planWorld } from '../../shared/city/planWorld.ts';
import { terrainOf, type Terrain } from '../../shared/terrain.ts';
import { Placed, type Coast } from '../../shared/city/airportSite.ts';
import { noise } from '../../shared/noise.ts';
import { streetsTo } from './rebuild/carry.ts';
import { crossings, travel } from './rebuild/ferries.ts';
import type { City } from './rebuild/rebuild.ts';

const FILLED: Zone[] = ['downtown', 'commercial', 'urbanResidential', 'residential', 'entertainment', 'education', 'waterfront'];
const SIZES = [[1, 1], [2, 1], [1, 2], [2, 2], [3, 2], [2, 3]] as const; // along the street, back from it
const WORKS: Partial<Record<Zone, readonly (readonly [number, number])[]>> = { industrial: [[3, 2], [4, 3], [5, 3], [5, 4]], farmland: [[2, 2], [3, 2], [3, 3]] };
const ROUND_CENTRE = 16; // cells: homes this near a centre may be flats
const QUAY = 10; //         tiles a ferry keeps from the harbour

export const hallOf = (city: City) => (city.sites.find(s => s.id === city.addresses.find(a => !a.folder)?.id) ?? city.sites.find(s => s.reserved)!).door;

// The land of the plan's own plots, but for those no street in reach leads to: the railway cut them off.
const plotted = (p: Placement) => new Set(p.plan.plots.filter(l => cells(frontage(l.rect, l.front), p.plan.cols).some(i => p.distance[i]! >= 0)).flatMap(l => cells(l.rect, p.plan.cols)));

// Free land along the streets, as plots of every small size. They overlap: a building holds the one it takes.
// works: industrial land and the land along country lanes too, in the sizes factories and farms need.
export function streetPlots(p: Placement, terrain: Terrain, flats: boolean, works = false): CityPlot[] {
  const { plan } = p, { cols } = plan, g = gridOf(terrain), out: CityPlot[] = [];
  const planned = plotted(p);
  const central = (i: number) => flats && plan.centres.some(({ cell: c }) => Math.hypot(i % cols - c.x, Math.floor(i / cols) - c.y) <= ROUND_CENTRE);
  const free = (i: number) => !planned.has(i) && !!g.buildable[i] && plan.open[i] === OPEN.none && !plan.road[i] && !plan.rail[i] && !p.occupied.has(i) && !p.protectedCells.has(i);
  if (flats) for (const l of plan.plots) if (l.zone === 'residential' && central(l.rect.y * cols + l.rect.x)) out.push({ ...l, zone: 'urbanResidential' });
  for (let i = 0; i < plan.zone.length; i++) {
    const zone = ZONES[plan.zone[i]!];
    const sizes = zone && (FILLED.includes(zone) ? SIZES : works ? WORKS[zone] : undefined);
    if (!zone || !sizes || plan.district[i]! < 0 || !free(i)) continue;
    const { x, y } = g.point(i);
    for (const [front, dx, dy] of STEPS) {
      const street = i + dx + dy * cols;
      if (!g.inside({ x: x + dx, y: y + dy }) || !plan.road[street] || p.distance[street]! < 0) continue;
      for (const [along, back] of sizes) {
        const rect = { x: x - Math.max(0, dx) * (back - 1), y: y - Math.max(0, dy) * (back - 1), w: dx ? back : along, h: dx ? along : back };
        const area = g.cellsOf(rect);
        if (!area || !area.every(j => free(j) && plan.zone[j] === plan.zone[i])) continue;
        for (const as of zone === 'residential' && central(i) ? ['urbanResidential', zone] as const : [zone]) {
          const lot = { rect, front, zone: as, district: plan.district[i]! };
          p.infill.add(lot);
          out.push(lot);
        }
      }
    }
  }
  return out;
}

// Farmland that became city: a cell, its zone (as in ZONES) and the district it joined.
export type Suburb = [cell: number, zone: number, district: number];

// The plan with the land of its airport, kept for that alone, on a main island made bigger all round: most of the new land is
// farmland, which the city may spread over like any other, with woods between.
const WOODS = 0.36, WOOD = 9; // how much of it stays wild, and how long a wood is, in cells
const widened = new WeakMap<CityPlan, CityPlan>();
export function withAirport(plan: CityPlan, site: Placed['site'] & { coast: Coast }): CityPlan {
  const rect = { ...site.rect, ...site.coast };
  const had = widened.get(plan);
  if (had && isDeepStrictEqual(had.airport, rect)) return had;
  if (plan.airport) return plan;
  const next: CityPlan = { ...plan, airport: rect, low: new Placed(site).low(plan.cols, plan.rows) }, world = planWorld(next), g = gridOf(terrainOf(world)), own = new Set(new Placed(site).land(plan.cols));
  next.isle = plan.isle.map((isle, i) => isle < 0 ? g.isle[i]! : isle);
  // What was wild shore and now lies inland is land like any other, and so is where its street will run.
  const was = gridOf(terrainOf(planWorld(plan))), old = was.distanceTo(i => !!was.sea[i]), now = g.distanceTo(i => !!g.sea[i]), front = new Set(new Placed(site).street(plan.cols));
  next.open = plan.open.map((o, i) => own.has(i) ? OPEN.reserved : o === OPEN.natural && g.buildable[i] && (front.has(i) || (old[i]! < 3 && now[i]! >= 3)) ? OPEN.none : o);
  next.zone = plan.zone.slice(); next.open = next.open.slice();
  const farm = ZONES.indexOf('farmland'), wild = (i: number) => noise(Math.floor(i % plan.cols / WOOD), Math.floor(i / plan.cols / WOOD), plan.seed + 433) < WOODS;
  for (let i = 0; i < next.zone.length; i++) if (was.sea[i] && !own.has(i) && g.buildable[i] && g.isle[i] === 0) { next.zone[i] = farm; next.open[i] = !front.has(i) && (now[i]! < 3 || wild(i)) ? OPEN.natural : OPEN.none; }
  next.road = plan.road.map((r, i) => own.has(i) ? ROAD.none : r); // streets planned there, but never built
  next.plots = plan.plots.filter(l => !cells(l.rect, plan.cols).some(i => own.has(i)));
  widened.set(plan, next);
  return next;
}

// The saved plan with its airport's land and what the city has added since: its side streets and suburbs. Farm plots on
// land that became a suburb are gone.
export function withStreets(saved: CityPlan, city: Pick<City, 'streets' | 'airport'>): CityPlan {
  const plan = city.airport ? withAirport(saved, city.airport) : saved;
  const { added = [], suburbs = [] } = city.streets;
  if (added.every(i => plan.road[i]) && suburbs.every(([i, z]) => plan.zone[i] === z)) return plan;
  const road = plan.road.slice(), zone = plan.zone.slice(), district = plan.district.slice(), now = new Set(suburbs.map(s => s[0]));
  for (const i of added) road[i] ||= ROAD.street;
  for (const [i, z, d] of suburbs) { zone[i] = z; district[i] = d; }
  return { ...plan, road, zone, district, plots: now.size ? plan.plots.filter(l => !cells(l.rect, plan.cols).some(i => now.has(i))) : plan.plots };
}

// A big city spreads over the farmland round it, a ring at a time: mostly homes, with blocks of
// flats and shops among them. A strip of farms stays along the coast, and everything that is no
// farmland (villages, forest, parks, what somebody has built on) stays as it is.
const RING = 10, COAST = 4, BLOCK = 7; // cells
export function suburbsOf(p: Placement): Suburb[] {
  const { plan } = p, { cols } = plan, n = plan.zone.length, out: Suburb[] = [];
  const sides = (i: number) => [i - cols, i + cols, ...(i % cols ? [i - 1] : []), ...(i % cols < cols - 1 ? [i + 1] : [])].filter(j => j >= 0 && j < n);
  const from = (start: number[], most: number, through: (i: number) => boolean) => {
    const steps = new Map(start.map(i => [i, 0]));
    for (const [i, k] of steps) if (k < most) for (const j of sides(i)) if (!steps.has(j) && through(j)) steps.set(j, k + 1);
    return steps;
  };
  const land = (i: number) => plan.isle[i]! >= 0, all = Array.from({ length: n }, (_, i) => i);
  const coast = from(all.filter(i => !land(i)), COAST, land);
  const homes = all.filter(i => { const z = ZONES[plan.zone[i]!]; return !!z && FILLED.includes(z) && plan.district[i]! >= 0; });
  const near = from(homes, RING, land), kept = new Set([...p.sites.values()].flatMap(c => [...cells(c.lot.rect, cols), ...cells(c.rect, cols)]));
  const districts = homes.length ? plan.districts : [], farm = ZONES.indexOf('farmland');
  // The district of a kind whose land is nearest: suburbs belong to it and grow with it.
  const seeds = new Map<string, number[]>();
  for (const i of homes) if (i % 3 === 0) { const k = ZONES[plan.zone[i]!] + ':' + plan.isle[i]; seeds.set(k, [...seeds.get(k) ?? [], i]); }
  const joined = (i: number, zone: Zone) => {
    let best = -1, gap = Infinity;
    for (const j of seeds.get(zone + ':' + plan.isle[i]) ?? []) { const d = Math.abs(j % cols - i % cols) + Math.abs(Math.floor(j / cols) - Math.floor(i / cols)); if (d < gap && districts[plan.district[j]!]?.zone === zone) { gap = d; best = plan.district[j]!; } }
    return best;
  };
  const blocks = new Map<string, [Zone, number] | undefined>();
  for (const i of near.keys()) {
    if (plan.zone[i] !== farm || plan.open[i] !== OPEN.none || plan.road[i] || plan.rail[i] || coast.has(i) || kept.has(i)) continue;
    if (!clearance(plan, p.zones, i, 'residential', 'House')) continue;
    const bx = Math.floor(i % cols / BLOCK), by = Math.floor(i / cols / BLOCK), key = `${bx},${by},${plan.isle[i]}`;
    if (!blocks.has(key)) {
      const roll = noise(bx, by, plan.seed + 401);
      blocks.set(key, ([roll < 0.12 ? 'commercial' : roll < 0.4 ? 'urbanResidential' : 'residential', 'residential', 'urbanResidential'] as Zone[]).map(z => [z, joined(i, z)] as [Zone, number]).find(([, d]) => d >= 0));
    }
    const to = blocks.get(key);
    if (to) out.push([i, ZONES.indexOf(to[0]), to[1]]);
  }
  return out;
}

// How many cells of a zone may still become street.
const slackOf = (p: Placement, z: Zone) => Math.floor((p.land.get(z) ?? 0) - (p.used.get(z) ?? 0) / BUILT_SHARE[z][1]);

// Where no new street may go: it would join a flyover, which only its own two ends do.
const besideFlyovers = (plan: CityPlan) => new Set(plan.flyovers?.flatMap(f => f.way.flatMap(i => STEPS.map(([, dx, dy]) => i + dx + dy * plan.cols))));

// Where a street may cross the track.
function crossings90(p: Placement, g: Grid, road: ArrayLike<number>, track: Set<number>) {
  const { cols } = p.plan, stations = p.plan.sites.filter(s => s.kind === 'station').map(s => s.rect);
  const nearStation = (i: number) => stations.some(r => Math.max(r.x - i % cols, i % cols - r.x - r.w + 1, r.y - Math.floor(i / cols), Math.floor(i / cols) - r.y - r.h + 1) <= CLEAR);
  return (i: number, ahead: number, beside: number) => !!p.plan.laid && !road[i] && !!g.buildable[i] && !p.occupied.has(i) && p.plan.open[i] !== OPEN.reserved && !nearStation(i) &&
    [-2, -1, 0, 1, 2].every(k => track.has(i + beside * k) && !track.has(i + beside * k + ahead) && !track.has(i + beside * k - ahead) && (!k || !road[i + beside * k]));
}

// The street a building needs that stands where none in reach comes (docs/utilities.md): from its own
// side to the nearest street in reach, with as few bends as can be, along streets the railway cut off
// where there are any, and rather round a plot than over it. It runs along the whole front of the land, so
// that lorries can stop at the door; touching: where no front is free for that, it only ends at one. Nothing where no way is free.
export type Access = { way: number[]; front?: Dir };
const BEND = 2, OVER_PLOT = 3, BESIDE = 2, CROSSES = 10, OLD = 0.4; // what each counts for, beside a cell of new street
export function wayTo(p: Placement, terrain: Terrain, rect: Rect, touching = false, line?: number[]): Access | undefined { // line: the street cells it needs, whatever its sides

  // Never over land a zone can't spare: then round that zone.
  // (A cell of track it crosses takes none: counted, a full zone would be found over and over, without end.)
  const track = drawnTrack(p.plan);
  for (const full = new Set(ZONES.filter(z => slackOf(p, z) <= 0));;) {
    const found = wayRound(p, terrain, rect, full, touching, line), over = found && ZONES.filter(z => !full.has(z) && found.way.filter(i => !track.has(i) && ZONES[p.plan.zone[i]!] === z).length > slackOf(p, z));
    if (!over?.length) return found;
    for (const z of over) full.add(z);
  }
}

function wayRound(p: Placement, terrain: Terrain, rect: Rect, full: Set<Zone>, touching: boolean, need?: number[]): Access | undefined {
  const { plan } = p, { cols, road } = plan, g = gridOf(terrain), track = drawnTrack(plan), planned = plotted(p), crossable = crossings90(p, g, road, track), own = new Set(need ? [] : cells(rect, cols));
  const raised = besideFlyovers(plan);
  const free = (i: number) => !!g.buildable[i] && !full.has(ZONES[plan.zone[i]!]!) && !road[i] && !raised.has(i) && !plan.rail[i] && !track.has(i) && !p.occupied.has(i) && !p.protectedCells.has(i) && (plan.open[i] === OPEN.none || plan.open[i] === OPEN.buffer) && !own.has(i);
  const joins = (i: number) => !!road[i] && !p.noDoors.has(i), there = (i: number) => joins(i) && p.distance[i]! >= 0;
  type Step = { i: number; way: number; cost: number; from?: Step; front?: Dir; done?: boolean };
  const best = new Map<string, number>(), open = new Heap(), steps: Step[] = [], put = (s: Step) => open.push(s.cost, steps.push(s) - 1);
  const reach = (i: number, way: number, cost: number, from?: Step) => { const k = i + '/' + way; if (cost < (best.get(k) ?? Infinity)) { best.set(k, cost); put({ i, way, cost, ...(from ? { from, ...(from.front ? { front: from.front } : {}) } : {}) }); } };
  const price = (i: number, beside: number) => road[i] ? OLD : 1 + (planned.has(i) ? OVER_PLOT : 0) + (road[i + beside] || road[i - beside] ? BESIDE : 0);
  if (!touching) for (const [front, dx, dy] of need ? STEPS.slice(0, 1) : STEPS) {
    const line = need ?? cells(frontage(rect, front), cols), along = need ? Math.abs(need[1]! - need[0]!) : Math.abs(dy) + Math.abs(dx) * cols;
    if (!line.every(i => free(i) || joins(i))) continue;
    for (const [list, by] of [[line, along], [line.toReversed(), -along]] as const) {
      const way = STEPS.findIndex(([, ax, ay]) => ax + ay * cols === by);
      const last = list.reduce<Step | undefined>((from, i) => ({ i, way, front, cost: (from?.cost ?? 0) + price(i, along === 1 ? cols : 1), ...(from ? { from } : {}) }), undefined)!;
      put({ ...last, done: line.some(there) });
    }
  } else for (const [front, dx, dy] of STEPS) for (const i of cells(frontage(rect, front), cols)) if (free(i) || joins(i)) for (const [n, [, ax, ay]] of STEPS.entries()) if (ax !== -dx || ay !== -dy) reach(i, n, price(i, ay + ax * cols));
  while (open.size) {
    const now = steps[open.pop()[1]]!;
    if (now.cost > (best.get(now.i + '/' + now.way) ?? Infinity)) continue;
    if (now.done || there(now.i)) { const out: number[] = []; for (let s: Step | undefined = now; s; s = s.from) if (!road[s.i]) out.push(s.i); return { way: out, ...(now.front ? { front: now.front } : {}) }; }
    for (const [n, [, dx, dy]] of STEPS.entries()) {
      const [, wx, wy] = STEPS[now.way]!, ahead = dx + dy * cols, beside = dy + dx * cols, i = now.i + ahead;
      if (dx === -wx && dy === -wy) continue;
      const cost = now.cost + (n === now.way ? 0 : BEND);
      if (free(i) || joins(i)) reach(i, n, cost + price(i, beside), now);
      // Straight over a track, and on.
      else if (!p.noDoors.has(now.i) && crossable(i, ahead, beside) && free(i + ahead)) reach(i + ahead, n, cost + CROSSES, { i, way: n, cost, from: now });
    }
  }
  return undefined;
}

// Side streets into city land no street comes near: dead straight, a block apart, each off a street
// in reach and best of all through to another. Only over free land, never over a plot. A track is
// crossed only where it runs dead straight, squarely, and well clear of stations and other tracks.
const CLEAR = 3; // cells a crossing keeps from a station
const LONGEST = 24, SHORTEST = 3, WORTH = 6; // cells, and the building land one must open up
export function sideStreets(p: Placement, terrain: Terrain): number[] {
  const { cols } = p.plan, road = p.plan.road.slice(), g = gridOf(terrain), added: number[] = [];
  const planned = plotted(p);
  const city = (i: number) => { const z = ZONES[p.plan.zone[i]!]; return !!z && FILLED.includes(z); };
  const raised = besideFlyovers(p.plan);
  const free = (i: number) => !!g.buildable[i] && !road[i] && !planned.has(i) && !p.plan.rail[i] && !raised.has(i) && !p.occupied.has(i) && !p.protectedCells.has(i) && p.plan.open[i] === OPEN.none && city(i);
  // A street may also run over farmland on its way.
  const passes = (i: number) => free(i) || (!!g.buildable[i] && !road[i] && !raised.has(i) && !planned.has(i) && !p.occupied.has(i) && !p.protectedCells.has(i) && p.plan.open[i] === OPEN.none && p.plan.zone[i] === ZONES.indexOf('farmland'));
  const fronts = (i: number) => STEPS.some(([, dx, dy]) => road[i + dx + dy * cols]);
  // Streets use up building land too: never so much that what stands would be over its zone's share.
  const slack = new Map(FILLED.map(z => [z, slackOf(p, z)]));
  const track = drawnTrack(p.plan), crossable = crossings90(p, g, road, track);
  const joins = (i: number) => !!road[i] && !p.noDoors.has(i);
  const starts = [...road.keys()].filter(i => road[i] && p.distance[i]! >= 0 && joins(i));
  for (;;) {
    let best: { way: number[]; score: number } | undefined;
    for (const from of starts) for (const [, dx, dy] of STEPS) {
      const ahead = dx + dy * cols, beside = dy + dx * cols, way: number[] = [], opened = new Set<number>();
      let score = 0;
      for (let i = from + ahead; way.length < LONGEST; i += ahead) {
        if (joins(i) && way.length >= SHORTEST) score = opened.size + 8; // it goes through
        if (track.has(i) && way.length && crossable(i, ahead, beside) && passes(i + ahead)) { way.push(i); continue; }
        if (!passes(i) || road[i + beside] || road[i - beside]) break;
        if ((slack.get(ZONES[p.plan.zone[i]!]!) ?? Infinity) < way.length + 1) break;
        way.push(i);
        // Ground for buildings on both sides, two deep.
        for (const s of [beside, -beside]) for (const k of [1, 2]) { const j = i + s * k; if (!free(j)) break; if (!fronts(j)) opened.add(j); }
        if (road[i + ahead] && !joins(i + ahead)) break;
        if (way.length >= SHORTEST) score = opened.size;
        if (score >= WORTH && opened.size >= way.length && (!best || score / (way.length + 3) > best.score)) best = { way: [...way], score: score / (way.length + 3) };
      }
      if (score >= WORTH + 8 && way.length >= SHORTEST && opened.size >= way.length && (!best || score / (way.length + 3) > best.score)) best = { way: [...way], score: score / (way.length + 3) };
    }
    if (!best) return added;
    for (const i of best.way) { road[i] = ROAD.street; added.push(i); starts.push(i); const z = ZONES[p.plan.zone[i]!]!; if (slack.has(z)) slack.set(z, slack.get(z)! - 1); }
  }
}

// A ferry whose landing no street leads to any more gets another landing, if the shore has one.
export function joinFerries(plan: CityPlan, city: City, terrain: Terrain): City {
  const hall = hallOf(city), before = travel(plan, hall, city.ferries);
  if (city.ferries.every(f => before[f.to]! >= 0)) return city;
  const taken = new Set([...city.sites.flatMap(s => cells(s.rect, plan.cols)), ...drawnTrack(plan)]), { width } = terrain, quay = city.harbour?.landing;
  const found = crossings(plan, terrain, hall, (tile, cell) => taken.has(cell) || (!!quay && Math.hypot(tile % width - quay.x, Math.floor(tile / width) - quay.y) < QUAY));
  const doors = (island: number) => city.sites.filter(s => plan.isle[s.door] === island).map(s => s.door);
  const ferries = city.ferries.map(f => {
    if (before[f.to]! >= 0) return f;
    const other = found.find(o => o.island === f.island);
    // It has to serve everybody the old one did.
    if (!other) return f;
    const now = travel(plan, hall, [other]);
    return doors(f.island).every(d => now[d]! >= 0) ? other : f;
  });
  if (ferries.every((f, i) => f === city.ferries[i])) return city;
  const after = travel(plan, hall, ferries), moved = ferries.filter((f, i) => f !== city.ferries[i]);
  const roots = [hall, ...ferries.map(f => f.to)], ways = [...streetsTo(plan, [hall], moved.map(f => f.from).filter(i => after[i]! >= 0), city.streets.built), ...streetsTo(plan, roots, moved.flatMap(f => doors(f.island)), city.streets.built)];
  const paths = moved.flatMap(f => [...f.approach, ...f.exit]).map(i => Math.floor(Math.floor(i / width) / CELL) * plan.cols + Math.floor(i % width / CELL)).filter(i => !plan.road[i]);
  return { ...city, ferries, streets: { ...city.streets, built: [...new Set([...city.streets.built, ...ways])].sort((a, b) => a - b) }, kept: { ...city.kept, cells: [...new Set([...city.kept.cells, ...paths])].sort((a, b) => a - b) } };
}
