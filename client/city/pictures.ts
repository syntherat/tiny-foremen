// The new cities' building pictures (scripts/render-city-art.ts): a picture for each design and
// side. Only the designs a city uses are fetched, and only what's on screen goes to the graphics
// card at full size; the rest shows a quarter-size copy, which is also what's drawn from far away.
import * as Phaser from 'phaser';
import { isAirPicture } from '../../shared/city/airportWorks.ts';
import { artAt, bring } from '../artBundles.ts';
import { PHONE } from '../device.ts';
import { buildingOf } from './models.ts';
import { RoadSpans } from './roadSpans.ts';
import { addPixels, readied } from './sheets.ts';

export type Picture = { width: number; height: number; originX: number; originY: number; windows: number[][]; seen?: string }; // seen: of a stadium, which seats and spots of its pitch can be seen (shared/city/stands.ts)
export type Art = { manifest: Record<string, Picture>; url: (id: string) => string };

const FAR = 4; //        the small copy is this many times smaller
const SHEET = 2048; //   its sheet's sides: powers of two, so it shrinks smoothly
const KEEP = PHONE ? 16 : 60; // full pictures kept on the graphics card
const AT_ONCE = 8; //    a phone fetches this many together, makes their small copies and lets go of them
const A_FRAME = 2; //    full pictures sent to it in one frame
const AHEAD = 8; //      being made ready for it at once
const WAITS = 3000; //   ms: one made ready that nobody asked for this long is thrown away

export class Pictures {
  readonly art: Art;
  readonly spans: RoadSpans; // the road bridges'
  private readonly scene: Phaser.Scene;
  private readonly images = new Map<string, HTMLImageElement | HTMLCanvasElement | ImageBitmap>();
  private readonly unmade = new Set<string>(); // of the airport, that could not be made here
  onRoof?: (id: string, roof: string) => void; //   where snow lies on one made here
  private readonly near = new Map<string, number>(); // full pictures on the card -> last used
  private readonly spots = new Map<string, { key: string; x: number; y: number }>(); // id -> its far sheet, and where on it
  private sheets = 0;
  private pack?: { sheet: Phaser.Textures.CanvasTexture; x: number; y: number; row: number };
  private readonly dirty = new Set<Phaser.Textures.CanvasTexture>();
  private sent = 0;

  constructor(scene: Phaser.Scene, art: Art) { this.scene = scene; this.art = art; this.spans = new RoadSpans(scene); }

  // The airport's own are made here when they are needed (models.ts).
  has(id: string): boolean { return id in this.art.manifest || (isAirPicture(id) && !this.unmade.has(id)); }

  // These will be needed: a phone fetches them meanwhile.
  soon(ids: string[]): void { bring(ids.filter(id => id in this.art.manifest).map(id => this.art.url(id))); }

  hurry = false; // somebody waits for them: more of it each frame
  // Fetch these and make their small copies. calm: a little of it each frame, so nothing stutters.
  async load(ids: string[], calm = false): Promise<void> {
    if (!PHONE) return this.get(ids, calm);
    const missing = ids.filter(id => !this.spots.has(id)), tall = (id: string) => this.art.manifest[id]?.height ?? Infinity;
    missing.sort((a, b) => tall(b) - tall(a));
    this.soon(missing);
    for (let i = 0; i < missing.length; i += AT_ONCE) {
      const some = missing.slice(i, i + AT_ONCE);
      await this.get(some, calm);
      for (const id of some) { const image = this.images.get(id); if (image instanceof ImageBitmap) { image.close(); this.images.delete(id); } } // those made here can't be fetched again
    }
  }

  private async get(ids: string[], calm: boolean): Promise<void> {
    await Promise.all(ids.filter(id => !this.images.has(id)).map(async id => {
      if (!(id in this.art.manifest)) return this.make(id);
      if (PHONE) { this.images.set(id, await createImageBitmap(await artAt(this.art.url(id)))); return; }
      const image = new Image();
      image.src = this.art.url(id);
      this.images.set(id, image);
      await image.decode();
    }));
    const height = (id: string) => this.art.manifest[id]!.height;
    let start = performance.now();
    const rest = async () => { if (calm && performance.now() - start > (this.hurry ? 40 : 5)) { await new Promise(done => requestAnimationFrame(done)); start = performance.now(); } };
    for (const id of ids.filter(id => !this.spots.has(id) && this.has(id)).sort((a, b) => height(b) - height(a))) {
      if (!this.spots.has(id)) this.shrink(id); // another load may have made it meanwhile
      await rest();
    }
    for (const sheet of this.dirty) { this.dirty.delete(sheet); sheet.refresh(); await rest(); }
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
    this.spots.set(id, { key: p.sheet.key, x: p.x, y: p.y });
    p.x += w + gap;
    p.row = Math.max(p.row, h);
  }

  far(id: string): { key: string; frame: string; scale: number } { return { key: this.spots.get(id)!.key, frame: id, scale: FAR }; }

  tick(): void {
    this.sent = 0;
    if (this.ready.size) for (const [id, r] of this.ready) if (r.image !== undefined && performance.now() - r.asked > WAITS) { r.image?.close(); this.ready.delete(id); }
  }

  // Full pictures on their way to the card: made ready beside the page's own work, or sending one would hold up a frame.
  // image: undefined until it is; null: this browser can't, so it goes as it is.
  private readonly ready = new Map<string, { image?: ImageBitmap | null; asked: number }>();
  private send(id: string, key: string, wait: boolean): boolean {
    const { textures } = this.scene, image = this.images.get(id);
    if ((wait || !image) && !(image instanceof HTMLCanvasElement)) {
      const r = this.ready.get(id), asked = performance.now();
      if (!r) {
        if (this.ready.size >= AHEAD) return false;
        const made: { image?: ImageBitmap | null; asked: number } = { asked };
        this.ready.set(id, made);
        readied(this.art.url(id)).then(b => { made.image = b ?? null; }, () => { made.image = null; });
        return false;
      }
      r.asked = asked;
      if (r.image === undefined) return false;
      this.ready.delete(id);
      if (r.image) { addPixels(this.scene, key, r.image, true); r.image.close(); return true; }
    }
    if (!image) return false;
    if (image instanceof HTMLCanvasElement) textures.addCanvas(key, image); else textures.addImage(key, image as HTMLImageElement);
    return true;
  }

  // The full picture's texture, or undefined until it's on the card.
  // now: Infinity for one that must be there at once, and stays.
  full(id: string, now: number): string | undefined {
    const key = 'city-' + id;
    if (!this.near.has(id)) {
      if (this.sent >= A_FRAME) return undefined;
      if (!this.send(id, key, now < Infinity)) return undefined;
      this.sent++;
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
    this.stamp(this.probe, id, -Math.floor(x), -Math.floor(y));
    return this.probe.getImageData(0, 0, 1, 1).data[3]! > 60;
  }

  // Draws it at its full size: from its small copy, if the full one is not kept.
  stamp(pen: CanvasRenderingContext2D, id: string, x = 0, y = 0): void {
    const image = this.images.get(id), at = this.spots.get(id), { width, height } = this.art.manifest[id]!;
    if (image) pen.drawImage(image, x, y);
    else if (at) pen.drawImage(this.scene.textures.get(at.key).getSourceImage() as HTMLCanvasElement, at.x, at.y, width / FAR, height / FAR, x, y, width, height);
  }
}
