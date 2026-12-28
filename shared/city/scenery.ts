// What stands where in a new city, worked out from its view, as the plan has it (not turned):
// street pieces, stations, ferry landings, fields, and the land nothing wild may grow on.
// Plain data in and out. client/city draws it, from any side.
import { grownTo, pavedOf, planHarbour, type Harbour } from '../harbour.ts';
import type { Character, Dir, MasterPlan } from '../masterPlan.ts';
import { crossingsOf, deckTiles, roundBends, type Bend, type Crossing } from '../modernBridges.ts';
import { CITY_TRACTOR, DOCK_LOOKS, GARDENS, lookOfStructure, YARD_LOOKS, type ModernLook } from '../modernLooks.ts';
import { BAY_PICTURES, layBays } from './bays.ts';
import { gateOf, openGates } from './parking.ts';
import { TURN_OF } from './turned.ts';
import { streetPiece, ROAD_PIECES, STREET_PICTURES, streetsOf, type Street } from '../modernRoads.ts';
import { noise } from '../noise.ts';
import type { Terrain } from '../terrain.ts';
import type { ModernStructureKind, Point, Rect, RoadUpgrade, TownMap, Way, YardKind } from '../town.ts';
import { now as there } from './airport.ts';
import { placedAt, type ViewAirport } from './airportSite.ts';
import { CELL, OPEN, type Zone } from './cityPlan.ts';
import { flyover, type Flyover } from './flyover.ts';
import { filled } from './pond.ts';
import { joinedOver, roadBridgesOf, WIDE, type RoadBridge } from './roadBridges.ts';
import { seaBridgesOf, type SeaBridge } from './seaBridges.ts';
import { closeUp, forecourtOf, type Ground, type HouseSpot } from './forecourt.ts';
import { landingsOf, type Landing, type Sailing } from './landings.ts';
import { laidTrack, loop, type Run } from './laidTrack.ts';
import { coursesOf, railsOf } from './rails.ts';
import { dense } from './drawnTrack.ts';
import { junctionsOf, postJunctions, RULE_PICTURES, type Junction } from './junctions.ts';
import { crossingsOf as barriersOf, CROSSING_POSTS, postCrossings, type Crossing as LevelCrossing } from './barriers.ts';
import { BUS_PICTURES, freeFor, planBuses, postStops, type BusPlan } from './buses.ts';
import { HYDRANT_PICTURES, layHydrants } from './hydrants.ts';
import { Lanes } from './lanes.ts';
import { levelCrossings } from './levelCrossings.ts';
import { mooredIn, type Moored } from './ships.ts';
import { signalsOf, type Signal } from './signals.ts';
import { fitsDirt } from './starters.ts';
import { lookOf, stationOf, type StationPiece } from './stations.ts';
import type { CityView, ViewSite } from './view.ts';
import { smooth } from './walking.ts';

export const CHARACTER: Record<Zone, Character> = {
  downtown: 'city', commercial: 'city', civic: 'city', entertainment: 'city', education: 'city', waterfront: 'city',
  urbanResidential: 'suburb', residential: 'suburb', industrial: 'industrial', village: 'village', farmland: 'farmland',
};
const STEP: Record<Dir, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const CLIMB = 3; // cells a road takes to rise over the railway, where there's room

export type Piece = { id: string; turn: number; x: number; y: number }; // a picture on its middle, in tiles
export type Field = { rect: Rect; crop: number; alongX: boolean };
export type Scenery = {
  streets: Street[];
  ways: Map<number, number[]>; // every street cell, bridges too, and the cells it runs on into
  bridges: Crossing[];
  bends: Bend[]; //      where a street turns a corner over water
  harbour?: Harbour;
  flyovers: Flyover[]; //        roads over the railway
  railCells: number[]; // street cells the railway crosses on the level
  barriers: LevelCrossing[]; // and where their barriers stand
  buses: BusPlan; //      the bus lines and their stops
  track: Run[]; //        the railway, in tiles
  rails: Run[]; //        the same as it is painted, with its switches (rails.ts)
  ends: { at: Point; to: Point }[]; // its buffer stops, in tiles
  stations: StationPiece[];
  houses: Map<CityView['stations'][number], HouseSpot>; // where each station's house went
  fronts: Set<number>; //  the cells before them: squares, streets and car parks
  signals: Signal[]; //   the railway's
  junctions: Junction[]; // who goes first where streets meet
  seaBridges: SeaBridge[]; // the railway's over the sea; none on an older plan's
  roadBridges: RoadBridge[]; // from island to island (roadBridges.ts)
  landings: Landing[];
  sailings: Sailing[]; // each ferry's: what sails, and its way
  moored: Moored[]; //    ships in the harbour
  fields: Field[];
  airport?: ViewAirport; // and what stands there now
  stone: Point[]; //      tiles paved up to the harbour, where a street stops
  bare: Uint8Array; //    per tile: 1 where nothing wild grows
};

const tiles = (r: Rect): Rect => ({ x: r.x * CELL, y: r.y * CELL, w: r.w * CELL, h: r.h * CELL });

export function sceneryOf(v: CityView, land: Terrain): Scenery {
  const terrain = filled(land, v);
  const at = (i: number) => ({ x: i % v.cols, y: Math.floor(i / v.cols) });
  const cell = (x: number, y: number) => x >= 0 && y >= 0 && x < v.cols && y < v.rows ? y * v.cols + x : -1;
  const middle = (c: Point) => ({ x: c.x * CELL + 1, y: c.y * CELL + 1 });
  const built = new Set([...v.streets.built, ...v.outside.map(c => cell(c.x, c.y))].filter(i => i >= 0));
  const later = v.later ?? { lines: [], stations: [], crossings: [] };
  // Land is kept for all of the railway, the part still to come too, so nothing moves when it opens.
  const allLines = [...v.lines, ...later.lines], track = trackCells({ lines: allLines, cols: v.cols }), running = later.lines.length ? trackCells(v) : track;
  const laid = laidTrack(v.lines), finished = later.lines.length ? laidTrack(allLines) : laid;
  const touch = (runs: Run[]) => { const out = new Set<number>(); for (const l of runs) for (const q of l.points) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) out.add(cell(Math.floor((q.x + dx) / CELL), Math.floor((q.y + dy) / CELL))); return out; };
  const touched = touch(finished), crossed = finished === laid ? touched : touch(laid); // also where the track only clips a cell's corner

  // The stations: their houses go where a street can reach them, with a car park.
  const taken = new Set<number>(), take = (r: Rect) => { for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) taken.add(cell(x, y)); };
  for (const s of v.sites) take(s.rect);
  for (const s of [...v.stations, ...later.stations]) take(s.rect);
  // The road bridges over the sea: their land is theirs, and each end is one more arm of the street it meets.
  const roadBridges = roadBridgesOf(v.roadBridges ?? [], v.cols, terrain, v.world.seed, v.lines.some(l => l.laid) ? seaBridgesOf(laid, terrain, v.townLevel, v.world.seed) : []), stubs = new Set(roadBridges.flatMap(b => b.stubs));
  for (const b of roadBridges) for (const i of b.cells) taken.add(i);
  const flat = (i: number) => {
    const p = at(i);
    for (let y = p.y * CELL; y < p.y * CELL + CELL; y++) for (let x = p.x * CELL; x < p.x * CELL + CELL; x++) if (terrain.isWater(x, y) || terrain.isHill(x, y)) return false;
    return true;
  };
  const hilly = (i: number) => { const m = middle(at(i)); return terrain.isHill(m.x, m.y); };
  const dry = (i: number) => { const m = middle(at(i)); return !terrain.isWater(m.x, m.y) && !terrain.isHill(m.x, m.y); };
  // A flyover is no street to a station, nor is the strip along it free: nothing joins it half way.
  const raised = new Set([...v.crossings, ...later.crossings].flatMap(c => c.verdict === 'bridge' ? c.way ?? [] : [])), along = new Set<number>();
  for (const i of raised) { const p = at(i); for (const j of [cell(p.x, p.y - 1), cell(p.x + 1, p.y), cell(p.x, p.y + 1), cell(p.x - 1, p.y)]) if (!built.has(j)) along.add(j); }
  const offFlyovers = (i: number) => !raised.has(i) && !along.has(i);
  const ground: Ground = {
    pond: i => offFlyovers(i) && v.isle[i]! >= 0 && !taken.has(i) && !touched.has(i) && v.open[i] !== OPEN.park && v.open[i] !== OPEN.reserved && !hilly(i),
    cols: v.cols, rows: v.rows, street: i => built.has(i) && !raised.has(i), planned: i => offFlyovers(i) && v.road[i] !== 0 && !taken.has(i) && dry(i),
    free: i => offFlyovers(i) && !taken.has(i) && !touched.has(i) && v.open[i] !== OPEN.park && v.open[i] !== OPEN.reserved && flat(i),
  };
  const look = lookOf(v.world.seed), stations: StationPiece[] = [];
  const onRails = (r: Rect) => finished.some(l => { const half = l.double ? 0.86 : 0.3; return l.points.some(q => q.x > r.x - half && q.x < r.x + r.w + half && q.y > r.y - half && q.y < r.y + r.h + half); });
  const houses: Scenery['houses'] = new Map(), fronts: Scenery['fronts'] = new Set();
  const avenues: { cells: number[]; alongX: boolean }[] = [];
  const approaches: { from: number[]; grade: number; around: number }[] = [], gates: number[] = [], spare = new Set<number>(); // spare: a station's own land nothing ever stands on
  const around = (r: Rect) => { const out: number[] = []; for (let x = r.x; x < r.x + r.w; x++) out.push(cell(x, r.y - 1), cell(x, r.y + r.h)); for (let y = r.y; y < r.y + r.h; y++) out.push(cell(r.x - 1, y), cell(r.x + r.w, y)); return out; };
  closeUp(ground, built, new Set(v.outside.map(c => cell(c.x, c.y))));
  const upgrades: Record<string, RoadUpgrade> = { ...v.streets.upgrades };
  for (const s of [...v.stations].sort((a, b) => Number(b.name === 'Central') - Number(a.name === 'Central'))) {
    const court = forecourtOf(s.rect, i => track.has(i), ground, s.name === 'Central', s.house);
    if (court) houses.set(s, { at: court.at, long: court.long, side: court.side, form: court.form });
    const stage = s.stage ?? 4;
    stations.push(...stationOf(s.rect, i => track.has(i), v.cols, look, court, stage, i => running.has(i), i => ground.free(i) && !built.has(i), onRails));
    const grown = stationOf(s.rect, i => track.has(i), v.cols, look, court, 4, i => running.has(i), i => ground.free(i) && !built.has(i), onRails).map(p => p.rect);
    for (let y = s.rect.y; y < s.rect.y + s.rect.h; y++) for (let x = s.rect.x; x < s.rect.x + s.rect.w; x++) {
      if (!touched.has(cell(x, y)) && flat(cell(x, y)) && !grown.some(p => p.x < (x + 1) * CELL && p.x + p.w > x * CELL && p.y < (y + 1) * CELL && p.y + p.h > y * CELL)) spare.add(cell(x, y));
    }
    for (const p of stations) if (p.rect.w === CELL && p.rect.h === CELL) taken.add(cell(p.rect.x / CELL, p.rect.y / CELL));
    if (!court) continue;
    for (const p of stations.slice(-99)) if (/-(hall|central)$/.test(p.id)) take({ x: p.rect.x / CELL, y: p.rect.y / CELL, w: p.rect.w / CELL, h: p.rect.h / CELL });
    for (const i of [...court.square.flat(), ...court.garden, ...court.streets]) fronts.add(i);
    if (court.parking) {
      const { id, rect, turn } = court.parking, r = tiles(rect);
      take(rect);
      for (let y = rect.y; y < rect.y + rect.h; y++) for (let x = rect.x; x < rect.x + rect.w; x++) fronts.add(cell(x, y));
      gates.push(gateOf(id, r, turn, v.cols));
      if (stage >= 2) stations.push({ id, turn, x: r.x + r.w / 2, y: r.y + r.h / 2, rect: r }); // nobody comes by car before
    }
    for (const i of court.streets) built.add(i);
    if (court.avenue.length > 2) avenues.push({ cells: court.avenue, alongX: s.rect.w < s.rect.h });
    // The square: trees and benches by the doors, taxis and the bus along the street.
    for (const i of court.garden) { const p = tiles({ ...at(i), w: 1, h: 1 }); taken.add(i); if (stage >= 2) stations.push({ id: `station-${look.id}-square`, turn: 0, x: p.x + p.w / 2, y: p.y + p.h / 2, rect: p }); }
    court.square.forEach((cells, r) => cells.forEach((i, k) => {
      const kerb = r === court.square.length - 1, p = tiles({ ...at(i), w: 1, h: 1 }), last = cells.length - 1, facing = s.rect.w >= s.rect.h ? (court.side > 0 ? 0 : 2) : court.side > 0 ? 1 : 3;
      taken.add(i);
      if (stage < 2) { stations.push({ id: kerb && (k === 0 || k === last) && last > 1 ? 'station-old-cart' : 'station-old-yard', turn: facing, x: p.x + p.w / 2, y: p.y + p.h / 2, rect: p }); return; }
      stations.push({ id: `station-${look.id}-${!kerb ? 'square' : last === 1 ? (k ? 'bus' : 'steps') : k === 0 ? 'taxis' : k === last ? 'bus' : 'steps'}`, turn: facing, x: p.x + p.w / 2, y: p.y + p.h / 2, rect: p });
    }));
    // Its roads grow with it: as good as the best district close by, and Central's as the city
    // itself, so dirt at first.
    let grade = s.name === 'Central' ? v.townLevel : 0;
    for (let y = Math.max(0, s.rect.y - 5); y < Math.min(v.rows, s.rect.y + s.rect.h + 5); y++) for (let x = Math.max(0, s.rect.x - 5); x < Math.min(v.cols, s.rect.x + s.rect.w + 5); x++) grade = Math.max(grade, v.levels[v.district[cell(x, y)] ?? -1] ?? 0);
    if (grade > 0) approaches.push({ grade, around: s.name === 'Central' ? 8 : 0, from: [...court.doors, ...court.streets, ...(court.parking ? around(court.parking.rect).filter(i => built.has(i)) : [])] });
  }

  // The way to a bridge over the sea is paved, on to the next paved street.
  for (const { cell: i } of roadBridges.flatMap(b => b.ends)) if (built.has(i)) approaches.push({ grade: Math.max(1, Math.min(2, v.townLevel - 1)), around: 0, from: [i] });

  // The way to the airport is paved too, better as it grows; an airstrip's may be dirt.
  if (v.airport && v.airport.level > 1) approaches.push({ grade: v.airport.level > 3 ? 2 : 1, around: 0, from: placedAt(v.airport).street(v.cols).filter(i => built.has(i)) });

  // A car park beside a bend can have its drive one cell past the street: the street runs on to it, if that is free.
  const besideRails = (i: number) => touched.has(i) && !onRails(tiles({ ...at(i), w: 1, h: 1 })) && offFlyovers(i) && !taken.has(i) && v.open[i] !== OPEN.park && v.open[i] !== OPEN.reserved && flat(i); // the track only passes its corner
  const spurs = gates.flatMap(i => {
    const p = at(i), from = [cell(p.x, p.y - 1), cell(p.x + 1, p.y), cell(p.x, p.y + 1), cell(p.x - 1, p.y)].filter(ground.street);
    return from.length && !built.has(i) && (ground.free(i) || ground.planned(i) || spare.has(i) || besideRails(i)) ? [{ i, from }] : [];
  });
  for (const { i } of spurs) { built.add(i); taken.add(i); fronts.add(i); }

  // The harbour, planned on its saved spot as the rebuild did.
  let harbour: Harbour | undefined;
  if (v.harbour) {
    const { score: _, ...h } = planHarbour(terrain, terrain, v.harbour.landing, v.harbour.out, grownTo(v.harbour.design, v.harbour.level));
    harbour = h;
  }

  // The streets from a station to the nearest good one, or to downtown while the whole city is on dirt.
  const least = new Map<string, number>(), key = (i: number) => at(i).x + ',' + at(i).y;
  const near = (i: number) => { const p = at(i); return [cell(p.x, p.y - 1), cell(p.x + 1, p.y), cell(p.x, p.y + 1), cell(p.x - 1, p.y)]; };
  const districts = (i: number) => [i, ...near(i)].map(q => v.district[q] ?? -1).filter(d => d >= 0);
  const good = (i: number) => { const d = districts(i)[0]; return d !== undefined && (v.levels[d] ?? 0) >= 1; };
  const downtown = (i: number) => districts(i).some(d => v.zones[d] === 'downtown');
  for (const { from, grade, around: reach } of approaches) {
    const lay = (i: number) => least.set(key(i), Math.max(grade, least.get(key(i)) ?? 0));
    from.forEach(lay);
    for (let step = 0, edge = from, seen = new Set(from); step < reach; step++) {
      edge = edge.flatMap(near).filter(q => built.has(q) && !seen.has(q) && seen.add(q));
      edge.forEach(lay);
    }
    for (const end of [good, downtown]) {
      const back = new Map<number, number>(from.map(i => [i, -1])), queue = [...from];
      const found = queue.find(end) ?? (() => { for (const i of queue) for (const q of near(i)) if (built.has(q) && !back.has(q)) { back.set(q, i); if (end(q)) return q; queue.push(q); } return undefined; })();
      if (found === undefined) continue;
      for (let i = found; i >= 0; i = back.get(i) ?? -1) lay(i);
      break;
    }
  }

  // No modern building stands on dirt: its street is paved from corner to corner, and on to what is
  // paved already, at first the road out of town. Farm and village buildings are at home on dirt.
  const own = new Set(spurs.map(q => q.i)), crossing = (i: number) => near(i).filter(q => built.has(q) && !own.has(q)).length > 2;
  const out = new Set(v.outside.map(c => cell(c.x, c.y)));
  const paved = (i: number) => out.has(i) || good(i) || (least.get(key(i)) ?? 0) > 0, pave = (i: number) => least.set(key(i), Math.max(1, least.get(key(i)) ?? 0));
  const modern = v.sites.filter(s => built.has(s.door) && !fitsDirt(s)).map(s => s.door), inner = modern.length ? v.sites.find(s => s.folders?.[0]?.path === '')?.door ?? modern[0]! : -1;
  for (const door of [...new Set(modern)].sort((a, b) => { const [p, q, c] = [at(a), at(b), at(inner)]; return Math.hypot(p.x - c.x, p.y - c.y) - Math.hypot(q.x - c.x, q.y - c.y) || a - b; })) {
    const back = new Map<number, number>([[door, -1]]), queue = [door];
    let end = paved(door) ? door : -1;
    for (let n = 0; end < 0 && n < queue.length; n++) for (const q of near(queue[n]!)) if (end < 0 && built.has(q) && !back.has(q)) { back.set(q, queue[n]!); queue.push(q); if (paved(q)) end = q; }
    for (let i = end; i >= 0; i = back.get(i) ?? -1) pave(i);
    pave(door);
    for (const [dx, dy] of Object.values(STEP)) for (let p = at(door), i = door; built.has(i) && (i === door || !crossing(i)); p = { x: p.x + dx, y: p.y + dy }, i = cell(p.x, p.y)) pave(i);
  }

  // The bit of street to a car park is as good as the street it comes from.
  for (const { i, from } of spurs) least.set(key(i), Math.max(...[i, ...from].map(q => least.get(key(q)) ?? 0), ...from.map(q => good(q) ? 1 : 0)));

  // Central's avenue: a planted middle where no other street meets it, once the city has avenues.
  if (v.townLevel >= 2) for (const { cells, alongX } of avenues) {
    const plain = cells.filter(i => (alongX ? [near(i)[0]!, near(i)[2]!] : [near(i)[1]!, near(i)[3]!]).every(q => !built.has(q))).sort((a, b) => a - b), gap = alongX ? 1 : v.cols;
    for (let i = 0, j = 0; i < plain.length; i = j) {
      for (j = i + 1; j < plain.length && plain[j] === plain[j - 1]! + gap;) j++;
      if (j - i < 3) continue;
      for (let k = i; k < j; k++) {
        upgrades[key(plain[k]!)] = k === i ? { kind: 'merge', turn: alongX ? 0 : 3 } : k === j - 1 ? { kind: 'merge', turn: alongX ? 2 : 1 } : { kind: 'avenue', turn: alongX ? 0 : 1 };
        least.set(key(plain[k]!), 4);
      }
    }
  }

  // Two streets of the plan side by side are one avenue: two carriageways, joined only where a side
  // street meets them and at both ends, not at every step.
  const apart = new Set<string>();
  for (const [dx, dy] of [[1, 0], [0, 1]] as const) for (const i of built) { // (dx, dy): along the avenue
    const p = at(i), is = (along: number, across: number) => built.has(cell(p.x + dx * along + dy * across, p.y + dy * along + dx * across));
    if (!is(0, 1) || (is(-1, 0) && is(-1, 1))) continue;
    let n = 1;
    while (is(n, 0) && is(n, 1)) n++;
    for (let k = 1; k < n - 1; k++) if (!is(k, -1) && !is(k, 2)) apart.add(cell(p.x + dx * k, p.y + dy * k) + ',' + cell(p.x + dx * k + dy, p.y + dy * k + dx));
  }
  const joined = (a: number, b: number) => built.has(a) && built.has(b) && !apart.has(a + ',' + b);

  // Streets run on into every built cell beside them, a tile at a time.
  const ways = new Map([...built].map(i => [i, near(i).filter(q => joined(i, q) && joined(q, i))]));
  const roads: Way[] = [];
  for (const [dx, dy] of [[1, 0], [0, 1]] as const) for (const i of built) {
    const p = at(i);
    if (joined(cell(p.x - dx, p.y - dy), i) || !joined(i, cell(p.x + dx, p.y + dy))) continue;
    let n = 1;
    while (joined(cell(p.x + dx * (n - 1), p.y + dy * (n - 1)), cell(p.x + dx * n, p.y + dy * n))) n++;
    const from = middle(p);
    roads.push({ points: Array.from({ length: (n - 1) * CELL + 1 }, (_, k) => ({ x: from.x + dx * k, y: from.y + dy * k })) });
  }
  for (const b of roadBridges) b.ends.forEach((e, k) => {
    const a = middle(at(e.cell)), z = middle(at(b.stubs[k as 0 | 1]));
    roads.push({ points: Array.from({ length: CELL + 1 }, (_, n) => ({ x: a.x + (z.x - a.x) * n / CELL, y: a.y + (z.y - a.y) * n / CELL })) });
    least.set(key(b.stubs[k as 0 | 1]), Math.max(1, least.get(key(e.cell)) ?? 0));
  });
  const outside: Point[] = [];
  const [head, second] = v.outside;
  if (head && second) {
    const step = { x: second.x - head.x, y: second.y - head.y };
    for (let p = middle(head); p.x >= 0 && p.y >= 0 && p.x < v.width && p.y < v.height; p = { x: p.x + step.x, y: p.y + step.y }) outside.push(p);
    roads.unshift({ points: [...outside].reverse() });
  }
  const map = {
    world: v.world, width: v.width, height: v.height, roads, outside, streetUpgrades: upgrades,
    levels: { town: v.townLevel, districts: Object.fromEntries(v.levels.map((l, i) => [i, l])) },
  } as unknown as TownMap;
  const master = {
    cols: v.cols, rows: v.rows, district: v.district, road: v.road, outside: v.outside,
    districts: v.zones.map((z, id) => ({ id, character: CHARACTER[z] })),
  } as unknown as MasterPlan;
  const last = outside.at(-1), outer = last ? cell(Math.floor(last.x / CELL), Math.floor(last.y / CELL)) : -1; // where the outside road leaves the map
  const corners = [...ways].flatMap(([i, to]) => {
    const m = middle(at(i)), [a, b] = to.map(q => ({ x: at(q).x - at(i).x, y: at(q).y - at(i).y }));
    return to.length === 2 && a!.x * b!.x + a!.y * b!.y === 0 && terrain.isWater(m.x, m.y) && !stubs.has(i) && i !== outer ? [{ at: m, arms: [a!, b!] as [Point, Point] }] : [];
  });
  const { crossings: spans, bends: round } = roundBends(crossingsOf(map, terrain, v.townLevel), corners);
  const quay = harbour ? pavedOf(harbour, true) : new Set<string>();
  const wet = (x: number, y: number) => terrain.isWater(x, y);
  const stone: Point[] = [];
  const streets = [...streetsOf(map, master, wet, undefined, least).values()].filter(s => {
    const m = middle({ x: s.cx, y: s.cy }), key = m.x + ',' + m.y;
    if (quay.has(key)) for (let y = m.y - 1; y <= m.y + 1; y++) for (let x = m.x - 1; x <= m.x + 1; x++) {
      if (!quay.has(x + ',' + y) && !terrain.isWater(x, y) && !terrain.isHill(x, y)) stone.push({ x, y });
    }
    return !quay.has(key) && !stubs.has(cell(s.cx, s.cy)); // a bridge's own first cell is drawn with it
  }).sort((a, b) => a.cy - b.cy || a.cx - b.cx);
  const leaves = streets.find(s => cell(s.cx, s.cy) === outer);
  if (leaves && head && second) { leaves.links.add(second.x > head.x ? 'E' : second.x < head.x ? 'W' : second.y > head.y ? 'S' : 'N'); leaves.piece = streetPiece(leaves); } // it goes on past the edge

  // Where the railway meets streets in use: over it on a bridge, or across it on the level.
  const over = new Set<number>(), flyovers: Flyover[] = [], doors = new Set(v.sites.map(x => x.door));
  // Does the street beyond a flyover's end come up to it paved? A quay or a bridge there always is.
  const street = new Map(streets.map(s => [cell(s.cx, s.cy), s]));
  const pavedAt = (end: number, next: number) => {
    const beyond = end + (end - next), s = street.get(beyond);
    return !s || (s.join ? beyond + STEP[s.join][0] + STEP[s.join][1] * v.cols === end : s.surface === 'asphalt');
  };
  for (const c of v.crossings) {
    const used = c.cells.filter(i => built.has(i));
    if (c.verdict !== 'bridge' || !used.length) continue;
    let way = c.way, climb = c.climb;
    if (!way) {
      const ends = (dx: number, dy: number) => {
        const xs = used.map(i => at(i)), key = (p: Point) => p.x * dx + p.y * dy;
        const low = xs.reduce((a, b) => key(b) < key(a) ? b : a), high = xs.reduce((a, b) => key(b) > key(a) ? b : a);
        return [cell(low.x - dx, low.y - dy), cell(high.x + dx, high.y + dy)] as const;
      };
      const across = ([[1, 0], [0, 1]] as const).find(([dx, dy]) => ends(dx, dy).every(i => built.has(i) && !track.has(i)));
      if (!across) continue;
      const [dx, dy] = across, order = [...used].sort((a, b) => a - b), step = cell(dx, dy);
      // As long a climb as the street has room for: straight, nothing joining it, no door on it.
      const climbFrom = (i: number, by: number): number[] => {
        const out = [i];
        while (out.length < CLIMB) { const j = out.at(-1)! + by, p = at(j); if (!built.has(j) || track.has(j) || doors.has(j) || built.has(cell(p.x + dy, p.y + dx)) || built.has(cell(p.x - dy, p.y - dx))) break; out.push(j); }
        return out;
      };
      const [a, b] = ends(dx, dy), before = climbFrom(a, -step), after = climbFrom(b, step);
      way = [...before.reverse(), ...order, ...after]; climb = [before.length, after.length];
    }
    flyovers.push(flyover(way, climb!, v.cols, finished, [pavedAt(way[0]!, way[1]!), pavedAt(way.at(-1)!, way.at(-2)!)]));
    for (const i of way) over.add(i);
  }
  for (const s of streets) if (over.has(cell(s.cx, s.cy))) s.props = []; // no lamps left on the ground under one
  // A flyover that also crosses a river needs no bridge under it.
  const bridges = spans.filter(b => !deckTiles(b).some(p => over.has(cell(Math.floor(p.x / CELL), Math.floor(p.y / CELL)))));
  const bends = round.filter(b => { const i = cell(Math.floor(b.x / CELL), Math.floor(b.y / CELL)); return !over.has(i) && !quay.has(Math.floor(b.x) + ',' + Math.floor(b.y)); });
  const railCells = [...built].filter(i => crossed.has(i) && !over.has(i) && !own.has(i)), onRail = new Set(railCells);
  layBays(v.bays ?? [], streets, v.cols, i => over.has(i) || onRail.has(i));
  openGates([...v.sites.map(s => ({ design: s.design, rect: tiles(s.rect), turn: TURN_OF[s.front] })), ...stations.map(s => ({ design: s.id, rect: s.rect, turn: s.turn }))], streets, v.cols);
  const junctions = junctionsOf(v.cols, streets, joinedOver(ways, roadBridges), new Set([...over, ...stubs]), levelCrossings(v, { streets, railCells, track: laid }).cells.filter(c => c.kind !== 'beside').map(c => c.cell));
  postJunctions(junctions, streets, v.cols);
  const barriers = barriersOf(v, { streets, railCells, track: laid, ways });
  postCrossings(barriers, streets, v.cols);
  const buses = planBuses(v, { streets, railCells }, new Lanes(v, { streets, ways, bridges, flyovers, junctions, roadBridges }), freeFor(v, [built, taken, over, track, new Set(stations.flatMap(s => cellsIn(s.rect, v.cols)))], (x, y) => terrain.isWater(x, y) || terrain.isHill(x, y)));
  postStops(buses, streets, v.cols);
  layHydrants(v, { streets, railCells, flyovers });

  // Each ferry's two landings, and its way over. The ferry's own way down starts at a street of the plan, which may not
  // be in use yet: a footpath follows the plan from there to the nearest one that is.
  const link = (from: number): number[] => {
    const back = new Map([[from, -1]]);
    for (const i of back.keys()) {
      if (built.has(i)) { const out: number[] = []; for (let q = i; q >= 0; q = back.get(q)!) out.push(q); return out; }
      if (back.size < 4000) for (const q of near(i)) if (!back.has(q) && v.road[q] && dry(q) && !taken.has(q)) back.set(q, i);
    }
    return [];
  };
  const seaBridges = v.lines.some(l => l.laid) ? seaBridgesOf(laid, terrain, v.townLevel, v.world.seed) : [];
  const { landings, sailings } = landingsOf(v, terrain, {
    bridges: [...finished === laid ? seaBridges : [...seaBridges, ...seaBridgesOf(finished, terrain, v.townLevel, v.world.seed)], ...roadBridges.map(b => ({ line: b.line, half: WIDE }))], harbour, link,
    airport: v.airport ? placedAt(v.airport).airport.land.map(l => { const at = placedAt(v.airport!), a = at.tile(l), b = at.tile({ x: l.x + l.w, y: l.y + l.h }), x = Math.floor(Math.min(a.x, b.x)), y = Math.floor(Math.min(a.y, b.y)); return { x, y, w: Math.ceil(Math.max(a.x, b.x)) - x, h: Math.ceil(Math.max(a.y, b.y)) - y }; }) : [],
    kept: i => taken.has(i) || touched.has(i) || built.has(i) || over.has(i),
  });

  // What lies in the harbour: on open water, clear of the ferries' ways and of the bridges.
  const pierTiles = new Set(harbour ? [...harbour.quay, ...harbour.pier].map(p => p.y * v.width + p.x) : []), lanes = sailings.filter(s => s.way.length).flatMap(s => smooth(s.way).filter((_, i) => i % 4 === 0)), spanned = [...bridges, ...seaBridges, ...roadBridges].flatMap(b => b.line.filter((_, i) => i % 4 === 0));
  const moored = harbour ? mooredIn(harbour, v.harbour!.level, v.world.seed, p => {
    const x = Math.floor(p.x), y = Math.floor(p.y), far = (q: Point) => Math.hypot(q.x - p.x, q.y - p.y) > 4;
    return x >= 0 && y >= 0 && x < v.width && y < v.height && terrain.isWater(x, y) && !pierTiles.has(y * v.width + x) && lanes.every(far) && spanned.every(far);
  }) : [];

  // Signals stand on open ground: off every street, building, station, landing and flyover.
  const busy = new Set([...built, ...taken, ...over]), used = [...buses.stops.flatMap(s => s.shelter ? [{ x: s.shelter.x - 1, y: s.shelter.y - 1, w: 2, h: 2 }] : []), ...stations.map(s => s.rect), ...(harbour ? [harbour.area] : []), ...landings.map(l => ({ x: l.x - 2, y: l.y - 2, w: 4, h: 4 }))];
  for (const s of streets) if (s.upgrade) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) busy.add(cell(s.cx + a, s.cy + b));
  // One train on one track needs none.
  const signals = v.stations.length && v.stations.every(s => s.stage === 0) ? [] : signalsOf(laid, v.stations.map(s => tiles(s.rect)), (x, y) => {
    const i = cell(Math.floor(x / CELL), Math.floor(y / CELL));
    return i >= 0 && !busy.has(i) && !terrain.isWater(x, y) && !terrain.isHill(x, y) && !used.some(r => x + 1 > r.x && y + 1 > r.y && x < r.x + r.w && y < r.y + r.h);
  });

  // Bare land: under everything that stands, a tile beside the streets and the track.
  const bare = new Uint8Array(v.width * v.height);
  const clear = (r: Rect) => {
    for (let y = Math.max(0, r.y); y < Math.min(v.height, r.y + r.h); y++) for (let x = Math.max(0, r.x); x < Math.min(v.width, r.x + r.w); x++) bare[y * v.width + x] = 1;
  };
  for (const s of v.sites) clear(tiles(s.rect));
  for (const s of v.stations) clear(tiles(s.rect));
  for (const s of stations) clear(s.rect);
  for (const i of [...built, ...running]) clear(tiles({ ...at(i), w: 1, h: 1 }));
  for (const l of laid) for (const q of l.points) clear({ x: Math.floor(q.x - 1.5), y: Math.floor(q.y - 1.5), w: 4, h: 4 });
  for (const s of streets) if (s.upgrade) clear({ x: s.cx * CELL - 3, y: s.cy * CELL - 3, w: 9, h: 9 });
  for (const { shelter } of buses.stops) if (shelter) clear({ x: Math.floor(shelter.x - 0.9), y: Math.floor(shelter.y - 0.9), w: 3, h: 3 });
  for (const l of landings) for (const p of l.path) bare[Math.floor(p.y) * v.width + Math.floor(p.x)] = 1;
  for (const l of landings) clear({ x: Math.floor(l.x) - 2, y: Math.floor(l.y) - 2, w: 5, h: 5 });
  for (const b of bends) clear({ x: b.x - 1.5, y: b.y - 1.5, w: CELL, h: CELL });
  for (const b of bridges) for (const p of deckTiles(b)) clear({ x: p.x - 1, y: p.y - 1, w: 3, h: 3 });
  // A raised road stands above the ground behind it: no trees right beside it, from any side.
  for (const f of flyovers) for (const i of f.cells) clear({ x: (i % v.cols - 1) * CELL, y: (Math.floor(i / v.cols) - 1) * CELL, w: CELL * 3, h: CELL * 3 });
  for (const b of roadBridges) for (const p of b.line) clear({ x: Math.floor(p.x) - 2, y: Math.floor(p.y) - 2, w: 5, h: 5 });
  if (harbour) clear(harbour.area);
  for (const s of signals) clear({ x: Math.floor(s.x) - 1, y: Math.floor(s.y) - 1, w: 3, h: 3 });

  // Its airport, as far as it is used: around that the land stays wild till it grows.
  if (v.airport?.now?.ground) {
    const { now } = v.airport, at = placedAt(v.airport);
    for (const l of at.airport.land) if (there(l, now.ground)) { const a = at.tile(l), b = at.tile({ x: l.x + l.w, y: l.y + l.h }), x = Math.floor(Math.min(a.x, b.x)), y = Math.floor(Math.min(a.y, b.y)); clear({ x, y, w: Math.ceil(Math.max(a.x, b.x)) - x, h: Math.ceil(Math.max(a.y, b.y)) - y }); }
    for (const r of at.airport.roads) if (there(r, now.ground)) for (let k = 1; k < r.points.length; k++) for (let i = 0; i <= 20; i++) { const a = r.points[k - 1]!, b = r.points[k]!, p = at.tile({ x: a.x + (b.x - a.x) * i / 20, y: a.y + (b.y - a.y) * i / 20 }); clear({ x: Math.floor(p.x) - 1, y: Math.floor(p.y) - 1, w: 3, h: 3 }); }
  }

  // Farmland nobody has built on is worked: fields of two or three cells a side.
  const fields: Field[] = v.sites.filter(s => s.id === 'yard-farmland').map(s => ({ rect: tiles(s.rect), crop: 2, alongX: true }));
  const free = (x: number, y: number) => {
    const i = cell(x, y);
    if (i < 0 || v.open[i] !== OPEN.none || v.road[i] || v.rail[i] || v.zones[v.district[i]!] !== 'farmland') return false;
    for (let ty = 0; ty < CELL; ty++) for (let tx = 0; tx < CELL; tx++) {
      const X = x * CELL + tx, Y = y * CELL + ty;
      if (bare[Y * v.width + X] || terrain.isWater(X, Y) || terrain.isHill(X, Y)) return false;
    }
    return true;
  };
  for (let y = 0; y < v.rows; y++) for (let x = 0; x < v.cols; x++) {
    if (noise(Math.floor(x / 4), Math.floor(y / 4), v.world.seed + 301) < 0.35) continue; // some land lies fallow
    const w = 2 + Math.floor(noise(x, y, v.world.seed + 302) * 2), h = 2 + Math.floor(noise(x, y, v.world.seed + 303) * 2);
    let fits = true;
    for (let b = 0; b < h && fits; b++) for (let a = 0; a < w && fits; a++) fits = free(x + a, y + b);
    if (!fits) continue;
    const rect = tiles({ x, y, w, h });
    fields.push({ rect, crop: Math.floor(noise(x, y, v.world.seed + 304) * 4), alongX: noise(x, y, v.world.seed + 305) < 0.5 });
    clear(rect);
  }
  return { ...(v.airport?.now?.ground ? { airport: v.airport } : {}), streets, ways, junctions, barriers, buses, bridges, bends, ...(harbour ? { harbour } : {}), flyovers, railCells, track: laid, rails: railsOf(laid, coursesOf(v)), ends: (v.ends ?? []).map(({ at, to }) => ({ at: { x: at.x * CELL, y: at.y * CELL }, to })), stations, fronts, houses, seaBridges, roadBridges, signals, landings, sailings, moored, fields, stone, bare };
}

// The plan's cells a place in tiles covers.
function cellsIn(r: Rect, cols: number): number[] {
  const out: number[] = [];
  for (let y = Math.floor(r.y / CELL); y < (r.y + r.h) / CELL; y++) for (let x = Math.floor(r.x / CELL); x < (r.x + r.w) / CELL; x++) out.push(y * cols + x);
  return out;
}

// Every cell the drawn track runs over.
export function trackCells(v: Pick<CityView, 'lines' | 'cols'>): Set<number> {
  const out = new Set<number>();
  for (const l of v.lines) for (const q of l.exact || l.laid ? dense(l.curve) : loop(l.curve)) {
    const x = Math.floor(q.x), y = Math.floor(q.y);
    if (Math.abs(q.x - x - 0.5) < 0.4 && Math.abs(q.y - y - 0.5) < 0.4) out.add(y * v.cols + x);
  }
  return out;
}

const STRUCTURES: ModernStructureKind[] = ['waterTower', 'windTurbine', 'busStop', 'playground', 'modernFountain', 'monument', 'radioMast', 'tankFarm', 'stadium', 'tvTower', 'botanicGarden'];
const plain = (s: string) => s.replace(/^modern/, '').replace(/\s/g, '').toLowerCase();

export const GARDEN = 'Garden';
// How a yard or structure carried over from the older town looks: the town's own pictures.
export function carriedLook(s: Pick<ViewSite, 'id' | 'use' | 'name'>): ModernLook | undefined {
  if (s.use === 'yard') {
    const look = YARD_LOOKS[s.id.slice('yard-'.length) as YardKind];
    return look?.main.id === 'cars-tractor' ? { ...look, main: { ...look.main, id: CITY_TRACTOR } } : look;
  }
  if (s.name === GARDEN) return GARDENS[Number(s.id.split('-')[1]) % GARDENS.length];
  if (s.use !== 'structure') return undefined;
  return lookOfStructure(STRUCTURES.find(k => plain(k) === plain(s.name)) ?? 'modernFountain');
}
