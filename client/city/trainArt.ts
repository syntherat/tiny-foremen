// The trains' pictures (shared/trains.ts): a sheet is fetched when its train first runs, and coloured once for
// each line. scripts/render/trainSheet.ts says what the two pictures of a sheet hold.
import type * as Phaser from 'phaser';
import type { TrainSheet } from '../../shared/trains.ts';
import { ART } from './foreman.ts';

const LIT = [255, 214, 138] as const; // its windows at night
type Raw = { base: ImageData; light: ImageData };
const pixels = async (id: string): Promise<ImageData> => {
  const image = new Image();
  image.src = `${ART.from}trains/${id}.png`;
  await image.decode();
  const c = document.createElement('canvas'), pen = c.getContext('2d', { willReadFrequently: true })!;
  c.width = image.width; c.height = image.height; pen.drawImage(image, 0, 0);
  return pen.getImageData(0, 0, c.width, c.height);
};

export class TrainArt {
  private readonly raw = new Map<string, Promise<Raw>>();
  private readonly made = new Map<string, 'coming' | 'there'>();
  private readonly scene: Phaser.Scene;
  constructor(scene: Phaser.Scene) { this.scene = scene; }

  // The texture of this train in this colour, or with `lit` its lit windows alone. Undefined: not there yet.
  texture(id: string, sheet: TrainSheet, colour: string): string | undefined { return this.get(`train-${id}-${colour}`, id, sheet, colour); }
  lit(id: string, sheet: TrainSheet): string | undefined { return this.get(`train-${id}-lit`, id, sheet); }

  private get(key: string, id: string, sheet: TrainSheet, colour?: string): string | undefined {
    const now = this.made.get(key);
    if (!now) {
      this.made.set(key, 'coming');
      this.make(key, id, sheet, colour).catch((e: Error) => console.warn(`${id} trains can't be shown:`, e.message));
    }
    return now === 'there' ? key : undefined;
  }

  private async make(key: string, id: string, sheet: TrainSheet, colour?: string): Promise<void> {
    let raw = this.raw.get(id);
    if (!raw) this.raw.set(id, raw = Promise.all([pixels(id), pixels(id + '-light')]).then(([base, light]) => ({ base, light })));
    const { base, light } = await raw, out = new ImageData(base.width, base.height), to = out.data, from = base.data, on = light.data;
    const hue = colour ? [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16) / 255) : [];
    for (let i = 0; i < to.length; i += 4) {
      if (colour) { for (let c = 0; c < 3; c++) to[i + c] = from[i + c]! + on[i]! * hue[c]!; to[i + 3] = from[i + 3]!; }
      else { to[i] = LIT[0]; to[i + 1] = LIT[1]; to[i + 2] = LIT[2]; to[i + 3] = Math.min(255, on[i + 1]! * 1.15) * from[i + 3]! / 255; }
    }
    // As an image, not a canvas: a canvas gets no smaller copies for far away.
    const page = document.createElement('canvas'), picture = new Image();
    page.width = out.width; page.height = out.height; page.getContext('2d')!.putImageData(out, 0, 0);
    const url = URL.createObjectURL(await new Promise<Blob>((done, no) => page.toBlob(b => b ? done(b) : no(new Error('no picture')))));
    picture.src = url;
    await picture.decode();
    URL.revokeObjectURL(url);
    const texture = this.scene.textures.addImage(key, picture)!;
    sheet.rows.forEach((row, r) => row.at.forEach(([x, y, w, h], k) => texture.add(`${r}:${k}`, 0, x, y, w, h)));
    this.made.set(key, 'there');
  }
}
