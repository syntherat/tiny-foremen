// What a modern town's buildings look like (see docs/town.md, "Modern buildings"): by the folder's
// kind, its district's character and its level (shared/work.ts).
//
//   kind (from shared/kinds.ts) x character (from the master plan) x level 0 to 4
//     -> one main picture (a Kenney City Kit building, or a farm building made in its style)
//     -> and extras round it, by character and level: fields, silos, trees, tanks, chimneys...
//
// Pictures are rendered from the 3D kits in 4 turns (scripts/render/sheet.ts, section
// `buildings`) and copied to client/public/art/kenney/ (scripts/copy-rendered.ts); this
// module says which, and where on the plot. No Phaser here: the scripts read it too.

import { buildingKind, type BuildingKind } from './kinds.ts';
import { planOf, type Character, type Dir } from './masterPlan.ts';
import { terrainOf } from './terrain.ts';
import { BAY_PICTURES } from './city/bays.ts';
import { CROSSING_POSTS } from './city/barriers.ts';
import { BUS_PICTURES } from './city/buses.ts';
import { HYDRANT_PICTURES } from './city/hydrants.ts';
import { RULE_PICTURES } from './city/junctions.ts';
import { ROAD_PIECES, STREET_PICTURES } from './modernRoads.ts';
import type { DockKind } from './harbourDesign.ts';
import type { Building, ModernStructureKind, Point, Rect, TownMap, YardKind } from './town.ts';

// The kinds of the plan's table: what a folder is, whatever its building's old name.
export type Use = 'hall' | 'code' | 'docs' | 'data' | 'media' | 'scripts' | 'tests';

export function useOf(kind: BuildingKind): Use {
  switch (kind) {
    case 'hall': return 'hall';
    case 'library': return 'docs';
    case 'barn': return 'data';
    case 'gallery': return 'media';
    case 'shed': return 'scripts';
    case 'lab': return 'tests';
    default: return 'code'; // keep, market, guild, workshop
  }
}

// Picture ids, as rendered: <kit>-<model>[-<skin>]. Short forms to keep the tables readable.
const s = (l: string) => `suburban-building-type-${l}`; //      houses
const c = (l: string) => `commercial-building-${l}`; //         shops, offices
const t = (l: string) => `commercial-building-skyscraper-${l}`; // towers
const i = (l: string) => `industrial-building-${l}`; //         factories, warehouses
const m = (n: string) => `made-${n}`; //                         farm buildings (scripts/render/made.ts)

// The main building, level 0 to 4, for each character and use.
const MAIN: Record<Character, Record<Use, string[]>> = {
  farmland: {
    hall: [s('h-variation-a'), s('h-variation-b'), s('i'), s('t'), s('e')], //  farm office
    code: [m('barn'), m('barn'), m('barn-long'), m('barn-long'), m('barn-long')], // workshop barn
    docs: [s('g'), s('h'), s('m'), s('j'), s('d')], //                          farmhouse office
    data: [m('silo'), m('silo'), m('grain-silos'), m('grain-silos'), m('grain-silos')], // silos, stores
    media: [m('barn'), m('barn'), m('barn-long'), m('barn-long'), m('barn-long')],
    scripts: [m('livestock-shed'), m('livestock-shed'), m('livestock-shed'), i('h'), i('i')], // tool shed
    tests: [m('greenhouse'), m('greenhouse'), m('greenhouse-long'), m('greenhouse-long'), m('greenhouse-long')], // test plots
  },
  village: {
    hall: [s('h-variation-b'), s('t'), s('s'), c('e'), c('d')], //             town hall
    code: [s('g'), s('i'), s('j'), c('a'), c('b-variation-a')], //             shop, workshop
    docs: [s('m'), s('n'), s('d'), s('e'), c('c')], //                          library
    data: [i('i'), i('s'), i('h'), i('k'), i('j')], //                          warehouse
    media: [s('h-variation-a'), s('h'), s('r'), c('h'), c('d')], //            gallery
    scripts: [s('o'), s('u'), s('r'), i('i'), i('t')], //                      garage
    tests: [s('k'), s('l'), s('f'), s('e'), c('c')], //                        clinic
  },
  suburb: {
    hall: [c('e'), c('c'), c('j'), c('k'), c('n')], //                          civic centre
    code: [s('a'), s('b'), s('p'), s('q'), c('g')], //                          offices over shops
    docs: [s('g'), s('m'), s('n'), c('e'), c('j')], //                          library
    data: [i('i'), i('h'), i('s'), i('p'), i('o')], //                          storage units
    media: [s('l'), c('a'), c('h'), c('d'), c('m')], //                         cinema
    scripts: [s('o'), s('r'), s('u'), i('h'), i('t')], //                      garage
    tests: [s('k'), s('c'), s('f'), c('c'), c('l')], //                        clinic
  },
  city: {
    hall: [c('c'), c('d'), c('j'), c('n'), t('e')], //                          city hall
    code: [c('b-variation-a'), c('g'), c('i'), c('l'), t('a')], //              office block
    docs: [c('a'), c('c'), c('j'), c('m'), t('c')], //                          library, archive
    data: [c('h'), c('f'), c('l'), c('n'), t('d')], //                          data centre
    media: [c('e'), c('d'), c('m'), c('n'), t('b-variation-a')], //             gallery, studio
    scripts: [i('h'), i('i'), i('p'), i('o'), i('d')], //                      depot
    tests: [c('a'), c('h'), c('i'), c('m'), t('b')], //                        lab
  },
  industrial: {
    hall: [c('e'), c('c'), c('k'), c('n'), t('e')], //                          head office
    code: [i('h'), i('k'), i('b'), i('e'), i('m')], //                          factory
    docs: [s('q'), c('a'), c('e'), c('k'), c('j')], //                          site office
    data: [i('i'), i('s'), i('a'), i('o'), i('c')], //                          warehouse, tank farm
    media: [i('j'), i('g'), i('d'), i('q'), i('r')], //                         print works
    scripts: [i('h'), i('t'), i('p'), i('f'), i('l')], //                      machine shop
    tests: [i('i'), i('n'), i('q'), i('c-variation-a'), i('n')], //            test plant
  },
};

// What stands round it. (u, v): where it would like its middle to be, across the plot from its
// front-left (0) to front-right (1), and from its front (0) to its back (1); shared/plotLayout.ts
// finds it the nearest free ground to that. `size`: times the picture's own size.
export type Placed = { id: string; u: number; v: number; size?: number };

const field = (stage: string, u: number) => ({ id: m(`field-${stage}`), u, v: 0.16 });
const tree = (size: 'small' | 'large', u: number): Placed => ({ id: `suburban-tree-${size}`, u, v: 0.1 });
const EXTRAS: Record<Character, Placed[][]> = {
  farmland: [
    [field('bare', 0.18)],
    [field('young', 0.18), field('bare', 0.5), { id: m('hay-bales'), u: 0.85, v: 0.2 }],
    [field('grown', 0.18), field('young', 0.5), { id: m('silo'), u: 0.9, v: 0.6 }, { id: 'cars-tractor', u: 0.85, v: 0.2 }],
    [field('ripe', 0.18), field('grown', 0.5), field('young', 0.82), { id: m('grain-silos'), u: 0.8, v: 0.92 }, { id: m('greenhouse'), u: 0.2, v: 0.9 }],
    [field('ripe', 0.18), field('ripe', 0.5), field('grown', 0.82), { id: m('greenhouse-long'), u: 0.24, v: 0.92 },
      { id: m('grain-silos'), u: 0.8, v: 0.95 }, { id: 'industrial-solar-panel-landscape-group', u: 0.85, v: 0.6, size: 0.6 },
      { id: 'industrial-windmill', u: 0.08, v: 0.6 }],
  ],
  village: [
    [],
    [tree('small', 0.1)],
    [tree('small', 0.1), { id: 'suburban-planter', u: 0.9, v: 0.1 }],
    [tree('large', 0.1), { id: 'commercial-detail-parasol-a', u: 0.9, v: 0.1 }],
    [tree('large', 0.1), tree('small', 0.28), { id: 'commercial-detail-parasol-a', u: 0.9, v: 0.1 }],
  ],
  suburb: [
    [],
    [tree('small', 0.1)],
    [tree('large', 0.1)],
    [tree('large', 0.1), { id: 'suburban-planter', u: 0.9, v: 0.1 }],
    [tree('large', 0.1), tree('small', 0.28), { id: 'suburban-planter', u: 0.9, v: 0.1 }],
  ],
  city: [
    [],
    [],
    [tree('small', 0.1)],
    [tree('small', 0.1), tree('small', 0.9)],
    [tree('small', 0.1), tree('small', 0.9), { id: 'commercial-detail-parasol-b', u: 0.7, v: 0.05, size: 0.7 }],
  ],
  industrial: [
    [],
    [{ id: 'industrial-shipping-container-a', u: 0.1, v: 0.16 }],
    [{ id: 'industrial-shipping-container-a', u: 0.1, v: 0.16 }, { id: 'industrial-detail-tank', u: 0.85, v: 0.15, size: 0.8 }],
    [{ id: 'industrial-shipping-container-a', u: 0.1, v: 0.16 }, { id: 'industrial-shipping-container-b', u: 0.27, v: 0.16 },
      { id: 'industrial-detail-tank', u: 0.8, v: 0.15, size: 0.8 }, { id: 'industrial-chimney-medium', u: 0.55, v: 0.15, size: 0.9 }],
    [{ id: 'industrial-shipping-container-a', u: 0.1, v: 0.16, size: 0.85 }, { id: 'industrial-shipping-container-c', u: 0.25, v: 0.16, size: 0.85 },
      { id: 'industrial-detail-tank-large', u: 0.87, v: 0.15, size: 0.38 }, { id: 'industrial-chimney-large', u: 0.6, v: 0.15, size: 0.5 },
      { id: 'industrial-solar-panel-flat', u: 0.4, v: 0.16, size: 0.75 }],
  ],
};

// The share of the plot (across, deep) its main building may take; the rest is for the extras. A
// building is scaled to fit it. On a farm it stands behind the fields, elsewhere at the back.
const ROOM: Record<Character, { across: number; deep: number; v: number }> = {
  farmland: { across: 0.56, deep: 0.36, v: 0.54 },
  industrial: { across: 1, deep: 0.64, v: 0.68 },
  village: { across: 1, deep: 0.78, v: 0.61 },
  suburb: { across: 1, deep: 0.78, v: 0.61 },
  city: { across: 1, deep: 0.8, v: 0.6 },
};

export type ModernLook = { main: Placed; extras: Placed[]; room: { across: number; deep: number } };

export function modernLook(use: Use, character: Character, level: number): ModernLook {
  const l = Math.max(0, Math.min(4, Math.round(level)));
  const main = MAIN[character][use][l]!;
  const { v, ...room } = ROOM[character];
  return {
    main: { id: main, u: 0.5, v },
    extras: EXTRAS[character][l]!.filter((e) => e.id !== main), // not a second of the same (a farm's silos)
    room,
  };
}

// The tops of the chimneys that smoke, in the kit's own units: across, up, and towards the
// model's +z. (Measured from the models; a plain house's little roof vents don't smoke.)
const CHIMNEYS: Record<string, [number, number, number][]> = {
  'suburban-building-type-d': [[0.81, 1.24, 0.06]],
  'suburban-building-type-j': [[0.62, 1.04, 0]],
  'industrial-building-b': [[-0.73, 1.25, 0.35]],
  'industrial-building-c': [[0.34, 1.25, 0.17], [0.34, 1.25, -0.18]],
  'industrial-building-c-variation-a': [[0.34, 1.25, 0.17], [0.34, 1.25, -0.18]],
  'industrial-building-e': [[-0.58, 1.65, 0.67], [-0.18, 1.65, 0.67]],
  'industrial-building-f': [[-1.1, 1.92, -0.12]],
  'industrial-building-l': [[-0.3, 1.92, 0.93]],
  'industrial-building-m': [[0.33, 1.52, -0.4], [0.33, 1.52, 0], [0.33, 1.52, 0.4]],
  'industrial-building-n': [[-0.18, 1.9, 0.82]],
  'industrial-chimney-medium': [[0, 1.92, 0]],
  'industrial-chimney-large': [[0, 1.7, 0]],
};

// Where a picture's chimneys are when it's turned: tiles from its ground origin, and pixels up.
export function chimneysOf(id: string, turn: number): { x: number; y: number; up: number }[] {
  return (CHIMNEYS[id] ?? []).map(([x, up, z]) => {
    for (let n = 0; n < turn; n++) [x, z] = [z, -x]; // a quarter turn, as scripts/render/page.ts turns the model
    return { x: x * TILES_PER_UNIT, y: z * TILES_PER_UNIT, up: up * UNIT_UP };
  });
}
export const TILES_PER_UNIT = 3; // as scripts/render/scene.ts: a road piece is 3 by 3 tiles
export const UNIT_UP = 58.8; //     pixels a kit unit stands up, at the town's size: 32 * 3 / sqrt(2), seen from 30 degrees up

// Where (u, v) on a plot facing `front` is, in tiles.
export function placeOnPlot(rect: Rect, front: Dir, u: number, v: number): Point {
  const { x, y, w, h } = rect;
  switch (front) {
    case 'S': return { x: x + u * w, y: y + h - v * h };
    case 'N': return { x: x + w - u * w, y: y + v * h };
    case 'E': return { x: x + w - v * w, y: y + u * h };
    case 'W': return { x: x + v * w, y: y + h - u * h };
  }
}

// The picture's turn for a building facing `front`. A picture's turn 0 shows the model as the kit
// made it; the suburban houses, the cars and our farm buildings face +y (S) that way, the
// commercial and industrial buildings -y (N), so they turn two more.
const TURN_OF: Record<Dir, number> = { S: 0, E: 1, N: 2, W: 3 };
const KIT_FRONT: Record<string, number> = { commercial: 2, industrial: 2 };

export function pictureTurn(id: string, front: Dir): number {
  return (TURN_OF[front] + (KIT_FRONT[id.split('-')[0]!] ?? 0)) % 4;
}

// The page's texture key for a picture at a turn (client/public/art/kenney/<kit>/).
export function pictureKey(id: string, turn: number): string {
  return `kenney/${id.split('-')[0]}/${id}${turn ? `-t${turn}` : ''}`;
}

// What a modern town's building looks like: from its kind, its district and its level.
export function lookOfBuilding(b: Building, map: TownMap): ModernLook {
  return modernLook(useOf(buildingKind(b)), characterAt(map, b.rect), b.level ?? 0);
}

// The character of the district a building's plot is in (a village, off the plan).
export function characterAt(map: TownMap, r: Rect): Character {
  if (!map.world.modern) return 'village';
  const mid = { x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) };
  const plot = planOf(map, terrainOf(map)).plots.find((p) => mid.x >= p.rect.x && mid.y >= p.rect.y && mid.x < p.rect.x + p.rect.w && mid.y < p.rect.y + p.rect.h);
  return plot?.character ?? 'village';
}

// ---------- structures, landmarks and yards (docs/town.md, "Modern structures") ----------

// Which structures a district of each character earns, in turn; and its landmarks (one for every 60 buildings), in turn.
export const STRUCTURES_FOR: Record<Character, ModernStructureKind[]> = {
  farmland: ['windTurbine', 'waterTower'],
  village: ['busStop', 'playground', 'waterTower', 'modernFountain'],
  suburb: ['playground', 'busStop', 'modernFountain'],
  city: ['modernFountain', 'monument', 'busStop'],
  industrial: ['tankFarm', 'radioMast', 'waterTower', 'windTurbine'],
};
export const LANDMARKS_FOR: Record<Character, ModernStructureKind[]> = {
  farmland: ['botanicGarden', 'stadium'], village: ['botanicGarden', 'stadium'], suburb: ['stadium', 'botanicGarden'],
  city: ['tvTower', 'stadium'], industrial: ['tvTower', 'stadium'],
};

const PLACE: { across: number; deep: number } = { across: 0.8, deep: 0.7 }; // a structure's share of its plot
const STRUCTURE_LOOKS: Record<ModernStructureKind, { main: string; extras: Placed[] }> = {
  windTurbine: { main: 'industrial-windmill', extras: [{ id: 'industrial-windmill-low', u: 0.15, v: 0.2 }, { id: 'industrial-windmill', u: 0.85, v: 0.85, size: 0.8 }] },
  waterTower: { main: 'industrial-water-tower', extras: [tree('small', 0.12), tree('large', 0.88)] },
  busStop: { main: m('bus-stop'), extras: [{ id: m('bus'), u: 0.5, v: 0.05, size: 0.9 }, tree('small', 0.1), tree('small', 0.9)] },
  playground: { main: m('playground'), extras: [tree('large', 0.08), tree('small', 0.92)] },
  modernFountain: { main: m('fountain'), extras: [tree('small', 0.1), tree('small', 0.9), { id: 'suburban-planter', u: 0.5, v: 0.05 }] },
  monument: { main: m('monument'), extras: [tree('large', 0.1), tree('large', 0.9)] },
  radioMast: { main: m('radio-mast'), extras: [{ id: 'industrial-shipping-container-b', u: 0.15, v: 0.15 }] },
  tankFarm: { main: 'industrial-detail-tank-large', extras: [{ id: 'industrial-detail-tank', u: 0.12, v: 0.15 }, { id: 'industrial-detail-tank', u: 0.88, v: 0.15 }] },
  stadium: { main: m('stadium'), extras: [] },
  tvTower: { main: m('tv-tower'), extras: [tree('large', 0.08), tree('large', 0.92)] },
  botanicGarden: { main: m('botanic-garden'), extras: [{ id: m('greenhouse'), u: 0.85, v: 0.15, size: 0.7 }] },
};

export function lookOfStructure(kind: ModernStructureKind): ModernLook {
  const { main, extras } = STRUCTURE_LOOKS[kind];
  return { main: { id: main, u: 0.5, v: 0.55 }, extras, room: kind === 'stadium' || kind === 'botanicGarden' ? { across: 0.95, deep: 0.9 } : PLACE };
}

// Small gardens, where a new city would show the same landmark twice (server/city/view.ts).
const planter = (u: number, v: number): Placed => ({ id: 'suburban-planter', u, v });
export const GARDENS: ModernLook[] = [
  { main: { id: 'suburban-tree-large', u: 0.5, v: 0.55 }, extras: [planter(0.2, 0.2), planter(0.8, 0.2), planter(0.2, 0.85), planter(0.8, 0.85)], room: { across: 0.45, deep: 0.45 } },
  { main: { id: 'suburban-planter', u: 0.5, v: 0.5 }, extras: [tree('small', 0.12), tree('small', 0.88), planter(0.5, 0.1), planter(0.5, 0.9)], room: { across: 0.4, deep: 0.4 } },
  { main: { id: 'suburban-tree-small', u: 0.3, v: 0.6 }, extras: [tree('large', 0.85), planter(0.6, 0.75), planter(0.25, 0.15), planter(0.6, 0.3)], room: { across: 0.4, deep: 0.4 } },
];

// The yards, modern: the testing ground a sports pitch with floodlights; the farmland keeps its crop rows
// (a row per to-do item, client/farm.ts) with a tractor parked by them; the pasture a livestock shed at the
// back, hay and the animals in front. Their gates face S.
export const YARD_LOOKS: Record<YardKind, ModernLook> = {
  testing: { main: { id: m('sports-field'), u: 0.5, v: 0.5 }, extras: [], room: { across: 0.98, deep: 0.98 } },
  farmland: { main: { id: 'cars-tractor', u: 0.9, v: 0.92 }, extras: [], room: { across: 0.22, deep: 0.22 } },
  pasture: { main: { id: m('livestock-shed'), u: 0.5, v: 0.84 }, extras: [{ id: m('hay-bales'), u: 0.9, v: 0.6 }], room: { across: 0.8, deep: 0.3 } },
};
export const PASTURE_BACK = 0.34; // the share of the pasture, at its back, that the shed takes: the animals keep off it

// A modern harbour's frontage blocks (4 by 4, facing the quay), by the kind of dock (shared/harbourDesign.ts).
const container = (l: string, u: number, v: number, size?: number): Placed => ({ id: `industrial-shipping-container-${l}`, u, v, ...(size ? { size } : {}) });
export const DOCK_LOOKS: Record<DockKind, ModernLook> = {
  warehouse: { main: { id: i('s'), u: 0.5, v: 0.62 }, extras: [container('a', 0.15, 0.08), container('b', 0.85, 0.08)], room: { across: 0.95, deep: 0.7 } },
  containers: { main: { id: m('container-crane'), u: 0.5, v: 0.45 }, extras: [container('a', 0.1, 0.92, 0.5), container('b', 0.3, 0.92, 0.5), container('c', 0.7, 0.92, 0.5), container('a', 0.9, 0.92, 0.5)], room: { across: 1, deep: 0.95 } },
  shed: { main: { id: i('j'), u: 0.5, v: 0.6 }, extras: [container('c', 0.85, 0.08)], room: { across: 0.95, deep: 0.72 } },
  timber: { main: { id: i('k'), u: 0.5, v: 0.62 }, extras: [container('b', 0.15, 0.08)], room: { across: 0.95, deep: 0.7 } },
  tanks: { main: { id: 'industrial-detail-tank-large', u: 0.35, v: 0.6 }, extras: [{ id: 'industrial-detail-tank', u: 0.85, v: 0.7 }, { id: 'industrial-detail-tank', u: 0.85, v: 0.2 }], room: { across: 0.6, deep: 0.7 } },
};

// A modern town's ships (client/ships.ts): the Watercraft Kit's, by the size of the job, as old towns' steamers are.
export const MODERN_SHIPS: Record<'small' | 'medium' | 'large', string[]> = {
  small: ['ships-boat-speed-a', 'ships-boat-tow-a', 'ships-boat-fishing-small'], //  speedboat, workboat, fishing boat
  medium: ['ships-boat-tug-a', 'ships-boat-tug-b', 'ships-boat-tow-b'], //            tugs, a tow boat
  large: ['ships-ship-cargo-a', 'ships-ship-cargo-b', 'ships-ship-cargo-c'], //       feeder, container ship, bulk carrier
};

// The new cities' tractor, where the older towns have the car kit's.
export const CITY_TRACTOR = 'made-car-tractor-green';

// Every picture a modern town can use, for rendering and copying.
export function allModernPictures(): string[] {
  const ids = new Set<string>();
  for (const byUse of Object.values(MAIN)) for (const ladder of Object.values(byUse)) for (const id of ladder) ids.add(id);
  for (const levels of Object.values(EXTRAS)) for (const list of levels) for (const p of list) ids.add(p.id);
  for (const id of [...ROAD_PIECES, ...STREET_PICTURES, ...BAY_PICTURES, ...RULE_PICTURES, ...CROSSING_POSTS, ...BUS_PICTURES, ...HYDRANT_PICTURES, CITY_TRACTOR]) ids.add(id); // the streets (shared/modernRoads.ts)
  for (const id of Object.values(MODERN_SHIPS).flat()) ids.add(id);
  for (const look of Object.values(DOCK_LOOKS)) for (const p of [look.main, ...look.extras]) ids.add(p.id);
  for (const look of [...Object.keys(STRUCTURE_LOOKS).map((k) => lookOfStructure(k as ModernStructureKind)), ...Object.values(YARD_LOOKS)]) {
    for (const p of [look.main, ...look.extras]) ids.add(p.id);
  }
  return [...ids].sort();
}
