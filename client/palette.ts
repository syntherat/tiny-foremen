// The colours of each kind of land (see Biome in shared/terrain.ts).

import type { Biome } from '../shared/terrain.ts';

export type Palette = {
  grass: number; //       open land
  grassAlt: number; //    patches of it, for variety
  forestFloor: number; // under the trees
  sand: number; //        shores
  shallow: number; //     water at the edge
  deep: number; //        lakes' middles
  sea: number; //         the open sea, and everything beyond the map
  slope: number; //       a hill's lower slopes
  rock: number; //        higher up
  peak: number; //        the top: snow, or bare stone
};

export const PALETTES: Record<Biome, Palette> = {
  meadow: { grass: 0x7a9b4a, grassAlt: 0x87a653, forestFloor: 0x5f7f3c, sand: 0xd9c48f, shallow: 0x6bb3c4, deep: 0x3f87a8, sea: 0x2f6f94, slope: 0x7f9650, rock: 0x8e8674, peak: 0xb5ad9b },
  autumn: { grass: 0xa3954c, grassAlt: 0xb39f55, forestFloor: 0x8a6f38, sand: 0xd6bd88, shallow: 0x6fa9b5, deep: 0x41809a, sea: 0x306a86, slope: 0x9a8848, rock: 0x8c7d69, peak: 0xb3a48e },
  boreal: { grass: 0x71906a, grassAlt: 0x7f9c78, forestFloor: 0x56735a, sand: 0xb9b5a0, shallow: 0x7db4c2, deep: 0x4a86a0, sea: 0x31678a, slope: 0x728a6c, rock: 0x858a90, peak: 0xf0f4f7 },
  desert: { grass: 0xd2b274, grassAlt: 0xdbbe84, forestFloor: 0xbfa062, sand: 0xe6d2a0, shallow: 0x63b8b5, deep: 0x3a8f9a, sea: 0x2b7a90, slope: 0xc99c62, rock: 0xb57c50, peak: 0xcf9a6a },
  tropics: { grass: 0x6fa546, grassAlt: 0x7fb350, forestFloor: 0x4f8238, sand: 0xf0deac, shallow: 0x6fd0cc, deep: 0x36a3b5, sea: 0x2287a3, slope: 0x6d9a48, rock: 0x7d7c6a, peak: 0x9f9c86 },
  blossom: { grass: 0x8bac62, grassAlt: 0x9ab970, forestFloor: 0x7a9657, sand: 0xe2d1a8, shallow: 0x84bfcd, deep: 0x5592b0, sea: 0x3f789c, slope: 0x8da466, rock: 0x938c88, peak: 0xd8d0d0 },
};
