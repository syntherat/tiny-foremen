// Whoever carries the goods between a lorry and a building (shared/city/freight.ts says where they are): somebody
// in work clothes, with a crate in their hands. By a boat, what they carry stands beside the way.
import type * as Phaser from 'phaser';
import { folkFrame, PORTER_IDS, PORTER_SHOWS, type FolkSheet } from '../../shared/city/folk.ts';
import { handOf, waiting } from '../../shared/city/freight.ts';
import type { Car } from '../../shared/city/traffic.ts';
import type { Light } from '../../shared/daylight.ts';
import type { Point, Rect } from '../../shared/town.ts';
import { slicesOf } from '../../shared/city/slices.ts';
import { facingOf } from '../../shared/walk.ts';
import { iso } from '../iso.ts';
import { UNIT } from './foreman.ts';
import type { Side } from './side.ts';
import { put, sheetOf, SIZE } from './townspeople.ts';

// One, two or three crates. They look the same from every side.
const CRATES = 'freight-crates', BOX = { w: 7, h: 3.5, up: 5.5 }, FINE = 4; // pixels: half as wide, half as deep, as high; drawn so much sharper
const HUES = [['#d9a562', '#b9803f', '#96632d'], ['#e8c07d', '#c79a55', '#a37a3c']];
const W = 32, H = 26;
export const CRATE = { width: W * 3 * FINE, height: H * FINE, w: W * FINE, h: H * FINE, scale: 0.76 / FINE }; // the sheet, one pile on it, and how big that is on the map
export function drawCrates(c: CanvasRenderingContext2D): void {
  c.scale(FINE, FINE);
  const face = (hue: string, ...p: number[]) => { c.fillStyle = hue; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.closePath(); c.fill(); };
  const box = (x: number, y: number, n: number) => { // its lowest corner
    const { w, h, up } = BOX, [top, left, right] = HUES[n % 2]!;
    face(left!, x, y, x - w, y - h, x - w, y - h - up, x, y - up); face(right!, x, y, x + w, y - h, x + w, y - h - up, x, y - up);
    face(top!, x, y - up, x - w, y - h - up, x, y - 2 * h - up, x + w, y - h - up);
    face(right!, x - w, y - h - up * 0.6, x, y - up * 0.6, x, y - up * 0.42, x - w, y - h - up * 0.42);
  };
  for (let n = 0; n < 3; n++) { const x = W * n + W / 2; if (n) box(x + 7, H - 5, 1); box(x - 7 * Number(n > 0), H - 5, 0); if (n > 1) box(x, H - 5 - BOX.up + 0.5, 0); }
}
function crates(scene: Phaser.Scene): string {
  if (scene.textures.exists(CRATES)) return CRATES;
  const t = scene.textures.createCanvas(CRATES, CRATE.width, CRATE.height)!;
  drawCrates(t.context);
  for (let n = 0; n < 3; n++) t.add(n, 0, W * n * FINE, 0, W * FINE, H * FINE);
  t.refresh();
  return CRATES;
}

const WIDE = 0.6; // tiles across the screen from their middle to their elbows, and a crate
const depth = (p: Point) => Math.floor(p.x) + Math.floor(p.y) + 0.45 + (p.x + p.y) % 1 * 0.04;
// On a plot before the building: above every slice of its picture they overlap (shared/city/slices.ts).
function onPlot(p: Point, from: Point, plot: Rect): number {
  if (from.x + from.y < p.x + p.y) return depth(p); // its back is to us: they are behind it
  const across = p.x - p.y;
  return Math.max(depth(p), ...slicesOf(plot).filter(s => s.from < across + WIDE && s.to > across - WIDE).map(s => s.depth + 0.02));
}
type Shown = { person: Phaser.GameObjects.Image; dir: number; at: Point; pile?: Phaser.GameObjects.Image; where?: Point };

export class Porters {
  private readonly all = new Map<Car, Shown>();
  private sheet?: FolkSheet;
  private side?: Side;
  private readonly scene: Phaser.Scene;
  constructor(scene: Phaser.Scene) { this.scene = scene; }

  // `cars`: the lorries on the screen.
  update(cars: Iterable<Car>, side: Side, light: Light): void {
    if (side !== this.side) { this.side = side; for (const s of this.all.values()) side.take([s.person, ...(s.pile ? [s.pile] : [])]); }
    const now = new Set<Car>();
    for (const car of cars) {
      const h = car.haul, hand = h && handOf(h);
      if (!h || !hand) continue;
      if (!this.sheet) { sheetOf(this.scene, 'porters').then(s => { this.sheet = s; }, () => { /* said already */ }); break; }
      now.add(car);
      let s = this.all.get(car);
      if (!s) { this.all.set(car, s = { person: this.scene.add.image(0, 0, 'porters', 0).setScale(UNIT * SIZE / this.sheet.tall), dir: 3, at: hand.at }); side.take([s.person]); }
      const at = side.by.point(hand.at), way = side.by.step(hand.way), p = iso(at.x, at.y);
      s.dir = facingOf(way.x, way.y, s.dir); s.at = hand.at;
      put(s.person, this.sheet, folkFrame(this.sheet, PORTER_SHOWS, PORTER_IDS[car.id % PORTER_IDS.length]!, hand.show, s.dir, hand.step));
      const deep = hand.plot ? onPlot(at, side.by.point(hand.plot.from), side.by.rect(hand.plot.rect)) : depth(at);
      s.person.setPosition(p.x, p.y).setDepth(deep).setAlpha(hand.seen).setTint(light.tint);
      const heap = waiting(h);
      if (!heap) continue;
      if (!s.pile) { s.pile = this.scene.add.image(0, 0, crates(this.scene)).setOrigin(0.5, 0.84).setScale(CRATE.scale); side.take([s.pile]); }
      s.where = heap.at;
      const q = side.by.point(heap.at), o = iso(q.x, q.y);
      s.pile.setFrame(heap.n - 1).setPosition(o.x, o.y).setDepth(q.x + q.y).setAlpha(heap.seen).setTint(light.tint);
    }
    for (const [car, s] of this.all) if (!now.has(car)) { s.person.destroy(); s.pile?.destroy(); this.all.delete(car); }
  }

  // As they stand, for the live turn.
  cards() {
    const card = (at: Point, { frame, scaleX, originX, originY }: Phaser.GameObjects.Image) => ({ at, up: 0, frame, scale: scaleX, originX, originY });
    return [...this.all.values()].flatMap(s => [card(s.at, s.person), ...(s.pile && s.where ? [card(s.where, s.pile)] : [])]);
  }
}
