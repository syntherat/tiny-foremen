// The harbour: where ships bring in what comes from outside (web pages, search
// results, packages). It's built round the pier the town already has:
//
//   k (out to sea)       j: across, along the shore (+j: down the screen)
//
//   -4..-1   [warehouse][containers] | road | [sheds][warehouse]    frontage blocks, 4 by 4
//    0..1    ==========================================            the quay: a stone walkway
//    2..7        |          |        ||        |          |         finger piers; || the main pier
//               j=-10      j=-5      0        j=5       j=10
//
// The main pier (the gate road's last stretch, ending at the gate) runs straight
// out from the shore. Finger piers stand either side of it, where there's open sea
// for them and their ships; the quay joins them all along the shore, and the frontage
// behind it holds warehouses, yards and cranes. How many of each, how long and how far
// apart is the harbour's design (shared/harbourDesign.ts): the drawing is of the first
// one ever, CLASSIC. A breakwater may close off either end.
// Every pier has a berth on each side with open sea. Ships sail in from out at
// sea, tie up at a berth, and leave (client/ships.ts); workers walk along the
// quay and out onto their ship's pier.
//
// Tiles are (k, j) from the landing (the main pier's first tile, on the shore):
// tile = landing + out * k + across * j, where `out` and `across` are unit steps
// along x or y, both pointing down the screen.
//
// It all follows from the design, the pier and the land: only the design is stored.
// layout.ts picks the pier's spot to give the harbour room (planHarbour scores it).

import { CLASSIC, SHORTEST_PIER, type DockKind, type Finger, type HarbourDesign } from './harbourDesign.ts';
import { noise } from './noise.ts';
import { terrainOf, type Terrain } from './terrain.ts';
import type { Point, Rect, TownMap } from './town.ts';

export type ShipSize = 'small' | 'medium' | 'large';

// A ship's length and how far its middle sits from its pier's middle, in tiles.
export const SHIP_LENGTH: Record<ShipSize, number> = { small: 2.8, medium: 3.9, large: 6 };
const SHIP_OFFSET: Record<ShipSize, number> = { small: 1.3, medium: 1.5, large: 1.7 }; // clear of the pier's deck
export const QUEUE_GAP = 1.5; // tiles between ships waiting at sea
const QUEUE_FROM = 2.5; //      tiles past the piers' end the first waiting ship's stern is

export const PIER_LENGTH = SHORTEST_PIER; // tiles of the main pier past the landing (layout.ts's PIER)
const BLOCK = 4; //               a frontage block is 4 by 4
const MOLE_GAP = 3; //            tiles from the quay's end to a breakwater: clear of the last ship
const SEA_ROOM = 3; //            tiles of sea a pier needs either side, for its ships

export type Pier = { j: number; length: number }; // j 0: the main pier
export type Frontage = Rect & { dock: DockKind };

export type Berth = {
  pier: number; // its pier's j (0: the main pier)
  length: number; // and its pier's length
  side: -1 | 1; // which side of it (-1: up the screen)
};

export type Harbour = {
  landing: Point;
  gate: Point; //     the main pier's end
  out: Point; //      unit step out to sea
  across: Point; //   unit step along the shore
  pier: Point[]; //   the main pier, landing to gate (walkable: it's the gate road)
  design: HarbourDesign;
  piers: Pier[]; //   every pier, the main one first
  moles: Pier[]; //   the breakwaters
  quay: Point[]; //   walkable stone: the quay, its open yards, the finger piers and breakwaters
  frontage: Frontage[]; // 4 by 4 blocks behind the quay (warehouses, yards): not walkable
  area: Rect; //      all of it, the berths' sea included: no trees, nothing else built
  span: [number, number]; // the quay's ends, in j
  berths: Berth[]; // the main pier's first, the far side first; then outwards
};

// Every tile the harbour paves: its quay, piers and breakwaters, under its frontage, the road in
// behind the quay, and (in a modern town) its main pier. A modern town's streets stop where it starts.
export function pavedOf(h: Harbour, modern: boolean): Set<string> {
  const tiles: Point[] = [...h.quay];
  for (const r of h.frontage) for (let x = r.x; x < r.x + r.w; x++) for (let y = r.y; y < r.y + r.h; y++) tiles.push({ x, y });
  for (let k = -4 * h.design.rows; k <= 0; k++) for (let j = -1; j <= 1; j++) tiles.push(harbourTile(h, k, j));
  if (modern) tiles.push(...h.pier);
  return new Set(tiles.map((p) => `${p.x},${p.y}`));
}

// The tile at (k, j).
export function harbourTile(h: { landing: Point; out: Point; across: Point }, k: number, j: number): Point {
  return { x: h.landing.x + h.out.x * k + h.across.x * j, y: h.landing.y + h.out.y * k + h.across.y * j };
}

// A rectangle of tiles from (k0, j0) to (k1, j1), both included.
export function harbourRect(h: { landing: Point; out: Point; across: Point }, k0: number, j0: number, k1: number, j1: number): Rect {
  const a = harbourTile(h, k0, j0), b = harbourTile(h, k1, j1);
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 };
}

// The harbour a pier at `landing`, going `out`, would have. `score`: how good a
// spot it is (more berths and frontage, no hills by the road in), for layout.ts.
export function planHarbour(
  terrain: Terrain, size: { width: number; height: number }, landing: Point, out: Point, design: HarbourDesign = CLASSIC,
): Harbour & { score: number } {
  const across = { x: out.y, y: out.x };
  const base = { landing, out, across };
  const at = (k: number, j: number) => harbourTile(base, k, j);
  const onMap = (p: Point) => p.x >= 1 && p.y >= 1 && p.x < size.width - 1 && p.y < size.height - 1;
  const sea = (k: number, j: number) => { const p = at(k, j); return onMap(p) && terrain.isSea(p.x, p.y); };
  const firm = (k: number, j: number) => { const p = at(k, j); return onMap(p) && !terrain.isHill(p.x, p.y); };
  // Open sea along a pier's line, `from` to `to` tiles across from it, for its whole length.
  const open = (j: number, from: number, to: number, length: number) => {
    for (let k = 2; k <= length + 1; k++) for (let d = from; d <= to; d++) if (!sea(k, j + d)) return false;
    return true;
  };
  const firmQuay = (from: number, to: number) => {
    for (let j = Math.min(from, to); j <= Math.max(from, to); j++) if (!firm(0, j) || !firm(1, j)) return false;
    return true;
  };

  // Finger piers, outwards on each side while there's sea for them and their ships,
  // and the quay on the way there isn't a hill. Each as long as designed, or as the sea allows.
  const piers: Pier[] = [{ j: 0, length: PIER_LENGTH }];
  const moles: Pier[] = [];
  const ends = [-1, 1].map((sign, s) => {
    let last = 0;
    for (const { gap, length: wanted } of design.fingers[s]!) {
      const j = last + sign * gap;
      if (!firmQuay(last + sign, j)) break;
      let length = wanted;
      while (length >= SHORTEST_PIER && !open(j, -SEA_ROOM, SEA_ROOM, length)) length--;
      if (length < SHORTEST_PIER) break;
      piers.push({ j, length });
      last = j;
    }
    let end = last + sign * 2;
    while (Math.abs(end) < design.quay[s]! && firmQuay(end + sign, end + sign)) end += sign;
    const mole = { j: end + sign * MOLE_GAP, length: design.moles[s]! };
    if (mole.length > 0 && firmQuay(end, mole.j) && open(mole.j, -1, 1, mole.length)) {
      moles.push(mole);
      end = mole.j;
    }
    return end;
  });
  const span: [number, number] = [ends[0]!, ends[1]!];

  // Berths: each side of each pier with open sea, nearest the main pier first.
  const berths: Berth[] = [];
  for (const { j, length } of [...piers].sort((a, b) => Math.abs(a.j) - Math.abs(b.j) || a.j - b.j)) {
    for (const side of [-1, 1] as const) {
      if (side < 0 ? open(j, -SEA_ROOM, -1, length) : open(j, 1, SEA_ROOM, length)) berths.push({ pier: j, length, side });
    }
  }
  if (berths.length === 0) berths.push({ pier: 0, length: PIER_LENGTH, side: -1 }); // a poor spot, but a berth all the same

  // The quay: rows 0 and 1 along the whole span, but the main pier's own tiles (road)
  // and hills; then the finger piers and breakwaters.
  const quay: Point[] = [];
  for (let j = span[0]; j <= span[1]; j++) for (const k of [0, 1]) if (j !== 0 && firm(k, j)) quay.push(at(k, j));
  for (const { j, length } of [...piers.slice(1), ...moles]) for (let k = 2; k <= length; k++) quay.push(at(k, j));

  // The frontage: 4 by 4 blocks behind the quay, either side of the road in, a row
  // or two deep. A place that's not built on is an open yard, paved like the quay.
  const frontage: Frontage[] = [];
  for (const [s, sign] of [-1, 1].entries()) {
    for (let j = 2; j + BLOCK - 1 <= Math.abs(span[s]!); j += BLOCK) {
      for (let row = 0; row < design.rows; row++) {
        const back = -(row + 1) * BLOCK;
        let ok = true;
        for (let k = back; k < back + BLOCK && ok; k++) for (let d = 0; d < BLOCK && ok; d++) ok = firm(k, sign * (j + d));
        if (!ok) break; // nothing behind a hill either
        const rect = harbourRect(base, back, sign * j, back + BLOCK - 1, sign * (j + BLOCK - 1));
        if (noise(j * sign, row, design.seed + 5) < design.fill) frontage.push({ ...rect, dock: dockAt(design, rect, j * sign, row) });
        else for (let k = back; k < back + BLOCK; k++) for (let d = 0; d < BLOCK; d++) quay.push(at(k, sign * (j + d)));
      }
    }
  }

  const depth = design.rows * BLOCK, longest = Math.max(...[...piers, ...moles].map((p) => p.length));
  const area = harbourRect(base, -depth, span[0] - 1, longest + 1, span[1] + 1);
  const pier = Array.from({ length: PIER_LENGTH + 1 }, (_, k) => at(k, 0));
  let hills = 0;
  for (let k = -depth - 2; k <= 0; k++) for (let j = -1; j <= 1; j++) if (!firm(k, j)) hills++;
  const score = berths.length * 100 + frontage.length * 10 - hills * 60;
  return { landing, gate: at(PIER_LENGTH, 0), out, across, design, pier, piers, moles, quay, frontage, area, span, berths, score };
}

function dockAt(design: HarbourDesign, r: Rect, j: number, row: number): DockKind {
  if (design.docks.length === 0) return (['warehouse', 'containers', 'shed'] as const)[Math.floor(noise(r.x, r.y, 91) * 3)]!;
  return design.docks[Math.floor(noise(j, row, design.seed + 6) * design.docks.length)]!;
}

// The design as it turned out on this land: what didn't fit is left out, so that the
// harbour stays the same even if more would fit once the map is bigger.
export function settled({ design, piers, moles, span }: Harbour): HarbourDesign {
  const side = (sign: number) => {
    const mine = piers.filter((p) => p.j * sign > 0);
    return mine.map((p, i) => ({ gap: Math.abs(p.j - (mine[i - 1]?.j ?? 0)), length: p.length }));
  };
  const mole = (sign: number) => moles.find((m) => m.j * sign > 0)?.length ?? 0;
  const end = (s: 0 | 1, sign: number) => Math.abs(span[s]) - (mole(sign) ? MOLE_GAP : 0);
  return { ...design, fingers: [side(-1), side(1)], moles: [mole(-1), mole(1)], quay: [end(0, -1), end(1, 1)] };
}

// A modern town's harbour grows with its level (shared/work.ts): a jetty at level 1, then more
// of its design's piers, quay and warehouses, and its breakwaters last. It stays on the plan's
// harbour site, which reaches HARBOUR_REACH tiles along the shore either side of the main pier.
const PIERS_AT = [0, 0, 2, 4, Infinity]; // finger piers, by level
export const HARBOUR_REACH = 13;

export function grownTo(design: HarbourDesign, level: number): HarbourDesign {
  const l = Math.max(1, Math.min(4, level));
  const keep = (fingers: Finger[], most: number): Finger[] => {
    const out: Finger[] = [];
    let j = 0;
    for (const f of fingers) {
      if (out.length >= most || j + f.gap > HARBOUR_REACH - 2) break;
      out.push(f);
      j += f.gap;
    }
    return out;
  };
  const piers = PIERS_AT[l]!;
  const reach = (n: number) => Math.min(n, HARBOUR_REACH, 2 + 3 * l);
  return {
    ...design,
    fingers: [keep(design.fingers[0], Math.ceil(piers / 2)), keep(design.fingers[1], Math.floor(piers / 2))],
    quay: [reach(design.quay[0]), reach(design.quay[1])],
    rows: l >= 3 ? design.rows : 1,
    fill: l >= 2 ? design.fill : Math.min(design.fill, 0.5),
    moles: l >= 4 ? design.moles : [0, 0],
  };
}

// The harbour of this map, or undefined if it has no pier (no gate road yet).
export function harbourOf(map: TownMap): Harbour | undefined {
  if (map.world.modern) return modernHarbourOf(map);
  const cached = cache.get(map);
  if (cached) return cached;
  const road = map.roads[0]?.points ?? [];
  const gate = map.gate;
  const end = road.at(-1);
  if (road.length < 2 || !end || end.x !== gate.x || end.y !== gate.y) return undefined;
  const before = road.at(-2)!;
  const out = { x: gate.x - before.x, y: gate.y - before.y };
  if (Math.abs(out.x) + Math.abs(out.y) !== 1) return undefined;
  const landing = { x: gate.x - out.x * PIER_LENGTH, y: gate.y - out.y * PIER_LENGTH };
  const { score: _, ...h } = planHarbour(terrainOf(map), map, landing, out, map.harbour);
  cache.set(map, h);
  return h;
}
const cache = new WeakMap<TownMap, Harbour>();

// A modern town has none until the agents build it, and in a replay of a time before that, none.
function modernHarbourOf(map: TownMap): Harbour | undefined {
  if (!map.harbour || !map.harbourAt || (map.levels?.harbour ?? 0) < 1) return undefined;
  const cached = cache.get(map);
  if (cached) return cached;
  const { landing, out } = map.harbourAt;
  const { score: _, ...h } = planHarbour(terrainOf(map), map, landing, out, grownTo(map.harbour, map.levels!.harbour));
  cache.set(map, h);
  return h;
}

// Every harbour: the town's first (if it has one yet), then those of map.ports, in order.
export function harboursOf(map: TownMap): Harbour[] {
  const first = harbourOf(map);
  if (!first) return [];
  let ports = portCache.get(map);
  if (!ports) {
    ports = (map.ports ?? []).map(({ landing, gate, harbour }) => {
      const out = { x: Math.sign(gate.x - landing.x), y: Math.sign(gate.y - landing.y) };
      const { score: _, ...h } = planHarbour(terrainOf(map), map, landing, out, harbour);
      return h;
    });
    portCache.set(map, ports);
  }
  return [first, ...ports];
}
const portCache = new WeakMap<TownMap, Harbour[]>();

// The berths of harbour `port` that are free for ships with other work: all but its ferries'.
export function workBerths(map: TownMap, port: number): Berth[] {
  const ferries = new Set((map.ferries ?? []).flatMap((f) => [f.a, f.b]).filter((d) => d.port === port).map((d) => d.berth));
  return (harboursOf(map)[port]?.berths ?? []).filter((_, i) => !ferries.has(i));
}

// Where a ship's middle is, in tiles (fractional), tied up at this berth: its
// stern just past the end of its pier, its bow towards the shore.
export function mooring(h: Harbour, berth: Berth, size: ShipSize): Point {
  return along(h, berth, size, berth.length + 0.8 - SHIP_LENGTH[size] / 2);
}

// Where a ship waiting for this berth lies, out past the piers. `ahead`: tiles
// taken by the ships waiting in front of it (their lengths and the gaps).
export function queueSpot(h: Harbour, berth: Berth, size: ShipSize, ahead: number): Point {
  return along(h, berth, size, berth.length + QUEUE_FROM + ahead + SHIP_LENGTH[size] / 2);
}

// The place `k` tiles out from the shore on this berth's line.
export function along(h: Harbour, berth: Berth, size: ShipSize, k: number): Point {
  const j = berth.pier + berth.side * SHIP_OFFSET[size];
  return {
    x: h.landing.x + 0.5 + h.out.x * k + h.across.x * j,
    y: h.landing.y + 0.5 + h.out.y * k + h.across.y * j,
  };
}

// Where a ship comes from and goes back to: straight out along its line, far
// enough to be out of sight close up, near enough to come in quickly (a web
// fetch takes a second or two). It fades in and out there (client/ships.ts).
export const OFFING = 18; // tiles

export function offing(h: Harbour, from: Point): Point {
  return { x: from.x + h.out.x * OFFING, y: from.y + h.out.y * OFFING };
}

// The tiles of a berth's pier a worker waits on for its ship: the ones beside
// the ship, nearest its middle first.
export function dockSpots(h: Harbour, berth: Berth, size: ShipSize): Point[] {
  const middle = berth.length + 0.8 - SHIP_LENGTH[size] / 2;
  return Array.from({ length: berth.length - 1 }, (_, i) => i + 2) // k = 2 to the pier's end
    .filter((k) => Math.abs(k + 0.5 - middle) < SHIP_LENGTH[size] / 2)
    .sort((a, b) => Math.abs(a + 0.5 - middle) - Math.abs(b + 0.5 - middle))
    .map((k) => harbourTile(h, k, berth.pier));
}

// Every tile of the main pier but the landing: where workers stand for a ship still at sea.
export function waitingSpots(h: Harbour): Point[] {
  return h.pier.slice(1);
}
