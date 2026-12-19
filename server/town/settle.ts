// Settles a town into its island, one thing at a time.
//
// Starting a town (layout.ts) and growing one (grow.ts) work the same way:
//
//   find a site near its relatives -> put it there -> lay a road or path to it
//
//   . . . . . . .     .  the lot's ring: no hill and no other lot, so you can
//   . # # # # # .        always walk round a thing, and everything stays reachable
//   . # # # # # .     #  the thing (building, yard or structure)
//   . # # D # # .     D  its door
//   . . . o . . .     o  its doorstep, where its road or path starts
//
// Two classes: Land knows the tiles (what's there, the best free site, the
// best route); Settler puts things on it and keeps the map's lists.

import { noise } from '../../shared/noise.ts';
import { BRIDGE, RouteFinder, wander } from '../../shared/route.ts';
import { terrainOf, type Terrain } from '../../shared/terrain.ts';
import { harboursOf } from '../../shared/harbour.ts';
import { openIsle } from './isles.ts';
import {
  deckOf, isEarned, isLandmark, lotOf, yardGate, yardsOf,
  type BigBridge, type Building, type Point, type Rect, type Structure, type StructureKind, type TownMap, type Way, type YardKind,
} from '../../shared/town.ts';

type Size = { w: number; h: number };

// What makes a site worse, counted in tiles of extra distance from where we want it.
const WATER_COST = 1; // per tile to fill in
const FOREST_COST = 4; // in the middle of a deep forest
const JITTER = 6; // at most: enough that things don't line up in a grid

// What makes ground harder to cross for a new road or path, on top of its own
// unevenness (wander() in shared/route.ts, around 1.3).
const FOREST_PRICE = 0.8; // in the middle of a deep forest
const FOOTHILL_PRICE = 0.8; // right beside a hill
const WALL_PRICE = 1; // in something's lot, close to its walls
const BESIDE_PRICE = 1.5; // next to an older way: join it, don't run along it
const TRODDEN = 0.7; // on an older path, when a road comes that way

// A town that spreads (grow.ts) fills in at most this share of a lot; with no such site left, it opens a new island.
const MOST_WET = 0.25;
const EXPAND_BY = 32; // tiles the map gains on its right and bottom when it's full
const PATH = 1, ROAD = 2; // what's in Land.way

export const STRUCTURE_SIZE: Size = { w: 3, h: 3 }; // most of them (see STRUCTURE_SIDE)
const SMALL_SIZE: Size = { w: 2, h: 2 };
export const LANDMARK_SIZE: Size = { w: 5, h: 5 };
const SMALLEST_LOT = 4; // a small structure's, with its ring
const BUILDINGS_PER_STRUCTURE = 3;
const BUILDINGS_PER_LANDMARK = 60;

// How many structures a town with this many buildings has earned: the one by
// the hall, then one for every third building. Landmarks are on top of these.
export function structuresEarned(buildings: number): number {
  return 1 + Math.floor(buildings / BUILDINGS_PER_STRUCTURE);
}

// A big town also earns a landmark for every 60 buildings.
export function landmarksEarned(buildings: number): number {
  return Math.floor(buildings / BUILDINGS_PER_LANDMARK);
}

// ---------- the land ----------

export class Land {
  readonly terrain: Terrain;
  readonly width: number;
  readonly height: number;
  // Per tile (y * width + x), 1 or 0:
  private hill: Uint8Array;
  private water: Uint8Array; // not filled in
  private reachable: Uint8Array; // not hill, and not shut in by hills: joined to the centre
  private hillTotals: Int32Array;
  private built: Uint8Array; // under a building, yard or structure
  private lots: Uint8Array; // the same with their rings
  private cleared: Uint8Array;
  private way: Uint8Array; // 0, PATH or ROAD
  private deck: Uint8Array; // a big bridge's: no other way may cross or join it there
  private besideWay: Uint8Array; // the same, for the tiles touching one (corners too), and on it
  private ground: Float32Array; // the price of crossing the bare land; 0: not worked out yet
  private routes: RouteFinder;
  private noRoom: { w: number; h: number; mostWet: number }[] = [];
  private fullRings = new Map<string, number>(); // per search (place and size): how many rings have no site left

  constructor(town: TownMap) {
    const { width: W, height: H } = town;
    this.terrain = terrainOf(town);
    this.width = W;
    this.height = H;
    this.hill = new Uint8Array(W * H);
    this.water = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (this.terrain.isHill(x, y)) this.hill[y * W + x] = 1;
        else if (this.terrain.isWater(x, y)) this.water[y * W + x] = 1;
      }
    }
    this.reachable = this.floodFrom(town.world.cy * W + town.world.cx);
    this.hillTotals = this.totalHills();
    this.built = new Uint8Array(W * H);
    this.lots = new Uint8Array(W * H);
    this.cleared = new Uint8Array(W * H);
    this.way = new Uint8Array(W * H);
    this.deck = new Uint8Array(W * H);
    this.besideWay = new Uint8Array(W * H);
    this.ground = new Float32Array(W * H);
    this.routes = new RouteFinder(W, H);

    for (const rect of town.cleared) this.clear(rect);
    for (const { rect } of [...town.buildings, ...yardsOf(town), ...town.structures]) if (rect.w > 0) this.occupy(rect);
    for (const way of town.paths) this.markWay(way, PATH);
    for (const way of town.roads) this.markWay(way, ROAD);
    this.keepHarbour(town);
    for (const bridge of town.bridges ?? []) this.keepBridge(bridge);
  }

  // Nobody's lot on a big bridge, beside it or right before its ends.
  keepBridge(bridge: BigBridge): void {
    const deck = deckOf(bridge);
    this.fill(this.deck, deck, 1);
    this.reserve(lotOf(lotOf(deck)));
  }

  // Is anything on this tile (a lot, the harbour, a way)?
  isUsed(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
    const i = y * this.width + x;
    return this.lots[i] === 1 || this.cleared[i] === 1 || this.way[i]! > 0;
  }

  // Firm, flat ground with nothing on it, where a big bridge may come ashore.
  isOpenGround(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
    const i = y * this.width + x;
    return this.reachable[i] === 1 && this.water[i] === 0 && !this.isUsed(x, y);
  }

  // Keep the harbours' land for them (shared/harbour.ts), once the town has its pier: their
  // warehouses and yards are built on, and nothing else goes on its quays or its berths' sea.
  keepHarbour(town: TownMap): void {
    for (const harbour of harboursOf({ ...town })) { // a copy: harboursOf() remembers its answer per map, and ours still changes
      for (const r of harbour.frontage) this.occupy(r);
      this.reserve(harbour.area);
    }
  }

  // Something now stands on `rect`: its lot is taken, and filled in.
  occupy(rect: Rect): void {
    this.fill(this.built, rect, 1);
    this.fill(this.lots, lotOf(rect), 1);
    this.fill(this.water, lotOf(rect), 0);
  }

  // Nobody else's lot may be here (the harbour's quays and berths), but ways may cross it.
  reserve(rect: Rect): void {
    const r = { x: Math.max(0, rect.x), y: Math.max(0, rect.y), w: 0, h: 0 };
    r.w = Math.min(this.width, rect.x + rect.w) - r.x;
    r.h = Math.min(this.height, rect.y + rect.h) - r.y;
    if (r.w > 0 && r.h > 0) this.fill(this.lots, r, 1);
  }

  // A lot that's empty again: free to build on, and no longer water.
  clear(lot: Rect): void {
    this.fill(this.cleared, lot, 1);
    this.fill(this.water, lot, 0);
  }

  markWay({ points }: Way, kind: number): void {
    const raise = (tiles: Uint8Array, i: number) => (tiles[i] = Math.max(kind, tiles[i]!));
    for (const { x, y } of points) {
      raise(this.way, y * this.width + x);
      this.eachNeighbour(x, y, (i) => raise(this.besideWay, i));
    }
  }

  // Is the island's middle joined to this tile without crossing a hill?
  isReachable(p: Point): boolean {
    return this.reachable[p.y * this.width + p.x] === 1;
  }

  // The best free site for something of this size, as near `near` as the land allows.
  //
  // Looks in square rings, outwards from `near`, until the best site so far beats
  // anything further out (a site's score is at least its distance). With
  // `reach`, only looks that far, and may find nothing. `mostWet`: the most water tiles to fill in.
  findSite(size: Size, near: Point, options: { reach?: number; waterCost?: number; jitter?: number; mostWet?: number } = {}): Rect | undefined {
    const { reach = 2 * Math.max(this.width, this.height), waterCost = WATER_COST, jitter = JITTER, mostWet = Infinity } = options;
    const { w, h } = size;
    if (this.noRoom.some((o) => w >= o.w && h >= o.h && mostWet <= o.mostWet)) return undefined;
    const x0 = Math.round(near.x - w / 2), y0 = Math.round(near.y - h / 2);
    const { seed } = this.terrain.world;
    let best: Rect | undefined, bestScore = Infinity;

    const consider = (x: number, y: number) => {
      if (x < 1 || y < 1 || x >= this.width || y >= this.height || this.isTaken(y * this.width + x)) return;
      const dx = x + w / 2 - near.x, dy = y + h / 2 - near.y;
      let score = Math.sqrt(dx * dx + dy * dy) + noise(x, y, seed + 20) * jitter;
      if (score >= bestScore) return; // before the slow part
      const wet = this.waterOnSite(x, y, w, h, Math.min(mostWet, (bestScore - score) / waterCost));
      if (wet < 0) return;
      score += wet * waterCost + this.terrain.forestAt(x + (w >> 1), y + (h >> 1)) * FOREST_COST;
      if (score < bestScore) {
        best = { x, y, w, h };
        bestScore = score;
      }
    };
    // Land only ever fills up, so rings that had no site last time still have none.
    const search = `${near.x},${near.y},${w},${h},${mostWet}`;
    const firstRing = this.fullRings.get(search) ?? 0;
    // Rounding x0 and y0 can make a ring up to a tile nearer than its number.
    for (let r = firstRing; r <= reach && r - 1 < bestScore; r++) {
      for (let i = -r; i <= r; i++) {
        consider(x0 + i, y0 - r);
        if (r > 0) consider(x0 + i, y0 + r);
      }
      for (let i = -r + 1; i < r; i++) {
        consider(x0 - r, y0 + i);
        consider(x0 + r, y0 + i);
      }
      if (!best) this.fullRings.set(search, r + 1);
    }
    if (!best && options.reach === undefined) this.noRoom.push({ w, h, mostWet }); // nowhere on the map, so nothing bigger fits either
    return best;
  }

  // How many tiles of water a lot here would fill in, or -1 if it can't be here:
  // off the map, a hill, another lot or a road in the way, or more water than `most`.
  private waterOnSite(x: number, y: number, w: number, h: number, most: number): number {
    const { width: W } = this;
    const left = x - 1, top = y - 1, right = x + w, bottom = y + h; // the ring
    if (left < 0 || top < 0 || right >= W || bottom >= this.height) return -1;
    // Quick checks first, as most sites fail: hills, then other lots. No lot is
    // smaller than 4 by 4, so one overlapping this one covers a tile of every 4th.
    if (this.hillsIn(left, top, right, bottom) > 0) return -1;
    for (let ty = top; ; ty = Math.min(ty + SMALLEST_LOT, bottom)) {
      for (let tx = left; ; tx = Math.min(tx + SMALLEST_LOT, right)) {
        if (this.isTaken(ty * W + tx)) return -1;
        if (tx === right) break;
      }
      if (ty === bottom) break;
    }
    let wet = 0;
    for (let ty = top; ty <= bottom; ty++) {
      for (let tx = left; tx <= right; tx++) {
        const i = ty * W + tx;
        const inRing = tx === left || tx === right || ty === top || ty === bottom;
        if (this.isTaken(i) || (!inRing && this.way[i])) return -1;
        wet += this.water[i]!;
      }
      if (wet > most) return -1;
    }
    return wet;
  }

  // How many tiles of hill (or land shut in by hills) a rectangle holds, corners
  // included, in four look-ups.
  private hillsIn(left: number, top: number, right: number, bottom: number): number {
    const row = this.width + 1, t = this.hillTotals;
    return t[(bottom + 1) * row + right + 1]! - t[(bottom + 1) * row + left]! - t[top * row + right + 1]! + t[top * row + left]!;
  }

  // Running totals for hillsIn(): each entry counts everything above and left of it.
  private totalHills(): Int32Array {
    const row = this.width + 1;
    const totals = new Int32Array(row * (this.height + 1));
    for (let y = 0; y < this.height; y++) {
      let line = 0;
      for (let x = 0; x < this.width; x++) {
        line += 1 - this.reachable[y * this.width + x]!;
        totals[(y + 1) * row + x + 1] = totals[y * row + x + 1]! + line;
      }
    }
    return totals;
  }

  // Can no new lot have this tile? A path takes it too, and a road with the tiles
  // beside it, except on a cleared lot: the old door's path is still there, and
  // may run in the new ring.
  private isTaken(i: number): boolean {
    return !this.reachable[i] || this.lots[i] === 1 || (!this.cleared[i] && (this.way[i]! > 0 || this.besideWay[i] === ROAD));
  }

  // The chain of tiles from a doorstep to a tile, or to the nearest road (or way
  // of any kind), without stepping on the ones to `avoid`.
  routeTo(start: Point, goal: Point | 'road' | 'way', avoid: Point[] = []): Point[] {
    const tileOf = (p: Point) => p.y * this.width + p.x;
    const avoided = new Set(avoid.map(tileOf));
    const isGoal = goal === 'road' ? (i: number) => this.way[i] === ROAD && !this.deck[i]
      : goal === 'way' ? (i: number) => this.way[i]! > 0 && !this.deck[i]
      : (i: number) => i === tileOf(goal);
    return this.routes.find(tileOf(start), (i) => (avoided.has(i) ? 0 : this.price(i)), isGoal)
      .map((i) => ({ x: i % this.width, y: Math.floor(i / this.width) }));
  }

  // How hard a tile is to cross; 0: a way can't go there.
  private price(i: number): number {
    if (this.hill[i] || this.built[i] || this.deck[i]) return 0;
    if (this.way[i]) return TRODDEN;
    if (this.water[i]) return BRIDGE;
    return (this.ground[i] ||= this.groundPrice(i)) + (this.lots[i] ? WALL_PRICE : 0) + (this.besideWay[i] ? BESIDE_PRICE : 0);
  }

  private groundPrice(i: number): number {
    const x = i % this.width, y = Math.floor(i / this.width);
    const { seed, cx, cy } = this.terrain.world;
    let byHill = false;
    this.eachNeighbour(x, y, (n) => (byHill ||= this.hill[n] === 1));
    return wander(seed, x - cx, y - cy) + this.terrain.forestAt(x, y) * FOREST_PRICE + (byHill ? FOOTHILL_PRICE : 0);
  }

  // The tile itself and the 8 round it.
  private eachNeighbour(x: number, y: number, visit: (tile: number) => void): void {
    for (let ny = Math.max(0, y - 1); ny <= Math.min(this.height - 1, y + 1); ny++) {
      for (let nx = Math.max(0, x - 1); nx <= Math.min(this.width - 1, x + 1); nx++) visit(ny * this.width + nx);
    }
  }

  // What's within `d` tiles of a rectangle: how many tiles of each, and how wooded (0 to 1).
  around(r: Rect, d: number): { sea: number; lake: number; hill: number; forest: number } {
    const seen = { sea: 0, lake: 0, hill: 0, forest: 0 };
    let tiles = 0;
    for (let y = Math.max(0, r.y - d); y < Math.min(this.height, r.y + r.h + d); y++) {
      for (let x = Math.max(0, r.x - d); x < Math.min(this.width, r.x + r.w + d); x++) {
        const i = y * this.width + x;
        tiles++;
        if (this.hill[i]) seen.hill++;
        else if (this.water[i]) this.terrain.isSea(x, y) ? seen.sea++ : seen.lake++;
        else seen.forest += this.terrain.forestAt(x, y);
      }
    }
    seen.forest /= tiles;
    return seen;
  }

  private fill(tiles: Uint8Array, r: Rect, value: number): void {
    for (let y = r.y; y < r.y + r.h; y++) tiles.fill(value, y * this.width + r.x, y * this.width + r.x + r.w);
  }

  private floodFrom(start: number): Uint8Array {
    const { width: W, height: H } = this;
    const seen = new Uint8Array(W * H);
    const stack = [start];
    seen[start] = 1;
    const visit = (i: number) => {
      if (seen[i] || this.hill[i]) return;
      seen[i] = 1;
      stack.push(i);
    };
    while (stack.length > 0) {
      const i = stack.pop()!, x = i % W;
      if (x > 0) visit(i - 1);
      if (x < W - 1) visit(i + 1);
      if (i >= W) visit(i - W);
      if (i < W * (H - 1)) visit(i + W);
    }
    return seen;
  }
}

// ---------- settling it ----------

export class Settler {
  town: TownMap; // our own copy: the map we were given never changes
  land: Land;

  // `spreads`: a town that grows opens new islands rather than fill in the sea. A new
  // one doesn't need to: its island is made big enough for it.
  private spreads: boolean;

  constructor(town: TownMap, { spreads = false } = {}) {
    this.spreads = spreads;
    this.town = {
      ...town,
      buildings: [...town.buildings], roads: [...town.roads], paths: [...town.paths],
      structures: [...town.structures], cleared: [...town.cleared],
    };
    this.land = new Land(this.town);
  }

  // A site for something new. There always is one: when there's no good land left,
  // a new island opens; and if there's no place for one, or the map is full, the map
  // gets bigger and we build on filled-in sea.
  siteFor(size: Size, near: Point, jitter?: number): Rect {
    if (this.spreads) {
      const mostWet = this.mostWet(size);
      const site = this.land.findSite(size, near, { jitter, mostWet })
        ?? (this.spread(size) ? this.land.findSite(size, near, { jitter, mostWet }) : undefined);
      if (site) return site;
    }
    while (true) {
      const site = this.land.findSite(size, near, { jitter });
      if (site) return site;
      this.town.width += EXPAND_BY;
      this.town.height += EXPAND_BY;
      this.land = new Land(this.town);
    }
  }

  private mostWet({ w, h }: Size): number {
    return this.spreads ? Math.floor((w + 2) * (h + 2) * MOST_WET) : Infinity;
  }

  // Open a new island with room for something of this size, and lay the road over its bridge, or its pier.
  private spread(size: Size): boolean {
    const opened = openIsle(this.town, this.land, size);
    if (!opened) return false;
    this.town = { ...this.town, ...opened.town };
    this.land = new Land(this.town);
    this.lay(opened.road, ROAD);
    return true;
  }

  // Put up a building and what comes with it: a road if it's the first of its
  // top-level folder, else a path; and a structure if the town has earned one.
  addBuilding(b: Building): void {
    const isFirst = !this.town.buildings.some((o) => topFolder(o) === topFolder(b));
    this.town.buildings.push(b);
    this.take(b.rect);
    if (isFirst) this.addRoad(doorstepOf(b));
    else this.addPath(doorstepOf(b));
    const count = (landmark: boolean) => this.town.structures.filter((s) => isEarned(s.kind) && isLandmark(s.kind) === landmark).length;
    while (count(false) < structuresEarned(this.town.buildings.length)) this.addStructure(centreOf(b.rect));
    while (count(true) < landmarksEarned(this.town.buildings.length)) this.addLandmark(centreOf(b.rect));
  }

  addYard(kind: YardKind, size: Size, near: Point): void {
    const rect = this.siteFor(size, near);
    const field = { testing: 'testingGround', farmland: 'farmland', pasture: 'pasture' } as const;
    this.town[field[kind]] = rect;
    this.take(rect);
    this.addRoad(below(yardGate(rect)));
  }

  // The harbour round the pier just laid.
  addHarbour(): void {
    this.land.keepHarbour(this.town);
  }

  // A structure somewhere round `near`, where the land suits a kind we have few of.
  // The town's first is always a statue.
  addStructure(near: Point): void {
    const { structures } = this.town;
    const choice = structures.length === 0
      ? { kind: 'statue' as const, rect: this.siteFor(STRUCTURE_SIZE, near) }
      : this.bestStructure(near);
    structures.push(choice);
    this.take(choice.rect);
    this.addPath(structureFront(choice.rect));
  }

  // Small and middling ones, wherever the land suits a kind we have few of.
  private bestStructure(near: Point): Structure {
    let best: (Structure & { used: number }) | undefined;
    for (const spot of this.spotsAround(near, 7, 11)) {
      for (const size of [STRUCTURE_SIZE, SMALL_SIZE]) {
        const rect = this.land.findSite(size, spot, { reach: 5, waterCost: 4, mostWet: this.mostWet(size) });
        if (!rect) continue;
        for (const kind of this.kindsFor(rect)) {
          const used = this.timesUsed(kind);
          if (!best || used < best.used) best = { kind, rect, used };
        }
      }
    }
    if (best) return { kind: best.kind, rect: best.rect };
    const rect = this.siteFor(STRUCTURE_SIZE, near);
    return { kind: this.kindsFor(rect)[0]!, rect };
  }

  // A landmark: a little further out, so it stands on its own, and of a kind
  // the town doesn't have yet where the land allows.
  addLandmark(near: Point): void {
    let best: (Structure & { used: number }) | undefined;
    for (const spot of this.spotsAround(near, 12, 16)) {
      const rect = this.land.findSite(LANDMARK_SIZE, spot, { reach: 8, waterCost: 6, mostWet: this.mostWet(LANDMARK_SIZE) });
      if (!rect) continue;
      for (const kind of this.landmarksFor(rect)) {
        const used = this.timesUsed(kind);
        if (!best || used < best.used) best = { kind, rect, used };
      }
    }
    const rect = best?.rect ?? this.siteFor(LANDMARK_SIZE, near);
    const choice = { kind: best?.kind ?? this.landmarksFor(rect)[0]!, rect };
    this.town.structures.push(choice);
    this.take(choice.rect);
    this.addPath(structureFront(choice.rect));
  }

  private timesUsed(kind: StructureKind): number {
    return this.town.structures.filter((s) => s.kind === kind).length;
  }

  // Ten places to consider, `from` to `from + spread` tiles away, all round.
  private spotsAround(near: Point, from: number, spread: number): Point[] {
    const salt = this.town.world.seed + this.town.structures.length;
    return Array.from({ length: 10 }, (_, i) => {
      const angle = (i + noise(i, 1, salt)) * (Math.PI / 5), distance = from + noise(i, 2, salt) * spread;
      return { x: near.x + Math.cos(angle) * distance, y: near.y + Math.sin(angle) * distance };
    });
  }

  // The kinds that suit the land round here (and fit this plot), the most telling first.
  private kindsFor(rect: Rect): StructureKind[] {
    const { sea, lake, hill, forest } = this.land.around(rect, 5);
    const { cx, cy } = this.town.world;
    const c = centreOf(rect);
    const central = Math.hypot(c.x - cx, c.y - cy) < 24;
    if (rect.w === SMALL_SIZE.w) {
      const kinds: StructureKind[] = [];
      if (forest > 0.4 || hill >= 6) kinds.push('shrine');
      if (central) kinds.push('well');
      return kinds.length > 0 ? kinds : ['beehives', 'well'];
    }
    const kinds: StructureKind[] = [];
    if (sea >= 8) kinds.push('lighthouse');
    if (lake >= 8) kinds.push('pavilion');
    if (hill >= 6) kinds.push('mine', 'watchtower', 'smithy');
    if (forest > 0.4) kinds.push('stoneCircle', 'camp');
    if (Math.hypot(c.x - cx, c.y - cy) < 16) kinds.push('fountain', 'statue');
    return kinds.length > 0 ? kinds : ['windmill', 'obelisk', 'greenhouse', 'smithy'];
  }

  private landmarksFor(rect: Rect): StructureKind[] {
    const { sea, hill, forest } = this.land.around(rect, 8);
    const kinds: StructureKind[] = [];
    if (sea >= 20) kinds.push('colossus');
    if (hill >= 12) kinds.push('castle');
    if (forest > 0.45) kinds.push('greatTree');
    kinds.push(this.land.terrain.biome === 'desert' ? 'pyramid' : 'amphitheatre');
    return kinds;
  }

  // The first road is the pier: straight out from the landing to the gate.
  private pier: Point[] = [];

  addPier(landing: Point): void {
    const { gate } = this.town;
    const dx = Math.sign(gate.x - landing.x), dy = Math.sign(gate.y - landing.y);
    const pier: Point[] = [landing];
    for (let { x, y } = landing; x !== gate.x || y !== gate.y; ) pier.push({ x: (x += dx), y: (y += dy) });
    this.pier = pier;
    this.lay(pier, ROAD);
  }

  // Then it's made longer: from the hall down to the shore, and on along the pier.
  addGateRoad(start: Point, landing: Point): void {
    // Not over the pier's own tiles: else it might come to it from the side, or from the sea.
    const route = this.land.routeTo(start, landing, this.pier.slice(1));
    this.town.roads[0] = { points: [...route, ...this.pier.slice(1)] };
    this.land.markWay(this.town.roads[0]!, ROAD);
  }

  // A road from `start` to the nearest one.
  addRoad(start: Point): void {
    this.lay(this.land.routeTo(start, 'road'), ROAD);
  }

  // A footpath from `start` to the nearest road or path.
  addPath(start: Point): void {
    this.lay(this.land.routeTo(start, 'way'), PATH);
  }

  private lay(points: Point[], kind: number): void {
    if (points.length < 2) return; // the doorstep is on a way already
    (kind === ROAD ? this.town.roads : this.town.paths).push({ points });
    this.land.markWay({ points }, kind);
  }

  // Something now stands here. Old cleared lots under its own are done with.
  private take(rect: Rect): void {
    this.land.occupy(rect);
    const lot = lotOf(rect);
    this.town.cleared = this.town.cleared.filter((c) => !contains(lot, c));
  }
}

// ---------- helpers ----------

export function centreOf(r: Rect): Point {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

export function doorstepOf(b: Building): Point {
  return below(b.door);
}

// Where a structure's path arrives: below the middle of its front side.
export function structureFront(r: Rect): Point {
  return { x: r.x + Math.floor(r.w / 2), y: r.y + r.h };
}

export function below(p: Point): Point {
  return { x: p.x, y: p.y + 1 };
}

function topFolder(b: Building): string {
  return b.folder.split('/')[0]!;
}

function contains(outer: Rect, r: Rect): boolean {
  return r.x >= outer.x && r.y >= outer.y && r.x + r.w <= outer.x + outer.w && r.y + r.h <= outer.y + outer.h;
}
