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
import { ROAD_PIECES } from './modernRoads.ts';
import type { Building, Point, Rect, TownMap } from './town.ts';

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

// What stands round it. (u, v): across the plot from its front-left (0) to front-right (1),
// and from its front (0) to its back (1). `size`: times the picture's own size.
export type Placed = { id: string; u: number; v: number; size?: number };

const field = (stage: string, u: number) => ({ id: m(`field-${stage}`), u, v: 0.2 });
const EXTRAS: Record<Character, Placed[][]> = {
  farmland: [
    [field('bare', 0.2)],
    [field('young', 0.2), field('bare', 0.5), { id: m('hay-bales'), u: 0.85, v: 0.2 }],
    [field('grown', 0.2), field('young', 0.5), { id: m('silo'), u: 0.88, v: 0.7 }, { id: 'cars-tractor', u: 0.85, v: 0.2 }],
    [field('ripe', 0.2), field('grown', 0.5), field('young', 0.8), { id: m('grain-silos'), u: 0.85, v: 0.75 }, { id: m('greenhouse'), u: 0.15, v: 0.7 }],
    [field('ripe', 0.2), field('ripe', 0.5), field('grown', 0.8), { id: m('grain-silos'), u: 0.85, v: 0.75 },
      { id: m('greenhouse-long'), u: 0.15, v: 0.65 }, { id: 'industrial-solar-panel-landscape-group', u: 0.12, v: 0.92 },
      { id: 'industrial-windmill', u: 0.9, v: 0.95 }],
  ],
  village: [
    [],
    [{ id: 'suburban-tree-small', u: 0.08, v: 0.1 }],
    [{ id: 'suburban-tree-small', u: 0.08, v: 0.1 }, { id: 'suburban-planter', u: 0.92, v: 0.08 }],
    [{ id: 'suburban-tree-large', u: 0.06, v: 0.1 }, { id: 'commercial-detail-parasol-a', u: 0.92, v: 0.08 }],
    [{ id: 'suburban-tree-large', u: 0.06, v: 0.1 }, { id: 'commercial-detail-parasol-a', u: 0.92, v: 0.08 }, { id: 'suburban-tree-small', u: 0.06, v: 0.92 }],
  ],
  suburb: [
    [],
    [{ id: 'suburban-tree-small', u: 0.08, v: 0.1 }],
    [{ id: 'suburban-tree-large', u: 0.06, v: 0.1 }],
    [{ id: 'suburban-tree-large', u: 0.06, v: 0.1 }, { id: 'suburban-planter', u: 0.92, v: 0.08 }],
    [{ id: 'suburban-tree-large', u: 0.06, v: 0.1 }, { id: 'suburban-planter', u: 0.92, v: 0.08 }, { id: 'suburban-tree-small', u: 0.94, v: 0.92 }],
  ],
  city: [
    [],
    [],
    [{ id: 'suburban-tree-small', u: 0.08, v: 0.08 }],
    [{ id: 'suburban-tree-small', u: 0.08, v: 0.08 }, { id: 'suburban-tree-small', u: 0.92, v: 0.08 }],
    [{ id: 'suburban-tree-small', u: 0.08, v: 0.08 }, { id: 'suburban-tree-small', u: 0.92, v: 0.08 }, { id: 'commercial-detail-parasol-b', u: 0.5, v: 0.05, size: 0.8 }],
  ],
  industrial: [
    [],
    [{ id: 'industrial-shipping-container-a', u: 0.15, v: 0.12 }],
    [{ id: 'industrial-shipping-container-a', u: 0.15, v: 0.12 }, { id: 'industrial-detail-tank', u: 0.85, v: 0.15 }],
    [{ id: 'industrial-shipping-container-a', u: 0.15, v: 0.12 }, { id: 'industrial-shipping-container-b', u: 0.32, v: 0.1 },
      { id: 'industrial-detail-tank', u: 0.85, v: 0.15 }, { id: 'industrial-chimney-medium', u: 0.9, v: 0.85 }],
    [{ id: 'industrial-shipping-container-a', u: 0.15, v: 0.12 }, { id: 'industrial-shipping-container-c', u: 0.32, v: 0.1 },
      { id: 'industrial-detail-tank-large', u: 0.85, v: 0.15 }, { id: 'industrial-chimney-large', u: 0.9, v: 0.85 },
      { id: 'industrial-solar-panel-flat', u: 0.1, v: 0.88 }],
  ],
};

// A big plot (farms, industry): the main building at the back, the extras in front.
const BIG = 6; // tiles across

export type ModernLook = { main: Placed; extras: Placed[]; fill: number };

export function modernLook(use: Use, character: Character, level: number, rect: Rect): ModernLook {
  const l = Math.max(0, Math.min(4, Math.round(level)));
  const big = Math.min(rect.w, rect.h) >= BIG;
  const main = MAIN[character][use][l]!;
  return {
    main: { id: main, u: 0.5, v: big ? 0.66 : 0.5 },
    extras: EXTRAS[character][l]!.filter((e) => e.id !== main), // not a second of the same (a farm's silos)
    fill: big ? (character === 'farmland' ? 0.45 : 0.7) : 0.85, // of the plot's width on screen
  };
}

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
  return modernLook(useOf(buildingKind(b)), characterAt(map, b.rect), b.level ?? 0, b.rect);
}

// The character of the district a building's plot is in (a village, off the plan).
export function characterAt(map: TownMap, r: Rect): Character {
  if (!map.world.modern) return 'village';
  const mid = { x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) };
  const plot = planOf(map, terrainOf(map)).plots.find((p) => mid.x >= p.rect.x && mid.y >= p.rect.y && mid.x < p.rect.x + p.rect.w && mid.y < p.rect.y + p.rect.h);
  return plot?.character ?? 'village';
}

// Every picture a modern town can use, for rendering and copying.
export function allModernPictures(): string[] {
  const ids = new Set<string>();
  for (const byUse of Object.values(MAIN)) for (const ladder of Object.values(byUse)) for (const id of ladder) ids.add(id);
  for (const levels of Object.values(EXTRAS)) for (const list of levels) for (const p of list) ids.add(p.id);
  for (const id of ROAD_PIECES) ids.add(id); // the streets (shared/modernRoads.ts)
  return [...ids].sort();
}
