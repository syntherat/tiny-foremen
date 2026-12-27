// The land as the new cities draw it: hills cut back where the railway or a flyover passes, so no
// slope lies over the track, or rises in front of it from any side. Only drawing uses this; the city
// is planned on the land as it is.
import { MAX_HEIGHT, type Terrain } from '../terrain.ts';
import type { Point } from '../town.ts';
import { laidTrack } from './laidTrack.ts';
import { CELL } from './planGrid.ts';
import { filled } from './pond.ts';
import type { CityView } from './view.ts';

const HALF = [0.5, 1.03], STREET = CELL / 2; // from the middle of one track, two, or a street to its edge, in tiles
const FOOT = 1.45; //  flat ground beside it: a tile it only touches is flat too
const SLOPE = 11; //   pixels up a tile from there: any steeper would hide a track behind it

// Another one: the land may lie differently, as when a new city's railway is ready.
export const landKey = (v: CityView): string => [...[...v.lines, ...v.later?.lines ?? []].reduce((n, l) => [n[0]! + l.curve.length, n[1]! + (l.curve[0]?.x ?? 0)], [0, 0]), [...v.crossings, ...v.later?.crossings ?? []].filter(c => c.verdict === 'bridge').length].join();

export function cuttings(raw: Terrain, v: CityView): Terrain {
  const terrain = filled(raw, v);
  const cols = terrain.width + 1, most = new Float32Array(cols * (terrain.height + 1)).fill(Infinity), reach = MAX_HEIGHT / SLOPE;
  const cut = (p: Point, half: number) => {
    const flat = half + FOOT, r = flat + reach;
    for (let y = Math.max(0, Math.ceil(p.y - r)); y <= Math.min(terrain.height, p.y + r); y++) for (let x = Math.max(0, Math.ceil(p.x - r)); x <= Math.min(terrain.width, p.x + r); x++) {
      const up = Math.max(0, Math.hypot(x - p.x, y - p.y) - flat) * SLOPE, i = y * cols + x;
      if (up < MAX_HEIGHT && up < most[i]!) most[i] = up;
    }
  };
  // Also along track still to come, at its full width: the land is the same all the city's life.
  // Every point of it: skipping some would cut elsewhere once a line reaches further (railway/reach.ts).
  for (const { points, double } of laidTrack([...v.lines, ...v.later?.lines ?? []].map(l => l.laid ? { ...l, tracks: 2 } : l))) for (const p of points) cut(p, HALF[double ? 1 : 0]!);
  for (const c of [...v.crossings, ...v.later?.crossings ?? []]) if (c.verdict === 'bridge') for (const i of c.way ?? []) for (const t of [-1, 0, 1]) for (const s of [-1, 0, 1])
    cut({ x: (i % v.cols) * CELL + STREET + t, y: Math.floor(i / v.cols) * CELL + STREET + s }, 0.5);
  return terrain.lowered(most);
}
