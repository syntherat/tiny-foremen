// A modern town (see docs/town.md, "Modern towns"): built on its world's master plan.
//
//   project -> its modern world (shared/worldShape.ts) -> its master plan (shared/masterPlan.ts)
//           -> folders take plots, one each, near their relatives; the street to a plot is
//              built when the plot is taken, back to the streets already built
//
// What's built is all on the map, as before: buildings, yards, roads (the streets built so
// far), paths (from doors to the street). The plan itself is worked out again from the world
// whenever it's needed, so a plot is free when nothing built stands on it.
//
// Buildings are solid: a building fills its plot but a ring of lawn, and its door is in the
// middle of the side facing the street. Its files are inside, not at desks you can see.
// The home island fills first. When the islands joined so far have only a few free plots left
// (BRIDGE_AHEAD), the agents build the plan's bridge to the next island (step 7), ready before
// it's needed; when home is full, folders go across. Everything built is joined to the stop by
// the hall by road. An island only a ferry could reach isn't built on yet.
// There's no harbour at the start (step 6), and workers arrive at the stop on the street
// by the hall (the map's gate). What comes from outside comes by road (step 3): the plan's
// outside road is built from the start, over its bridge to the map's edge, with a depot
// by it where the trucks go from.
// Structures and landmarks are earned as in an old town (one for every third building, a landmark
// for every 60), each on a free plot of its own, its kind picked by the district's character
// (shared/modernLooks.ts), and joined to the streets by road like everything else.
// The harbour is built by the agents (step 6): the first time the harbour's level reaches 1
// (shared/work.ts: the project's edits, and its outside trips counted three times), on the
// plan's kept site, with a road from its main pier to the streets. It grows with its level
// (grownTo() in shared/harbour.ts).

import path from 'node:path';
import { buildingKind } from '../../shared/kinds.ts';
import { cellMiddle, cellOf, CELL, planOf, type Character, type Dir, type MasterPlan, type Plot } from '../../shared/masterPlan.ts';
import { seedOf, terrainOf } from '../../shared/terrain.ts';
import { designOf } from '../../shared/harbourDesign.ts';
import { PIER_LENGTH } from '../../shared/harbour.ts';
import { depotStep, doorstepOf, isLandmark, structureStep, yardsOf, type Building, type Structure, type Point, type Rect, type TownMap, type Way, type YardKind } from '../../shared/town.ts';
import { modernWorld } from '../../shared/worldShape.ts';
import { LANDMARKS_FOR, STRUCTURES_FOR } from '../../shared/modernLooks.ts';
import { landmarksEarned, structuresEarned } from './settle.ts';

const STEP: Record<Dir, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const BIG = 30; //   files: a folder this big wants a city or industrial plot
const YARD_DETOUR = 50; // tiles further a yard will go to be on land that suits it
const BIG_PLOT = 3 * CELL; // tiles across: an industrial or farm plot
const SMALL_DEPOT = 30; // tiles further the depot will go for a small plot, leaving the big ones for farms and industry
const KEEP_FREE = 25; // plots a structure leaves free for folders still to come: it isn't put up on fewer
const BRIDGE_AHEAD = 8; // free plots left on the islands joined so far: the bridge to the next one goes up
const SMALL_LANDMARK = 150; // tiles further a landmark will go for a big plot (a stadium on a house plot would be a toy)
const YARD_FOR: Record<YardKind, Character[]> = {
  testing: ['city', 'suburb', 'village', 'industrial'],
  farmland: ['farmland'],
  pasture: ['farmland'],
};

// A brand-new modern town for these files.
export function buildModernTown(project: string, files: string[], truncated = false): TownMap {
  const { world, width, height } = modernWorld(seedOf(project));
  const nowhere: Rect = { x: 0, y: 0, w: 0, h: 0 };
  const empty: TownMap = {
    project, name: path.basename(project), width, height, world, gate: { x: 0, y: 0 },
    buildings: [], testingGround: nowhere, farmland: nowhere, pasture: nowhere,
    roads: [], paths: [], structures: [], cleared: [], fileCount: files.length, truncated,
  };
  const town = new Planner(empty);
  const tree = groupByFolder(files);

  // The hall's plot first (kept for it even while the root has no files): the town's
  // middle, and the stop where workers arrive is on its street.
  const hallPlot = town.hallPlot();
  town.map.gate = town.streetTo(hallPlot);
  const root = tree.get('');
  if (root) town.raise('', root, hallPlot);

  // The yards: the testing ground near the hall, the farm yards on the nearest farms.
  for (const kind of ['testing', 'farmland', 'pasture'] as const) town.addYard(kind);

  // The way out: the outside road and its depot, before the folders take the land by it.
  town.addOutside();

  // Then every other folder, district by district (top-level folder), biggest first.
  const folders = [...tree.keys()].filter((f) => f !== '');
  const top = (f: string) => f.split('/')[0]!;
  const size = new Map<string, number>();
  for (const f of folders) size.set(top(f), (size.get(top(f)) ?? 0) + tree.get(f)!.length);
  folders.sort((a, b) => (size.get(top(b))! - size.get(top(a))!) || (top(a) < top(b) ? -1 : top(a) > top(b) ? 1 : a < b ? -1 : 1));
  for (const folder of folders) {
    town.raise(folder, tree.get(folder)!);
    town.addStructures(); // as they're earned, so a big town has some before its land runs out
    town.addBridges();
  }
  town.addStructures();
  return town.map;
}

// A modern town saved before it had an outside road (step 3) gets one, and its depot,
// on land nothing stands on yet; everything already built stays where it is.
export function withOutside(town: TownMap): TownMap {
  if (!town.world.modern || town.outside) return town;
  const planner = new Planner({ ...town, roads: [...town.roads], paths: [...town.paths] });
  planner.addOutside();
  return planner.map;
}

// The harbour, once the town has earned it (its level is 1 or more) and hasn't built it yet.
// The same town back if not.
export function withHarbour(town: TownMap): TownMap {
  if (!town.world.modern || town.harbourAt || (town.levels?.harbour ?? 0) < 1) return town;
  const planner = new Planner({ ...town, roads: [...town.roads], paths: [...town.paths] });
  return planner.addHarbour() ? planner.map : town;
}

// Mends towns saved before 2026-12-20's fixes; nothing already built moves. A yard that found
// no plot gets one, and everything is joined to the stop by road (folders could once go to
// another island without a bridge).
export function mendTown(town: TownMap): TownMap {
  if (!town.world.modern || town.roads.length === 0) return town;
  const planner = new Planner({ ...town, roads: [...town.roads], paths: [...town.paths] });
  const joined = planner.joinStreets();
  const missing = yardsOf(town).filter((y) => y.rect.w === 0);
  for (const { kind } of missing) planner.addYard(kind);
  const found = yardsOf(planner.map).filter((y) => y.rect.w === 0).length < missing.length;
  const earned = planner.addStructures(); // a town saved before modern structures
  return joined || found || earned ? planner.map : town;
}

// New buildings for folders that need them, in a modern town (grow.ts does the rest).
export function raiseModern(town: TownMap, homeless: Map<string, string[]>): TownMap {
  const planner = new Planner({ ...town, buildings: [...town.buildings], roads: [...town.roads], paths: [...town.paths] });
  for (const [folder, files] of homeless) {
    planner.raise(folder, files);
    planner.addStructures();
    planner.addBridges();
  }
  planner.addStructures();
  return planner.map;
}

function groupByFolder(files: string[]): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const file of [...files].sort()) {
    const folder = path.posix.dirname(file) === '.' ? '' : path.posix.dirname(file);
    groups.set(folder, [...(groups.get(folder) ?? []), file]);
  }
  return groups;
}

const NEAR = 24; // tiles: what stands is looked up by squares this wide

class Planner {
  map: TownMap;
  private plan: MasterPlan;
  private built = new Set<number>(); // road cells with a street built
  private hall: Plot | undefined;
  private reach: Set<number>; // every road cell of the plan you can drive to from the town's start

  constructor(map: TownMap) {
    this.map = map;
    this.plan = planOf(map, terrainOf(map));
    for (const way of map.roads) for (const p of way.points) this.built.add(this.cellIndex(cellOf(p)));
    this.hall = this.hallPlot();
    this.reach = this.flood(this.cellIndex(frontCell(this.hall)), (c) => this.isRoad(c));
  }

  // Every cell you get to from this one over cells where `open` is true.
  private flood(start: number, open: (c: Point) => boolean): Set<number> {
    const seen = new Set([start]);
    for (const i of seen) {
      for (const n of neighbours({ x: i % this.plan.cols, y: Math.floor(i / this.plan.cols) })) if (open(n)) seen.add(this.cellIndex(n));
    }
    return seen;
  }

  // Streets to whatever isn't joined to the gate by road. True if any were missing.
  joinStreets(): boolean {
    const before = this.map.roads.length, all = this.built;
    this.built = this.flood(this.cellIndex(cellOf(this.map.gate)), (c) => all.has(this.cellIndex(c)));
    for (const path of this.map.paths) {
      const cell = cellOf(path.points.at(-1)!);
      if (all.has(this.cellIndex(cell)) && this.reach.has(this.cellIndex(cell))) this.streetToCell(cell);
    }
    return this.map.roads.length > before;
  }

  // The plot nearest the start: the hall's, whether or not it's built yet.
  hallPlot(): Plot {
    const start = cellMiddle(this.plan.start);
    const home = this.plan.plots.filter((p) => this.isleOf(p) === 0);
    return minBy(home.length > 0 ? home : this.plan.plots, (p) => dist(centre(p.rect), start) + (p.character === 'city' ? 0 : 6))!;
  }

  // A building for a folder, on the given plot or the best free one.
  raise(folder: string, files: string[], plot = this.plotFor(folder, files)): void {
    if (!plot) return; // no land left (a few hundred folders): later, the next island
    const rect = inset(plot.rect, 1);
    const door = doorOf(rect, plot.front);
    const b: Building = {
      folder,
      label: folder === '' ? this.map.name : path.posix.basename(folder),
      rect,
      door,
      desks: files.map((file) => ({ file, x: rect.x + Math.floor(rect.w / 2), y: rect.y + Math.floor(rect.h / 2) })),
      hiddenFiles: 0,
      front: plot.front,
      solid: true,
    };
    this.map.buildings.push(b);
    const joint = this.streetTo(plot);
    this.map.paths.push({ points: walk(doorstepOf(b), joint, plot.front) });
  }

  // A yard on the nearest free plot of a character that suits it; its gate faces the street
  // (yards' gates are at the bottom: so a plot whose street is below it).
  addYard(kind: YardKind): void {
    const near = this.hall ? centre(this.hall.rect) : cellMiddle(this.plan.start);
    const free = this.freePlots().filter((p) => p !== this.hall && this.isleOf(p) === 0 && p.front === 'S');
    // The farm yards would like room for rows of crops and a herd: a big plot (industrial or
    // farm). A world with none left that faces the right way gives them a small one.
    const big = free.filter((p) => p.rect.w >= BIG_PLOT);
    const facing = kind === 'testing' || big.length === 0 ? free : big;
    // A farm yard would rather be on a farm, but not at the far end of the world: workers walk there often.
    const suits = (p: Plot) => YARD_FOR[kind].includes(p.character);
    const plot = minBy(facing, (p) => dist(centre(p.rect), near) + (suits(p) ? 0 : YARD_DETOUR));
    if (!plot) return;
    const rect = inset(plot.rect, 1); // its lot is the plot
    if (kind === 'testing') this.map.testingGround = rect;
    else if (kind === 'farmland') this.map.farmland = rect;
    else this.map.pasture = rect;
    const gate = { x: rect.x + Math.floor(rect.w / 2), y: rect.y + rect.h - 1 };
    const joint = this.streetTo(plot);
    this.map.paths.push({ points: walk({ x: gate.x, y: gate.y + 1 }, joint, 'S') });
  }

  // The structures and landmarks the town has earned and hasn't put up yet. True if any were.
  addStructures(): boolean {
    this.map.structures = [...this.map.structures];
    const before = this.map.structures.length;
    const count = (landmark: boolean) => this.map.structures.filter((s) => isLandmark(s.kind) === landmark).length;
    const n = this.map.buildings.length;
    while (count(false) < structuresEarned(n) && this.addStructure(false));
    while (count(true) < landmarksEarned(n) && this.addStructure(true));
    return this.map.structures.length > before;
  }

  // One on the free plot nearest the building that earned it (every third, in the order they went up).
  private addStructure(landmark: boolean): boolean {
    const free = this.freePlots().filter((p) => p !== this.hall);
    if (free.length < KEEP_FREE) return false;
    const by = this.map.buildings[Math.min(this.map.buildings.length - 1, this.map.structures.length * 3)];
    const near = by ? centre(by.rect) : cellMiddle(this.plan.start);
    const plot = minBy(free, (p) => dist(centre(p.rect), near) + (landmark && p.rect.w < BIG_PLOT ? SMALL_LANDMARK : 0))!;
    const kinds: string[] = (landmark ? LANDMARKS_FOR : STRUCTURES_FOR)[plot.character];
    const kind = kinds[this.map.structures.filter((s) => kinds.includes(s.kind)).length % kinds.length] as Structure['kind'];
    const rect = inset(plot.rect, 1);
    const s: Structure = { kind, rect, front: plot.front };
    this.map.structures.push(s);
    const joint = this.streetTo(plot);
    this.map.paths.push({ points: walk(structureStep(s), joint, plot.front) });
    return true;
  }

  // The next island's bridge, when the islands joined so far are nearly full: the plan's bridge
  // sites in order (each joins a new island to one already joined), the street from the near end
  // to the town, then straight over the water to the far shore. True if one was built.
  addBridges(): boolean {
    let any = false;
    for (const site of this.plan.bridges) {
      const joined = this.joinedIsles();
      if (joined.has(site.isles[1])) continue;
      if (!joined.has(site.isles[0])) break; // the plan's bridges go out in order
      if (this.freePlots().filter((p) => joined.has(this.isleOf(p))).length >= BRIDGE_AHEAD) break;
      this.streetToCell(site.from);
      const dx = Math.sign(site.to.x - site.from.x), dy = Math.sign(site.to.y - site.from.y);
      const cells: Point[] = [];
      for (let c = { ...site.from }; ; c = { x: c.x + dx, y: c.y + dy }) {
        cells.push(c);
        if (c.x === site.to.x && c.y === site.to.y) break;
      }
      this.layStreet(cells);
      any = true;
    }
    return any;
  }

  // The islands with a street built on them (the home island always).
  private joinedIsles(): Set<number> {
    const isles = new Set([0]);
    for (const i of this.built) if (this.plan.isle[i]! >= 0) isles.add(this.plan.isle[i]!);
    return isles;
  }

  // The harbour on the plan's site: its main pier out from the middle of the site's shore, and a
  // road from the pier's end back over the site to the nearest street. False if there's no site
  // or no shore there to build on.
  addHarbour(): boolean {
    const site = this.plan.harbour;
    if (!site) return false;
    const terrain = terrainOf(this.map);
    const [dx, dy] = STEP[site.facing];
    const r = site.rect;
    let landing = { x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) };
    for (let n = 0; n < r.w + r.h && !terrain.isSea(landing.x + dx, landing.y + dy); n++) landing = { x: landing.x + dx, y: landing.y + dy };
    const end = { x: landing.x + dx * PIER_LENGTH, y: landing.y + dy * PIER_LENGTH };
    if (!terrain.isSea(end.x, end.y)) return false;

    // The nearest road cell you can drive to, behind the site.
    const roads = [...this.reach].map((i) => ({ x: i % this.plan.cols, y: Math.floor(i / this.plan.cols) }));
    const cell = minBy(roads, (c) => dist(cellMiddle(c), landing));
    if (!cell) return false;
    const joint = this.streetToCell(cell);
    const pier = Array.from({ length: PIER_LENGTH + 1 }, (_, k) => ({ x: end.x - dx * k, y: end.y - dy * k })); // from its end to the landing
    const inland = walk(landing, joint, site.facing).slice(1);
    this.map.roads.push({ points: [...pier, ...inland] }); // from its new end, out at sea, to where it joins
    // Its design is what it can grow into (a medium harbour at least); its level says how much of it stands.
    const seed = seedOf(this.map.project) + 7;
    this.map.harbour = designOf(seed, (['medium', 'large', 'massive'] as const)[seed % 3]);
    this.map.harbourAt = { landing, out: { x: dx, y: dy } };
    return true;
  }

  // The outside road: from the plan's first cell of it (on the home island's coast), joined to
  // the streets, straight out over the sea to the map's edge. Then the depot, on the free plot
  // nearest where it leaves the island (a small one, if there's one not much further).
  addOutside(): void {
    const cells = this.plan.outside;
    if (cells.length < 2) return; // no way out found: research and installs wait by the stop
    const head = cells[0]!, step = { x: cells[1]!.x - head.x, y: cells[1]!.y - head.y };
    this.streetToCell(head);
    const points: Point[] = [];
    for (let p = cellMiddle(head); p.x >= 0 && p.y >= 0 && p.x < this.map.width && p.y < this.map.height; p = { x: p.x + step.x, y: p.y + step.y }) points.push(p);
    for (const c of cells) this.built.add(this.cellIndex(c));
    this.map.outside = points;
    this.map.roads.push({ points: [...points].reverse() }); // from its new end, the edge, to where it joins

    const near = cellMiddle(head);
    const free = this.freePlots().filter((p) => p !== this.hall && this.isleOf(p) === 0);
    const plot = minBy(free, (p) => dist(centre(p.rect), near) + (p.rect.w > 2 * CELL || p.rect.h > 2 * CELL ? SMALL_DEPOT : 0));
    if (!plot) return;
    const rect = inset(plot.rect, 1);
    const depot = { rect, front: plot.front, gate: doorOf(rect, plot.front) };
    this.map.depot = depot;
    const joint = this.streetTo(plot);
    this.map.paths.push({ points: walk(depotStep(depot), joint, plot.front) });
  }

  // The best free plot for a folder: near its parent's building (or the hall), on the home
  // island, of a character that suits what the folder is.
  private plotFor(folder: string, files: string[]): Plot | undefined {
    const anchor = this.anchorFor(folder);
    const want = wanted(folder, files);
    const free = this.freePlots().filter((p) => p !== this.hall || folder === '');
    const home = free.filter((p) => this.isleOf(p) === 0);
    const joined = this.joinedIsles(), across = free.filter((p) => joined.has(this.isleOf(p))); // over a bridge already built
    return minBy(home.length > 0 ? home : across.length > 0 ? across : free, (p) => dist(centre(p.rect), anchor) + (want.includes(p.character) ? 0 : 45));
  }

  private anchorFor(folder: string): Point {
    for (let f = folder; f !== ''; f = path.posix.dirname(f) === '.' ? '' : path.posix.dirname(f)) {
      const b = this.map.buildings.find((x) => x.folder === f);
      if (b) return centre(b.rect);
    }
    return this.hall ? centre(this.hall.rect) : cellMiddle(this.plan.start);
  }

  private reached: { plot: Plot; squares: string[] }[] | undefined; // the plots you can drive to
  // Plots nothing stands on (a building, a yard; a cleared lot is free again).
  private freePlots(): Plot[] {
    const used = [...this.map.buildings.map((b) => b.rect), ...this.map.structures.map((s) => s.rect), this.map.testingGround, this.map.farmland, this.map.pasture, ...(this.map.depot ? [this.map.depot.rect] : [])].filter((r) => r.w > 0);
    // Each plot is compared with what stands near it only: a large town has thousands of plots, and hundreds of buildings.
    const near = new Map<string, Rect[]>();
    const squares = (r: Rect) => {
      const out: string[] = [];
      for (let y = Math.floor((r.y - 1) / NEAR); y <= Math.floor((r.y + r.h + 1) / NEAR); y++) for (let x = Math.floor((r.x - 1) / NEAR); x <= Math.floor((r.x + r.w + 1) / NEAR); x++) out.push(`${x},${y}`);
      return out;
    };
    for (const r of used) for (const s of squares(r)) { const list = near.get(s); if (list) list.push(r); else near.set(s, [r]); }
    this.reached ??= this.plan.plots.filter((p) => this.reach.has(this.cellIndex(frontCell(p)))).map((plot) => ({ plot, squares: squares(plot.rect) }));
    return this.reached.filter(({ plot, squares }) => !squares.some((s) => near.get(s)?.some((r) => overlaps(r, plot.rect)))).map(({ plot }) => plot);
  }

  private isleOf(p: Plot): number {
    return this.plan.isle[this.cellIndex(cellOf({ x: p.rect.x, y: p.rect.y }))]!;
  }

  private cellIndex(c: Point): number {
    return c.y * this.plan.cols + c.x;
  }

  // Build the street up to this plot: from the road cell in front of the middle of its
  // front, back along the plan's roads to the nearest street already built. Returns that
  // front cell's middle tile, where the plot's own path joins it.
  streetTo(plot: Plot): Point {
    return this.streetToCell(frontCell(plot));
  }

  // Build the street up to this road cell (see streetTo), and return its middle tile.
  private streetToCell(front: Point): Point {
    const goal = this.cellIndex(front);
    if (this.built.size === 0) {
      // The first street: the front cell and its neighbours along the road.
      const cells = [front, ...neighbours(front).filter((c) => this.isRoad(c))];
      this.layStreet(cells.length > 1 ? [cells[1]!, front] : [front]);
      return cellMiddle(front);
    }
    if (this.built.has(goal)) return cellMiddle(front);
    const isle = this.plan.isle[goal]!; // by its own island's roads, and bridges over water (no island), if they get there
    const route = this.routeToBuilt(goal, (i) => this.plan.isle[i] === -1 || this.plan.isle[i] === isle) ?? this.routeToBuilt(goal, () => true);
    this.layStreet(route ?? [front]); // from the built street to the plot (layStreet turns it round)
    return cellMiddle(front);
  }

  // Cells from the nearest street already built to this one, over the plan's roads.
  private routeToBuilt(goal: number, allowed: (cell: number) => boolean): Point[] | undefined {
    const back = new Map<number, number>([[goal, -1]]);
    const queue = [goal];
    let found = -1;
    for (let head = 0; head < queue.length && found < 0; head++) {
      const i = queue[head]!;
      for (const n of neighbours({ x: i % this.plan.cols, y: Math.floor(i / this.plan.cols) })) {
        const j = this.cellIndex(n);
        if (back.has(j) || !this.isRoad(n) || !allowed(j)) continue;
        back.set(j, i);
        if (this.built.has(j)) {
          found = j;
          break;
        }
        queue.push(j);
      }
    }
    if (found < 0) return undefined;
    const cells: Point[] = [];
    for (let i = found; i !== -1; i = back.get(i)!) cells.push({ x: i % this.plan.cols, y: Math.floor(i / this.plan.cols) });
    return cells;
  }

  private isRoad(c: Point): boolean {
    return c.x >= 0 && c.y >= 0 && c.x < this.plan.cols && c.y < this.plan.rows && this.plan.road[this.cellIndex(c)]! > 0;
  }

  // A street through these cells (each next to the last), through their middle tiles.
  private layStreet(cells: Point[]): void {
    const points: Point[] = [];
    for (const c of cells) {
      const to = cellMiddle(c);
      const from = points.at(-1);
      if (from) points.push(...walk(from, to, undefined).slice(1));
      else points.push(to);
      this.built.add(this.cellIndex(c));
    }
    if (points.length === 1) points.push({ x: points[0]!.x + 1, y: points[0]!.y }); // a way has two tiles at least
    this.map.roads.push({ points: points.reverse() } as Way); // ways run from the new end to where they join
  }
}

// What a folder would rather stand among.
function wanted(folder: string, files: string[]): Character[] {
  const kind = buildingKind({ folder, label: '', rect: { x: 0, y: 0, w: 0, h: 0 }, door: { x: 0, y: 0 }, desks: files.map((file) => ({ file, x: 0, y: 0 })), hiddenFiles: 0 });
  if (kind === 'hall') return ['city', 'village', 'suburb'];
  if (kind === 'barn') return ['industrial', 'farmland'];
  if (kind === 'shed' || kind === 'lab') return ['industrial', 'suburb', 'city'];
  if (files.length >= BIG) return ['city', 'industrial'];
  return ['city', 'suburb', 'village'];
}

// The road cell in front of the middle of a plot's front side.
function frontCell(p: Plot): Point {
  const c = { x: p.rect.x / CELL, y: p.rect.y / CELL, w: p.rect.w / CELL, h: p.rect.h / CELL };
  const mid = (n: number) => Math.floor((n - 1) / 2);
  switch (p.front) {
    case 'N': return { x: c.x + mid(c.w), y: c.y - 1 };
    case 'S': return { x: c.x + mid(c.w), y: c.y + c.h };
    case 'W': return { x: c.x - 1, y: c.y + mid(c.h) };
    case 'E': return { x: c.x + c.w, y: c.y + mid(c.h) };
  }
}

// The door: the middle of the side facing the street, nudged towards the front cell's middle.
function doorOf(r: Rect, front: Dir): Point {
  const mx = r.x + Math.floor((r.w - 1) / 2), my = r.y + Math.floor((r.h - 1) / 2);
  switch (front) {
    case 'N': return { x: mx, y: r.y };
    case 'S': return { x: mx, y: r.y + r.h - 1 };
    case 'W': return { x: r.x, y: my };
    case 'E': return { x: r.x + r.w - 1, y: my };
  }
}

// Tiles from `a` to `b`, one step at a time: first straight out along `first` (if given)
// until level with b, then across; else along x, then y.
function walk(a: Point, b: Point, first: Dir | undefined): Point[] {
  const out = [a];
  let p = { ...a };
  const go = (axis: 'x' | 'y') => {
    while (p[axis] !== b[axis]) {
      p = { ...p, [axis]: p[axis] + Math.sign(b[axis] - p[axis]) };
      out.push(p);
    }
  };
  const alongY = first === 'N' || first === 'S';
  if (alongY) {
    go('y');
    go('x');
  } else {
    go('x');
    go('y');
  }
  return out;
}

function neighbours(c: Point): Point[] {
  return Object.values(STEP).map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy }));
}

function inset(r: Rect, n: number): Rect {
  return { x: r.x + n, y: r.y + n, w: r.w - 2 * n, h: r.h - 2 * n };
}

function centre(r: Rect): Point {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function minBy<T>(list: T[], cost: (t: T) => number): T | undefined {
  let best: T | undefined, least = Infinity;
  for (const t of list) {
    const c = cost(t);
    if (c < least) [best, least] = [t, c];
  }
  return best;
}
