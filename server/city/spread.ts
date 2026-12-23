// How a grown city fills up (docs/population.md, "Filling up"): plots along the streets it can reach,
// beside those the plan had, flats round its centres, and a ferry its people can get to for every
// island. Every rule for placing a building still holds, and nothing that stands moves.
import { BUILT_SHARE, CELL, OPEN, ROAD, ZONES, type CityPlan, type CityPlot, type Zone } from '../../shared/city/cityPlan.ts';
import { drawnTrack } from '../../shared/city/drawnTrack.ts';
import type { Placement } from '../../shared/city/placement.ts';
import { Grid, STEPS } from '../../shared/city/planGrid.ts';
import { cells, frontage } from '../../shared/city/siteFit.ts';
import type { Terrain } from '../../shared/terrain.ts';
import { clearance } from '../../shared/city/clearance.ts';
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
  const { plan } = p, { cols } = plan, g = new Grid(terrain, terrain.world), out: CityPlot[] = [];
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

// The saved plan with what the city has added since: its side streets and suburbs. Farm plots on
// land that became a suburb are gone.
export function withStreets(plan: CityPlan, city: Pick<City, 'streets'>): CityPlan {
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

// Side streets into city land no street comes near: dead straight, a block apart, each off a street
// in reach and best of all through to another. Only over free land, never over a plot. A track is
// crossed only where it runs dead straight, squarely, and well clear of stations and other tracks.
const CLEAR = 3; // cells a crossing keeps from a station
const LONGEST = 24, SHORTEST = 3, WORTH = 6; // cells, and the building land one must open up
export function sideStreets(p: Placement, terrain: Terrain): number[] {
  const { cols } = p.plan, road = p.plan.road.slice(), g = new Grid(terrain, terrain.world), added: number[] = [];
  const planned = plotted(p);
  const city = (i: number) => { const z = ZONES[p.plan.zone[i]!]; return !!z && FILLED.includes(z); };
  const free = (i: number) => !!g.buildable[i] && !road[i] && !planned.has(i) && !p.plan.rail[i] && !p.occupied.has(i) && !p.protectedCells.has(i) && p.plan.open[i] === OPEN.none && city(i);
  // A street may also run over farmland on its way.
  const passes = (i: number) => free(i) || (!!g.buildable[i] && !road[i] && !planned.has(i) && !p.occupied.has(i) && !p.protectedCells.has(i) && p.plan.open[i] === OPEN.none && p.plan.zone[i] === ZONES.indexOf('farmland'));
  const fronts = (i: number) => STEPS.some(([, dx, dy]) => road[i + dx + dy * cols]);
  // Streets use up building land too: never so much that what stands would be over its zone's share.
  const slack = new Map(FILLED.map(z => [z, Math.floor((p.land.get(z) ?? 0) - (p.used.get(z) ?? 0) / BUILT_SHARE[z][1])]));
  const track = drawnTrack(p.plan), stations = p.plan.sites.filter(s => s.kind === 'station').map(s => s.rect);
  const nearStation = (i: number) => stations.some(r => Math.max(r.x - i % cols, i % cols - r.x - r.w + 1, r.y - Math.floor(i / cols), Math.floor(i / cols) - r.y - r.h + 1) <= CLEAR);
  const crossable = (i: number, ahead: number, beside: number) => !!p.plan.laid && !road[i] && !!g.buildable[i] && !p.occupied.has(i) && p.plan.open[i] !== OPEN.reserved && !nearStation(i) &&
    [-2, -1, 0, 1, 2].every(k => track.has(i + beside * k) && !track.has(i + beside * k + ahead) && !track.has(i + beside * k - ahead) && (!k || !road[i + beside * k]));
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
