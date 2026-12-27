// The part of a saved plan and city that the page draws (shared/city/view.ts).
import { withStreets } from './spread.ts';
import { type CityPlan } from '../../shared/city/cityPlan.ts';
import type { CityView } from '../../shared/city/view.ts';
import type { TownMap } from '../../shared/town.ts';
import { planWorld } from '../../shared/city/planWorld.ts';
import type { AirportSite, ViewAirport } from '../../shared/city/airportSite.ts';
import { CAPACITY, capacityOf } from '../../shared/city/capacity.ts';
import { catalogue } from '../../shared/city/catalogue.ts';
import type { City } from './rebuild/rebuild.ts';
import { booksOf, opening } from '../../shared/city/money.ts';
import { noise } from '../../shared/noise.ts';
import { railAge } from '../../shared/city/railAge.ts';
import { GARDEN } from '../../shared/city/scenery.ts';
import { stillOld } from '../../shared/city/starters.ts';
import { towerOf } from '../../shared/city/towers.ts';
import { joinedUp, reachOf, type Piece } from './railway/reach.ts';
import { stationKey, stationNames } from './stationNames.ts';
import { placesOf } from './support.ts';
import { smallGardens } from './choices.ts';

const room = (...of: Parameters<typeof capacityOf>) => {
  const { need, ...people } = capacityOf(...of);
  return { ...people, ...(need ? { need } : {}) };
};

// The low designs a grown city's centre outgrows. Bigger ones are tall enough as they are.
const SMALL = new Set(catalogue.filter(d => d.width * d.depth <= 6 && d.minLevel <= 2).map(d => d.id));

const REACH = 0.55; // cells from a station's land to the middle of a track that serves it (0.5 where it runs right beside)

// Worked out once for a railway: every change of the city asks for it.
const finished = new WeakMap<object, NonNullable<CityPlan['laid']>>();
function finishedOf(laid: NonNullable<CityPlan['laid']>): NonNullable<CityPlan['laid']> {
  const had = finished.get(laid), now = had ?? joinedUp(laid);
  if (!had) finished.set(laid, now);
  return now;
}

// The railway as far as the city has built it (shared/city/railAge.ts), and what is still to come.
// Only one laid round its city grows: an older plan's is there from the start.
function railwayOf(saved: CityPlan, city: City, level: number, whole: boolean): Pick<CityView, 'lines' | 'stations' | 'later' | 'routes' | 'ends'> & { bridges: CityView['crossings'] } {
  const plan = saved.laid ? { ...saved, laid: finishedOf(saved.laid) } : saved;
  const bridges = plan.flyovers?.map(f => ({ cells: f.way.slice(f.climb[0], -f.climb[1]), verdict: 'bridge', ...f })) ?? [];
  const names = stationNames(plan, city), stations = plan.sites.flatMap((s, i) => s.kind === 'station' ? [{ i, name: names.get(i)!, rect: s.rect, routes: plan.lines.flatMap((l, n) => l.stops.includes(i) ? [n] : []), ...(s.house ? { house: s.house } : {}) }] : []);
  const routes = (open: (line: number) => boolean) => plan.lines.map(({ name, colour, stops }, n) => ({ name, colour, stops: open(n) ? new Set(stops).size : 0 }));
  if (!plan.laid || whole) return { bridges, routes: routes(() => true), stations: stations.map(({ i: _, ...s }) => s),
    lines: plan.laid?.map(({ curve, tracks, line }) => ({ curve, tracks, path: [], laid: true, ...(line === undefined ? {} : { route: line }) })) ?? plan.lines.map(({ curve, tracks, path }, route) => ({ curve, tracks, path, route })) };
  const age = railAge(plan, level), tracksOf = (line?: number) => line === undefined ? 2 : age.line[line] ?? 2;
  const reach = reachOf(plan, age), line = (l: Piece) => ({ curve: l.curve, tracks: l.tracks, path: [], laid: true, ...(l.line === undefined ? {} : { route: l.line }) });
  const lines = reach.open.map(line);
  const met = new Set(lines.flatMap(l => l.curve.flatMap(p => [-0.34, 0, 0.34].flatMap(a => [-0.34, 0, 0.34].map(b => Math.floor(p.y + b) * plan.cols + Math.floor(p.x + a))))));
  // A stop whose own bit of track belongs to a later line opens with that one.
  const reached = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => lines.some(l => l.curve.some(p => Math.max(x - p.x, p.x - x - w, y - p.y, p.y - y - h) < REACH));
  const sorted = stations.map(({ i, ...s }) => { const a = age.station.get(i)!; return { s, opened: a.opened, stage: s.name === 'Central' || level >= 3 || reached(s.rect) ? a.stage : undefined }; }).sort((a, b) => a.opened - b.opened), crossed = (c: { cells: number[] }) => c.cells.some(i => met.has(i));
  const there = new Set(sorted.flatMap(({ s, stage }) => stage === undefined ? [] : [s.rect]));
  return { lines, ends: reach.ends, routes: plan.lines.map(({ name, colour, stops }, n) => ({ name, colour, stops: tracksOf(n) ? new Set(stops.filter(s => there.has(plan.sites[s]!.rect))).size : 0, ...(reach.ways[n] ? { way: { ...reach.ways[n]!, tracks: tracksOf(n) as 1 | 2 } } : {}) })), bridges: bridges.filter(crossed), stations: sorted.flatMap(({ s, stage }) => stage === undefined ? [] : [{ ...s, stage }]),
    later: { lines: reach.later.map(line), crossings: bridges.filter(c => !crossed(c)), stations: sorted.flatMap(({ s, stage }) => stage === undefined ? [s] : []) } };
}

const airportView = ({ way: _, ...a }: AirportSite): ViewAirport => a as ViewAirport;

// The city with a name for every station its railway has reached. Those it had, it keeps.
export function withNames(plan: CityPlan, city: City, level: number): City {
  const fresh = railwayOf(plan, city, level, false).stations.filter(s => s.name !== 'Central' && !city.stations?.[stationKey(s.rect)]);
  return fresh.length ? { ...city, stations: { ...city.stations, ...Object.fromEntries(fresh.map(s => [stationKey(s.rect), s.name])) } } : city;
}

// A new city while its railway is still being laid (worker.ts): the same land, streets and buildings, with no track or stations yet,
// as they may still move.
export function viewBeforeRailway(plan: CityPlan, city: City, town: Parameters<typeof viewOf>[2]): CityView {
  const { ends: _, routes: __, later: ___, ...view } = viewOf(plan, city, town);
  return { ...view, rail: new Uint8Array(view.rail.length), lines: [], stations: [], crossings: [], unlaid: true };
}

// whole: with all of its railway, whatever the city's level.
export function viewOf(saved: CityPlan, city: City, town: Pick<TownMap, 'name' | 'world' | 'harbour' | 'levels'>, whole = false): CityView {
  const plan = withStreets(saved, city);
  const { bridges, ...railway } = railwayOf(plan, city, town.levels?.town ?? 0, whole);
  const { world, width, height } = planWorld(plan);
  const level = new Map(placesOf(city).map(p => [p.id, p.level]));
  for (const a of city.addresses) if (a.how === 'own') level.set(a.site, a.level);
  const folders = new Map<string, City['addresses']>();
  for (const a of [...city.addresses].sort((a, b) => Number(b.how === 'own') - Number(a.how === 'own'))) folders.set(a.site, [...folders.get(a.site) ?? [], a]);
  const districts = new Map(city.districts.map(d => [d.id, d.level]));
  // What the city's age still leaves old (shared/city/starters.ts). Its door's district is the one behind it.
  const hall = (city.sites.find(s => s.id === city.addresses.find(a => !a.folder)?.id) ?? city.sites.find(s => s.reserved) ?? city.sites[0])?.rect;
  const age = { edits: city.work.total, across: plan.cols + plan.rows };
  const gardens = smallGardens(city.sites);
  const lookOf = (s: City['sites'][number]): { design: string; name: string; kind?: string } => {
    if (s.kind === GARDEN) return { design: s.design, name: GARDEN };
    if (gardens.has(s.id)) return { design: s.design, name: GARDEN, kind: GARDEN };
    const { x, y, w, h } = s.rect, district = plan.district[y * plan.cols + x]!, sideways = s.front === 'E' || s.front === 'W';
    const old = hall && stillOld({ kind: s.kind, w: sideways ? h : w, d: sideways ? w : h, level: level.get(s.id) ?? 0, zone: plan.districts[district]?.zone ?? '', districtLevel: districts.get(district) ?? 0,
      away: Math.abs(x + w / 2 - hall.x - hall.w / 2) + Math.abs(y + h / 2 - hall.y - hall.h / 2), luck: noise(s.door, 211, plan.seed) }, age);
    if (old) return { design: old.id, name: old.name };
    // What its work, and the city's, have made taller.
    const tall = SMALL.has(s.design) && towerOf({ kind: s.kind, w: sideways ? h : w, d: sideways ? w : h, level: level.get(s.id) ?? 0, zone: plan.districts[district]?.zone ?? '', x: x + w / 2, y: y + h / 2, door: s.door }, plan.centres, city.work.total, plan.seed);
    return tall ? { design: tall.id, name: tall.name } : { design: s.design, name: s.name };
  };
  const view: CityView = {
    name: town.name, world, width, height, cols: plan.cols, rows: plan.rows,
    road: plan.road, rail: plan.rail, open: plan.open, zone: plan.zone, district: plan.district, isle: plan.isle,
    zones: plan.districts.map(d => d.zone), levels: plan.districts.map(d => districts.get(d.id) ?? 0),
    ...railway,
    outside: plan.outside, bridges: city.bridges, ...(city.roadBridges?.length ? { roadBridges: city.roadBridges } : {}), streets: city.streets, ...(city.bays?.length ? { bays: city.bays } : {}), ...(city.hydrants?.length ? { hydrants: city.hydrants } : {}),
    ferries: city.ferries.map(({ from, to, approach, water, exit }) => ({ from, to, approach, water, exit })),
    crossings: [...city.crossings.map(({ cells, verdict }) => ({ cells, verdict })), ...bridges],
    sites: city.sites.filter(s => !s.reserved).map(s => ({ s, ...lookOf(s) })).map(({ design, name, s: { id, use, rect, front, door, district, ...s }, kind = s.kind }) => ({
      id, use, design, name, kind, rect, front, door, district, level: level.get(id) ?? 0,
      ...(folders.has(id) ? { folders: folders.get(id)!.map(({ folder, level, edits, files }) => ({ path: folder, level, edits, files })) } : {}),
      ...(CAPACITY[kind] ? { people: room(kind, rect.w * rect.h, level.get(id) ?? 0) } : {}),
    })),
    ...(city.harbour && town.harbour ? { harbour: { ...city.harbour, design: town.harbour, level: town.levels?.harbour ?? 1 } } : {}),
    ...(city.airport ? { airport: airportView(city.airport) } : {}),
    townLevel: town.levels?.town ?? 0, savings: city.savings ?? 0,
    ...(city.savings === undefined ? { guessed: true as const } : {}), ...(city.utilities ? { utilities: true as const } : {}),
  };
  if (view.guessed) view.savings = opening(booksOf(view), city.work.total);
  return view;
}
