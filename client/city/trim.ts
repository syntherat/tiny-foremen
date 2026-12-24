// Some older plots reach under the railway beside them (docs/city-view.md). There the building is drawn
// back from the track, and smaller where its plot has too little room for that, so a strip of ground
// stays free beside the gravel; its lawn or paving stops there too. Only the picture changes: the
// plot keeps its place.
import type { Point, Rect } from '../../shared/town.ts';

export type Track = { points: Point[]; double: boolean };
const HALF = { one: 0.6, two: 1.13 }; // tiles from the track's middle to the edge of its gravel (flats.ts)
const LAWN = 0.12, WALL = 0.3; // tiles of free ground between the gravel and a lawn, and a wall
const YARD = 0.2; // tiles between a plot's edge and its walls
const LEAST = 0.6; // no building is drawn smaller than this share
const GROUND = [[214, 212, 193], [164, 195, 118]] as const; // paving and lawn
const NEAR = 15; // how far a colour may be from those
const RIM = 2; //   pixels: the dark edge round a plot

// The track beside this land: its points nearer than its gravel and `free` more, each with that reach. Empty for nearly every plot.
export function bedAt(r: Rect, tracks: Track[], free = LAWN): (Point & { reach: number })[] {
  const near: (Point & { reach: number })[] = [];
  for (const { points, double } of tracks) {
    const reach = (double ? HALF.two : HALF.one) + free, left = r.x - reach, right = r.x + r.w + reach, top = r.y - reach, bottom = r.y + r.h + reach;
    for (const { x, y } of points) {
      if (x < left || x > right || y < top || y > bottom) continue; // nearly all of them, so this comes first
      if (Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h)) < reach) near.push({ x, y, reach });
    }
  }
  return near;
}

// Where its building is drawn: this far from its place, in tiles, and at this size. The largest that
// stands clear of the track with its walls on its own plot, and then the nearest to its place.
// Worked out once for a city's tracks: it's the same from all four sides.
const fits = new WeakMap<Track[], Map<string, Point & { size: number }>>();
export function fitBeside(r: Rect, tracks: Track[]): Point & { size: number } {
  let known = fits.get(tracks);
  if (!known) fits.set(tracks, known = new Map());
  const key = `${r.x},${r.y},${r.w},${r.h}`, had = known.get(key);
  if (had) return had;
  const fit = fitted(r, tracks);
  known.set(key, fit);
  return fit;
}
function fitted(r: Rect, tracks: Track[]): Point & { size: number } {
  const near = bedAt(r, tracks, WALL);
  const clear = (x: number, y: number, w: number, h: number) => near.every(p => Math.hypot(Math.max(x - p.x, 0, p.x - x - w), Math.max(y - p.y, 0, p.y - y - h)) >= p.reach);
  const steps = (room: number) => { const n = Math.max(1, Math.ceil(room / 0.1)); return Array.from({ length: n + 1 }, (_, i) => (i / n - 0.5) * room).sort((a, b) => Math.abs(a) - Math.abs(b)); };
  for (let size = 1; near.length && size >= LEAST - 0.001; size -= 0.025) {
    const w = (r.w - 2 * YARD) * size, h = (r.h - 2 * YARD) * size;
    let best: Point | undefined;
    for (const x of [0, ...steps(r.w - w)]) for (const y of [0, ...steps(r.h - h)]) {
      if ((!best || Math.hypot(x, y) < Math.hypot(best.x, best.y)) && clear(r.x + (r.w - w) / 2 + x, r.y + (r.h - h) / 2 + y, w, h)) best = { x, y };
    }
    if (best) return { ...best, size };
  }
  return { x: 0, y: 0, size: near.length ? LEAST : 1 };
}

// Clears the lawn and paving on the gravel, from the picture's outline inwards, so walls and roofs of
// the same colour stay. onBed: is the ground at this pixel under the gravel, or off its plot? Gives back how many pixels went.
export function trim(data: Uint8ClampedArray, width: number, height: number, onBed: (x: number, y: number) => boolean): number {
  const size = width * height, bed = new Uint8Array(size), gone = new Set<number>(), next: number[] = [];
  const clear = (i: number) => data[i * 4 + 3]! < 8, ground = (i: number) => GROUND.some(g => g.every((v, k) => Math.abs(data[i * 4 + k]! - v) <= NEAR));
  const around = (i: number, far: number, is: (j: number) => boolean) => {
    const x = i % width, y = (i - x) / width;
    for (let v = y - far; v <= y + far; v++) for (let u = x - far; u <= x + far; u++) if (u < 0 || v < 0 || u >= width || v >= height ? is(-1) : is(v * width + u)) return true;
    return false;
  };
  for (let i = 0; i < size; i++) if (!clear(i) && onBed(i % width, Math.floor(i / width))) bed[i] = 1;
  const outside = (i: number) => around(i, RIM, j => j < 0 || clear(j));
  const take = (i: number) => { gone.add(i); next.push(i); };
  for (let i = 0; i < size; i++) if (bed[i] && ground(i) && outside(i)) take(i);
  for (let i; (i = next.pop()) !== undefined;) around(i, 1, j => { if (j >= 0 && bed[j] && !gone.has(j) && ground(j)) take(j); return false; });
  // And the thin dark rim round what went.
  const rim: number[] = [];
  for (let i = 0; i < size; i++) if (bed[i] && !gone.has(i) && around(i, RIM, j => gone.has(j)) && outside(i)) rim.push(i);
  for (const i of [...gone, ...rim]) data[i * 4 + 3] = 0;
  return gone.size + rim.length;
}
