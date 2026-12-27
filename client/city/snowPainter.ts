// Snow on the ground and the hills (docs/weather.md), painted by the worker (client/three/groundWorker.ts):
// how deep it gets, in drifts of three sizes. The shores get less; the water and the tracks stay as they are.
import { noise } from '../../shared/noise.ts';

const SHORE = 1.3; // tiles from the water where it gets less

function soft(x: number, y: number, size: number, salt: number): number {
  const u = x / size, v = y / size, i = Math.floor(u), j = Math.floor(v), s = (t: number) => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j);
  const top = noise(i, j, salt) * (1 - a) + noise(i + 1, j, salt) * a, low = noise(i, j + 1, salt) * (1 - a) + noise(i + 1, j + 1, salt) * a;
  return top * (1 - b) + low * b;
}
export const deepAt = (x: number, y: number, seed: number) => soft(x, y, 5.5, seed + 701) * 0.5 + soft(x, y, 1.6, seed + 702) * 0.35 + soft(x, y, 0.5, seed + 703) * 0.15;
// How deep it gets at each point, 0 to 255, as the picture's alpha; client/three/grain.ts draws it from there as it falls.
// `land`: which tile a pixel shows; `shore`: how far a tile is from the water (positive in it).
export function paintSnow(size: number, seed: number, land: (px: number, py: number) => { x: number; y: number }, shore: (x: number, y: number) => number): ImageData {
  const out = new ImageData(size, size), { data } = out;
  for (let y = 0, i = 3; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    const p = land(x + 0.5, y + 0.5), d = shore(p.x, p.y);
    if (d <= -0.1) data[i] = 255 * Math.min(1, Math.max(0.1, 0.12 + deepAt(p.x, p.y, seed) * 0.88 - Math.max(0, 1 + d / SHORE) * 0.3));
  }
  return out;
}
