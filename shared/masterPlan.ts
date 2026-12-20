// The master plan of a modern world (see docs/world.md, "Modern worlds"): drawn once, built over time.
//
//   world + land -> districts, each with a character (farmland, village, suburb, city, industrial)
//               -> main roads between districts, bridge sites between islands, the outside road
//               -> the harbour's site, kept free
//               -> streets in each district, laid out by its character
//               -> plots along the streets, each facing its street
//
// Nothing here is stored: like the land, it's worked out from the world every time, the
// same way. The town (step 2) will take plots from it as folders need buildings.
//
// It works on a coarse grid of cells, CELL by CELL tiles: one road piece of the kits is
// one cell (scripts/render/scene.ts, TILES_PER_UNIT), so roads made of cells are roads
// made of road pieces, and plots are whole cells.

import { noise } from './noise.ts';
import type { Point, Rect } from './town.ts';
import { islesOf, isOnIsle, type Terrain, type World } from './terrain.ts';

export const CELL = 3; // tiles a side

export type Character = 'farmland' | 'village' | 'suburb' | 'city' | 'industrial';
export const CHARACTERS: Character[] = ['farmland', 'village', 'suburb', 'city', 'industrial'];
export type Flavour = 'mixed' | 'rural' | 'metro' | 'scattered';
export type Dir = 'N' | 'E' | 'S' | 'W'; // N: up the map (-y), E: +x, S: +y, W: -x

export type District = { id: number; isle: number; character: Character; seed: Point; cells: number };

// Kinds of road on a cell, the bigger wins where two meet.
export const ROAD = { none: 0, lane: 1, street: 2, main: 3 } as const;

export type Plot = { rect: Rect; district: number; character: Character; front: Dir };
export type BridgeSite = { from: Point; to: Point; isles: [number, number] }; // cells, both ends on land
export type HarbourSite = { rect: Rect; facing: Dir }; // tiles; facing: towards the sea

export type MasterPlan = {
  cols: number;
  rows: number;
  flavour: Flavour;
  start: Point; //            cell where the town starts: the home island's middle
  district: Int16Array; //    per cell: its district, or -1 (sea, hills, wild)
  isle: Int16Array; //        per cell: its island (0 is home), or -1 (sea)
  districts: District[];
  road: Uint8Array; //        per cell: ROAD
  plots: Plot[];
  bridges: BridgeSite[];
  ferried: number[]; //       islands no bridge can reach (a harbour and a ferry instead)
  harbour?: HarbourSite;
  outside: Point[]; //        cells of the outside road, from the home island to the map's edge
};

// ---- Tunables --------------------------------------------------------------

const DISTRICT_SPACING = 11; // cells between district seeds (about 33 tiles)
const CITY_REACH = 16; //       cells from the start: districts this near it are city, in a mixed or metro world
const LONGEST_BRIDGE = 11; //  cells of water a bridge may cross
const SHORT_WATER = 5; //       cells of lake or river a main road may cross on a bridge (11 if nothing shorter will do)
const HARBOUR = { along: 10, deep: 4 }; // cells
const FLAVOURS: [Flavour, number][] = [['mixed', 0.6], ['rural', 0.2], ['metro', 0.1], ['scattered', 0.1]];

// Streets: a lattice every `every` cells, with some stretches left out (`drop`), so it's
// a grid in a city and looser, with dead ends, elsewhere. Plots: w along the street, d deep.
const LAYOUT: Record<Character, { every: number; drop: number; kind: number; plot: { w: number; d: number } }> = {
  city: { every: 3, drop: 0, kind: ROAD.street, plot: { w: 2, d: 2 } },
  industrial: { every: 4, drop: 0.15, kind: ROAD.street, plot: { w: 3, d: 3 } },
  suburb: { every: 4, drop: 0.3, kind: ROAD.street, plot: { w: 2, d: 2 } },
  village: { every: 5, drop: 0.5, kind: ROAD.street, plot: { w: 2, d: 2 } },
  farmland: { every: 9, drop: 0.5, kind: ROAD.lane, plot: { w: 4, d: 4 } },
};

const STEPS: [Dir, number, number][] = [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]];

// ---- The plan --------------------------------------------------------------

export function masterPlan(world: World, terrain: Terrain): MasterPlan {
  const cols = Math.floor(terrain.width / CELL), rows = Math.floor(terrain.height / CELL);
  const g = new Cells(cols, rows, terrain, world);
  const flavour = flavourOf(world.seed);
  const start = g.nearestLand({ x: Math.floor(world.cx / CELL), y: Math.floor(world.cy / CELL) }, 0);

  const districts = g.makeDistricts(start, world.seed);
  giveCharacters(districts, g, flavour, world.seed, start);

  // Main roads first: every district's seed joined to its island's network.
  const isles = islesOf(world);
  for (let isle = 0; isle < isles.length; isle++) g.joinDistricts(districts.filter((d) => d.isle === isle));
  const { bridges, ferried } = g.bridgeIsles(isles.length, start);
  const outside = g.outsideRoad(start);

  const harbour = g.harbourSite(start);
  for (const d of districts) g.lay(d, world.seed);
  g.dropUnjoined(outside, ferried);
  const plots = g.cutPlots(districts);

  return {
    cols, rows, flavour, start, district: g.district, isle: g.isle, districts, road: g.road, plots, bridges, ferried, harbour, outside,
  };
}

// The plan of a map's world, worked out once per world and kept (a modern world only).
const plans: { world: World; width: number; height: number; plan: MasterPlan }[] = [];
export function planOf(map: { world: World; width: number; height: number }, terrain: Terrain): MasterPlan {
  const { world: w, width, height } = map;
  const found = plans.find((p) => p.width === width && p.height === height && p.world.seed === w.seed && p.world.cx === w.cx && p.world.cy === w.cy);
  if (found) return found.plan;
  const plan = masterPlan(w, terrain);
  plans.unshift({ world: w, width, height, plan });
  plans.length = Math.min(plans.length, 4);
  return plan;
}

// The cell a tile is in.
export function cellOf(p: Point): Point {
  return { x: Math.floor(p.x / CELL), y: Math.floor(p.y / CELL) };
}

// A cell's middle tile: roads run through it.
export function cellMiddle(c: Point): Point {
  return { x: c.x * CELL + 1, y: c.y * CELL + 1 };
}

export function flavourOf(seed: number): Flavour {
  let n = noise(seed, 41, 1);
  for (const [f, share] of FLAVOURS) {
    if (n < share) return f;
    n -= share;
  }
  return 'mixed';
}

// The tiles of a cell.
export function cellRect(c: Point, w = 1, h = 1): Rect {
  return { x: c.x * CELL, y: c.y * CELL, w: w * CELL, h: h * CELL };
}

// ---- Characters ------------------------------------------------------------

function giveCharacters(districts: District[], g: Cells, flavour: Flavour, seed: number, start: Point): void {
  const byIsle = new Map<number, District[]>();
  for (const d of districts) byIsle.set(d.isle, [...(byIsle.get(d.isle) ?? []), d]);
  for (const [isle, list] of byIsle) {
    const core = isle === 0 ? start : list[0]!.seed;
    list.sort((a, b) => dist(a.seed, core) - dist(b.seed, core));
    const n = list.length;
    const roll = (d: District, k: number) => noise(d.seed.x, d.seed.y, seed + k);
    list.forEach((d, r) => {
      const f = n === 1 ? 0 : r / (n - 1);
      d.character = characterAt(isle === 0, flavour, r, f, roll(d, 51));
      // A city core is more than one district: the ones right round the start join it.
      if (isle === 0 && (flavour === 'mixed' || flavour === 'metro') && r > 0 && dist(d.seed, core) < CITY_REACH) d.character = 'city';
    });
    // Industry: one estate (two in a metro world) on a big enough island, a little way out,
    // preferably by the coast, where it can have its own wharf later.
    const estates = isle === 0 ? (flavour === 'metro' ? 2 : 1) : n >= 6 && (flavour === 'mixed' || flavour === 'metro') ? 1 : 0;
    const candidates = list.slice(1).filter((d) => d.character !== 'city')
      .sort((a, b) => industryScore(b, g, list.indexOf(b) / Math.max(1, n - 1)) - industryScore(a, g, list.indexOf(a) / Math.max(1, n - 1)));
    for (const d of candidates.slice(0, estates)) d.character = 'industrial';
    // A mixed world always keeps farms somewhere.
    if (isle === 0 && flavour === 'mixed' && n >= 5 && !list.some((d) => d.character === 'farmland')) list.at(-1)!.character = 'farmland';
  }
}

function characterAt(home: boolean, flavour: Flavour, rank: number, f: number, n: number): Character {
  if (!home) {
    if (rank === 0) return flavour === 'metro' ? 'suburb' : 'village';
    if (f < 0.3 && (flavour === 'mixed' || flavour === 'metro')) return 'suburb';
    return n < 0.25 ? 'village' : 'farmland';
  }
  switch (flavour) {
    case 'mixed':
      if (rank === 0) return 'city';
      if (f < 0.3) return 'suburb';
      if (f < 0.6) return n < 0.5 ? 'village' : 'suburb';
      return n < 0.22 ? 'village' : 'farmland';
    case 'metro':
      if (f < 0.3) return 'city';
      if (f < 0.75) return 'suburb';
      return 'farmland';
    case 'rural':
      if (rank === 0) return 'village';
      return n < 0.2 ? 'village' : 'farmland';
    case 'scattered':
      if (rank === 0) return 'suburb';
      return n < 0.35 ? 'village' : 'farmland';
  }
}

// Middling distance from the core, and coast nearby.
function industryScore(d: District, g: Cells, f: number): number {
  return 1 - Math.abs(f - 0.45) * 1.5 + (g.nearCoast(d.seed, 8) ? 0.5 : 0);
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// ---- The grid of cells ------------------------------------------------------

class Cells {
  readonly district: Int16Array;
  readonly road: Uint8Array;
  private readonly buildable: Uint8Array; // flat, dry land all through
  private readonly wet: Uint8Array; //       mostly water
  readonly isle: Int16Array; //             which island, or -1
  private readonly kept: Uint8Array; //      the harbour's site: no streets, no plots
  private readonly taken: Uint8Array; //     under a plot
  private readonly sea: Uint8Array; //       open sea
  private readonly districts: District[] = [];
  readonly cols: number;
  readonly rows: number;

  constructor(cols: number, rows: number, terrain: Terrain, world: World) {
    this.cols = cols;
    this.rows = rows;
    const n = cols * rows;
    this.district = new Int16Array(n).fill(-1);
    this.road = new Uint8Array(n);
    this.buildable = new Uint8Array(n);
    this.wet = new Uint8Array(n);
    this.isle = new Int16Array(n).fill(-1);
    this.kept = new Uint8Array(n);
    this.taken = new Uint8Array(n);
    this.sea = new Uint8Array(n);
    const isles = islesOf(world);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        let flat = 0, water = 0;
        for (let ty = 0; ty < CELL; ty++) {
          for (let tx = 0; tx < CELL; tx++) {
            const X = x * CELL + tx, Y = y * CELL + ty;
            if (terrain.isWater(X, Y)) water++;
            else if (!terrain.isHill(X, Y)) flat++;
          }
        }
        const i = y * cols + x;
        this.buildable[i] = flat === CELL * CELL ? 1 : 0;
        this.wet[i] = water * 2 > CELL * CELL ? 1 : 0;
        const cx = x * CELL + CELL / 2, cy = y * CELL + CELL / 2;
        this.isle[i] = isles.findIndex((isle) => isOnIsle(isle, cx, cy));
        this.sea[i] = this.wet[i] && this.isle[i] === -1 ? 1 : 0;
      }
    }
  }

  at(p: Point): number {
    return p.y * this.cols + p.x;
  }
  inside(p: Point): boolean {
    return p.x >= 0 && p.y >= 0 && p.x < this.cols && p.y < this.rows;
  }
  canBuild(p: Point): boolean {
    return this.inside(p) && this.buildable[this.at(p)] === 1;
  }

  nearestLand(p: Point, isle: number): Point {
    let best = p, least = Infinity;
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        const i = y * this.cols + x;
        if (!this.buildable[i] || this.isle[i] !== isle) continue;
        const d = Math.hypot(x - p.x, y - p.y);
        if (d < least) [best, least] = [{ x, y }, d];
      }
    }
    return best;
  }

  nearCoast(p: Point, reach: number): boolean {
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const q = { x: p.x + dx, y: p.y + dy };
        if (this.inside(q) && this.sea[this.at(q)]) return true;
      }
    }
    return false;
  }

  // Seeds spread over the land, the start first; every buildable cell then goes to the
  // nearest seed it can walk to on its island (so hills and lakes make district edges).
  makeDistricts(start: Point, seed: number): District[] {
    const order: Point[] = [];
    for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) if (this.buildable[y * this.cols + x]) order.push({ x, y });
    order.sort((a, b) => noise(a.x, a.y, seed + 61) - noise(b.x, b.y, seed + 61));
    const seeds: Point[] = [start];
    for (const p of order) if (seeds.every((s) => dist(s, p) >= DISTRICT_SPACING)) seeds.push(p);

    const queue: Point[] = [];
    seeds.forEach((s, id) => {
      this.districts.push({ id, isle: this.isle[this.at(s)]!, character: 'farmland', seed: s, cells: 1 });
      this.district[this.at(s)] = id;
      queue.push(s);
    });
    for (let head = 0; head < queue.length; head++) {
      const p = queue[head]!, id = this.district[this.at(p)]!;
      for (const [, dx, dy] of STEPS) {
        const q = { x: p.x + dx, y: p.y + dy };
        if (!this.canBuild(q) || this.district[this.at(q)] !== -1 || this.isle[this.at(q)] !== this.districts[id]!.isle) continue;
        this.district[this.at(q)] = id;
        this.districts[id]!.cells++;
        queue.push(q);
      }
    }
    return this.districts;
  }

  // Main roads: a tree joining the districts' seeds, nearest first (like a minimum spanning
  // tree), each link found over the land and laid as a main road.
  joinDistricts(list: District[]): void {
    if (list.length < 2) return;
    const joined = [list[0]!];
    const rest = list.slice(1);
    while (rest.length > 0) {
      let best = 0, from = joined[0]!, least = Infinity;
      rest.forEach((d, k) => {
        for (const j of joined) {
          const dd = dist(d.seed, j.seed);
          if (dd < least) [best, from, least] = [k, j, dd];
        }
      });
      const d = rest.splice(best, 1)[0]!;
      joined.push(d);
      const path = this.route(from.seed, [d.seed], SHORT_WATER) ?? this.route(from.seed, [d.seed], LONGEST_BRIDGE);
      if (path) for (const p of path) this.road[this.at(p)] = ROAD.main;
    }
  }

  // The cheapest way over the land from a cell to any goal, preferring straight runs and
  // roads already planned; hills never, water only for short bridges (at most `water` cells in a row).
  route(from: Point, goals: Point[], water: number): Point[] | undefined {
    const n = this.cols * this.rows;
    const cost = new Float64Array(n * 4).fill(Infinity); // by cell and the way it was entered
    const back = new Int32Array(n * 4).fill(-1);
    const wetRun = new Uint8Array(n * 4);
    const goal = new Set(goals.map((p) => this.at(p)));
    const heap = new Heap();
    for (let d = 0; d < 4; d++) {
      cost[this.at(from) * 4 + d] = 0;
      heap.push(0, this.at(from) * 4 + d);
    }
    while (heap.size > 0) {
      const [c, state] = heap.pop();
      if (c > cost[state]!) continue;
      const i = state >> 2, dir = state & 3;
      if (goal.has(i)) {
        const out: Point[] = [];
        for (let s = state; s !== -1; s = back[s]!) out.push({ x: (s >> 2) % this.cols, y: Math.floor((s >> 2) / this.cols) });
        return out.reverse();
      }
      const x = i % this.cols, y = Math.floor(i / this.cols);
      for (let nd = 0; nd < 4; nd++) {
        const [, dx, dy] = STEPS[nd]!;
        const q = { x: x + dx, y: y + dy };
        if (!this.inside(q)) continue;
        const j = this.at(q);
        const isWet = this.wet[j] === 1;
        if (!isWet && !this.buildable[j] && !this.road[j]) continue; // hills, rough shores
        const run = isWet ? wetRun[state]! + 1 : 0;
        if (run > water) continue;
        if (this.kept[j]) continue;
        let step = this.road[j]! >= ROAD.main ? 0.35 : 1;
        if (isWet) step += 3;
        if (nd !== dir && c > 0) step += 0.8; // bends cost: long straight runs
        const ns = j * 4 + nd, nc = c + step;
        if (nc < cost[ns]!) {
          cost[ns] = nc;
          back[ns] = state;
          wetRun[ns] = run;
          heap.push(nc, ns);
        }
      }
    }
    return undefined;
  }

  // Every island after the first is joined by a straight bridge over open water to an island
  // already joined, at its shortest crossing; one no bridge can reach is left for a ferry.
  bridgeIsles(count: number, start: Point): { bridges: BridgeSite[]; ferried: number[] } {
    const bridges: BridgeSite[] = [], ferried: number[] = [];
    const joined = new Set([0]);
    const waiting = new Set(Array.from({ length: count - 1 }, (_, k) => k + 1));
    while (waiting.size > 0) {
      let best: BridgeSite | undefined, bestScore = Infinity;
      for (let y = 0; y < this.rows; y++) {
        for (let x = 0; x < this.cols; x++) {
          const i = y * this.cols + x;
          if (!this.buildable[i] || !joined.has(this.isle[i]!)) continue;
          for (const [, dx, dy] of STEPS) {
            for (let k = 1; k <= LONGEST_BRIDGE + 1; k++) {
              const q = { x: x + dx * k, y: y + dy * k };
              if (!this.inside(q)) break;
              const j = this.at(q);
              if (this.wet[j]) continue;
              const other = this.isle[j]!;
              if (k > 2 && this.buildable[j] && waiting.has(other)) {
                // a crossing: shorter is better, and near the start of town
                const score = k * 10 + dist({ x, y }, start) * 0.05;
                if (score < bestScore) [best, bestScore] = [{ from: { x, y }, to: q, isles: [this.isle[i]!, other] }, score];
              }
              break;
            }
          }
        }
      }
      if (!best) {
        for (const isle of waiting) ferried.push(isle);
        break;
      }
      bridges.push(best);
      joined.add(best.isles[1]);
      waiting.delete(best.isles[1]);
      // the bridge itself, and roads from its ends to each island's main roads
      const dx = Math.sign(best.to.x - best.from.x), dy = Math.sign(best.to.y - best.from.y);
      for (let p = { ...best.from }; ; p = { x: p.x + dx, y: p.y + dy }) {
        this.road[this.at(p)] = ROAD.main;
        if (p.x === best.to.x && p.y === best.to.y) break;
      }
      for (const end of [best.from, best.to]) this.joinToMain(end, this.isle[this.at(end)]!);
    }
    return { bridges, ferried };
  }

  // A main road from this cell to the nearest main road on its island (if there's one).
  // False if there's one but no way to it.
  private joinToMain(p: Point, isle: number): boolean {
    const goals: Point[] = [];
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        const i = y * this.cols + x;
        if (this.road[i] === ROAD.main && this.isle[i] === isle && !this.wet[i] && !(x === p.x && y === p.y)) goals.push({ x, y });
      }
    }
    if (goals.length === 0) return true;
    const path = this.route(p, goals, SHORT_WATER) ?? this.route(p, goals, LONGEST_BRIDGE);
    if (path) for (const q of path) this.road[this.at(q)] = ROAD.main;
    return !!path;
  }

  // The outside road: straight out from the home island's coast to the nearest edge of the
  // map (a causeway to the mainland, off the map), joined to the main roads. The best place
  // that can be joined up: a bit of coast cut off by hills or a lake would leave it on its own.
  outsideRoad(start: Point): Point[] {
    const options: { from: Point; dir: [number, number]; score: number }[] = [];
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        const i = y * this.cols + x;
        if (!this.buildable[i] || this.isle[i] !== 0) continue;
        for (const [, dx, dy] of STEPS) {
          // all open sea from the next cell to the edge
          let len = 0, ok = true;
          for (let q = { x: x + dx, y: y + dy }; this.inside(q); q = { x: q.x + dx, y: q.y + dy }) {
            if (!this.sea[this.at(q)]) { ok = false; break; }
            len++;
          }
          if (ok && len > 0) options.push({ from: { x, y }, dir: [dx, dy], score: len + dist({ x, y }, start) * 0.15 });
        }
      }
    }
    options.sort((a, b) => a.score - b.score);
    const best = options.find((o) => this.joinToMain(o.from, 0)) ?? options[0];
    if (!best) return [];
    const cells: Point[] = [];
    for (let q = { ...best.from }; this.inside(q); q = { x: q.x + best.dir[0], y: q.y + best.dir[1] }) {
      cells.push(q);
      this.road[this.at(q)] = ROAD.main;
    }
    return cells;
  }

  // The harbour's site: on the home island's coast, open sea in front, flat land behind,
  // not too far from the start. Kept free of streets and plots until the harbour is built.
  harbourSite(start: Point): HarbourSite | undefined {
    let best: HarbourSite | undefined, bestScore = -Infinity;
    const { along, deep } = HARBOUR;
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        for (const [dir, dx, dy] of STEPS) {
          // the site: `along` cells by `deep`, its seaward edge on the coast, facing dir
          const r = dx !== 0
            ? { x: dx > 0 ? x - deep + 1 : x, y: y - Math.floor(along / 2), w: deep, h: along }
            : { x: x - Math.floor(along / 2), y: dy > 0 ? y - deep + 1 : y, w: along, h: deep };
          if (r.x < 0 || r.y < 0 || r.x + r.w > this.cols || r.y + r.h > this.rows) continue;
          let land = 0, road = 0;
          for (let j = r.y; j < r.y + r.h; j++) {
            for (let i = r.x; i < r.x + r.w; i++) {
              const k = j * this.cols + i;
              if (this.buildable[k] && this.isle[k] === 0) land++;
              if (this.road[k]) road++;
            }
          }
          if (land < r.w * r.h * 0.75) continue;
          // open sea in front, all along it, 6 cells out
          let sea = 0;
          for (let s = 1; s <= 6; s++) {
            for (let a = 0; a < along; a++) {
              const q = dx !== 0 ? { x: (dx > 0 ? r.x + r.w - 1 : r.x) + dx * s, y: r.y + a } : { x: r.x + a, y: (dy > 0 ? r.y + r.h - 1 : r.y) + dy * s };
              if (this.inside(q) && this.sea[this.at(q)]) sea++;
            }
          }
          if (sea < along * 6 * 0.8) continue;
          const d = dist({ x: r.x + r.w / 2, y: r.y + r.h / 2 }, start);
          const score = sea + land - road * 3 - Math.abs(d - 25) * 1.5;
          if (score > bestScore) [best, bestScore] = [{ rect: r, facing: dir }, score];
        }
      }
    }
    if (!best) return undefined;
    const r = best.rect;
    for (let j = r.y; j < r.y + r.h; j++) for (let i = r.x; i < r.x + r.w; i++) this.kept[j * this.cols + i] = 1;
    return { rect: { x: r.x * CELL, y: r.y * CELL, w: r.w * CELL, h: r.h * CELL }, facing: best.facing };
  }

  // Streets in a district: its lattice, less the dropped stretches.
  lay(d: District, seed: number): void {
    const { every, drop, kind } = LAYOUT[d.character];
    const ox = Math.floor(noise(d.id, 1, seed + 71) * every), oy = Math.floor(noise(d.id, 2, seed + 71) * every);
    const mine = (p: Point) => this.inside(p) && this.district[this.at(p)] === d.id && this.buildable[this.at(p)] === 1 && !this.kept[this.at(p)];
    // Rows and columns of the lattice, each cut into stretches between crossings.
    for (const across of [true, false]) {
      const lines = across ? this.rows : this.cols, length = across ? this.cols : this.rows;
      for (let l = 0; l < lines; l++) {
        if ((l - (across ? oy : ox) + every * 1000) % every !== 0) continue;
        let stretch: Point[] = [];
        const finish = () => {
          if (stretch.length > 0 && noise(stretch[0]!.x, stretch[0]!.y, seed + (across ? 73 : 79)) >= drop) {
            for (const p of stretch) this.road[this.at(p)] = Math.max(this.road[this.at(p)]!, kind);
          }
          stretch = [];
        };
        for (let k = 0; k < length; k++) {
          const p = across ? { x: k, y: l } : { x: l, y: k };
          if (!mine(p)) { finish(); continue; }
          stretch.push(p);
          const crossing = ((across ? p.x - ox : p.y - oy) + every * 1000) % every === 0;
          if (crossing && stretch.length > 1) {
            finish();
            stretch.push(p);
          }
        }
        finish();
      }
    }
  }

  // Roads that don't join up are taken out: every road reaches the outside road (over the
  // bridges), or on an island left for a ferry, that island's main roads.
  dropUnjoined(outside: Point[], ferried: number[]): void {
    const seen = new Uint8Array(this.cols * this.rows);
    const queue: number[] = [];
    const from = (i: number) => {
      if (this.road[i] && !seen[i]) {
        seen[i] = 1;
        queue.push(i);
      }
    };
    for (const p of outside) from(this.at(p));
    const byShip = new Set(ferried);
    this.road.forEach((r, i) => {
      if (r === ROAD.main && byShip.has(this.isle[i]!)) from(i);
    });
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!, x = i % this.cols, y = Math.floor(i / this.cols);
      for (const [, dx, dy] of STEPS) {
        const q = { x: x + dx, y: y + dy };
        if (!this.inside(q)) continue;
        const j = this.at(q);
        if (!seen[j] && this.road[j]) {
          seen[j] = 1;
          queue.push(j);
        }
      }
    }
    this.road.forEach((r, i) => {
      if (r && !seen[i]) this.road[i] = ROAD.none;
    });
  }

  // Plots along every road, on the district's own land, their whole front on the road.
  cutPlots(districts: District[]): Plot[] {
    const plots: Plot[] = [];
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        if (!this.road[y * this.cols + x]) continue;
        for (const [dir, dx, dy] of STEPS) {
          const first = { x: x + dx, y: y + dy };
          if (!this.canBuild(first)) continue;
          const id = this.district[this.at(first)]!;
          if (id < 0) continue;
          const d = districts[id]!;
          const { w, d: deep } = LAYOUT[d.character].plot;
          // the plot runs `w` cells along the road (from this cell onwards) and `deep` away from it
          const along: [number, number] = dx !== 0 ? [0, 1] : [1, 0];
          const cells: Point[] = [];
          let ok = true;
          for (let a = 0; a < w && ok; a++) {
            const front = { x: x + along[0] * a, y: y + along[1] * a };
            if (!this.inside(front) || !this.road[this.at(front)]) ok = false;
            for (let k = 1; k <= deep && ok; k++) {
              const q = { x: front.x + dx * k, y: front.y + dy * k };
              if (!this.canBuild(q) || this.road[this.at(q)] || this.taken[this.at(q)] || this.kept[this.at(q)] || this.district[this.at(q)] !== id) ok = false;
              else cells.push(q);
            }
          }
          if (!ok) continue;
          for (const q of cells) this.taken[this.at(q)] = 1;
          const xs = cells.map((c) => c.x), ys = cells.map((c) => c.y);
          const corner = { x: Math.min(...xs), y: Math.min(...ys) };
          const facing: Dir = dir === 'N' ? 'S' : dir === 'S' ? 'N' : dir === 'E' ? 'W' : 'E'; // the plot faces back at the road
          plots.push({ rect: cellRect(corner, Math.max(...xs) - corner.x + 1, Math.max(...ys) - corner.y + 1), district: id, character: d.character, front: facing });
        }
      }
    }
    return plots;
  }
}

// A small binary heap of (cost, value), cheapest first.
class Heap {
  private items: [number, number][] = [];
  get size(): number {
    return this.items.length;
  }
  push(cost: number, value: number): void {
    const a = this.items;
    a.push([cost, value]);
    for (let i = a.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (a[p]![0] <= a[i]![0]) break;
      [a[p], a[i]] = [a[i]!, a[p]!];
      i = p;
    }
  }
  pop(): [number, number] {
    const a = this.items, top = a[0]!, last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l]![0] < a[m]![0]) m = l;
        if (r < a.length && a[r]![0] < a[m]![0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i]!, a[m]!];
        i = m;
      }
    }
    return top;
  }
}
