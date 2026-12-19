// What each building looks like: its walls, roof and extras.
//
// Three things decide it, so a big town has variety that still makes sense:
//
//   its kind      (shared/kinds.ts)  what it's for. Each kind keeps what tells it
//                                    apart at a glance: the keep's battlements, the
//                                    library's bell turret, the lab's dome... (KINDS)
//   its quarter   (where it stands)  a neighbourhood look: two roof colours, the
//                                    walls, a favourite roof shape or two. Buildings
//                                    in one quarter differ, but belong together. The
//                                    island is split into quarters about QUARTER
//                                    tiles across (the nearest of some scattered
//                                    points), not by folder: the layout puts each
//                                    top-level folder in a ring round the last, so
//                                    folders don't make neighbourhoods you can see.
//   the land      (the biome)        colours and roofs that suit it: terracotta and
//                                    flat roofs in the desert, steep dark roofs in the
//                                    snowy north, thatch in the tropics... (CLIMATES)
//
// Then the folder's own name picks among what's left: which of the colours,
// which roof, dormers, a corner tower, an awning over the door, where the
// chimney stands. All from names, so a building looks the same every time.
//
// Workshops (code folders whose name says nothing) are most of a big town, so
// they get the most freedom; the other kinds vary in colour and extras only.

import { noise } from '../shared/noise.ts';
import type { Biome, World } from '../shared/terrain.ts';
import { buildingKind, type BuildingKind } from '../shared/kinds.ts';
import type { Building } from '../shared/town.ts';

export type Material = 'wood' | 'stone';
export type RoofShape = 'hipped' | 'gable' | 'steep' | 'barn' | 'mansard' | 'flat' | 'leanTo' | 'saltbox' | 'crossGable';
export type Topper = 'weathervane' | 'clockTower' | 'chimney' | 'twinChimneys' | 'banners' | 'battlements' | 'bellTurret' | 'skylights' | 'dome' | null;

export type Looks = {
  walls: Material;
  tint: number; //       over the wall pieces
  floor: string;
  roof: RoofShape;
  roofColor: number;
  pitch: number; //      how steep, 1 = normal
  topper: Topper; //     what tells its kind apart
  minStoreys: number;
  chimneyAt: number; //  where along the ridge a chimney stands, 0 to 1
  dormers: number; //    little windows in the front of the roof, 0 to 3
  tower: boolean; //     a tower at the back corner
  awning: boolean; //    a little roof over the door
};

const STONE_FLOOR = 'kenney/dungeon/stone_S';
const PLANKS = 'kenney/farm/planks_S';

type KindLooks = {
  walls: Material | null; // null: the district's
  tint: number | null; //    null: the land's and district's
  floor: string;
  roofs: RoofShape[] | null; // null: workshop roofs (the district's favourites, mostly)
  roofColors: number[] | null; // null: the district's; otherwise the kind's own (shaded a little by district)
  topper: Topper;
  minStoreys: number;
  extras: boolean; // may have dormers, a tower, an awning
};

const KINDS: Record<BuildingKind, KindLooks> = {
  hall: { walls: 'stone', tint: 0xffffff, floor: STONE_FLOOR, roofs: ['hipped'], roofColors: [0xa4483a], topper: 'clockTower', minStoreys: 2, extras: false },
  keep: { walls: 'stone', tint: 0xc4c6d0, floor: STONE_FLOOR, roofs: ['flat'], roofColors: [0x5d6068], topper: 'battlements', minStoreys: 2, extras: false },
  market: { walls: 'wood', tint: 0xf4e4c4, floor: PLANKS, roofs: ['gable', 'crossGable'], roofColors: [0x2a9d8f, 0x3a6ea5, 0xd0703a, 0xb5487a], topper: 'banners', minStoreys: 1, extras: true },
  guild: { walls: 'stone', tint: 0xeadcc2, floor: STONE_FLOOR, roofs: ['mansard'], roofColors: [0x3d5a80, 0x4d4466], topper: 'twinChimneys', minStoreys: 1, extras: true },
  workshop: { walls: null, tint: null, floor: PLANKS, roofs: null, roofColors: null, topper: 'chimney', minStoreys: 1, extras: true },
  library: { walls: 'stone', tint: 0xf2e6cc, floor: STONE_FLOOR, roofs: ['steep'], roofColors: [0x56606e, 0x4a5868], topper: 'bellTurret', minStoreys: 1, extras: true },
  barn: { walls: 'wood', tint: 0xe87060, floor: 'kenney/dungeon/planks_S', roofs: ['barn'], roofColors: [0x4f4844, 0x5e4630], topper: 'weathervane', minStoreys: 1, extras: false },
  gallery: { walls: 'stone', tint: 0xf5d9b0, floor: STONE_FLOOR, roofs: ['flat'], roofColors: [0x4f7a4a], topper: 'skylights', minStoreys: 1, extras: false },
  shed: { walls: 'wood', tint: 0xd8d0c0, floor: PLANKS, roofs: ['leanTo'], roofColors: [0x7a6a55], topper: null, minStoreys: 1, extras: false },
  lab: { walls: 'stone', tint: 0xdde8f5, floor: STONE_FLOOR, roofs: ['flat'], roofColors: [0x6b4f86], topper: 'dome', minStoreys: 1, extras: false },
};

// The land's colours and habits.
type Climate = {
  roofs: number[]; //        roof colours to choose from (districts take two that sit side by side)
  wood: number[]; //         wall tints for wooden walls
  stone: number[]; //        and stone ones
  stoneShare: number; //     how many districts build in stone, 0 to 1
  shapes: RoofShape[]; //    workshop roofs the land favours (districts pick from these)
  pitch: number;
};

export const CLIMATES: Record<Biome, Climate> = {
  meadow: {
    roofs: [0xa4483a, 0x8a5a33, 0x9c4f2e, 0x5b6f3a, 0x3f5f7a, 0x6f6040, 0xb8643a, 0x4d5a6a],
    wood: [0xffffff, 0xf0e2cc, 0xe8d8c0], stone: [0xffffff, 0xf2e8da, 0xe0d4c4],
    stoneShare: 0.35, shapes: ['gable', 'hipped', 'crossGable', 'saltbox'], pitch: 1,
  },
  autumn: {
    roofs: [0xb5532a, 0x8c3b2b, 0xc07a2c, 0x7a4a2a, 0x5e5a3a, 0x9a6a3a, 0xa0402e, 0x6a5030],
    wood: [0xf0d8b8, 0xe6c8a0, 0xffffff], stone: [0xeadcc8, 0xe0c8a8, 0xf5ecdc],
    stoneShare: 0.35, shapes: ['gable', 'saltbox', 'crossGable', 'hipped'], pitch: 1.1,
  },
  boreal: {
    roofs: [0x3f4a55, 0x2f4f45, 0x5a3a35, 0x4a4a4a, 0x3a4f6e, 0x6a5a48, 0x2e3a48, 0x56463c],
    wood: [0xc8b8a8, 0xb0a090, 0xe0d4c4], stone: [0xd8dde4, 0xc8ced6, 0xe8ecf0],
    stoneShare: 0.4, shapes: ['steep', 'gable', 'saltbox', 'crossGable'], pitch: 1.35,
  },
  desert: {
    roofs: [0xc4693a, 0xb8834a, 0xd19a5a, 0x9a5236, 0xa8744a, 0x3f7a8a, 0xc98a52, 0x8a5a3a],
    wood: [0xf0dcc0, 0xe8cca8], stone: [0xf0c890, 0xe8b880, 0xf5d8a8, 0xe0b090],
    stoneShare: 0.85, shapes: ['flat', 'flat', 'hipped', 'gable'], pitch: 0.8,
  },
  tropics: {
    roofs: [0xc9a35a, 0xb08a48, 0x9a7a3e, 0xd4b06a, 0x5f8a4a, 0xb5532a, 0xa88a50, 0x7a9a5a],
    wood: [0xfff0d0, 0xf5e0b8, 0xffffff], stone: [0xfff4e4, 0xf0e8d8],
    stoneShare: 0.2, shapes: ['hipped', 'hipped', 'gable', 'crossGable'], pitch: 1.25,
  },
  blossom: {
    roofs: [0xd98aa0, 0x9a7ac0, 0x5aa0a0, 0xe0a070, 0xc05a6a, 0x6a8ac0, 0xb07ab0, 0x7ab090],
    wood: [0xfde8e8, 0xffffff, 0xf8e8f0], stone: [0xfff4f4, 0xffffff, 0xf4ecf8],
    stoneShare: 0.5, shapes: ['hipped', 'gable', 'crossGable', 'saltbox'], pitch: 1.05,
  },
};

const QUARTER = 32; // tiles: about how far across a quarter is

// Which quarter a tile is in: the nearest of points scattered one per QUARTER
// square (each somewhere inside its square), as "x,y" of that square.
export function quarterOf(x: number, y: number, world: World): string {
  const gx = Math.floor(x / QUARTER), gy = Math.floor(y / QUARTER);
  let best = '', far = Infinity;
  for (let i = gx - 1; i <= gx + 1; i++) {
    for (let j = gy - 1; j <= gy + 1; j++) {
      const px = (i + 0.15 + 0.7 * noise(i, j, world.seed + 41)) * QUARTER;
      const py = (j + 0.15 + 0.7 * noise(i, j, world.seed + 42)) * QUARTER;
      const d = (px - x) ** 2 + (py - y) ** 2;
      if (d < far) [best, far] = [`${i},${j}`, d];
    }
  }
  return best;
}

// The quarter's look: shared by every building in it.
export type District = { roofs: [number, number]; walls: Material; tint: number; shapes: RoofShape[]; shade: number };

export function districtOf(b: Building, biome: Biome, world: World): District {
  const quarter = quarterOf(b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2, world);
  const h = hash(`quarter:${world.seed}:${quarter}`);
  const c = CLIMATES[biome];
  const i = h % c.roofs.length;
  const walls: Material = pick(h, 3, 100) < c.stoneShare * 100 ? 'stone' : 'wood';
  const tints = walls === 'stone' ? c.stone : c.wood;
  // Two favourite roofs: the land's first choice half the time, then any other of its habits.
  const first = c.shapes[pick(h, 5, c.shapes.length)]!;
  const second = c.shapes[(c.shapes.indexOf(first) + 1 + pick(h, 7, c.shapes.length - 1)) % c.shapes.length]!;
  return {
    roofs: [c.roofs[i]!, c.roofs[(i + 1 + pick(h, 11, 2)) % c.roofs.length]!],
    walls,
    tint: tints[pick(h, 13, tints.length)]!,
    shapes: [first, second],
    shade: 0.9 + pick(h, 17, 21) / 100, // 0.9 to 1.1: the kinds' own colours, a little lighter or darker
  };
}

export function looksOf(b: Building, biome: Biome, world: World): Looks {
  const kind = buildingKind(b);
  const k = KINDS[kind];
  const d = districtOf(b, biome, world);
  const c = CLIMATES[biome];
  const h = hash(`building:${b.folder}`);

  const roofColor = k.roofColors
    ? shade(k.roofColors[pick(h, 1, k.roofColors.length)]!, d.shade)
    : shade(d.roofs[pick(h, 1, 2)]!, 0.94 + pick(h, 2, 13) / 100); // a touch of weathering
  let roof: RoofShape;
  if (k.roofs) roof = k.roofs[pick(h, 3, k.roofs.length)]!;
  else {
    // Mostly the district's favourites, now and then anything the land builds.
    const own = pick(h, 4, 100) < 75;
    roof = own ? d.shapes[pick(h, 5, 2)]! : c.shapes[pick(h, 6, c.shapes.length)]!;
  }
  const slopes = roof !== 'flat' && roof !== 'leanTo' && roof !== 'barn' && roof !== 'mansard';
  return {
    walls: k.walls ?? d.walls,
    tint: k.tint ?? d.tint,
    floor: (k.walls ?? d.walls) === 'stone' && !k.roofs ? STONE_FLOOR : k.floor,
    roof,
    roofColor,
    pitch: k.roofs ? 1 : c.pitch,
    topper: k.topper,
    minStoreys: k.minStoreys,
    chimneyAt: [0.72, 0.28, 0.5][pick(h, 8, 3)]!,
    dormers: k.extras && slopes ? [0, 0, 1, 2, 2, 3][pick(h, 9, 6)]! : 0,
    tower: k.extras && kind !== 'guild' && kind !== 'library' && pick(h, 10, 100) < 12,
    awning: k.extras && pick(h, 12, 100) < 45,
  };
}

// ---------- small helpers ----------

// A whole number from a text: the same every time.
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return h >>> 0;
}

// A choice among n, from one hash: `salt` makes choices made from the same hash independent.
function pick(h: number, salt: number, n: number): number {
  return Math.floor((hash(`${h}:${salt}`) / 4294967296) * n);
}

export function shade(color: number, k: number): number {
  const ch = (shift: number) => Math.min(255, Math.round(((color >> shift) & 255) * k)) << shift;
  return ch(16) | ch(8) | ch(0);
}
