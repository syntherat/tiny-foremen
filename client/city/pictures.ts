// The new cities' building pictures (scripts/render-city-art.ts): a picture for each design and
// side. Only the designs a city uses are fetched, and only what's on screen goes to the graphics
// card at full size; the rest shows a quarter-size copy, which is also what's drawn from far away.
import * as Phaser from 'phaser';
import { isAirPicture } from '../../shared/city/airportWorks.ts';
import { buildingOf } from './models.ts';

export type Picture = { width: number; height: number; originX: number; originY: number; windows: number[][]; seen?: string }; // seen: of a stadium, which seats and spots of its pitch can be seen (shared/city/stands.ts)
export type Art = { manifest: Record<string, Picture>; url: (id: string) => string };

const FAR = 4; //        the small copy is this many times smaller
const SHEET = 2048; //   its sheet's sides: powers of two, so it shrinks smoothly
const KEEP = 60; //      full pictures kept on the graphics card
const A_FRAME = 2; //    full pictures sent to it in one frame

export class Pictures {
  readonly art: Art;
  private readonly scene: Phaser.Scene;
  private readonly images = new Map<string, HTMLImageElement | HTMLCanvasElement>();
  private readonly unmade = new Set<string>(); // of the airport, that could not be made here
  onRoof?: (id: string, roof: string) => void; //   where snow lies on one made here
  private readonly near = new Map<string, number>(); // full pictures on the card -> last used
  private readonly spots = new Map<string, string>(); // id -> its far sheet
  private sheets = 0;
  private pack?: { sheet: Phaser.Textures.CanvasTexture; x: number; y: number; row: number };
  private readonly dirty = new Set<Phaser.Textures.CanvasTexture>();
  private sent = 0;

  constructor(scene: Phaser.Scene, art: Art) { this.scene = scene; this.art = art; }

  // The airport's own are made here when they are needed (models.ts).
  has(id: string): boolean { return id in this.art.manifest || (isAirPicture(id) && !this.unmade.has(id)); }

  // Fetch these and make their small copies.
  async load(ids: string[]): Promise<void> {
    await Promise.all(ids.filter(id => !this.images.has(id)).map(async id => {
      if (!(id in this.art.manifest)) return this.make(id);
      const image = new Image();
      image.src = this.art.url(id);
      this.images.set(id, image);
      await image.decode();
    }));
    const height = (id: string) => this.art.manifest[id]!.height;
    for (const id of ids.filter(id => !this.spots.has(id) && this.has(id)).sort((a, b) => height(b) - height(a))) this.shrink(id);
    for (const sheet of this.dirty) sheet.refresh();
    this.dirty.clear();
  }

  private readonly making = new Map<string, Promise<void>>();
  private make(id: string): Promise<void> {
    let going = this.making.get(id);
    if (!going) this.making.set(id, going = buildingOf(id).then(({ canvas, roof, ...info }) => {
      this.images.set(id, canvas); this.art.manifest[id] = info; if (roof) this.onRoof?.(id, roof);
    }, (err: unknown) => { console.warn('could not draw', id, err); this.unmade.add(id); }));
    return going;
  }

  private shrink(id: string): void {
    const { width, height } = this.art.manifest[id]!, w = Math.ceil(width / FAR), h = Math.ceil(height / FAR), gap = 4;
    let p = this.pack;
    if (p && p.x + w + gap > SHEET) { p.x = gap; p.y += p.row + gap; p.row = 0; }
    if (!p || p.y + h + gap > SHEET) p = this.pack = { sheet: this.scene.textures.createCanvas('city-far-' + this.sheets++, SHEET, SHEET)!, x: gap, y: gap, row: 0 };
    p.sheet.context.imageSmoothingQuality = 'high';
    p.sheet.context.drawImage(this.images.get(id)!, p.x, p.y, width / FAR, height / FAR);
    p.sheet.add(id, 0, p.x, p.y, w, h);
    this.dirty.add(p.sheet);
    this.spots.set(id, p.sheet.key);
    p.x += w + gap;
    p.row = Math.max(p.row, h);
  }

  far(id: string): { key: string; frame: string; scale: number } { return { key: this.spots.get(id)!, frame: id, scale: FAR }; }

  tick(): void { this.sent = 0; }

  // The full picture's texture, or undefined until it's on the card.
  full(id: string, now: number): string | undefined {
    const key = 'city-' + id;
    if (!this.near.has(id)) {
      if (this.sent >= A_FRAME) return undefined;
      this.sent++;
      const image = this.images.get(id)!;
      if (image instanceof HTMLCanvasElement) this.scene.textures.addCanvas(key, image); else this.scene.textures.addImage(key, image);
    }
    this.near.set(id, now);
    return key;
  }

  // Take the least used off the card. `using`: still on screen; one last used at
  // Infinity (the lamps) is always in use. `forget`: told first, to let go of them.
  tidy(using: Set<string>, forget: (gone: Set<string>) => void): void {
    if (this.near.size <= KEEP) return;
    const old = [...this.near].filter(([id, used]) => used < Infinity && !using.has(id)).sort((a, b) => a[1] - b[1]).slice(0, this.near.size - KEEP).map(([id]) => id);
    forget(new Set(old));
    for (const id of old) { this.near.delete(id); this.scene.textures.remove('city-' + id); }
  }

  // Is this pixel of the picture part of the building?
  private readonly probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  solid(id: string, x: number, y: number): boolean {
    this.probe.clearRect(0, 0, 1, 1);
    this.probe.drawImage(this.images.get(id)!, -Math.floor(x), -Math.floor(y));
    return this.probe.getImageData(0, 0, 1, 1).data[3]! > 60;
  }

  image(id: string): HTMLImageElement | HTMLCanvasElement { return this.images.get(id)!; }
}
