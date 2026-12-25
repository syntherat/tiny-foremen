// Snow on the roofs and along the streets (docs/weather.md): a few patches first, then they grow and more come. Each picture gets two
// layers of them, laid over it as its lit windows are; how much lies says how clearly each shows.
import { ART_AT } from '../artAt.ts';
import * as Phaser from 'phaser';
import { noise } from '../../shared/noise.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { HALF, unpackRoof } from '../../shared/city/roofs.ts';
import { drift, sidesOf } from '../../shared/city/verges.ts';
import { TILE_W } from '../iso.ts';
import { Sheets, type Piece } from './sheets.ts';

const SHEET = 2048, A_FRAME = 4;
const COVER = [0.6, 0.46] as const; // above this the patches of the first and the second layer lie; the lower, the more
const SOFT = 0.05; // how gently they end
const SNOW = [247, 250, 253] as const, RIM = [196, 211, 228] as const; // the rim: where a patch ends towards you

const BANKS = 0.07, WORN = 0.3; // along a street it gathers more readily than on a roof, and less where wheels pass
const LANES = 0.25; // so much lies before the lanes turn white
const VARIANTS = 3; // of each street picture, so a long street doesn't repeat

export type Patch = { key: string; frame: string; x: number }; // x: where it begins, in the picture's pixels
type Spot = { at: { key: string; x: number; y: number }[]; left: number; w: number; h: number }; // at: each layer's place in its sheet

// Smooth from one point to the next, so many pixels apart.
function soft(x: number, y: number, size: number, salt: number): number {
  const u = x / size, v = y / size * 2, i = Math.floor(u), j = Math.floor(v), s = (t: number) => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j);
  const top = noise(i, j, salt) * (1 - a) + noise(i + 1, j, salt) * a, low = noise(i, j + 1, salt) * (1 - a) + noise(i + 1, j + 1, salt) * a;
  return top * (1 - b) + low * b;
}

const WHOLE = '*', PARTS = '/'; // before a picture's name: both layers as one, or each by itself
export type StreetLayer = 'first' | 'second' | 'lanes' | 'both';

const put = (data: Uint8ClampedArray, i: number, [r, g, b]: readonly [number, number, number], a: number) => { data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a; };
// The second layer over the first, as they look on top of each other.
export function together(low: ImageData, high: ImageData): ImageData {
  const out = new ImageData(low.width, low.height), a = low.data, b = high.data;
  for (let i = 0; i < a.length; i += 4) {
    const over = b[i + 3]! / 255, under = a[i + 3]! / 255 * (1 - over), all = over + under;
    if (all) for (let k = 0; k < 3; k++) out.data[i + k] = (b[i + k]! * over + a[i + k]! * under) / all;
    out.data[i + 3] = all * 255;
  }
  return out;
}

export class Snow {
  amount = 0; //     how much lies, 0 to 1
  tint = 0xffffff; // the light it lies in
  onLanes: (cell: number) => number = () => this.amount; // how much lies on a street's lanes, by its cell (ploughs.ts)
  private readonly scene: Phaser.Scene;
  private readonly spots = new Map<string, Spot | undefined>();
  private readonly wanted: string[] = [];
  private readonly asked = new Set<string>();
  private roofs?: Record<string, string>;
  private fetching = false;
  private readonly sheets: Sheets; //  the roofs'
  private readonly streets: Sheets; // the streets', whose own pictures don't shrink smoothly either
  constructor(scene: Phaser.Scene) { this.scene = scene; this.sheets = new Sheets(scene, 'city-snow', SHEET, SHEET); this.streets = new Sheets(scene, 'street-snow', SHEET, SHEET - 8); }
  private readonly made = new Map<string, string>(); // the roofs of pictures made in the page (models.ts)
  roof(id: string, roof: string): void { this.made.set(id, roof); }

  get known(): boolean { return !!this.roofs; }
  roofOf(id: string): string | undefined { return this.made.get(id) ?? this.roofs?.[id]; }

  // How white the lanes are: a thin cover, once enough lies.
  lanes(cells: number[]): number { return Math.min(1, Math.max(0, (cells.reduce((n, c) => n + this.onLanes(c), 0) / cells.length - LANES) / (1 - LANES))); }
  // All of it lies, as it does for most of the winter: both layers are one picture then, half as many to draw and to keep.
  get whole(): boolean { return this.amount >= 1; }
  // How clearly each layer shows.
  get shows(): readonly [number, number] { return [Math.min(1, this.amount * 2), Math.max(0, this.amount * 2 - 1)]; }
  get busy(): boolean { return this.amount > 0 && (!this.roofs || this.wanted.length > 0 || this.late); }

  // Where the roofs are is only fetched once snow falls.
  tick(): void {
    this.late = false; this.painted = 0;
    if (this.amount > 0 && !this.roofs && !this.fetching) {
      this.fetching = true;
      fetch(ART_AT + 'city/roofs.json').then(r => r.json()).then((roofs: Record<string, string>) => { this.roofs = roofs; }).catch(() => { setTimeout(() => { this.fetching = false; }, 30e3); });
    }
    if (!this.roofs) return;
    for (const name of this.wanted.splice(0, A_FRAME)) { const id = name.slice(1); this.paint(name, id, this.made.get(id) ?? this.roofs[id]); }
    this.sheets.done();
  }

  private paint(name: string, id: string, text: string | undefined): void {
    if (!text) { this.spots.set(name, undefined); return; }
    const { x: left, y: top, w, h, on } = unpackRoof(text), layers = COVER.map(() => new ImageData(w, h));
    const salt = 640 + [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7), deep = new Float32Array(w * h);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) deep[i] = on[i] ? soft(x, y, 22, salt) * 0.62 + soft(x, y, 8, salt + 1) * 0.38 : -1;
    COVER.forEach((line, layer) => {
      const { data } = layers[layer]!;
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
        const lies = (deep[i]! - line) / SOFT;
        if (lies <= 0) continue;
        const under = y + 1 < h ? deep[i + w]! : -1, edge = under < line, colour = edge ? RIM : SNOW;
        const open = Number(x === 0 || !on[i - 1]) + Number(x === w - 1 || !on[i + 1]) + Number(y === 0 || !on[i - w]) + Number(y === h - 1 || !on[i + w]); // sides where the roof ends: softer, or it looks sawn
        put(data, i * 4, colour, 245 * Math.min(1, lies) * (1 - open * 0.3));
      }
    });
    this.spots.set(name, { at: (name[0] === WHOLE ? [together(layers[0]!, layers[1]!)] : layers).map(l => this.sheets.put(l)), left, w, h });
    this.tops.set(id, top);
  }
  // Along the sides of a street, whose picture this is: one of these layers, as big as the picture. Undefined: not painted yet.
  private readonly verges = new Map<string, Uint8Array>();
  private readonly beds = new Map<string, Piece>();
  private late = false; // some street still waits for its snow
  private painted = 0;
  beside(road: Phaser.GameObjects.Image, layer: StreetLayer): Piece | undefined {
    const from = road.texture.key, variant = Math.floor(noise(Math.round(road.x), Math.round(road.y), 655) * VARIANTS), name = `${from}:${variant}:`, bed = this.beds.get(name + layer);
    if (bed) return bed;
    if (this.painted >= A_FRAME) { this.late = true; return undefined; }
    this.painted++;
    const { width: w, height: h } = road, whole = this.solid(road.texture);
    let on = this.verges.get(from);
    if (!on) {
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true })!;
      c.drawImage(road.texture.getSourceImage() as HTMLImageElement, 0, 0);
      this.verges.set(from, on = sidesOf(c.getImageData(0, 0, w, h).data, w, h));
    }
    const ox = road.originX * w, oy = road.originY * h, layers = COVER.map(() => new ImageData(w, h)), lanes = new ImageData(w, h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!on[i] && !whole[i]) continue;
      const across = (x + 0.5 - ox) / TILE_W, down = (y + 0.5 - oy) / (TILE_W / 2), deep = drift((across + down) / 2 / CELL + 0.5, (down - across) / 2 / CELL + 0.5, variant) + BANKS - (1 - on[i]! / 255) * WORN;
      if (!on[i]) { put(lanes.data, i * 4, SNOW, 205 * Math.min(1, Math.max(0.25, (deep - 0.3) / 0.25))); continue; } // a lane: wheels have thinned it
      let round = 0;
      for (const d of [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1]) round += Number(on[i + d]! > 0);
      COVER.forEach((line, n) => { const lies = (deep - line) / SOFT; if (lies > 0) put(layers[n]!.data, i * 4, SNOW, 235 * Math.min(1, lies) * (0.3 + 0.7 * round / 8)); });
    }
    // Those that are seen at the same time; the others when their time comes.
    const now = this.whole ? { both: together(layers[0]!, layers[1]!), lanes } : { first: layers[0]!, second: layers[1]!, lanes };
    for (const [as, pixels] of Object.entries(now)) if (!this.beds.has(name + as)) this.beds.set(name + as, this.bed(name + as, pixels));
    this.streets.done();
    return this.beds.get(name + layer);
  }
  // Only the part of it where something lies is kept, in its place.
  private bed(name: string, pixels: ImageData): Piece {
    const { width: w, height: h, data } = pixels;
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (data[i]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 < x0) { x0 = x1 = 1; y0 = y1 = 1; }
    x0--; y0--; // with the empty rim round it, so its edge stays as soft
    const cw = Math.min(w, x1 + 2) - x0, ch = Math.min(h, y1 + 2) - y0, part = new ImageData(cw, ch);
    for (let y = 0; y < ch; y++) part.data.set(data.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x0 + cw) * 4), y * cw * 4);
    const at = this.streets.put(part);
    this.scene.textures.get(at.key).add(name, 0, at.x, at.y, cw, ch)!.setTrim(w, h, x0, y0, cw, ch);
    return { key: at.key, frame: name };
  }

  // The snow on a picture that isn't a building's: a fountain, a garden, a shed. Undefined: not painted yet. none: nothing can lie there.
  onto(image: Phaser.GameObjects.Image): Phaser.GameObjects.Image[] | undefined {
    const id = image.texture.key.split('/').at(-1)!, parts = this.on(id, 0, image.width);
    return parts?.map(({ key, frame, x }, n) => this.scene.add.image(image.x + (x - image.displayOriginX) * image.scaleX, image.y + (this.top(id) - image.displayOriginY) * image.scaleY, key, frame).setOrigin(0).setScale(image.scaleX * HALF, image.scaleY * HALF).setDepth(image.depth + 0.0005 * (n + 1)).setData('light', 1));
  }
  // Is it known to have places for snow?
  holds(image: Phaser.GameObjects.Image): boolean | undefined { return this.roofs && image.texture.key.split('/').at(-1)! in this.roofs; }

  private readonly solids = new Map<string, Uint8Array>();
  private solid(t: Phaser.Textures.Texture): Uint8Array {
    let s = this.solids.get(t.key);
    if (!s) {
      const image = t.getSourceImage() as HTMLImageElement, c = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!;
      c.drawImage(image, 0, 0);
      const { data } = c.getImageData(0, 0, image.width, image.height);
      this.solids.set(t.key, s = Uint8Array.from({ length: image.width * image.height }, (_, i) => Number(data[i * 4 + 3]! > 200)));
    }
    return s;
  }

  private readonly tops = new Map<string, number>();
  top(id: string): number { return (this.tops.get(id) ?? 0) * HALF; }

  // The snow on one upright slice of a picture (structures.ts), both layers, or the one that both are when all of it lies. Undefined: not painted yet; none: no roof there.
  on(id: string, from: number, to: number): Patch[] | undefined {
    const name = (this.whole ? WHOLE : PARTS) + id;
    if (!this.spots.has(name)) { if (!this.asked.has(name)) { this.asked.add(name); this.wanted.push(name); } return undefined; }
    const s = this.spots.get(name);
    if (!s) return [];
    const a = Math.max(s.left, Math.floor(from / HALF)), b = Math.min(s.left + s.w, Math.ceil(to / HALF));
    if (a >= b) return [];
    return s.at.map(({ key, x, y }, layer) => {
      const frame = `${name}:${a}-${b}:${layer}`, texture = this.scene.textures.get(key);
      if (!texture.has(frame)) texture.add(frame, 0, x + a - s.left, y, b - a, s.h);
      return { key, frame, x: a * HALF };
    });
  }
}

// There, this strong, in this colour: told only what is new, as there are thousands of them and nearly nothing changes from one picture to the next.
export function showing(i: Phaser.GameObjects.Image | Phaser.GameObjects.Blitter, on: boolean, alpha: number, tint?: number): void {
  if (i.visible !== on) i.setVisible(on);
  if (!on) return;
  if (i.alpha !== alpha) i.setAlpha(alpha);
  if (tint !== undefined && 'setTint' in i && i.tintTopLeft !== tint) i.setTint(tint);
}

// New pictures of snow and lights are made a few milliseconds' worth at a time: a side seen for the first time has hundreds.
export class Allowance {
  private till = Infinity;
  private used = false;
  owing = false; // some had to wait
  start(ms: number): void { this.till = performance.now() + ms; this.used = this.owing = false; }
  // One more now? The first of each picture always.
  may(): boolean {
    if (this.used && performance.now() > this.till) { this.owing = true; return false; }
    return this.used = true;
  }
}
