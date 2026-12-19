// What a harbour is like: no two worlds (or islands) have the same one.
//
//   jetty     one pier, a berth each side, perhaps a shed
//   small     a pier or two more
//   medium    three or four piers, a row of warehouses
//   large     half a dozen piers, often two rows of warehouses
//   massive   up to eleven piers, two rows of warehouses, breakwaters
//
// A design is picked from a seed and kept on the map (TownMap.harbour);
// shared/harbour.ts works out from it, the pier and the land where everything is.
// The land has the last word: piers with no open sea for them are left out, and what
// did fit is what's kept (settled(), below), so a harbour never changes later.

import { noise } from './noise.ts';

export type HarbourSize = 'jetty' | 'small' | 'medium' | 'large' | 'massive';
export type DockKind = 'warehouse' | 'containers' | 'shed' | 'timber' | 'tanks';

export type HarbourDesign = {
  seed: number;
  size: HarbourSize;
  // The piers beside the main one, outwards: up the screen [0] and down it [1].
  fingers: [Finger[], Finger[]];
  quay: [number, number]; //     tiles it runs to each side, at least
  rows: 1 | 2; //                of warehouses and yards behind it
  fill: number; //               share of their places that are built on (the rest is open paving)
  docks: DockKind[]; //          what they're picked from; []: the first harbours' three, by place
  moles: [number, number]; //    length of the breakwater past the last pier on each side; 0: none
  wood: boolean; //              its piers are timber, not stone
  tone: number; //               how light its stone is, about 1
};
export type Finger = { gap: number; length: number }; // tiles from the pier before it; tiles out to sea

export const SHORTEST_PIER = 7; // the main pier's length; a big ship needs as much
const LONGEST_PIER = 11;
const NARROWEST = 5, WIDEST = 8; // tiles between two piers: room for a ship on both

// Every harbour before designs (2026-12-19), and the one to fall back on.
export const CLASSIC: HarbourDesign = {
  seed: 0, size: 'medium',
  fingers: [[{ gap: 5, length: 7 }, { gap: 5, length: 7 }], [{ gap: 5, length: 7 }, { gap: 5, length: 7 }]],
  quay: [2, 2], rows: 1, fill: 1, docks: [], moles: [0, 0], wood: false, tone: 1,
};

// How common each size is, and what it has: piers (besides the main one) and
// quay (tiles to a side), from and to; the chance of a second row and of each breakwater.
const SIZES: Record<HarbourSize, { share: number; piers: [number, number]; quay: [number, number]; secondRow: number; mole: number }> = {
  jetty: { share: 0.16, piers: [0, 0], quay: [2, 6], secondRow: 0, mole: 0 },
  small: { share: 0.24, piers: [1, 2], quay: [2, 7], secondRow: 0, mole: 0.2 },
  medium: { share: 0.28, piers: [3, 4], quay: [4, 10], secondRow: 0.15, mole: 0.3 },
  large: { share: 0.2, piers: [5, 7], quay: [8, 15], secondRow: 0.6, mole: 0.5 },
  massive: { share: 0.12, piers: [8, 10], quay: [14, 24], secondRow: 1, mole: 0.8 },
};

// The design for a seed. `size`: ask for that size instead of a random one.
export function designOf(seed: number, size = sizeOf(seed)): HarbourDesign {
  const roll = (n: number) => noise(n, 17, seed);
  const between = (n: number, from: number, to: number) => from + Math.floor(roll(n) * (to - from + 1));
  const S = SIZES[size];

  // The piers are shared out unevenly: some harbours lie almost all to one side.
  const piers = between(2, ...S.piers), lean = 0.15 + roll(3) * 0.7;
  const up = Math.round(piers * lean);
  // Their lengths follow one idea, so they look planned: all alike, longer or shorter outwards, by turns, or any.
  const idea = between(4, 0, 4), length = between(5, SHORTEST_PIER, LONGEST_PIER), gap = between(6, NARROWEST, WIDEST - 1);
  const fingers = (count: number, salt: number): Finger[] => Array.from({ length: count }, (_, i) => ({
    gap: gap + (roll(salt + i) < 0.25 ? 1 : 0),
    length: Math.max(SHORTEST_PIER, Math.min(LONGEST_PIER,
      idea === 0 ? length : idea === 1 ? SHORTEST_PIER + i : idea === 2 ? LONGEST_PIER - i
      : idea === 3 ? (i % 2 ? SHORTEST_PIER : length) : between(salt + 20 + i, SHORTEST_PIER, LONGEST_PIER))),
  }));

  // Two or three kinds of dock, one of them more than the rest.
  const all: DockKind[] = ['warehouse', 'containers', 'shed', 'timber', 'tanks'];
  const order = all.map((kind, i) => ({ kind, at: roll(40 + i) })).sort((a, b) => a.at - b.at).map((o) => o.kind);
  const docks = [order[0]!, order[0]!, ...order.slice(1, 2 + between(7, 0, 2))];
  const mole = (n: number) => (roll(n) < S.mole ? between(n + 1, 8, 13) : 0);
  return {
    seed, size, docks,
    fingers: [fingers(up, 60), fingers(piers - up, 100)],
    quay: [between(8, ...S.quay), between(9, ...S.quay)],
    rows: roll(10) < S.secondRow ? 2 : 1,
    fill: 0.6 + roll(11) * 0.4,
    moles: [mole(12), mole(14)],
    wood: roll(16) < 0.4,
    tone: 0.86 + roll(18) * 0.24,
  };
}

function sizeOf(seed: number): HarbourSize {
  let n = noise(1, 17, seed);
  for (const size of Object.keys(SIZES) as HarbourSize[]) {
    if (n < SIZES[size].share) return size;
    n -= SIZES[size].share;
  }
  return 'medium';
}
