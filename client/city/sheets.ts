// Big sheets on the graphics card, filled piece by piece while the city runs: only the new piece is sent, and the page keeps
// no copy. (A canvas is sent whole each time something is drawn on it, 16 MB a sheet, and stays in memory a second time.)
// Should the card ever lose them, the page loads again (client/city/app.ts).
import { artAt } from '../artBundles.ts';
import * as Phaser from 'phaser';

type Wrapper = Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper & { flipY: boolean; generateMipmap(): void };
type Units = { glTextureUnits: { bind(t: Wrapper, unit: number): void }; glWrapper: { updateTexturing(s: object): void } };
export type Piece = { key: string; frame: string };
const GAP = 2;

// For a canvas that is only drawn to be sent to the graphics card: kept in the page's memory, or the browser has to fetch it back from the card first.
export const PLAIN: CanvasRenderingContext2DSettings = { willReadFrequently: true };

type Renderer = Phaser.Renderer.WebGL.WebGLRenderer;
type Source = ImageData | ImageBitmap;

// A picture of its own, straight to the graphics card, with no canvas in between and no copy left in the page. Nobody can draw on it or read it.
export function addPixels(scene: Phaser.Scene, key: string, pixels: Source, ready = false): string {
  const renderer = scene.game.renderer as Renderer, { gl } = renderer, { width, height } = pixels, pow = (n: number) => (n & (n - 1)) === 0, smooth = pow(width) && pow(height);
  // ready: it is upside down already, and its colours hold their opacity, as the card wants them.
  const card = renderer.createTexture2D(0, smooth ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.RGBA, pixels, width, height, !ready, false, !ready) as unknown as Wrapper & { pixels: unknown };
  card.pixels = null;
  scene.textures.addGLTexture(key, card);
  return key;
}

// Can this browser make a picture ready for the card on the side? Asked once: an old one says yes and leaves it the right way up.
let able: Promise<boolean> | undefined;
const turned = { imageOrientation: 'flipY', premultiplyAlpha: 'premultiply' } as const;
const canTurn = (): Promise<boolean> => able ??= (async () => {
  try {
    const c = Object.assign(document.createElement('canvas'), { width: 1, height: 2 }).getContext('2d', { willReadFrequently: true })!;
    c.fillStyle = '#f00'; c.fillRect(0, 0, 1, 1);
    const b = await createImageBitmap(c.canvas, turned);
    c.clearRect(0, 0, 1, 2); c.drawImage(b, 0, 0); b.close();
    return c.getImageData(0, 1, 1, 1).data[0] === 255 && c.getImageData(0, 0, 1, 1).data[3] === 0;
  } catch { return false; }
})();
// From its file: made from an image on the page, it would be decoded while the page waits.
export async function readied(url: string): Promise<ImageBitmap | undefined> { return await canTurn() ? createImageBitmap(await artAt(url), turned) : undefined; }

export class Sheets {
  private readonly scene: Phaser.Scene;
  private readonly name: string;
  private readonly width: number;
  private readonly height: number;
  private count = 0;
  private pack?: { key: string; card: Wrapper; x: number; y: number; row: number };
  private readonly changed = new Set<Wrapper>();

  // Sides that are both powers of two make its pictures shrink more smoothly from afar; any other size, as a picture of its own would.
  constructor(scene: Phaser.Scene, name: string, width: number, height: number) { this.scene = scene; this.name = name; this.width = width; this.height = height; }

  // Where a new piece of this size lies from now on: its sheet, and its corner there.
  put(pixels: ImageData): { key: string; x: number; y: number } {
    const { width: w, height: h } = pixels, renderer = this.scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer, { gl } = renderer, units = renderer as unknown as Units;
    let p = this.pack;
    if (p && p.x + w + GAP > this.width) { p.x = GAP; p.y += p.row + GAP; p.row = 0; }
    if (!p || p.y + h + GAP > this.height) {
      const key = `${this.name}-${this.count++}`, card = renderer.createTextureFromSource(null as unknown as object, this.width, this.height, Phaser.ScaleModes.LINEAR) as Wrapper;
      this.scene.textures.addGLTexture(key, card);
      p = this.pack = { key, card, x: GAP, y: GAP, row: 0 };
    }
    const at = { key: p.key, x: p.x, y: p.y };
    units.glTextureUnits.bind(p.card, 0);
    units.glWrapper.updateTexturing({ texturing: { flipY: p.card.flipY, premultiplyAlpha: true } });
    gl.texSubImage2D(gl.TEXTURE_2D, 0, p.x, p.card.flipY ? this.height - p.y - h : p.y, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    this.changed.add(p.card);
    p.x += w + GAP; p.row = Math.max(p.row, h);
    return at;
  }

  // Once all of a frame's pieces are in: their smaller copies, for from afar.
  done(): void {
    const units = this.scene.game.renderer as unknown as Units;
    for (const card of this.changed) { units.glTextureUnits.bind(card, 0); card.generateMipmap(); }
    this.changed.clear();
  }
}
