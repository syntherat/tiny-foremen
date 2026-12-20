// Everything on the map that isn't a building: roads, tracks, bridges, filled
// land, wild plants and rocks, props.
//
// Worked out from the town map alone, the same way every time, so the browser
// (which draws it) and the grid (which walks it) always agree.
//
//   road      the main ways (map.roads)
//   path      the footpaths (map.paths)
//   bridge    road or track tiles over water, and the whole decks of the big bridges
//   filled    lot tiles that were water: filled in, so they can be built on
//   wilds     the island's own trees, rocks, flowers... (shared/wilds.ts), but for
//             what was cleared: everything on a lot, a road or a track, and
//             whatever would block the way right beside a road
//   garden    small plants that come back on the open parts of lots
//   props     hay, crates, barrels... against a building's walls, by its kind,
//             and in the back corners of the yards (block walking)
//
// "Random" choices come from a hash of the tile's position, not Math.random,
// so a tile always gets the same thing, and the town looks the same on every load.

import { harboursOf } from './harbour.ts';
import { buildingKind, type BuildingKind } from './kinds.ts';
import { CELL } from './masterPlan.ts';
import { noise } from './noise.ts';
import { terrainOf } from './terrain.ts';
import { deckOf, lotOf, yardGate, yardsOf, type Point, type Rect, type TownMap, type Way, type YardKind } from './town.ts';
import { BLOCKS_WALKING, wildsOf, type Wild } from './wilds.ts';

export type PropKind = 'hay' | 'hayStack' | 'sacks' | 'crates' | 'barrel' | 'barrels' | 'corn';

export type Decor = {
  road: Set<string>; // "x,y"
  path: Set<string>;
  bridge: Set<string>; // also in road or path, but for the big bridges' sides
  filled: Point[];
  wilds: Wild[]; //       wild things still standing, and the gardens
  props: { x: number; y: number; kind: PropKind }[];
};

const PROP_CHANCE = 0.22;
const GARDEN = { bush: 0.05, flower: 0.12, grass: 0.3 }; // each up to this much of the noise

const PROPS_BY_KIND: Record<BuildingKind, PropKind[]> = {
  hall: ['barrels', 'barrel'],
  keep: ['barrels', 'crates'],
  market: ['crates', 'sacks', 'corn'],
  guild: ['barrel', 'barrels'],
  workshop: ['hay', 'sacks', 'corn'],
  library: ['barrel', 'crates'],
  barn: ['hay', 'hayStack', 'sacks'],
  gallery: ['barrel'],
  shed: ['crates', 'sacks'],
  lab: ['barrel', 'crates'],
};

// What stands in each yard's two back corners (inside the fence).
const YARD_CORNERS: Record<YardKind, [PropKind, PropKind]> = {
  testing: ['barrels', 'crates'],
  farmland: ['hayStack', 'sacks'],
  pasture: ['hay', 'barrel'],
};

export function decorate(map: TownMap): Decor {
  const { width: W, height: H } = map;
  const terrain = terrainOf(map);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
  const key = (x: number, y: number) => `${x},${y}`;

  // 1. Land in use: what's built on, and the lots round it.
  const built = new Uint8Array(W * H), lot = new Uint8Array(W * H);
  const fill = (tiles: Uint8Array, r: Rect) => forEachTile(r, (x, y) => { if (inside(x, y)) tiles[y * W + x] = 1; });
  const standing = [...map.buildings.map((b) => b.rect), ...yardsOf(map).map((y) => y.rect), ...map.structures.map((s) => s.rect)];
  for (const r of standing) {
    fill(built, r);
    fill(lot, lotOf(r));
  }
  for (const r of map.cleared) fill(lot, r); // already lots
  const inLot = (x: number, y: number) => inside(x, y) && lot[y * W + x] === 1;

  // 2. Roads and tracks; over water they're bridges.
  const road = new Set<string>(), path = new Set<string>(), bridge = new Set<string>();
  const lay = (tiles: Set<string>, ways: Way[]) => {
    for (const way of ways) for (const { x, y } of way.points) {
      if (!inside(x, y) || built[y * W + x] || (tiles === path && road.has(key(x, y)))) continue;
      tiles.add(key(x, y));
      if (!inLot(x, y) && terrain.isWater(x, y)) bridge.add(key(x, y));
    }
  };
  lay(road, map.roads);
  lay(path, map.paths);
  const decks = new Set<string>();
  for (const b of map.bridges ?? []) forEachTile(deckOf(b), (x, y) => { decks.add(key(x, y)); bridge.add(key(x, y)); });
  const onWay = (x: number, y: number) => road.has(key(x, y)) || path.has(key(x, y));

  // 3. Lots on water are filled in.
  const filled: Point[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (lot[y * W + x] && terrain.isWater(x, y)) filled.push({ x, y });

  // 4. The wild things that were left alone (none in a harbour: shared/harbour.ts).
  const areas = harboursOf(map).map((h) => h.area);
  const inHarbour = (x: number, y: number) => areas.some((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h);
  const besideRoad = (x: number, y: number) =>
    road.has(key(x + 1, y)) || road.has(key(x - 1, y)) || road.has(key(x, y + 1)) || road.has(key(x, y - 1));
  // A modern town's streets are a whole road cell wide (client/modernRoads.ts): nothing wild on them.
  const streetCells = new Set(map.world.modern ? map.roads.flatMap((way) => way.points.map((p) => `${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)}`)) : []);
  // Paired carriageways and full roundabouts extend beyond the road centre cells.
  for (const [k, { kind, turn }] of Object.entries(map.streetUpgrades ?? {})) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    if (kind === 'roundabout') {
      for (const i of [-1, 1]) for (const j of [-1, 1]) streetCells.add(key(x + i, y + j));
    } else if (kind === 'divided' || kind === 'split') {
      for (const side of [-1, 1]) streetCells.add(key(x + (turn % 2 ? side : 0), y + (turn % 2 ? 0 : side)));
    }
  }
  const onStreet = (x: number, y: number) => streetCells.has(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`);
  const wilds = wildsOf(terrain).filter((w) =>
    !inLot(w.x, w.y) && !onStreet(w.x, w.y) && !onWay(w.x, w.y) && !decks.has(key(w.x, w.y)) && !inHarbour(w.x, w.y) && !(BLOCKS_WALKING.has(w.kind) && besideRoad(w.x, w.y)));

  // 5. Props against each building's walls (not a modern building's: its extras are in its picture,
  // shared/modernLooks.ts).
  const decor: Decor = { road, path, bridge, filled, wilds, props: [] };
  const used = new Set<string>();
  for (const b of map.buildings) {
    if (b.solid && map.world.modern) continue;
    const kinds = PROPS_BY_KIND[buildingKind(b)];
    forEachTile(lotOf(b.rect), (x, y) => {
      if (!inside(x, y) || built[y * W + x] || onWay(x, y) || noise(x, y, 4) >= PROP_CHANCE) return;
      decor.props.push({ x, y, kind: kinds[Math.floor(noise(x, y, 5) * kinds.length)]! });
      used.add(key(x, y));
    });
  }

  // 6. Something in each yard's back corners.
  for (const { kind, rect: t } of yardsOf(map)) {
    const [left, right] = YARD_CORNERS[kind];
    decor.props.push({ x: t.x + 1, y: t.y + 1, kind: left }, { x: t.x + t.w - 2, y: t.y + 1, kind: right });
  }

  // 7. Gardens on what's left of the lots.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!lot[y * W + x] || built[y * W + x] || onWay(x, y) || used.has(key(x, y)) || inHarbour(x, y)) continue;
      const n = noise(x, y, 6), variant = Math.floor(noise(x, y, 7) * 1000);
      const kind = n < GARDEN.bush ? 'bush' : n < GARDEN.flower ? 'flower' : n < GARDEN.grass ? 'grass' : null;
      if (kind) wilds.push({ x, y, kind, variant });
    }
  }
  return decor;
}

// Tiles you can't walk through: trees, rocks and props.
export function decorBlocks(decor: Decor): Point[] {
  return [...decor.wilds.filter((w) => BLOCKS_WALKING.has(w.kind)), ...decor.props];
}

function forEachTile(r: Rect, visit: (x: number, y: number) => void): void {
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) visit(x, y);
}
