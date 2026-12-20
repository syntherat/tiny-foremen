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
// Only the home island is built on for now: the bridges to the others come later (step 7).
// There's no harbour at the start (step 6), and workers arrive at the stop on the street
// by the hall (the map's gate). What comes from outside comes by road (step 3): the plan's
// outside road is built from the start, over its bridge to the map's edge, with a depot
// by it where the trucks go from.

import path from 'node:path';
import { buildingKind } from '../../shared/kinds.ts';
import { cellMiddle, cellOf, CELL, planOf, type Character, type Dir, type MasterPlan, type Plot } from '../../shared/masterPlan.ts';
import { seedOf, terrainOf } from '../../shared/terrain.ts';
import { depotStep, doorstepOf, type Building, type Point, type Rect, type TownMap, type Way, type YardKind } from '../../shared/town.ts';
import { modernWorld } from '../../shared/worldShape.ts';

const STEP: Record<Dir, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const BIG = 30; //   files: a folder this big wants a city or industrial plot
const YARD_DETOUR = 50; // tiles further a yard will go to be on land that suits it
const BIG_PLOT = 3 * CELL; // tiles across: an industrial or farm plot
const SMALL_DEPOT = 30; // tiles further the depot will go for a small plot, leaving the big ones for farms and industry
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
  for (const folder of folders) town.raise(folder, tree.get(folder)!);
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

// New buildings for folders that need them, in a modern town (grow.ts does the rest).
export function raiseModern(town: TownMap, homeless: Map<string, string[]>): TownMap {
  const planner = new Planner({ ...town, buildings: [...town.buildings], roads: [...town.roads], paths: [...town.paths] });
  for (const [folder, files] of homeless) planner.raise(folder, files);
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

class Planner {
  map: TownMap;
  private plan: MasterPlan;
  private built = new Set<number>(); // road cells with a street built
  private hall: Plot | undefined;

  constructor(map: TownMap) {
    this.map = map;
    this.plan = planOf(map, terrainOf(map));
    for (const way of map.roads) for (const p of way.points) this.built.add(this.cellIndex(cellOf(p)));
    this.hall = this.hallPlot();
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
    const free = this.freePlots().filter((p) => p !== this.hall && this.isleOf(p) === 0);
    // The farm yards need room for rows of crops and a herd: a big plot (industrial or farm).
    const facing = free.filter((p) => p.front === 'S' && (kind === 'testing' || p.rect.w >= BIG_PLOT));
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
    return minBy(home.length > 0 ? home : free, (p) => dist(centre(p.rect), anchor) + (want.includes(p.character) ? 0 : 45));
  }

  private anchorFor(folder: string): Point {
    for (let f = folder; f !== ''; f = path.posix.dirname(f) === '.' ? '' : path.posix.dirname(f)) {
      const b = this.map.buildings.find((x) => x.folder === f);
      if (b) return centre(b.rect);
    }
    return this.hall ? centre(this.hall.rect) : cellMiddle(this.plan.start);
  }

  // Plots nothing stands on (a building, a yard; a cleared lot is free again).
  private freePlots(): Plot[] {
    const used = [...this.map.buildings.map((b) => b.rect), this.map.testingGround, this.map.farmland, this.map.pasture, ...(this.map.depot ? [this.map.depot.rect] : [])].filter((r) => r.w > 0);
    return this.plan.plots.filter((p) => !used.some((r) => overlaps(r, p.rect)));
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
    // Breadth first from the front cell over the plan's roads on the home island, to a built cell.
    const back = new Map<number, number>([[goal, -1]]);
    const queue = [goal];
    let found = -1;
    for (let head = 0; head < queue.length && found < 0; head++) {
      const i = queue[head]!, c = { x: i % this.plan.cols, y: Math.floor(i / this.plan.cols) };
      for (const n of neighbours(c)) {
        const j = this.cellIndex(n);
        const isle = this.plan.isle[j]!; // its own island's roads, and bridges over water (no island)
        if (back.has(j) || !this.isRoad(n) || (isle !== -1 && isle !== this.plan.isle[goal])) continue;
        back.set(j, i);
        if (this.built.has(j)) {
          found = j;
          break;
        }
        queue.push(j);
      }
    }
    if (found < 0) {
      this.layStreet([front]);
      return cellMiddle(front);
    }
    const cells: Point[] = [];
    for (let i = found; i !== -1; i = back.get(i)!) cells.push({ x: i % this.plan.cols, y: Math.floor(i / this.plan.cols) });
    this.layStreet(cells); // from the built street to the plot (layStreet turns it round)
    return cellMiddle(front);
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
