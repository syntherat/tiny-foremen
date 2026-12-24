// The town map: what the server builds from a codebase and the browser draws.
// All positions are in tiles (whole numbers), with (0,0) at the top-left.

import type { BuildingKind } from './kinds.ts';
import type { DockKind, HarbourDesign } from './harbourDesign.ts';
import type { Dir } from './masterPlan.ts';
import type { World } from './terrain.ts';
import type { Levels, Work } from './work.ts';

export type Rect = { x: number; y: number; w: number; h: number };
export type Point = { x: number; y: number };

export type Desk = {
  file: string; // path relative to the project, e.g. 'src/app.ts'
  x: number;
  y: number;
};

// One folder that directly contains files.
// The outer ring of `rect` is wall; everything inside is floor.
export type Building = {
  folder: string; // '' for the project root, else e.g. 'src/utils'
  label: string; // short name to show, e.g. 'utils'
  rect: Rect;
  door: Point; // a gap in the bottom wall
  desks: Desk[];
  hiddenFiles: number; // files that did not fit (0 almost always)
  // Set only in a replay, where a building goes up before all its files are
  // back: what it will be once they are, so it doesn't change type or height
  // halfway (see server/replay/rebuild.ts).
  planned?: { kind: BuildingKind; files: number };
  // A modern town's buildings (docs/world.md, "Modern worlds"): the door is on the side facing
  // its street (`front`), and the building is solid: workers go to its door, not to desks
  // inside, so `desks` only says which files are in it. Neither: a door at the bottom, desks inside.
  front?: Dir;
  solid?: boolean;
  // How developed it is, 0 to 4, from the work done on its folder (shared/work.ts). None: 0.
  level?: number;
};

// Outside the door: where a building's path starts and its workers stand.
export function doorstepOf(b: { door: Point; front?: Dir }): Point {
  const [dx, dy] = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }[b.front ?? 'S'];
  return { x: b.door.x + dx!, y: b.door.y + dy! };
}

// Where a structure's path ends: the tile in front of the middle of its front side (the bottom, for an old one).
// A modern one's middle is nudged as a building's door is (server/town/planned.ts).
export function structureStep(s: { rect: Rect; front?: Dir }): Point {
  const r = s.rect;
  if (!s.front) return { x: r.x + Math.floor(r.w / 2), y: r.y + r.h };
  const mx = r.x + Math.floor((r.w - 1) / 2), my = r.y + Math.floor((r.h - 1) / 2);
  const door = { N: { x: mx, y: r.y }, S: { x: mx, y: r.y + r.h - 1 }, W: { x: r.x, y: my }, E: { x: r.x + r.w - 1, y: my } }[s.front];
  return doorstepOf({ door, front: s.front });
}

// The fenced yards: open ground with a gate, where a kind of task is done.
export type Measures = { files: number; folders: number; kilobytes: number; commits: number; days: number }; // days: worked on, not gone by
export type YardKind = 'testing' | 'farmland' | 'pasture';
export type Yard = { kind: YardKind; rect: Rect };

export function yardsOf(map: TownMap): Yard[] {
  return [
    { kind: 'testing', rect: map.testingGround },
    { kind: 'farmland', rect: map.farmland },
    { kind: 'pasture', rect: map.pasture },
  ];
}

// The gap in a yard's fence: the middle of its front (bottom) side.
export function yardGate(r: Rect): Point {
  return { x: r.x + Math.floor(r.w / 2), y: r.y + r.h - 1 };
}

// Things the town puts up besides buildings, picked to suit the land around them
// (a lighthouse by the sea, a mine at a hill's foot...). Small ones are 2 by 2
// tiles, most 3 by 3, and the rare landmarks of a big town 5 by 5 (STRUCTURE_SIDE);
// you can't walk through one. Its path arrives at the middle of its front (bottom) side.
// The docks (4 by 4: cranes, containers, a warehouse) are not earned: every town
// has them, on the shore by the pier, for the harbour (shared/harbour.ts).
export type StructureKind =
  | 'well' | 'shrine' | 'beehives' //                                                  small
  | 'statue' | 'fountain' | 'obelisk' | 'windmill' | 'lighthouse' //                    medium
  | 'pavilion' | 'watchtower' | 'mine' | 'stoneCircle' | 'camp' | 'greenhouse' | 'smithy'
  | 'castle' | 'colossus' | 'amphitheatre' | 'pyramid' | 'greatTree' //                 landmarks
  | 'docks' //                                                                          by the pier
  | ModernStructureKind;
// A modern town's (docs/town.md, "Modern structures"): each on a plot of its own, facing its street.
export type ModernStructureKind =
  | 'waterTower' | 'windTurbine' | 'busStop' | 'playground' | 'modernFountain' | 'monument' | 'radioMast' | 'tankFarm'
  | 'stadium' | 'tvTower' | 'botanicGarden'; //                                       landmarks
// dock: which kind, for docks. front: a modern one's side facing its street.
export type Structure = { kind: StructureKind; rect: Rect; dock?: DockKind; front?: 'N' | 'E' | 'S' | 'W' };

export const STRUCTURE_SIDE: Record<StructureKind, number> = {
  well: 2, shrine: 2, beehives: 2,
  statue: 3, fountain: 3, obelisk: 3, windmill: 3, lighthouse: 3, pavilion: 3, watchtower: 3, mine: 3,
  stoneCircle: 3, camp: 3, greenhouse: 3, smithy: 3,
  castle: 5, colossus: 5, amphitheatre: 5, pyramid: 5, greatTree: 5,
  docks: 4,
  // a modern town's fill their plot; landmarks are marked 5 like the old ones
  waterTower: 3, windTurbine: 3, busStop: 3, playground: 3, modernFountain: 3, monument: 3, radioMast: 3, tankFarm: 3,
  stadium: 5, tvTower: 5, botanicGarden: 5,
};

export function isLandmark(kind: StructureKind): boolean {
  return STRUCTURE_SIDE[kind] === 5;
}

// Earned by the town's buildings (one for every third, a landmark for every 60): all but the docks.
export function isEarned(kind: StructureKind): boolean {
  return kind !== 'docks';
}

// The land something stands on: its rectangle and one tile all round, cleared
// of trees, and filled in where it was water.
export function lotOf(r: Rect): Rect {
  return { x: r.x - 1, y: r.y - 1, w: r.w + 2, h: r.h + 2 };
}

// A road or path: the tiles its middle runs over, one step (up, down, left or
// right) at a time, from the doorstep it serves to the tile where it joins an older
// way (that tile included, so the two meet). It's drawn as a smooth curve
// through them, so it should wander like a real track does.
export type Way = { points: Point[]; connector?: number }; // district of a flyover access route

// A permanent street upgrade, indexed by road cell. Turn 0 runs east-west.
// A full roundabout includes the four adjacent straight cells in its picture.
export type RoadUpgrade = {
  kind: 'avenue' | 'merge' | 'split' | 'divided' | 'mini' | 'roundabout' | 'arm' | 'ramp' | 'flyover';
  turn: number;
};

// A big stone bridge from one island to another: straight along x or y, three tiles
// wide. `from` and `to` are its ends' middle tiles, both on land; `to` is on the newer island.
// `opens`: its middle lifts to let ships through (see openingOf).
export type BigBridge = { from: Point; to: Point; opens?: boolean };

export const LEAF = 3; // tiles: half of the stretch that lifts, hinged at its far end

// The stretch of an opening bridge that lifts, or undefined if it doesn't open. `at` and
// `end`: from and to this many tiles along the deck; a ship goes through from `in` to `out`
// (or back), straight across the middle.
export function openingOf(b: BigBridge): { at: number; end: number; tiles: Rect; in: Point; out: Point } | undefined {
  if (!b.opens) return undefined;
  const deck = deckOf(b), alongX = b.from.y === b.to.y;
  const at = Math.round(Math.max(deck.w, deck.h) / 2) - LEAF, end = at + 2 * LEAF;
  const place = (a: number, c: number): Point => (alongX ? { x: deck.x + a, y: deck.y + c } : { x: deck.x + c, y: deck.y + a });
  const corner = place(at, 0);
  return {
    at, end, tiles: { ...corner, w: alongX ? 2 * LEAF : 3, h: alongX ? 3 : 2 * LEAF },
    in: place(at + LEAF, -GATE_REACH), out: place(at + LEAF, 3 + GATE_REACH),
  };
}
export const GATE_REACH = 7; // tiles from the bridge to where a ship waits for it

// The tiles its deck covers.
export function deckOf({ from, to }: BigBridge): Rect {
  const alongX = from.y === to.y;
  return {
    x: Math.min(from.x, to.x) - (alongX ? 0 : 1), y: Math.min(from.y, to.y) - (alongX ? 1 : 0),
    w: Math.abs(from.x - to.x) + (alongX ? 1 : 3), h: Math.abs(from.y - to.y) + (alongX ? 3 : 1),
  };
}

// A modern town's depot (see docs/workers.md, "The outside road's trucks"): a fenced yard by the outside road,
// where the trucks for web research and installs go from. Workers wait at its gate, on the
// side facing its street (`front`); a truck drives out of it and back in.
export type Depot = { rect: Rect; front: Dir; gate: Point };

// Outside the gate: where the depot's path starts and its workers wait.
export function depotStep(d: Depot): Point {
  return doorstepOf({ door: d.gate, front: d.front });
}

// The harbour of an island you can only reach by ship. Its pier is a road like the gate's.
export type Port = { landing: Point; gate: Point; harbour: HarbourDesign };

// A ferry between two harbours, at a berth of its own in each. `port`: 0 is the
// town's first harbour, 1 and up are map.ports; `berth`: which of that harbour's.
export type Dock = { port: number; berth: number };
export type Ferry = { a: Dock; b: Dock };

export type TownMap = {
  project: string; // absolute path
  name: string; // project folder name
  width: number;
  height: number;
  buildings: Building[];
  testingGround: Rect; // tests run here
  farmland: Rect; //      to-do lists: one crop row per item (shared/plan.ts)
  pasture: Rect; //       builds: workers tend the animals
  world: World; // the natural land under and around the town (shared/terrain.ts)
  harbour?: HarbourDesign; // (none: CLASSIC, as every harbour was before designs; in a modern world: no harbour yet)
  // A modern town's harbour, once the agents have built it (server/town/planned.ts): its main pier's
  // first tile, on the shore of the plan's harbour site, and the step out to sea.
  harbourAt?: { landing: Point; out: Point };
  gate: Point; // where workers arrive and leave: the end of the pier, or in a modern world the stop on the street by the hall
  roads: Way[]; // the main ways: wide, worn by carts; all joined up and reaching the gate (or their island's port)
  streetUpgrades?: Record<string, RoadUpgrade>;
  bridges?: BigBridge[]; // between islands; a road runs over each
  ports?: Port[]; //     harbours on islands with no bridge
  ferries?: Ferry[]; // and the ferries that go there
  paths: Way[]; // narrow footpaths, from doors and gates to a road or another path
  // A modern town's way out (no harbour yet): the outside road's middle line, from where it
  // leaves the home island's streets, over its bridge, to the edge of the map (also in `roads`),
  // and the depot by it.
  outside?: Point[];
  depot?: Depot;
  structures: Structure[]; // statues, windmills...: in the order they were put up
  cleared: Rect[]; // lots whose building is gone: still open, filled land
  fileCount: number;
  truncated: boolean; // true if the project had more files than we draw
  // The work done on the project so far, and the levels it gives (shared/work.ts). None: no work yet.
  work?: Work;
  measured?: Measures; //    how big the project was then, and how long it had been worked on
  past?: 'history' | 'size'; // the work from before the town was opened is in it, from there (server/town/past.ts)
  levels?: Levels;
};

// One project the server knows, for the switcher: a town each.
export type ProjectInfo = {
  folder: string; // absolute path, the project's key
  name: string; //   folder name
  city?: string; //  what the user calls its city, if not that
  workers: number; // in its town now
  asking: number; //  of those, how many have a hand up
};

// A city's name as the user typed it, made fit to show and save: one line, no odd spaces or invisible signs.
export const NAME_MOST = 40; // letters
export const tidyName = (name: string): string => [...name.normalize('NFC').replace(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/gu, ' ').trim()].slice(0, NAME_MOST).join('').trim();

// What a city is called: its own name, else its project's.
export const cityLabel = (p: ProjectInfo, all: ProjectInfo[]): string => p.city ?? projectLabel(p, all);

// The folder name, or with its parent when two projects share a name.
export function projectLabel(p: ProjectInfo, all: ProjectInfo[]): string {
  const twin = all.some((o) => o.folder !== p.folder && o.name === p.name);
  if (!twin) return p.name;
  return p.folder.split(/[/\\]/).filter(Boolean).slice(-2).join('/');
}
