// A building going up in a new city: a rope round the plot, scaffolding that climbs with the walls,
// and a tower crane over anything tall. The building's own picture rises inside it (structures.ts).
import type * as Phaser from 'phaser';
import type { Rect } from '../../shared/town.ts';
import { iso } from '../iso.ts';

const POLE = 0x6f7780, PLANK = 0xc49a5c, NET = 0x3f8f7a, CRANE = 0xf0b429, CABLE = 0x3d454c, CONCRETE = 0xb9b7ae;
const STOREY = 11, BAY = 1.5; // pixels between planks, tiles between poles
const CRANE_FROM = 95; //       pixels: buildings at least this tall get a crane

export const RISE = [0.22, 0.86] as const; // when the walls go up

export class Scaffold {
  private readonly rope: Phaser.GameObjects.Graphics;
  private readonly back: Phaser.GameObjects.Graphics;
  private readonly front: Phaser.GameObjects.Graphics;
  private readonly crane?: Phaser.GameObjects.Graphics;
  private readonly rect: Rect;
  private readonly tall: number;
  private readonly fresh: boolean;
  private readonly span: readonly [number, number];
  private readonly rubble?: Phaser.GameObjects.Graphics;
  private drawn = -1;

  // tall: pixels from the ground to the building's top. fresh: a new building, not an upgrade. span: when there is work
  // on the walls; from before RISE where an old building is taken down first.
  constructor(scene: Phaser.Scene, rect: Rect, tall: number, fresh: boolean, flat: number, span: readonly [number, number] = RISE) {
    this.rect = rect; this.tall = tall; this.fresh = fresh; this.span = span;
    const { x, y, w, h } = rect;
    this.rope = scene.add.graphics().setDepth(flat + 0.8);
    this.back = scene.add.graphics().setDepth(x + y - 0.4);
    this.front = scene.add.graphics().setDepth(x + w + y + h - 0.45);
    if (tall > CRANE_FROM) this.crane = scene.add.graphics().setDepth(x + w + y + h - 0.42);
    if (span !== RISE) this.rubble = scene.add.graphics().setDepth(x + w * 0.3 + y + h + 0.45);
    const c = [iso(x, y), iso(x + w, y), iso(x + w, y + h), iso(x, y + h)];
    this.rope.fillStyle(CONCRETE, fresh ? 1 : 0).fillPoints(c as Phaser.Math.Vector2[], true).lineStyle(1.2, 0xe8d9a8, 1).strokePoints(c as Phaser.Math.Vector2[], true, true);
    for (const p of c) this.rope.lineStyle(2, CRANE).lineBetween(p.x, p.y, p.x, p.y - 7);
  }

  // What has come down, in a heap by the plot. It is gone before the new walls go up.
  private heap(p: number): void {
    const g = this.rubble!.clear(), k = Math.min(1, Math.max(0, (p - this.span[0]) / 0.2)) * Math.min(1, Math.max(0, (0.5 - p) / 0.06));
    if (k <= 0) return;
    const { x, y, w, h } = this.rect, c = iso(x + w * 0.3, y + h + 0.45), r = (9 + Math.min(9, (w + h) * 0.8)) * (0.5 + 0.5 * k), z = r * 0.62 * k;
    g.fillStyle(0x8d877d).fillPoints([{ x: c.x - r, y: c.y }, { x: c.x - r * 0.5, y: c.y - z * 0.75 }, { x: c.x, y: c.y - z }, { x: c.x + r * 0.55, y: c.y - z * 0.6 }, { x: c.x + r, y: c.y + r * 0.1 }, { x: c.x, y: c.y + r * 0.42 }] as Phaser.Math.Vector2[], true);
    g.fillStyle(0xa9a39a).fillPoints([{ x: c.x - r * 0.5, y: c.y - z * 0.75 }, { x: c.x, y: c.y - z }, { x: c.x + r * 0.1, y: c.y + r * 0.1 }, { x: c.x - r, y: c.y }] as Phaser.Math.Vector2[], true);
    for (let i = 0; i < 12; i++) { const a = i * 2.4, d = r * (0.25 + 0.65 * ((i * 0.37) % 1)), px = c.x + Math.cos(a) * d, py = c.y + Math.sin(a) * d * 0.4 - z * (1 - d / r) * 0.8; g.fillStyle([0xb5654d, 0xc9c4ba, 0x74706a, PLANK][i % 4]!).fillRect(px - 2, py - 1.5, 4, 2.6); }
  }

  get objects(): Phaser.GameObjects.Graphics[] { return [this.rope, this.back, this.front, ...(this.crane ? [this.crane] : []), ...(this.rubble ? [this.rubble] : [])]; }

  // p: how far along. risen: pixels the walls reach now.
  update(p: number, risen: number, time: number): void {
    if (this.rubble) this.heap(p);
    const [from, to] = this.span, on = p > from - 0.06 && p < to + 0.08, fade = p < to ? 1 : Math.max(0, 1 - (p - to) / 0.08);
    this.rope.setVisible(p > 0 && p < 1).setAlpha(p < 0.9 ? 1 : (1 - p) * 10);
    const up = Math.min(1, Math.max(0, (p - from + 0.06) / 0.06)), high = Math.ceil(Math.min(this.tall, risen + 16) * up / STOREY) * STOREY;
    for (const g of [this.back, this.front]) g.setVisible(on).setAlpha(fade);
    if (on && high !== this.drawn) this.draw(high);
    if (this.crane) { this.crane.setVisible(p > 0.08 && p < 0.97).setAlpha(Math.min(1, (p - 0.08) * 20, (0.97 - p) * 20)); if (this.crane.visible) this.swing(time); }
  }

  private draw(high: number): void {
    this.drawn = high;
    const { x, y, w, h } = this.rect, o = 0.12, x0 = x - o, y0 = y - o, x1 = x + w + o, y1 = y + h + o;
    const side = (g: Phaser.GameObjects.Graphics, ax: number, ay: number, bx: number, by: number, net: boolean) => {
      const a = iso(ax, ay), b = iso(bx, by), n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / BAY));
      if (net && high > STOREY * 2) g.fillStyle(NET, 0.16).fillPoints([a, b, { x: b.x, y: b.y - high + STOREY }, { x: a.x, y: a.y - high + STOREY }] as Phaser.Math.Vector2[], true);
      g.lineStyle(1.6, PLANK, 1);
      for (let z = STOREY; z <= high; z += STOREY) g.lineBetween(a.x, a.y - z, b.x, b.y - z);
      g.lineStyle(1.2, POLE, 1);
      for (let i = 0; i <= n; i++) { const px = a.x + (b.x - a.x) * i / n, py = a.y + (b.y - a.y) * i / n; g.lineBetween(px, py, px, py - high - 3); }
    };
    this.back.clear(); this.front.clear();
    side(this.back, x0, y0, x1, y0, false); side(this.back, x0, y0, x0, y1, false);
    side(this.front, x0, y1, x1, y1, true); side(this.front, x1, y0, x1, y1, true);
  }

  // The crane stands at the plot's right corner and swings its load over it.
  private swing(time: number): void {
    const g = this.crane!.clear(), { x, y, w, h } = this.rect, foot = iso(x + w + 0.3, y + 0.6), top = foot.y - this.tall - 46, reach = Math.max(4, Math.min(9, (w + h) * 0.55));
    const turn = Math.PI * 0.75 + Math.sin(time / 2600) * 0.55, tip = iso(Math.cos(turn) * reach, Math.sin(turn) * reach), tail = iso(-Math.cos(turn) * reach * 0.32, -Math.sin(turn) * reach * 0.32);
    g.lineStyle(1.3, CRANE, 1).lineBetween(foot.x - 3, foot.y, foot.x - 3, top).lineBetween(foot.x + 3, foot.y, foot.x + 3, top);
    for (let z = foot.y; z > top + 8; z -= 8) g.lineStyle(0.9, CRANE, 1).lineBetween(foot.x - 3, z, foot.x + 3, z - 8);
    g.lineStyle(2.6, CRANE, 1).lineBetween(foot.x + tail.x, top + tail.y, foot.x + tip.x, top + tip.y);
    g.lineStyle(0.8, CABLE, 1).lineBetween(foot.x, top - 14, foot.x + tip.x * 0.85, top + tip.y * 0.85).lineBetween(foot.x, top - 14, foot.x + tail.x, top + tail.y).lineBetween(foot.x, top, foot.x, top - 14);
    g.fillStyle(CONCRETE).fillRect(foot.x + tail.x - 4, top + tail.y - 1, 8, 7).fillStyle(0xfffdf7).fillRect(foot.x - 4, top, 8, 7);
    const k = 0.72, hx = foot.x + tip.x * k, hy = top + tip.y * k, drop = 18 + (Math.sin(time / 1700) + 1) * 14;
    g.lineStyle(0.8, CABLE, 1).lineBetween(hx, hy, hx, hy + drop).fillStyle(PLANK).fillRect(hx - 5, hy + drop, 10, 3);
  }

  destroy(): void { for (const o of this.objects) o.destroy(); }
}
