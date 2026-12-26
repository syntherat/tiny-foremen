// The road bridges over the sea on the page (shared/city/roadBridges.ts, docs/sea.md). Their pictures are made from the
// 3D models in the picture worker (modelShot.ts), a few tiles of bridge each, and go straight to the graphics card. They
// stay there as long as the bridge does, for every picture of the city that shows this side.
import * as Phaser from 'phaser';
import { deckAt, roadBridgeLamps, roadBridgeTowers, TOWER, WIDE, type RoadBridge } from '../../shared/city/roadBridges.ts';
import type { Turn } from '../../shared/city/turned.ts';
import { iso } from '../iso.ts';
import { PHONE } from '../device.ts';
import { spanOf } from './models.ts';
import { bridgeLamp } from './night.ts';
import { addPixels } from './sheets.ts';

const EACH = 6; //  tiles of bridge in a picture
const SHADE = 0.5; // a shadow's pixels to the page's
type Pic = { piece: number; front: boolean; left: number; top: number; key: string };
export type Piece = { images: Phaser.GameObjects.Image[]; lamps: Phaser.GameObjects.Image[]; deck: number; front: number; from: number; to: number; models: number; middle?: number }; // models: how many of its images are of the bridge itself, the first ones; middle: the bridge is open, and a ship between its halves is this deep in the picture; deck: the depth of what cars drive on; front: of its near side; from, to: points of its line

export const roadBridgeId = (b: RoadBridge) => 'span:' + b.key; // its work's (growth.ts)
export const piecesOf = (b: RoadBridge) => Math.max(4, Math.round(b.long / EACH));
const lookOf = (b: RoadBridge) => [b.key, b.kind, b.paint, b.body.join(), b.rise].join('|');

export class RoadSpans {
  private readonly scene: Phaser.Scene;
  private readonly made = new Map<string, { pics: Pic[]; done: Promise<void> }>();
  constructor(scene: Phaser.Scene) { this.scene = scene; }

  // Every bridge's pictures from this side, before it is shown.
  async load(bridges: readonly RoadBridge[], by: Turn): Promise<void> {
    await Promise.all(bridges.map(b => {
      const id = by.turn + '|' + lookOf(b), had = this.made.get(id);
      if (had) return had.done;
      const line = b.line.map(p => by.point(p)), mid = line.length >> 1, dx = line[mid + 1]!.x - line[mid]!.x, dy = line[mid + 1]!.y - line[mid]!.y;
      const made = { pics: [] as Pic[], done: Promise.resolve() };
      this.made.set(id, made);
      return made.done = spanOf({ of: { kind: b.kind, long: b.long, wet: b.wet, body: b.body, rise: b.rise, climb: b.climb, paint: b.paint }, line, near: dx - dy >= 0 ? 1 : -1, pieces: piecesOf(b) }).then(async pics => {
        made.pics = await Promise.all(pics.map(async ({ picture, ...p }) => {
          const key = `road-bridge ${id} ${p.piece}${p.front ? ' front' : ''}`, ready = await createImageBitmap(picture, { imageOrientation: 'flipY', premultiplyAlpha: 'premultiply' }); // as the card wants it
          picture.close(); addPixels(this.scene, key, ready, true); ready.close();
          return { ...p, key };
        }));
      }, (err: unknown) => { console.warn('could not draw', id, err); this.made.delete(id); });
    }));
  }

  // The bridges there are now: the others' pictures go. A phone keeps those of the side it shows.
  keep(bridges: readonly RoadBridge[], turn: number): void {
    const now = new Set(bridges.map(lookOf));
    for (const [id, { pics }] of this.made) {
      const at = id.indexOf('|');
      if (now.has(id.slice(at + 1)) && (!PHONE || Number(id.slice(0, at)) === turn)) continue;
      this.made.delete(id);
      for (const p of pics) this.scene.textures.remove(p.key);
    }
  }

  // One bridge from this side, in its pieces from end to end. up: pixels a tile's height comes to.
  draw(b: RoadBridge, by: Turn, up: number, flat: number, textures: string[]): Piece[] {
    const { scene } = this, n = piecesOf(b), last = b.line.length - 1, line = b.line.map(p => by.point(p)), pitch = b.long / last;
    const beside = (i: number) => { const a = line[Math.max(0, i - 1)]!, z = line[Math.min(last, i + 1)]!, d = Math.hypot(z.x - a.x, z.y - a.y) || 1; return { x: -(z.y - a.y) / d, y: (z.x - a.x) / d }; };
    const pieces: Piece[] = Array.from({ length: n }, (_, k) => {
      const from = Math.round(last * k / n), to = Math.round(last * (k + 1) / n), depths = line.slice(from, to + 1).map(p => p.x + p.y), deck = Math.min(...depths) - 1.5, front = Math.max(...depths) + 1.5;
      const images = (this.made.get(by.turn + '|' + lookOf(b))?.pics ?? []).filter(p => p.piece === k).map(p => scene.add.image(p.left, p.top, p.key).setOrigin(0).setScale(0.5).setDepth(p.front ? front : deck + (line[from]!.x + line[to]!.x) * 1e-6));
      return { images, lamps: [], deck, front, from, to, models: images.length };
    });
    // Its shadow, flat on the ground and the sea: further off the higher the road is.
    pieces.forEach((p, k) => {
      const cast = (i: number, off: number) => { const h = deckAt(b, i * pitch), s = beside(i), q = line[i]!, w = off * Math.min(1, h * 4); const at = iso(q.x + s.x * w, q.y + s.y * w); return { x: at.x + h * 11, y: at.y + h * 3 }; };
      const run = Array.from({ length: p.to - p.from + 1 }, (_, i) => p.from + i), dots = [...run.map(i => cast(i, -WIDE)), ...run.reverse().map(i => cast(i, WIDE))];
      const left = Math.floor(Math.min(...dots.map(d => d.x))) - 2, top = Math.floor(Math.min(...dots.map(d => d.y))) - 2, w = Math.ceil(Math.max(...dots.map(d => d.x))) + 2 - left, h = Math.ceil(Math.max(...dots.map(d => d.y))) + 2 - top;
      const key = 'road-bridge-shadow-' + Phaser.Utils.String.UUID(); // its own: the picture of this side from before the city grew may still be shown
      const t = scene.textures.createCanvas(key, Math.ceil(w * SHADE), Math.ceil(h * SHADE))!, c = t.context;
      c.scale(SHADE, SHADE); c.translate(-left, -top); c.fillStyle = 'rgba(15,45,65,0.28)'; c.beginPath(); dots.forEach((d, i) => i ? c.lineTo(d.x, d.y) : c.moveTo(d.x, d.y)); c.fill(); t.refresh();
      textures.push(key);
      p.images.push(scene.add.image(left, top, key).setOrigin(0).setScale(1 / SHADE).setDepth(flat + 0.6));
    });
    for (const s of roadBridgeLamps(b)) {
      const i = Math.round(s / pitch), p = pieces.find(q => i <= q.to)!, q = line[i]!, d = beside(i), h = deckAt(b, s), road = iso(q.x, q.y);
      for (const e of [-1, 1]) { const at = iso(q.x + d.x * 0.8 * e, q.y + d.y * 0.8 * e); p.lamps.push(bridgeLamp(scene, at.x, at.y - (h + 1.5) * up, 24, 24, 0.95, p.deck + 4)); }
      p.lamps.push(bridgeLamp(scene, road.x, road.y - h * up, 84, 42, 0.42, p.deck + 0.01).setData('pool', true));
    }
    for (const { s, side } of roadBridgeTowers(b)) { // the windows of its towers
      const i = Math.round(s / pitch), p = pieces.find(q => i <= q.to)!, q = line[i]!, d = beside(i), at = iso(q.x + d.x * side, q.y + d.y * side);
      for (const h of TOWER.windows) p.lamps.push(bridgeLamp(scene, at.x, at.y - (deckAt(b, s) + h) * up + 6, 46, 46, 0.8, p.front + 0.01));
    }
    return pieces;
  }
}
