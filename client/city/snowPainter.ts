// Snow on the ground and the hills (docs/weather.md), painted by the worker: two layers of patches, as on the roofs
// (snow.ts). With both there the land is all but white; the shores, the water and the tracks stay as they are.
import { noise } from '../../shared/noise.ts';
import { SHARP, type HillPictures } from '../hills.ts';

const COVER = [0.53, 0.35] as const, SOFT = 0.06; // above this the patches of each layer lie, and how gently they end
export const HILL = 0.42, SHORE = 1.3; //                  the same on the hills, in one layer; tiles from the water where it gets less
export const LESS = 2; //                            its pictures are this many times smaller than the ground's

function soft(x: number, y: number, size: number, salt: number): number {
  const u = x / size, v = y / size, i = Math.floor(u), j = Math.floor(v), s = (t: number) => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j);
  const top = noise(i, j, salt) * (1 - a) + noise(i + 1, j, salt) * a, low = noise(i, j + 1, salt) * (1 - a) + noise(i + 1, j + 1, salt) * a;
  return top * (1 - b) + low * b;
}
export const deepAt = (x: number, y: number, seed: number) => soft(x, y, 5.5, seed + 701) * 0.5 + soft(x, y, 1.6, seed + 702) * 0.35 + soft(x, y, 0.5, seed + 703) * 0.15;
// Whiter on top of a drift, bluer in its hollows.
const put = (data: Uint8ClampedArray, i: number, shade: number, alpha: number) => { data[i] = 222 + 26 * shade; data[i + 1] = 231 + 20 * shade; data[i + 2] = 243 + 10 * shade; data[i + 3] = 255 * alpha; };

// `land`: which tile a pixel shows; `shore`: how far a tile is from the water (positive in it).
export function paintSnow(size: number, seed: number, land: (px: number, py: number) => { x: number; y: number }, shore: (x: number, y: number) => number): ImageData[] {
  const layers = COVER.map(() => new ImageData(size, size));
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    const p = land(x + 0.5, y + 0.5), d = shore(p.x, p.y);
    if (d > -0.1) continue;
    const deep = deepAt(p.x, p.y, seed) - Math.max(0, 1 + d / SHORE) * 0.3, shade = Math.min(1, Math.max(0, (deep - 0.35) / 0.35));
    COVER.forEach((line, n) => { const lies = (deep - line) / SOFT; if (lies > 0) put(layers[n]!.data, i, shade, 0.94 * Math.min(1, lies)); });
  }
  return layers;
}

// The solid pixel of a strip next to this empty one, if there is one. So the snow reaches a pixel past the strip's hard
// edges: where strips meet, both their pictures are half see-through, and the bare hill showed as a line through the snow.
function beside({ data, width }: ImageData, i: number): number {
  for (const by of [-4, 4, -4 * width, 4 * width]) if (data[i + by + 3] === 255) return i + by;
  return i;
}
// On the hills' own sheets, strip by strip, less where a slope is steep and dark.
export function paintHillSnow({ sheets, strips }: HillPictures, seed: number): ImageData[] {
  const out = sheets.map(s => new ImageData(s.width, s.height));
  for (const s of strips) {
    const from = sheets[s.sheet]!, to = out[s.sheet]!.data;
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      const i = ((s.sheetY + y) * from.width + s.sheetX + x) * 4, at = from.data[i + 3] ? i : beside(from, i), alpha = from.data[at + 3]!;
      if (!alpha) continue;
      const light = (from.data[at]! + from.data[at + 1]! + from.data[at + 2]!) / 765, wx = (s.left + x) / SHARP / 32, wy = (s.top + y) / SHARP / 16;
      const deep = deepAt(wx + wy, wy - wx, seed) + (light - 0.4) * 0.35, lies = (deep - HILL) / SOFT;
      if (lies > 0) put(to, i, Math.min(1, light * 1.5), 0.94 * Math.min(1, lies) * alpha / 255);
    }
  }
  return out;
}
