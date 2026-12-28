// Modern bridges (see docs/world.md, "Modern bridges"): where a modern town's roads cross water, and
// what kind of bridge carries each crossing. Built by client/three/drawn.ts.
//
//   a road's tiles over water, in a straight line   ->  a crossing
//   the outside road (to the map's edge, step 3)     ->  a big one: a main span over the deep
//                                                        water, concrete viaducts either side
//   a street over a river or a lake                  ->  a small one, all of one kind
//   the plan's bridge to another island (step 7)     ->  a link: built by the agents when the
//                                                        town needs the land, and grander with the
//                                                        town's level (bridgeTier): a two-lane girder,
//                                                        then four lanes, then a landmark span
//
// Which kind, how long its main span, its towers and its paint all come from the crossing's
// place, so a bridge is the same every time it's drawn, and no two worlds have the same set.
//
//   beam        concrete beams on piers                       short crossings
//   viaduct     a long concrete deck on tall piers             approaches
//   boxGirder   a deep steel box, few piers                    medium to long
//   deckArch    a concrete arch under the deck                 rivers
//   tiedArch    a steel arch over the deck, hangers down to it  medium
//   truss       steel trusses either side of the road          medium
//   stayed      cables fanned from towers straight to the deck  long
//   suspension  two towers, main cables, hangers               the longest
//
// Nothing here is stored: it's worked out from the map and its land, like the decor.

import { harbourOf } from './harbour.ts';
import { noise } from './noise.ts';
import type { Terrain } from './terrain.ts';
import type { Point, TownMap } from './town.ts';

export type BridgeKind = 'beam' | 'viaduct' | 'boxGirder' | 'deckArch' | 'tiedArch' | 'truss' | 'stayed' | 'suspension';
export type Pylon = 'h' | 'a' | 'mast'; // a stayed bridge's towers: two legs joined, two leaning together, or one

// One stretch of a crossing, all of one kind. Places are tiles along the crossing's line from
// its first tile (fractions allowed): `from` and `to` its ends, `piers` where it stands on
// the water, `towers` where its towers or arch springs are, `high` how tall they rise (pixels).
export type Stretch = { kind: BridgeKind; from: number; to: number; piers: number[]; towers: number[]; high: number };

export type Crossing = {
  line: Point[]; //      the middle line's tiles, land first; the outside road's goes on past the map's edge
  alongX: boolean;
  wet: [number, number]; // the first and last tile of the line over water (on the map)
  big: boolean; //       the outside road's: out past the map's edge, trucks in its lanes
  wide: boolean; //      four lanes (the outside road's, and a link from tier 1)
  link: boolean; //      a street's crossing to another island, over the sea (its look follows the town's level)
  stretches: Stretch[]; // end to end, covering the deck from just before `wet[0]` to the line's end (or past `wet[1]`)
  pylon: Pylon;
  paint: number; //      steel colour, from PAINTS
};

export const PAINTS = [0xe8e6df, 0xc0472c, 0x3f7f8f, 0x8c98a6, 0x2f5d8a, 0xd8a531, 0x5f8a4e]; // white, red, teal, grey, blue, yellow, green
export const BEYOND = 16; // tiles the outside road's bridge goes on past the map's edge (into the haze)
export const PIXELS_UP = 19.6; // pixels: a tile stood on end

// How grand a link to another island is at the town's level: 0, a two-lane girder bridge
// (levels 0 and 1); 1, four lanes on a deeper girder or a truss (level 2); 2, its landmark
// design, cable-stayed or suspension when it's long (levels 3 and 4).
export function bridgeTier(level: number): number {
  return level >= 3 ? 2 : level >= 2 ? 1 : 0;
}

// Every crossing on the town's roads. Bends over water keep the old plank bridges .
// `level`: the town's level the links are drawn at (the page holds the old one back until the
// crew comes to upgrade them).
export function crossingsOf(map: TownMap, terrain: Terrain, level = map.levels?.town ?? 0): Crossing[] {
  if (!map.world.modern) return [];
  const out: Crossing[] = [];
  const seen = new Set<string>();
  const key = (p: Point) => `${p.x},${p.y}`;
  const outsideKey = map.outside?.length ? key(map.outside[0]!) : '';
  for (const p of harbourOf(map)?.pier ?? []) seen.add(key(p)); // the harbour's main pier is the quay's, not a bridge
  for (const way of map.roads) {
    const pts = way.points;
    const isOutside = !!map.outside && pts.length === map.outside.length && key(pts.at(-1)!) === outsideKey;
    if (isOutside) {
      const c = outsideCrossing(map, terrain);
      if (c) out.push(c);
      for (const p of map.outside!) seen.add(key(p));
      continue;
    }
    for (let i = 0; i < pts.length; i++) {
      if (!terrain.isWater(pts[i]!.x, pts[i]!.y) || seen.has(key(pts[i]!))) continue;
      let j = i;
      while (j + 1 < pts.length && terrain.isWater(pts[j + 1]!.x, pts[j + 1]!.y)) j++;
      const run = pts.slice(Math.max(0, i - 1), Math.min(pts.length, j + 2)); // a land tile at each end, if the way has one
      for (const p of pts.slice(i, j + 1)) seen.add(key(p));
      i = j;
      if (!straight(run) || run.length < 3) continue;
      const first = terrain.isWater(run[0]!.x, run[0]!.y) ? 0 : 1;
      const last = run.length - 1 - (terrain.isWater(run.at(-1)!.x, run.at(-1)!.y) ? 0 : 1);
      const link = terrain.isSea(run[first]!.x, run[first]!.y);
      out.push(link ? designLink(run, [first, last], run.length - 1, bridgeTier(level)) : design(run, [first, last], false, run.length - 1));
    }
  }
  return out;
}

// The outside road's crossing: from its last land tile out over the sea, past the map's edge.
function outsideCrossing(map: TownMap, terrain: Terrain): Crossing | undefined {
  const line = map.outside!;
  if (line.length < 2) return undefined;
  let first = line.findIndex((p) => terrain.isWater(p.x, p.y));
  if (first < 0) return undefined;
  first = Math.max(1, first);
  const step = { x: line[1]!.x - line[0]!.x, y: line[1]!.y - line[0]!.y };
  const run = line.slice(first - 1);
  const end = run.at(-1)!;
  for (let k = 1; k <= BEYOND; k++) run.push({ x: end.x + step.x * k, y: end.y + step.y * k });
  return design(run, [1, line.length - first], true, run.length);
}

function straight(run: Point[]): boolean {
  return run.every((p) => p.x === run[0]!.x) || run.every((p) => p.y === run[0]!.y);
}

// Weighted pick: noise in [0, 1) against the weights.
function pick<T>(n: number, options: [T, number][]): T {
  const total = options.reduce((s, [, w]) => s + w, 0);
  let left = n * total;
  for (const [t, w] of options) {
    if (left < w) return t;
    left -= w;
  }
  return options.at(-1)![0];
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

// Places from `a` to `b` about `every` apart, both ends left out.
function between(a: number, b: number, every: number): number[] {
  const count = Math.max(1, Math.round((b - a) / every));
  return Array.from({ length: count - 1 }, (_, n) => a + ((b - a) * (n + 1)) / count);
}

// The design of one crossing. `wet`: its water, as indexes into `line`; `end`: where its deck ends.
export function design(line: Point[], wet: [number, number], big: boolean, end: number): Crossing {
  const at = line[wet[0]]!;
  const n = (k: number) => noise(at.x, at.y, 9100 + k);
  const water = wet[1] - wet[0] + 1;
  const start = wet[0] - 0.5; // the deck starts half a tile before the water, over the road's end
  const paint = PAINTS[Math.floor(n(1) * PAINTS.length)]!;
  const pylon = pick<Pylon>(n(2), [['h', 0.45], ['a', 0.35], ['mast', 0.2]]);
  const alongX = line[0]!.y === line[1]!.y;
  // The big one's trucks drive both lanes: its towers stand at the sides, never a mast in the middle.
  const crossing = (stretches: Stretch[]): Crossing => ({ line, alongX, wet, big, wide: big, link: false, stretches, pylon: big && pylon === 'mast' ? 'a' : pylon, paint });

  if (!big) {
    const kind = water <= 3 ? 'beam' : pick<BridgeKind>(n(3), [
      ['beam', 0.3], ['deckArch', water <= 14 ? 0.25 : 0], ['truss', water >= 5 ? 0.2 : 0],
      ['tiedArch', water >= 5 ? 0.15 : 0], ['stayed', water >= 9 ? 0.1 : 0],
    ]);
    const to = Math.min(end, wet[1] + 1.5);
    return crossing([stretch(kind, start, to, n(4), false, 'mast')]);
  }

  // The outside road: a main span over the middle of the water you see, viaducts either side.
  const main = pick<BridgeKind>(n(3), water >= 30
    ? [['suspension', 0.32], ['stayed', 0.33], ['tiedArch', 0.13], ['truss', 0.1], ['boxGirder', 0.12]]
    : water >= 18
      ? [['suspension', 0.12], ['stayed', 0.38], ['tiedArch', 0.22], ['truss', 0.15], ['boxGirder', 0.13]]
      : [['stayed', 0.3], ['tiedArch', 0.3], ['truss', 0.25], ['boxGirder', 0.15]]);
  const length = main === 'suspension' ? clamp(Math.round(water * 0.62), 16, 46)
    : main === 'stayed' ? clamp(Math.round(water * 0.55), 12, 36)
      : main === 'tiedArch' ? clamp(Math.round(water * 0.42), 8, 20)
        : main === 'truss' ? clamp(Math.round(water * 0.5), 7, 24)
          : water;
  const middle = wet[0] + water / 2;
  const from = main === 'boxGirder' ? start : Math.max(start + 2, Math.round(middle - length / 2));
  const to = main === 'boxGirder' ? end : Math.min(end - 2, from + length);
  const stretches: Stretch[] = [];
  if (from > start) stretches.push(stretch('viaduct', start, from, n(5), true, pylon));
  stretches.push(stretch(main, from, to, n(4), true, pylon));
  if (to < end) stretches.push(stretch('viaduct', to, end, n(6), true, pylon));
  return crossing(stretches);
}

// A link to another island, at its tier (bridgeTier). Its paint, towers and landmark kind come
// from its place, as any bridge's, so it upgrades into the same design every time.
export function designLink(line: Point[], wet: [number, number], end: number, tier: number): Crossing {
  const at = line[wet[0]]!;
  const n = (k: number) => noise(at.x, at.y, 9300 + k);
  const water = wet[1] - wet[0] + 1, start = wet[0] - 0.5, to = Math.min(end, wet[1] + 1.5);
  if (tier >= 2) return { ...design(line, wet, true, end), big: false, link: true }; // the landmark: a main span, viaducts either side
  const base = design(line, wet, false, end);
  const kind: BridgeKind = tier === 0 ? (water <= 6 ? 'beam' : 'boxGirder') : water >= 8 && n(1) < 0.4 ? 'truss' : 'boxGirder';
  return { ...base, wide: tier >= 1, link: true, stretches: [stretch(kind, start, to, n(2), tier >= 1, base.pylon)] };
}

// One stretch's piers and towers. `n`: its own noise, for the small differences.
function stretch(kind: BridgeKind, from: number, to: number, n: number, big: boolean, pylon: Pylon): Stretch {
  const length = to - from;
  const s: Stretch = { kind, from, to, piers: [], towers: [], high: 0 };
  switch (kind) {
    case 'beam':
      s.piers = between(from, to, 3 + Math.round(n));
      break;
    case 'viaduct':
      s.piers = between(from, to, big ? 4 : 3);
      break;
    case 'boxGirder':
      s.piers = between(from, to, big ? 7 + Math.round(n * 3) : 5);
      break;
    case 'deckArch':
      s.towers = [from + 0.5, to - 0.5]; // where the arch springs from
      s.high = Math.min(14, length * 1.4);
      break;
    case 'tiedArch':
      s.towers = [from, to];
      s.high = clamp(length * 0.2, 1.4, 4.2) * PIXELS_UP * (0.85 + n * 0.3);
      if (!big) s.high = Math.min(s.high, 34);
      break;
    case 'truss': {
      const spans = Math.max(1, Math.round(length / (big ? 8 : 6)));
      s.piers = between(from, to, length / spans);
      s.high = big ? 24 + n * 6 : 16;
      break;
    }
    case 'stayed': {
      const two = length >= 20 && pylon !== 'mast';
      s.towers = two ? [from + length * 0.28, to - length * 0.28] : [from + length / 2];
      s.high = big ? clamp(length * (two ? 0.17 : 0.28), 3, 6) * PIXELS_UP : Math.min(58, length * 5.5);
      s.piers = big ? [from + 0.5, to - 0.5] : [];
      break;
    }
    case 'suspension':
      s.towers = [from + length * 0.2, to - length * 0.2];
      s.high = clamp(length * 0.13, 3.4, 6.5) * PIXELS_UP;
      break;
  }
  return s;
}

// A crossing's name, the same whatever its look: its line's first tile.
export function crossingKey(c: Crossing): string {
  return `${c.line[0]!.x},${c.line[0]!.y}`;
}

// The road's tiles over the water, on the map. The road runs over them as anywhere; the bridge is what holds it up.
export function deckTiles(c: Crossing): Point[] {
  return c.line.slice(c.wet[0], c.wet[1] + 1);
}

// The street cells on it, in turn.
export const cellsOf = (c: Crossing, cols: number): number[] => [...new Set(deckTiles(c).map(p => Math.floor(p.y / 3) * cols + Math.floor(p.x / 3)))];

// A street that turns a corner over water, so that two crossings meet there or one ends in the bend: one round deck
// through the corner's cell, and the crossings that come to it are all of one plain kind and stop at its edge.
export type Bend = { x: number; y: number; arms: [Point, Point]; wide: boolean }; // its cell's middle, in tiles, and the two steps out of it

const HALF_CELL = 1.5; // tiles
export function roundBends(crossings: Crossing[], corners: { at: Point; arms: [Point, Point] }[]): { crossings: Crossing[]; bends: Bend[] } {
  const at = (p: Point) => `${p.x},${p.y}`, all = new Map(corners.map(c => [at(c.at), c]));
  const cornersOf = (c: Crossing) => c.big ? [] : [c.line[0]!, c.line.at(-1)!].map(p => all.has(at(p)) ? at(p) : '');
  // What hangs together through its corners is narrow if any of it is.
  const narrow = new Set<string>(), through = crossings.map(cornersOf);
  for (let was = -1; was !== narrow.size;) { was = narrow.size; crossings.forEach((c, i) => { const own = through[i]!.filter(Boolean); if (!c.wide || own.some(k => narrow.has(k))) for (const k of own) narrow.add(k); }); }
  const met = new Set(through.flat().filter(Boolean));
  return {
    bends: corners.map(c => ({ x: c.at.x + 0.5, y: c.at.y + 0.5, arms: c.arms, wide: met.has(at(c.at)) && !narrow.has(at(c.at)) })),
    crossings: crossings.map((c, i) => {
      const [first, last] = through[i]!;
      if (!first && !last) return c;
      const from = first ? 0.5 + HALF_CELL : c.stretches[0]!.from, to = last ? c.line.length - 0.5 - HALF_CELL : c.stretches.at(-1)!.to;
      return { ...c, wide: c.wide && !narrow.has(first || last!), stretches: to - from > 0.05 ? [stretch('beam', from, to, noise(c.line[0]!.x, c.line[0]!.y, 9400), false, c.pylon)] : [] };
    }),
  };
}
