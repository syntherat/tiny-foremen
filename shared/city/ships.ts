// Our own ferries, ships and boats (docs/sea.md): how big each is, which one sails where, and their owners' colours.
// The models are scripts/render/shipModels.ts; client/city/boats.ts draws them.
import type { Harbour } from '../harbour.ts';
import { noise } from '../noise.ts';
import type { Point } from '../town.ts';
import { CELL } from './planGrid.ts';

export const METRES = 10.7; // to a cell
export const SHIP_SIZES = { // metres, over the deck
  foot: { long: 18, wide: 5.2 }, car: { long: 46, wide: 13 }, fast: { long: 36, wide: 10.4 }, big: { long: 84, wide: 17 },
  coaster: { long: 62, wide: 11 }, container: { long: 110, wide: 17.6 }, barge: { long: 40, wide: 10 }, tug: { long: 22, wide: 8 },
  fishing: { long: 13, wide: 4.5 }, sail: { long: 12, wide: 3.7 }, yacht: { long: 20, wide: 5.4 },
} as const;
export type ShipKind = keyof typeof SHIP_SIZES;
// Metres from the water to its highest part, and what it wants over that under a bridge.
export const SHIP_HEIGHTS: Record<ShipKind, number> = { foot: 7, car: 15, fast: 12, big: 23, coaster: 16, container: 25, barge: 5, tug: 12, fishing: 7, sail: 16, yacht: 7 };
export const CLEARANCE = Object.fromEntries(Object.entries(SHIP_HEIGHTS).map(([k, h]) => [k, h + 0.4])) as Record<ShipKind, number>;
export type FerryKind = 'foot' | 'fast';

export const longOf = (kind: ShipKind): number => SHIP_SIZES[kind].long / METRES * CELL; // in tiles
export const wideOf = (kind: ShipKind): number => SHIP_SIZES[kind].wide / METRES * CELL;

const FERRY_PAINT = [0x1f6f8b, 0xc0483a, 0x2f7d5b, 0x274b86, 0xd08a2c, 0x7a3f6d]; // a city's ferries are one company's
export const ferryPaint = (seed: number): number => FERRY_PAINT[Math.floor(noise(seed, 41, 907) * FERRY_PAINT.length)]!;

const FAR = 60; // tiles of water: from here on a grown city sails a fast one
export const ferryKind = (tiles: number, level: number): FerryKind => level >= 3 && tiles >= FAR ? 'fast' : 'foot';

// ---------- in the harbour ----------

export type Moored = { kind: ShipKind; paint: number; at: Point; way: Point }; // way: where its bow points
const PAINT: Partial<Record<ShipKind, number[]>> = {
  coaster: [0x2d5f8c, 0x7c2f33, 0x2f6b52], container: [0x1f3f66, 0x7c2f33, 0x25555c], barge: [0x5b4a3c, 0x3c5262, 0x7a4436], tug: [0xc0483a, 0xd08a2c, 0x2f6a9e],
  fishing: [0x2f6a9e, 0xb5432f, 0x2f7d5b, 0xe0b04a], sail: [0x274b86, 0x9c3640, 0x2f7d5b], yacht: [0x24384f, 0xf0f0ec, 0x5b2f3a],
};
export const paintOf = (kind: ShipKind, luck: number): number => { const all = PAINT[kind] ?? FERRY_PAINT; return all[Math.floor(luck * all.length)]!; };
// What each size of harbour adds: at the piers, and at anchor in front of them.
const AT_PIERS: ShipKind[][] = [['fishing', 'sail'], ['tug', 'fishing', 'yacht'], ['barge', 'sail'], ['tug', 'fishing']], ANCHORED: ShipKind[][] = [[], [], ['coaster'], ['container']];
const QUAY = 2.4, ROADS = 14, ALONE = 9; // tiles: where the water starts between the piers; from the piers' ends to the first at anchor; between two of those
const LEAVES = 13; // tiles of open water before and behind one at anchor, to set off and to come back

// free: is this place open water, clear of the ferries' ways and of bridges?
export function mooredIn(h: Harbour, level: number, seed: number, free: (p: Point) => boolean): Moored[] {
  const out: Moored[] = [], taken: { k: number; j: number; long: number; wide: number }[] = [];
  const spot = (k: number, j: number): Point => ({ x: h.landing.x + 0.5 + h.out.x * k + h.across.x * j, y: h.landing.y + 0.5 + h.out.y * k + h.across.y * j });
  // long: out to sea; wide: along the shore.
  const put = (kind: ShipKind, k: number, j: number, along: boolean, room: number, leaves = room): boolean => {
    const long = along ? wideOf(kind) : longOf(kind), wide = along ? longOf(kind) : wideOf(kind);
    if (taken.some(t => Math.abs(t.k - k) < (t.long + long) / 2 + room && Math.abs(t.j - j) < (t.wide + wide) / 2 + room)) return false;
    for (let a = -long / 2 - room; a <= long / 2 + room + 0.4; a += 0.5) for (let b = -wide / 2 - leaves; b <= wide / 2 + leaves + 0.4; b += 0.5) if (!free(spot(k + Math.min(a, long / 2 + room), j + Math.min(b, wide / 2 + leaves)))) return false;
    taken.push({ k, j, long, wide });
    const paints = PAINT[kind]!, n = out.length, way = along ? h.across : h.out, sign = along && noise(seed, n, 913) < 0.5 ? -1 : 1;
    out.push({ kind, paint: paints[Math.floor(noise(seed, n, 911) * paints.length)]!, at: spot(k, j), way: { x: way.x * sign, y: way.y * sign } });
    return true;
  };
  const sides = h.piers.flatMap((p, i) => ([1, -1] as const).map(side => ({ ...p, side, by: noise(seed, i * 2 + side, 912) }))).sort((a, b) => a.by - b.by);
  for (const kind of AT_PIERS.slice(0, level).flat()) for (const [i, p] of sides.entries()) {
    if (!put(kind, QUAY + longOf(kind) / 2, p.j + p.side * (0.62 + wideOf(kind) / 2), false, 0.05)) continue;
    sides.splice(i, 1); break;
  }
  const ends = Math.max(...h.piers.map(p => p.length));
  for (const kind of ANCHORED.slice(0, level).flat()) {
    find: for (const leaves of [LEAVES, ALONE]) for (let k = ends + ROADS; k < ends + 70; k += 2) for (let j = 0; j <= 32; j += 4) for (const side of [1, -1]) if (put(kind, k, j * side, true, ALONE, leaves)) break find;
  }
  return out;
}
