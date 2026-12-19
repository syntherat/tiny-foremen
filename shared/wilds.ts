// What grows and lies on the island before anyone builds there: at most one
// wild thing per tile, worked out from the land and the tile alone.
//
//   sea      nothing
//   lake     lilies in the still shallows, reeds at the edge
//   beach    nearly bare; palms where it's warm
//   hill     trees on the lower slopes, rocks higher up, bare peaks; boulders at the foot
//   forest   trees close together, with mushrooms, logs and stumps between them
//   edge     the trees thin out into bushes
//   open     a lone tree here and there, tufts of grass, flowers in drifts
//
// Each tile rolls one number and walks down a list of chances ("8% a boulder,
// 12% a rock..."). Chances rise and fall with slow noise, so things come in
// patches, as they do in nature, instead of being sprinkled evenly.
//
// Like the land itself, everything is measured from the island's centre, so
// the same wood stands there when the island gets wider.

import { noise } from './noise.ts';
import { MAX_HEIGHT, type Biome, type Terrain } from './terrain.ts';

export type WildKind =
  | 'tree' | 'pine' | 'palm' | 'cactus' | 'bush' | 'grass' | 'flower' | 'mushroom'
  | 'rock' | 'boulder' | 'lily' | 'stump' | 'log' | 'reeds';
export type Wild = { x: number; y: number; kind: WildKind; variant: number }; // variant 0..999: which look

// You walk round these, and straight through the rest.
export const BLOCKS_WALKING: ReadonlySet<WildKind> = new Set<WildKind>([
  'tree', 'pine', 'palm', 'cactus', 'rock', 'boulder', 'stump', 'log',
]);

// What each kind of land grows. Numbers are chances per tile, 0 to 1.
type Flora = {
  main: WildKind; //   the usual tree
  other: WildKind; //  a second one, which stands in groves of its own
  otherShare: number;
  slope: WildKind; //  what grows on the hillsides
  slopes: number; //   how thickly
  crowd: number; //    trees in deep forest
  lone: number; //     trees on open land
  floor: number; //    mushrooms, logs, stumps and bushes under the trees
  bush: number; //     on open land
  grass: number;
  flower: number; //   in the middle of a drift
  stones: number; //   rocks and boulders, against the usual 1
  palms: number; //    by the sea: only where it's warm
};

const FLORA: Record<Biome, Flora> = {
  meadow: {
    main: 'tree', other: 'pine', otherShare: 0.25, slope: 'pine', slopes: 0.45, crowd: 0.6, lone: 0.035,
    floor: 1, bush: 0.04, grass: 0.16, flower: 0.45, stones: 1, palms: 0,
  },
  autumn: {
    main: 'tree', other: 'pine', otherShare: 0.12, slope: 'pine', slopes: 0.4, crowd: 0.6, lone: 0.04,
    floor: 1.3, bush: 0.05, grass: 0.14, flower: 0.15, stones: 1, palms: 0,
  },
  boreal: {
    main: 'pine', other: 'tree', otherShare: 0.1, slope: 'pine', slopes: 0.55, crowd: 0.62, lone: 0.05,
    floor: 0.8, bush: 0.03, grass: 0.1, flower: 0.12, stones: 1.4, palms: 0,
  },
  desert: {
    main: 'cactus', other: 'cactus', otherShare: 0, slope: 'cactus', slopes: 0.06, crowd: 0.2, lone: 0.035,
    floor: 0, bush: 0.015, grass: 0.04, flower: 0.04, stones: 1.6, palms: 0.05,
  },
  tropics: {
    main: 'tree', other: 'palm', otherShare: 0.45, slope: 'tree', slopes: 0.45, crowd: 0.6, lone: 0.05,
    floor: 1.3, bush: 0.06, grass: 0.12, flower: 0.3, stones: 0.7, palms: 0.14,
  },
  blossom: {
    main: 'tree', other: 'pine', otherShare: 0.08, slope: 'tree', slopes: 0.35, crowd: 0.52, lone: 0.05,
    floor: 0.7, bush: 0.04, grass: 0.14, flower: 0.65, stones: 0.8, palms: 0,
  },
};

const FAR = 5; // tiles: further than we look for water
const LAKE_DEPTH = 0.42; // rivers never get this deep, so deeper water is a lake

// Each use of noise has its own number, so they don't line up with each other
// (or with the land's own, which are small).
const ROLL = 101, LOOK = 102, GROVE = 103, DRIFT = 104, PATCH = 105, SPECIES = 106;

export function wildAt(terrain: Terrain, x: number, y: number): Wild | null {
  if (x < 0 || y < 0 || x >= terrain.width || y >= terrain.height) return null;
  const kind = terrain.isHill(x, y) ? onHill(terrain, x, y)
    : terrain.isWater(x, y) ? onWater(terrain, x, y)
    : onLand(terrain, x, y);
  return kind && { x, y, kind, variant: Math.floor(roll(terrain, x, y, LOOK) * 1000) };
}

// Every tile's, back to front, the order they're drawn in.
export function wildsOf(terrain: Terrain): Wild[] {
  const { width: W, height: H } = terrain;
  const wilds: Wild[] = [];
  for (let sum = 0; sum <= W + H - 2; sum++) {
    for (let x = Math.max(0, sum - H + 1); x <= Math.min(W - 1, sum); x++) {
      const wild = wildAt(terrain, x, sum - x);
      if (wild) wilds.push(wild);
    }
  }
  return wilds;
}

// ---------- each kind of place ----------

function onHill(terrain: Terrain, x: number, y: number): WildKind | null {
  const flora = FLORA[terrain.biome];
  const up = terrain.heightAt(x + 0.5, y + 0.5) / MAX_HEIGHT; // 0 at the foot, 1 on the highest peak
  const trees = flora.slopes * fade(up, 0.1, 0.5) * (0.4 + patch(terrain, x, y, PATCH, 6));
  const bare = 0.3 + 0.7 * fade(up, 0.35, 0.8); // fewer stones on the peaks
  const stones = flora.stones * bare * (0.5 + patch(terrain, x, y, DRIFT, 5)); // in patches, like scree
  return choose(roll(terrain, x, y, ROLL), [
    [flora.slope, trees],
    ['boulder', 0.05 * stones],
    ['rock', 0.1 * stones],
    ['grass', 0.08 * fade(up, 0.1, 0.4)],
  ]);
}

function onWater(terrain: Terrain, x: number, y: number): WildKind | null {
  if (terrain.isSea(x, y)) return null;
  const depth = terrain.waterAt(x + 0.5, y + 0.5);
  const bank = touches(x, y, (nx, ny) => !terrain.isWater(nx, ny));
  const thick = patch(terrain, x, y, PATCH, 6);
  return choose(roll(terrain, x, y, ROLL), [
    ['reeds', bank ? 0.4 * thick : 0],
    ['lily', depth < 0.4 && isStill(terrain, x, y) ? 0.1 + 0.4 * patch(terrain, x, y, DRIFT, 5) : 0],
  ]);
}

function onLand(terrain: Terrain, x: number, y: number): WildKind | null {
  const flora = FLORA[terrain.biome];
  const { sea, fresh } = waterNear(terrain, x, y);
  const dice = roll(terrain, x, y, ROLL);

  // The beach: sand, so hardly anything but palms, set back from the waves.
  if (sea <= 2) {
    return choose(dice, [
      ['palm', sea === 2 ? flora.palms : flora.palms / 3],
      ['rock', 0.02 * flora.stones],
      ['grass', sea === 2 ? 0.05 : 0],
    ]);
  }

  const forest = terrain.forestAt(x, y);
  const edge = 4 * forest * (1 - forest); // 1 halfway between forest and open land
  const open = 1 - forest;
  const drift = patch(terrain, x, y, DRIFT, 7);
  const foot = touches(x, y, (nx, ny) => terrain.isHill(nx, ny));
  const oasis = terrain.biome === 'desert' && fresh <= 2;

  return choose(dice, [
    ['reeds', fresh === 1 ? 0.45 * patch(terrain, x, y, PATCH, 6) : 0],
    ['boulder', (foot ? 0.09 : 0.004) * flora.stones],
    ['rock', (foot ? 0.13 : 0.012) * flora.stones],
    ['palm', oasis ? 0.15 : sea < FAR ? flora.palms : 0],
    [treeHere(terrain, flora, x, y), flora.lone + (flora.crowd - flora.lone) * forest],
    // On the forest floor...
    ['mushroom', 0.05 * flora.floor * forest],
    ['log', 0.018 * flora.floor * forest],
    ['stump', 0.018 * flora.floor * forest],
    ['bush', flora.bush + (0.05 * forest + 0.16 * edge) * flora.floor],
    // ...and in the clearings.
    ['flower', flora.flower * drift * open],
    ['grass', (oasis ? 0.25 : flora.grass) * open],
  ]);
}

// Which tree: the second kind keeps to its own groves, with a few strays.
function treeHere(terrain: Terrain, flora: Flora, x: number, y: number): WildKind {
  const grove = slow(terrain, x, y, GROVE, 9) - 0.5;
  const share = flora.otherShare && flora.otherShare + grove * 1.2;
  return roll(terrain, x, y, SPECIES) < share ? flora.other : flora.main;
}

// ---------- looking round ----------

const AROUND = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]] as const;

function touches(x: number, y: number, test: (x: number, y: number) => boolean): boolean {
  return AROUND.some(([dx, dy]) => test(x + dx, y + dy));
}

// Tiles to the nearest sea, and to the nearest lake or river (FAR: none near).
function waterNear(terrain: Terrain, x: number, y: number): { sea: number; fresh: number } {
  let sea = FAR, fresh = FAR;
  for (let d = 1; d < FAR; d++) {
    for (const [dx, dy] of AROUND) {
      const nx = x + dx * d, ny = y + dy * d;
      if (!terrain.isWater(nx, ny)) continue;
      if (terrain.isSea(nx, ny)) sea = Math.min(sea, d);
      else fresh = Math.min(fresh, d);
    }
  }
  return { sea, fresh };
}

// Part of a lake, not a river: there's deep water close by. Lilies don't grow in a current.
function isStill(terrain: Terrain, x: number, y: number): boolean {
  for (let d = 1; d <= 3; d++) {
    for (const [dx, dy] of AROUND) {
      const nx = x + dx * d, ny = y + dy * d;
      if (terrain.waterAt(nx + 0.5, ny + 0.5) > LAKE_DEPTH && !terrain.isSea(nx, ny)) return true;
    }
  }
  return false;
}

// ---------- chance ----------

// The first kind whose share of 0 to 1 the dice lands in, or nothing.
function choose(dice: number, chances: [WildKind, number][]): WildKind | null {
  for (const [kind, chance] of chances) {
    if (chance <= 0) continue;
    if (dice < chance) return kind;
    dice -= chance;
  }
  return null;
}

// 0 to 1, different for every tile.
function roll(terrain: Terrain, x: number, y: number, salt: number): number {
  const { seed, cx, cy } = terrain.world;
  return noise(x - cx, y - cy, seed + salt);
}

// 0 to 1, changing slowly: about `size` tiles from one value to the next.
function slow(terrain: Terrain, x: number, y: number, salt: number, size: number): number {
  const { seed, cx, cy } = terrain.world;
  const px = (x - cx) / size, py = (y - cy) / size;
  const x0 = Math.floor(px), y0 = Math.floor(py);
  const fx = ease(px - x0), fy = ease(py - y0), s = seed + salt;
  const top = noise(x0, y0, s) * (1 - fx) + noise(x0 + 1, y0, s) * fx;
  const bottom = noise(x0, y0 + 1, s) * (1 - fx) + noise(x0 + 1, y0 + 1, s) * fx;
  return top * (1 - fy) + bottom * fy;
}

// Patches: 0 over about half the land, rising to 1 in the middle of each patch.
function patch(terrain: Terrain, x: number, y: number, salt: number, size: number): number {
  return 1 - fade(slow(terrain, x, y, salt, size), 0.5, 0.75);
}

// 1 up to `from`, 0 past `to`, smooth in between.
function fade(value: number, from: number, to: number): number {
  return 1 - ease(Math.min(1, Math.max(0, (value - from) / (to - from))));
}

function ease(t: number): number {
  return t * t * (3 - 2 * t);
}
