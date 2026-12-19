// New islands, for a town that has used up its land.
//
//            . . ~ ~ ~ ~ ~ . .        .  land
//    old   . . . = = = = = . . .      ~  sea
//   island . . . = = = = = . . . new  =  the bridge, three tiles wide,
//          . . . = = = = = . . .         straight along x or y
//            . . ~ ~ ~ ~ ~ . .
//
// Some lie further off, with no bridge: they get a harbour of their own, and a ferry
// from another one. About one in three, and any for which no bridge can be found.
//
// openIsle() finds a place in the open sea next to one of the islands, close
// enough for a bridge (or not), and clear of everything built and of the ships' way in. The
// map starts at (0, 0) and can't grow up or left, so islands spread to the right and
// down the map. (Tiles never change their numbers, so nothing that's built moves.)

import { noise } from '../../shared/noise.ts';
import { harboursOf, harbourRect, OFFING, planHarbour, settled } from '../../shared/harbour.ts';
import { designOf } from '../../shared/harbourDesign.ts';
import { ferryLinks, sailed, SeaChart } from '../../shared/seaLanes.ts';
import { COAST_WOBBLE, islesOf, isOnIsle, seaBetween, terrainOf, wetnessOf, type Isle } from '../../shared/terrain.ts';
import { deckOf, lotOf, GATE_REACH, openingOf, type BigBridge, type Dock, type Ferry, type Point, type Port, type Rect, type TownMap } from '../../shared/town.ts';
import { Land } from './settle.ts';

const CHANNEL = 9; //        tiles of sea between two islands, at least
const BY_SHIP = 0.34; //     share of the new islands that get a ferry instead of a bridge
const FAR = 38; //           tiles of sea round those, at least
const SHORT_TRIP = 150, LONGEST_TRIP = 320; // tiles a ferry sails: settle for the first, never more than the second
const SHORTEST = 6, LONGEST = 32; // tiles of water a bridge spans
const SMALLEST = 34, BIGGEST = 72; // an island's radius
const LAND_PER_BUILDING = 220; // tiles, with the land round it left wild
const DIRECTIONS = 24; //    to try round each island
const TRIES = 12; //         of the best places, how many to look for a bridge at
const OPENING = 0.6; //      share of the bridges that open for ships, of those long enough
const LONG_ENOUGH = 16; //   tiles: for two towers in the sea and a stretch between them that lifts
const SAMPLE = 4; //         tiles between the points checked
const SEA_MARGIN = 10; //    tiles of sea round the outermost headland
const SHIPS_NEED = OFFING + 9; // tiles of open sea past the harbour's piers

type Size = { w: number; h: number };
type Opened = {
  town: Pick<TownMap, 'world' | 'width' | 'height' | 'bridges' | 'ports' | 'ferries'>;
  road: Point[]; // from the new island over the bridge to the nearest old road, or its pier
};

export function openIsle(town: TownMap, land: Land, need: Size): Opened | undefined {
  const radius = radiusFor(town, need), count = islesOf(town.world).length;
  const byShip = noise(count, 23, town.world.seed) < BY_SHIP;
  for (const open of byShip ? [openByShip, openByBridge] : [openByBridge, openByShip]) {
    const opened = open(town, land, radius);
    if (opened) return opened;
  }
  return undefined;
}

function openByBridge(town: TownMap, land: Land, radius: number): Opened | undefined {
  for (const isle of placesFor(town, land, radius, CHANNEL).slice(0, TRIES)) {
    const bigger = withIsle(town, isle), newLand = new Land(bigger);
    for (const found of bridgesTo(isle, bigger, newLand)) {
      const bridge = mayOpen(found, isle, bigger, newLand), road = roadOver(bridge, newLand);
      if (!road) continue;
      const opened = { ...bigger, bridges: [...(town.bridges ?? []), bridge] };
      if (ferriesSail(opened)) return { town: changesOf(opened), road };
    }
  }
  return undefined;
}

function openByShip(town: TownMap, land: Land, radius: number): Opened | undefined {
  let best: Opened | undefined, least = LONGEST_TRIP;
  for (const isle of placesFor(town, land, radius, FAR).slice(0, TRIES)) {
    const bigger = withIsle(town, isle);
    const found = portOn(isle, bigger);
    if (!found) continue;
    const opened = { ...bigger, ports: [...(town.ports ?? []), found.port] };
    const linked = ferriesTo(opened).map((ferry) => ({ ...opened, ferries: [...(town.ferries ?? []), ferry] }));
    const chart = linked.length > 0 && new SeaChart(opened); // the same for all: a ferry changes no land
    for (const next of linked) {
      const links = ferryLinks(next, chart as SeaChart);
      if (!links.every((link) => link && sailed(link) <= LONGEST_TRIP)) continue;
      const tiles = sailed(links.at(-1)!);
      if (tiles < least) [best, least] = [{ town: changesOf(next), road: found.road }, tiles];
    }
    if (least < SHORT_TRIP) break; // good enough
  }
  return best;
}

function withIsle(town: TownMap, isle: Isle): TownMap {
  const reach = Math.ceil(isle.radius * COAST_WOBBLE) + SEA_MARGIN + 1;
  return {
    ...town,
    world: { ...town.world, isles: [...(town.world.isles ?? []), isle] },
    width: Math.max(town.width, isle.cx + reach), height: Math.max(town.height, isle.cy + reach),
  };
}

// What opening an island changes; only what there is, so that a town without ferries has no empty lists.
function changesOf({ world, width, height, bridges, ports, ferries }: TownMap): Opened['town'] {
  return { world, width, height, ...(bridges && { bridges }), ...(ports && { ports }), ...(ferries && { ferries }) };
}

// Can every ferry still get across, and not by a long way round? A new island or bridge may not shut one in.
function ferriesSail(town: TownMap): boolean {
  return !town.ferries || ferryLinks({ ...town }, new SeaChart(town)).every((link) => link && sailed(link) <= LONGEST_TRIP);
}

// Room for half as many buildings again as the town has, and for the one that needs it now.
function radiusFor(town: TownMap, need: Size): number {
  const forTown = Math.sqrt((town.buildings.length * 0.5 * LAND_PER_BUILDING) / Math.PI) + 8;
  return Math.round(Math.max(SMALLEST, Math.min(BIGGEST, forTown), Math.max(need.w, need.h) * 1.5 + 12));
}

// Where an island this big could rise, the best place first: near the town, by a short channel.
// `channel`: how many tiles of sea must lie between it and any other, at least.
function placesFor(town: TownMap, land: Land, radius: number, channel: number): Isle[] {
  const isles = islesOf(town.world);
  // An island of its own shape, and never a watery one: the town needs the land.
  let seed = town.world.seed + 7919 * isles.length;
  while (wetnessOf({ ...town.world, seed }) === 'watery') seed++;
  const least = Math.ceil(radius * COAST_WOBBLE) + SEA_MARGIN;
  const middle = centreOfTown(town);
  const lanes = shipsWays(town);
  const used = usedCells(town, land);
  const places: { isle: Isle; score: number }[] = [];
  for (const [i, from] of isles.entries()) {
    for (let d = 0; d < DIRECTIONS; d++) {
      const angle = ((d + noise(d, i, seed)) / DIRECTIONS) * Math.PI * 2;
      // Outwards from the island until there's a channel all along.
      for (let apart = (from.radius + radius) * 0.85 + channel - CHANNEL; apart < (from.radius + radius) * 1.35 + channel; apart += 3) {
        const isle = { seed, cx: Math.round(from.cx + Math.cos(angle) * apart), cy: Math.round(from.cy + Math.sin(angle) * apart), radius };
        if (isle.cx < least || isle.cy < least) break; // off the map's top or left, and further out is worse
        if (!isClear(isle, isles, channel, lanes, used)) continue;
        places.push({ isle, score: Math.hypot(isle.cx - middle.x, isle.cy - middle.y) });
        break;
      }
    }
  }
  return places.sort((a, b) => a.score - b.score).map((p) => p.isle);
}

function centreOfTown({ buildings, world }: TownMap): Point {
  if (buildings.length === 0) return { x: world.cx, y: world.cy };
  const sum = buildings.reduce((s, { rect: r }) => ({ x: s.x + r.x + r.w / 2, y: s.y + r.y + r.h / 2 }), { x: 0, y: 0 });
  return { x: sum.x / buildings.length, y: sum.y / buildings.length };
}

// The sea the ships come in over, at every harbour.
function shipsWays(town: TownMap): Rect[] {
  return harboursOf({ ...town }).map((h) => harbourRect(h, 0, h.span[0] - 5, Math.max(...h.piers.map((p) => p.length)) + SHIPS_NEED, h.span[1] + 5));
}

// The squares of SAMPLE by SAMPLE tiles with something on them: lots on filled-in sea
// and the bridges to them lie outside the coast.
function usedCells(town: TownMap, land: Land): Set<string> {
  const used = new Set<string>();
  for (let y = 0; y < town.height; y++) {
    for (let x = 0; x < town.width; x++) if (land.isUsed(x, y)) used.add(`${Math.floor(x / SAMPLE)},${Math.floor(y / SAMPLE)}`);
  }
  return used;
}

function isClear(isle: Isle, others: Isle[], channel: number, lanes: Rect[], used: Set<string>): boolean {
  const reach = Math.ceil(isle.radius * COAST_WOBBLE);
  for (let y = isle.cy - reach; y <= isle.cy + reach; y += SAMPLE) {
    for (let x = isle.cx - reach; x <= isle.cx + reach; x += SAMPLE) {
      if (!isOnIsle(isle, x, y)) continue;
      if (others.some((o) => seaBetween(o, x, y) < channel)) return false;
      if (lanes.some((r) => x >= r.x - SAMPLE && y >= r.y - SAMPLE && x < r.x + r.w + SAMPLE && y < r.y + r.h + SAMPLE)) return false;
      const cx = Math.floor(x / SAMPLE), cy = Math.floor(y / SAMPLE);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (used.has(`${cx + dx},${cy + dy}`)) return false;
    }
  }
  return true;
}

// ---------- the bridge ----------

// Every place for a bridge to the new island, the best first: short, and near the town.
function bridgesTo(isle: Isle, town: TownMap, land: Land): BigBridge[] {
  const terrain = terrainOf(town);
  const lanes = shipsWays(town);
  const middle = centreOfTown(town);
  const found: { bridge: BigBridge; score: number }[] = [];
  const reach = Math.ceil(isle.radius * COAST_WOBBLE);

  for (const alongX of [true, false]) {
    const at = (along: number, across: number): Point => (alongX ? { x: along, y: across } : { x: across, y: along });
    const mid = alongX ? isle.cx : isle.cy, side = alongX ? isle.cy : isle.cx;
    const isSea = (a: number, c: number) => { const p = at(a, c); return terrain.isSea(p.x, p.y); };
    // All three tiles of the deck's width are open ground, here and one tile further in.
    const ashore = (a: number, c: number, dir: number) => [0, dir].every((k) => [-1, 0, 1].every((d) => {
      const p = at(a + k, c + d);
      return land.isOpenGround(p.x, p.y);
    }));
    for (let c = side - reach; c <= side + reach; c++) {
      for (const dir of [-1, 1]) {
        // From the island's middle line outwards: its last shore, the sea, then other land.
        let a = mid + dir * reach;
        while (a !== mid && isSea(a, c)) a -= dir;
        if (a === mid) continue;
        let start = a; // step back until the whole width is ashore
        while (Math.abs(start - a) < 4 && !ashore(start, c, -dir)) start -= dir;
        if (!ashore(start, c, -dir)) continue;
        let end = a + dir;
        while (Math.abs(end - a) <= LONGEST && isSea(end, c)) end += dir;
        const span = Math.abs(end - a) - 1;
        if (span < SHORTEST || span > LONGEST) continue;
        while (Math.abs(end - a) <= LONGEST + 4 && !ashore(end, c, dir)) end += dir;
        if (!ashore(end, c, dir)) continue;

        const bridge = { from: at(end, c), to: at(start, c) };
        const deck = deckOf(bridge);
        if (lanes.some((lane) => overlap(lotOf(deck), lane))) continue;
        if (anyTile(deck, (x, y) => land.isUsed(x, y) || terrain.isHill(x, y))) continue;
        const length = Math.abs(end - start);
        found.push({ bridge, score: length * 1.5 + Math.hypot(bridge.from.x - middle.x, bridge.from.y - middle.y) * 0.5 });
      }
    }
  }
  return found.sort((a, b) => a.score - b.score).slice(0, 8).map((f) => f.bridge);
}

// Some bridges open for ships: long ones, with open sea on both sides of their middle.
function mayOpen(bridge: BigBridge, isle: Isle, town: TownMap, land: Land): BigBridge {
  const opens = { ...bridge, opens: true };
  const length = Math.abs(bridge.from.x - bridge.to.x) + Math.abs(bridge.from.y - bridge.to.y) + 1;
  if (length < LONG_ENOUGH || noise(isle.cx, isle.cy, isle.seed + 3) >= OPENING) return bridge;
  const gate = openingOf(opens)!, terrain = terrainOf(town), alongX = bridge.from.y === bridge.to.y;
  const way: Rect = alongX ? { x: gate.in.x - 4, y: gate.in.y - 3, w: 8, h: 2 * GATE_REACH + 9 } : { x: gate.in.x - 3, y: gate.in.y - 4, w: 2 * GATE_REACH + 9, h: 8 };
  return anyTile(way, (x, y) => !terrain.isSea(x, y) || land.isUsed(x, y)) ? bridge : opens;
}

// From just inland on the new island, over the bridge, and on to the nearest road.
function roadOver(bridge: BigBridge, land: Land): Point[] | undefined {
  const { from, to } = bridge;
  const dx = Math.sign(from.x - to.x), dy = Math.sign(from.y - to.y);
  const over: Point[] = [{ x: to.x - dx, y: to.y - dy }];
  for (let { x, y } = to; x !== from.x || y !== from.y; x += dx, y += dy) over.push({ x, y });
  // Not back under the bridge, nor along its sides.
  const deck = deckOf(bridge), beside: Point[] = [];
  anyTile(deck, (x, y) => { if (x !== from.x || y !== from.y) beside.push({ x, y }); return false; });
  const rest = land.routeTo(from, 'road', beside);
  return rest.length > 0 ? [...over, ...rest] : undefined;
}

// ---------- the port of an island without a bridge ----------

// A harbour of its own design on the best stretch of its coast, and its pier's road:
// from behind the warehouses to the end of the pier, where ships tie up.
function portOn(isle: Isle, town: TownMap): { port: Port; road: Point[] } | undefined {
  const terrain = terrainOf(town), design = designOf(isle.seed);
  const reach = Math.ceil(isle.radius * COAST_WOBBLE);
  let best: { port: Port; road: Point[]; score: number } | undefined;
  for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
    for (let k = -isle.radius; k <= isle.radius; k++) {
      // Along x or y, from the island's middle line out to its last shore.
      const at = (n: number) => ({ x: isle.cx + dy * k + dx * n, y: isle.cy + dx * k + dy * n });
      let shore = reach;
      while (shore > 0 && terrain.isSea(at(shore).x, at(shore).y)) shore--;
      if (shore === 0 || shore === reach) continue;
      const plan = planHarbour(terrain, town, at(shore), { x: dx, y: dy }, design);
      if (plan.berths.length < 2 || (best && plan.score <= best.score)) continue;
      const road: Point[] = [];
      let open = true;
      for (let n = -4 * design.rows - 3; n < plan.pier.length && open; n++) {
        const p = at(shore + n);
        open = n > 0 ? terrain.isSea(p.x, p.y) : !terrain.isHill(p.x, p.y) && !terrain.isWater(p.x, p.y);
        road.push(p);
      }
      if (open) best = { port: { landing: plan.landing, gate: plan.gate, harbour: settled(plan) }, road, score: plan.score };
    }
  }
  return best;
}

// Ferries that could serve the newest port: from every harbour with a berth to spare.
function ferriesTo(town: TownMap): Ferry[] {
  const harbours = harboursOf({ ...town }), to = harbours.length - 1;
  const used = (port: number) => new Set((town.ferries ?? []).flatMap((f) => [f.a, f.b]).filter((d) => d.port === port).map((d) => d.berth));
  // The berth furthest from the main pier; one must be left for ships with other work.
  const spare = (port: number): Dock | undefined => {
    const taken = used(port), free = harbours[port]!.berths.map((_, i) => i).filter((i) => !taken.has(i));
    return free.length > 1 ? { port, berth: free.at(-1)! } : undefined;
  };
  const b = spare(to);
  if (!b) return [];
  return harbours.slice(0, to).flatMap((_, port) => {
    const a = spare(port);
    return a ? [{ a, b }] : [];
  });
}

function overlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function anyTile(r: Rect, test: (x: number, y: number) => boolean): boolean {
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (test(x, y)) return true;
  return false;
}
