// Snow on the trees (docs/weather.md): it lies on top of the crown and on the lower branches that stick out. Worked out
// from the trees' own pictures, for the page, the worker and the live turn alike: a little of it, then a lot.
import type * as Phaser from 'phaser';
import { noise } from '../../shared/noise.ts';
import type { Plants } from './worker.ts';

const DEEP = [8, 21] as const; //  how far down it reaches from an edge, in the pictures' pixels (four to one on the map)
const EDGE = 26, LOOK = 4; //      so much brighter than so many pixels above it: a branch begins there
export const WHITE = ['nature-white-1', 'nature-white-2'] as const; // the trees' sheet again, with snow on them

// Only the snow, on two sheets just like the trees' own.
export function snowOfPlants(atlas: ImageData, { frames, small }: Pick<Plants, 'frames' | 'small'>): ImageData[] {
  const { data, width } = atlas, out = DEEP.map(() => new ImageData(width, atlas.height));
  for (let f = 0; f < small.length; f++) {
    if (small[f]) continue;
    const [x0, y0, w, h] = [0, 1, 2, 3].map(k => Math.round(frames[f * 6 + k]!)) as [number, number, number, number], bright = (i: number) => (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
    for (let x = 0; x < w; x++) {
      let from = -99, reach = 1;
      for (let y = 0; y < h; y++) {
        const i = ((y0 + y) * width + x0 + x) * 4;
        if (data[i + 3]! < 128) { from = -99; continue; }
        const over = i - LOOK * width * 4, bare = y < LOOK || data[over + 3]! < 128;
        if (from < 0 && bare) { from = y; reach = 1; } else if (!bare && y - from > LOOK * 2 && y < h * 0.8 && bright(i) - bright(over) > EDGE) { from = y; reach = 0.6; }
        const down = y - from, wave = 0.75 + 0.5 * noise(x >> 2, f, 731);
        DEEP.forEach((deep, n) => { const left = deep * reach * wave * Math.min(1, w / 60) - down; if (from >= 0 && left > 0) out[n]!.data.set([238, 244, 249, data[i + 3]! * Math.min(1, left / 2.5) * 0.95], i); });
      }
    }
  }
  return out;
}

const canvasOf = (pixels: ImageData) => { const c = Object.assign(document.createElement('canvas'), { width: pixels.width, height: pixels.height }); c.getContext('2d')!.putImageData(pixels, 0, 0); return c; };
// Both sheets for the page. Back come the ones with only the snow.
export function whiteTrees(textures: Phaser.Textures.TextureManager, from: string, plants: Plants, names: string[]): HTMLCanvasElement[] {
  const image = textures.get(from).getSourceImage() as HTMLCanvasElement, atlas = image.getContext('2d')!.getImageData(0, 0, image.width, image.height), { frames } = plants;
  const snow = snowOfPlants(atlas, plants).map(canvasOf);
  WHITE.forEach((key, n) => {
    if (textures.exists(key)) textures.remove(key);
    const t = textures.createCanvas(key, image.width, image.height)!;
    t.context.drawImage(image, 0, 0); t.context.drawImage(snow[n]!, 0, 0);
    names.forEach((name, f) => { const [x, y, w, h] = [0, 1, 2, 3].map(k => frames[f * 6 + k]!) as [number, number, number, number], frame = t.add(name, 0, x, y, w, h)!; frame.customPivot = true; frame.pivotX = frames[f * 6 + 4]! / w; frame.pivotY = frames[f * 6 + 5]! / h; });
    t.refresh();
  });
  return snow;
}
