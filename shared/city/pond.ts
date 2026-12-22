// A small pond right in front of the middle of Central is filled in, so its house, square and street
// can stand there. Only drawing uses this, like the cut hills (cuttings.ts): the city is planned on
// the land as it is. It goes by the station's land alone, so it is the same all the city's life.
import type { Terrain } from '../terrain.ts';
import { drawnTrack } from './drawnTrack.ts';
import { CELL } from './planGrid.ts';
import type { CityView } from './view.ts';

const FRONT = 5, MIDDLE = 3; // cells: how far out, and how far either way of the middle, has to be dry
const SMALL = 200; //           tiles: a bigger one is a lake, and stays

export function filled(terrain: Terrain, v: Pick<CityView, 'lines' | 'cols' | 'later' | 'stations' | 'streets'>): Terrain {
  const rect = v.stations.find(s => s.name === 'Central')?.rect;
  if (!rect || !v.lines.some(l => l.laid)) return terrain;
  const alongX = rect.w >= rect.h, long = alongX ? rect.w : rect.h, deep = alongX ? rect.h : rect.w, middle = Math.floor(long / 2);
  const at = (a: number, b: number) => alongX ? { x: rect.x + a, y: rect.y + b } : { x: rect.x + b, y: rect.y + a };
  const track = drawnTrack({ cols: v.cols, lines: [], laid: [...v.lines, ...v.later?.lines ?? []] }), built = new Set(v.streets.built), dry = new Set<number>();
  for (const side of [1, -1]) {
    const edge = side > 0 ? deep - 1 : 0, door = at(middle, edge);
    if (track.has(door.y * v.cols + door.x)) continue;
    for (let b = 0; b <= FRONT; b++) for (let a = middle - MIDDLE; a <= middle + MIDDLE; a++) {
      const c = at(a, edge + side * b);
      for (let k = 0; k < CELL * CELL; k++) for (const i of pondAt(terrain, c.x * CELL + k % CELL, c.y * CELL + Math.floor(k / CELL), dry)) dry.add(i);
    }
  }
  // One the city has a bridge over stays.
  if (!dry.size || [...dry].some(i => built.has(Math.floor(Math.floor(i / terrain.width) / CELL) * v.cols + Math.floor(i % terrain.width / CELL)))) return terrain;
  return terrain.drained(dry);
}

// All the tiles of the pond at a tile, or none if it is dry, too big or the sea.
function pondAt(terrain: Terrain, x: number, y: number, known: Set<number>): number[] {
  const { width } = terrain, start = y * width + x;
  if (known.has(start) || !terrain.isWater(x, y)) return [];
  const all = new Set([start]);
  for (const i of all) {
    const tx = i % width, ty = Math.floor(i / width);
    if (all.size > SMALL || terrain.isSea(tx, ty)) return [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (terrain.isWater(tx + dx, ty + dy)) all.add((ty + dy) * width + tx + dx);
  }
  return [...all];
}
