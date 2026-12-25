// Something afloat, drawn from its 3D model (scripts/render/shipModels.ts) the way it points: the ship cut off at the
// water, its shadow on it, its windows by night, and the foam behind it while it sails.
import type * as Phaser from 'phaser';
import { longOf, wideOf, type ShipKind } from '../../shared/city/ships.ts';
import type { Point } from '../../shared/town.ts';
import type { Eyes } from './agent.ts';
import { iso } from '../iso.ts';
import type { ModelPics, Pic } from './modelPics.ts';
import { shade, softDot } from './night.ts';

const LOW = -1.04, SHADOW = 0.22; // the depth of what lies on the water; how dark a shadow is
const FOAM = 16, FAST = 40, EVERY = 0.45, LASTS = 2.6; // patches of foam, behind a fast one; tiles from one to the next; seconds each is seen

export class Afloat {
  readonly kind: ShipKind;
  private readonly model: string;
  private readonly pics: ModelPics;
  private readonly image: Phaser.GameObjects.Image;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly lamps: Phaser.GameObjects.Image;
  private readonly foam: { image: Phaser.GameObjects.Image; at: Point; age: number }[] = [];
  private pic?: Pic;
  private at: Point = { x: 0, y: 0 };
  private last?: Point;
  h: Point = { x: 0, y: 1 };
  private glow = 0;

  constructor(scene: Phaser.Scene, pics: ModelPics, kind: ShipKind, paint: number, sails: boolean, fast = false) {
    this.kind = kind; this.pics = pics; this.model = `ship-${kind}:${paint}`;
    const add = () => scene.add.image(0, 0, softDot(scene)).setScale(0.5).setVisible(false);
    if (sails) for (let i = 0; i < (fast ? FAST : FOAM); i++) this.foam.push({ image: add().setDepth(LOW - 0.01), at: this.at, age: Infinity });
    this.shadow = add().setDepth(LOW).setTint(0x1c2438).setData('light', 1);
    this.image = add();
    this.lamps = add().setBlendMode('ADD').setData('light', 1);
  }

  get images(): Phaser.GameObjects.Image[] { return [...this.foam.map(f => f.image), this.shadow, this.image, this.lamps]; }
  get depth(): number { return this.image.depth; }
  get textures(): string[] { return [this.image, this.shadow, this.lamps].map(o => o.texture.key); }

  // h: where its bow points, as the plan has it. seen: how much of it shows; soon: where it points a little later, so its picture is there by then.
  draw(at: Point, h: Point, eyes: Eyes, dt = 0, seen = 1, soon?: Point, deep?: number): void {
    this.at = at; this.h = h;
    if (soon) { const s = eyes.turn(soon); this.pics.of(this.model, Math.atan2(s.x, s.y)); }
    const p = eyes.at(at, h), to = eyes.turn(h), head = Math.atan2(to.x, to.y), pic = this.pics.of(this.model, head), under = this.pics.of(this.model, head, 0, 'shade'), lit = this.glow > 0.04 ? this.pics.of(this.model, head, 0, 'glow') : undefined;
    const show = (o: Phaser.GameObjects.Image, q: Pic | undefined, x: number, y: number) => { if (q) o.setTexture(q.key).setOrigin(q.originX, q.originY); o.setPosition(x, y).setRotation(turned).setVisible(!!q && seen > 0.01); };
    if (pic) this.pic = pic;
    // There is a picture for every few degrees: turned by the little that is left, it swings smoothly.
    const slant = (a: number) => { const q = iso(Math.sin(a), Math.cos(a)); return Math.atan2(q.y, q.x); }, left = this.pic ? slant(head) - slant(this.pic.head) : 0, lean = Math.atan2(Math.sin(left), Math.cos(left)), turned = Math.abs(lean) < 0.08 ? lean : 0;
    show(this.image, this.pic, p.x, p.y); this.image.setAlpha(seen);
    show(this.shadow, under, p.x + 3, p.y + 2); this.shadow.setAlpha(SHADOW * seen);
    show(this.lamps, lit, p.x, p.y); this.lamps.setAlpha(this.glow * seen);
    const depth = deep ?? p.depth;
    if (this.image.depth !== depth) { this.image.setDepth(depth); this.lamps.setDepth(depth + 0.005); }
    this.trail(at, h, eyes, dt);
  }

  // Nobody can see it now.
  hide(): void { for (const o of this.images) o.setVisible(false); delete this.last; for (const f of this.foam) f.age = Infinity; }

  private trail(at: Point, h: Point, eyes: Eyes, dt: number): void {
    if (!this.foam.length) return;
    if (!this.last || Math.hypot(at.x - this.last.x, at.y - this.last.y) > EVERY) {
      if (this.last) { const old = this.foam.reduce((a, b) => b.age > a.age ? b : a), back = longOf(this.kind) * 0.46; old.at = { x: at.x - h.x * back, y: at.y - h.y * back }; old.age = 0; }
      this.last = { ...at };
    }
    for (const f of this.foam) {
      f.age += dt;
      if (f.age > LASTS) { f.image.setVisible(false); continue; }
      const p = eyes.at(f.at, h), t = f.age / LASTS, wide = wideOf(this.kind) * (1 + t * 1.6) * 26;
      f.image.setPosition(p.x, p.y).setDisplaySize(wide, wide / 2).setAlpha(0.32 * (1 - t) ** 1.5).setVisible(true);
    }
  }

  light(tint: number, glow: number): void { this.glow = glow; shade(this.image, tint); for (const f of this.foam) shade(f.image, tint); }
  destroy(): void { for (const o of this.images) o.destroy(); }
}
