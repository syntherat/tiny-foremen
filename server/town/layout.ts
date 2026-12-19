// Turn a list of files into a town.
//
//   files -> folder tree -> one building per folder with files -> settle them on the island
//
// A building, with the ring of its lot:
//
//   . . . . . . . .     .  lot (open ground)
//   . # # # # # # .     #  wall
//   . # _ D D D # .     _  floor (walkway)
//   . # _ _ _ _ # .     D  desk, one per file
//   . # _ D D D # .
//   . # _ D D D # .     Desk rows come in back-to-back pairs around a
//   . # _ _ _ _ # .     walkway row, so every desk touches walkway.
//   . # # # _ # # .     The left column and bottom row are always walkway.
//   . . . . . . . .     The door is a gap in the bottom wall.
//
// The town settles from the middle of the island outwards (settle.ts finds each
// thing its site and lays its road or path), in this order:
//   1. The hall (the root folder's building) in the centre, and the road from
//      its doorstep to the gate, at the end of a pier.
//   0. The pier and the harbour round it (shared/harbour.ts), on the stretch of
//      coast with the most room for them.
//   2. A statue near the hall, and the yards (testing ground, farmland, pasture).
//   3. The districts (top-level folders), biggest first. Each building goes as
//      near as it can to its parent folder's, so relatives live side by side.

import path from 'node:path';
import { COAST_WOBBLE, seedOf, terrainOf, type World } from '../../shared/terrain.ts';
import { planHarbour, settled } from '../../shared/harbour.ts';
import { designOf, type HarbourDesign } from '../../shared/harbourDesign.ts';
import { lotOf, type Building, type Point, type Rect, type TownMap, type YardKind } from '../../shared/town.ts';
import { centreOf, doorstepOf, LANDMARK_SIZE, landmarksEarned, Land, Settler, STRUCTURE_SIZE, structuresEarned } from './settle.ts';

const YARDS: { kind: YardKind; size: { w: number; h: number } }[] = [
  { kind: 'testing', size: { w: 12, h: 12 } }, // tiles
  { kind: 'farmland', size: { w: 11, h: 8 } },
  { kind: 'pasture', size: { w: 10, h: 9 } },
];

const LAND_SLACK = 2.4; // land to have per tile of lot: room for roads, hills and lakes
const WILD_BELT = 20; // tiles of untouched land round the town
const RADIUS_STEP = 4; // so a few new files don't mean a slightly different coast
export const SEA_MARGIN = 10; // tiles of sea beyond the furthest headland
const EMPTY_HALL_FILES = 4; // the spot kept for the hall while the root has no files fits this many

// ---------- folder tree ----------

type Folder = { path: string; files: string[]; children: Map<string, Folder> };

function buildTree(files: string[]): Folder {
  const root: Folder = { path: '', files: [], children: new Map() };
  for (const file of files) {
    let folder = root;
    for (const name of file.split('/').slice(0, -1)) {
      let child = folder.children.get(name);
      if (!child) {
        child = { path: folder.path ? `${folder.path}/${name}` : name, files: [], children: new Map() };
        folder.children.set(name, child);
      }
      folder = child;
    }
    folder.files.push(file);
  }
  return root;
}

// ---------- desks inside a building ----------

// Which floor rows hold desks: offsets 1, 4, 7... are walkways, and the
// last row is the walkway by the door. Every desk row touches a walkway row.
function deskRowOffsets(floorHeight: number): number[] {
  const rows: number[] = [];
  for (let o = 0; o <= floorHeight - 2; o++) if (o % 3 !== 1) rows.push(o);
  return rows;
}

function deskCapacity(floorW: number, floorH: number): number {
  return (floorW - 1) * deskRowOffsets(floorH).length; // column 0 is the corridor
}

// Free desks a building gets beyond its files, so new files fit without a
// new building (see grow.ts): about one in five, at least one.
function spareDesks(files: number): number {
  return Math.max(1, Math.ceil(files / 5));
}

// Smallest floor that fits n desks: grow a square, then trim spare rows.
function floorSizeFor(n: number): { w: number; h: number } {
  let side = 3;
  while (deskCapacity(side, side) < n) side++;
  let h = side;
  while (h > 3 && deskCapacity(side, h - 1) >= n) h--;
  return { w: side, h };
}

// The size of a building's lot (building + the ring round it) for n files.
export function buildingBlockSize(files: number, spare = spareDesks(files)): { w: number; h: number } {
  const floor = floorSizeFor(files + spare);
  return { w: floor.w + 4, h: floor.h + 4 }; // + walls + the ring
}

// Every desk spot in a building, in filling order: row by row, left to right.
export function deskSlots(rect: Rect): Point[] {
  const floor = { x: rect.x + 1, y: rect.y + 1, w: rect.w - 2, h: rect.h - 2 };
  const slots: Point[] = [];
  for (const row of deskRowOffsets(floor.h)) {
    for (let col = 1; col < floor.w; col++) slots.push({ x: floor.x + col, y: floor.y + row });
  }
  return slots;
}

export function makeBuilding(folder: string, files: string[], rect: Rect, projectName: string): Building {
  const slots = deskSlots(rect);
  const desks = [...files].sort().map((file, i) => ({ file, ...slots[i]! }));
  return {
    folder,
    label: folder === '' ? projectName : path.posix.basename(folder),
    rect,
    door: { x: rect.x + Math.floor(rect.w / 2), y: rect.y + rect.h - 1 },
    desks,
    hiddenFiles: 0, // the building is sized to fit every file
  };
}

// ---------- the island ----------

// Every folder that gets a building, in settling order: the
// root, then district by district, biggest first, each in path order.
function foldersInOrder(root: Folder): Folder[] {
  const landOf = (folders: Folder[]) => folders.reduce((sum, f) => sum + areaOf(buildingBlockSize(f.files.length)), 0);
  const districts = sortedChildren(root).map(foldersUnder).sort((a, b) => landOf(b) - landOf(a)); // ties stay in path order
  return [...(root.files.length > 0 ? [root] : []), ...districts.flat()];
}

// A folder and everything below it, those with files, in path order.
function foldersUnder(folder: Folder): Folder[] {
  return [...(folder.files.length > 0 ? [folder] : []), ...sortedChildren(folder).flatMap(foldersUnder)];
}

// Not localeCompare: the order must not depend on the machine's language.
function sortedChildren(folder: Folder): Folder[] {
  return [...folder.children.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
}

function areaOf(size: { w: number; h: number }): number {
  return size.w * size.h;
}

// An island big enough for these folders, the yards and the structures, with a belt of wild land.
function islandRadius(folders: Folder[]): number {
  let land = areaOf(buildingBlockSize(EMPTY_HALL_FILES));
  for (const f of folders) land += areaOf(buildingBlockSize(f.files.length));
  for (const { size } of YARDS) land += (size.w + 2) * (size.h + 2);
  land += structuresEarned(folders.length) * (STRUCTURE_SIZE.w + 2) * (STRUCTURE_SIZE.h + 2);
  land += 12 * 30; // the harbour's frontage and quays, about
  land += landmarksEarned(folders.length) * (LANDMARK_SIZE.w + 2) * (LANDMARK_SIZE.h + 2);
  return Math.ceil((Math.sqrt((land * LAND_SLACK) / Math.PI) + WILD_BELT) / RADIUS_STEP) * RADIUS_STEP;
}

// The bare island, before anything is built. In the rare world whose middle is
// shut in by a ring of hills, no road could reach the sea: take another seed.
function wildIsland(project: string, radius: number): TownMap {
  const half = Math.ceil(radius * COAST_WOBBLE) + SEA_MARGIN;
  for (let seed = seedOf(project); ; seed += 1000) {
    const town = emptyTown(project, { seed, cx: half, cy: half, radius }, 2 * half + 1);
    if (new Land(town).isReachable(town.gate)) return town;
  }
}

function emptyTown(project: string, world: World, size: number): TownMap {
  const nowhere: Rect = { x: 0, y: 0, w: 0, h: 0 };
  const { gate, harbour } = pierOf(world, size, designOf(world.seed));
  return {
    project, name: path.basename(project), width: size, height: size, world, gate, harbour,
    buildings: [], testingGround: nowhere, farmland: nowhere, pasture: nowhere,
    roads: [], paths: [], structures: [], cleared: [], fileCount: 0, truncated: false,
  };
}

// The pier: straight out from the shore along x or y (towards the bottom of the
// screen), PIER_LENGTH tiles, ending at the gate. Of the lines across the island that
// give one, the one whose harbour (shared/harbour.ts) has the most berths and room
// for warehouses, landing nearest the shore at the bottom of the screen (from the
// centre along +1, +1) among the best.
// The design comes back as it turned out there.
function pierOf(world: World, size: number, design: HarbourDesign): { landing: Point; gate: Point; harbour: HarbourDesign } {
  const terrain = terrainOf({ world, width: size, height: size });
  // The last tile that isn't sea, going from `from` to the edge of the map.
  const lastLand = (from: Point, dx: number, dy: number): Point => {
    let last = from;
    for (let { x, y } = from; x < size && y < size; x += dx, y += dy) if (!terrain.isSea(x, y)) last = { x, y };
    return last;
  };
  const front = lastLand({ x: world.cx, y: world.cy }, 1, 1);
  let best: { landing: Point; score: number; plan: ReturnType<typeof planHarbour> } | undefined;
  for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
    for (let k = -world.radius; k <= world.radius; k++) {
      const from = { x: world.cx + dy * k, y: world.cy + dx * k }; // lines across the island, along x or y
      if (terrain.isSea(from.x, from.y)) continue;
      const landing = lastLand(from, dx, dy);
      if (terrain.isHill(landing.x, landing.y)) continue; // a road can't end on a hill
      const out = { x: dx, y: dy };
      const plan = planHarbour(terrain, { width: size, height: size }, landing, out, design);
      const score = plan.score - Math.hypot(landing.x - front.x, landing.y - front.y);
      if (!best || score > best.score) best = { landing, score, plan };
    }
  }
  const { landing, plan } = best!;
  return { landing, gate: plan.gate, harbour: settled(plan) };
}

// ---------- the town ----------

export function buildTown(project: string, files: string[], truncated = false): TownMap {
  const root = buildTree(files);
  const folders = foldersInOrder(root);
  const settler = new Settler(wildIsland(project, islandRadius(folders)));
  const { world, width } = settler.town;
  const { landing } = pierOf(world, width, settler.town.harbour!);
  settler.addPier(landing); // first, so that a big hall pushed off the centre can't land on it
  settler.addHarbour(); //    and the harbour round it: its warehouses and quays are kept free

  // 1. The hall and the road to the gate.
  const centre = { x: world.cx + 0.5, y: world.cy + 0.5 };
  const hallSize = buildingBlockSize(root.files.length || EMPTY_HALL_FILES);
  // No root files: only the spot is kept, with a wider clear ring, so the road's start isn't shut in by hills.
  const spot = root.files.length > 0 ? settler.siteFor(withoutRing(hallSize), centre, 0)
    : inner(settler.siteFor({ w: hallSize.w + 2, h: hallSize.h + 2 }, centre, 0));
  const hall = makeBuilding('', root.files, spot, settler.town.name);
  if (root.files.length > 0) {
    settler.town.buildings.push(hall);
    settler.land.occupy(hall.rect);
    settler.addGateRoad(doorstepOf(hall), landing);
  } else {
    // Keep its lot free, and the tiles round it free of roads, so a hall can still come.
    const kept = lotOf(lotOf(hall.rect));
    settler.land.occupy(kept);
    settler.addGateRoad({ x: hall.door.x, y: kept.y + kept.h }, landing);
  }

  // 2. The statue and the yards.
  settler.addStructure(doorstepOf(hall));
  for (const { kind, size } of YARDS) settler.addYard(kind, size, centre);

  // 3. The districts.
  for (const folder of folders) {
    if (folder !== root) raiseBuilding(settler, folder.path, folder.files, buildingBlockSize(folder.files.length));
  }
  return { ...settler.town, fileCount: files.length, truncated };
}

// A new building for a folder, as near as possible to its relatives.
// `size` is its lot's, from buildingBlockSize().
export function raiseBuilding(settler: Settler, folder: string, files: string[], size: { w: number; h: number }): void {
  const rect = settler.siteFor(withoutRing(size), anchorFor(folder, settler.town));
  settler.addBuilding(makeBuilding(folder, files, rect, settler.town.name));
}

// Where a folder's new building should go: by its folder's own building, else
// its nearest parent folder's, else the middle of the island.
function anchorFor(folder: string, town: TownMap): Point {
  for (let f = folder; ; f = path.posix.dirname(f) === '.' ? '' : path.posix.dirname(f)) {
    const b = town.buildings.find((b) => b.folder === f);
    if (b) return centreOf(b.rect);
    if (f !== '') continue;
    const isle = (folder !== '' && town.world.isles?.at(-1)) || town.world; // a new quarter starts on the newest island
    return { x: isle.cx, y: isle.cy };
  }
}

function withoutRing(size: { w: number; h: number }): { w: number; h: number } {
  return { w: size.w - 2, h: size.h - 2 };
}

// The same rectangle, 2 tiles in from every side.
function inner(r: Rect): Rect {
  return { x: r.x + 2, y: r.y + 2, w: r.w - 4, h: r.h - 4 };
}
