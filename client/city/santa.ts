// Santa's sleigh over a city (docs/christmas.md): from 19 to 26 December it crosses the sky every 10 to 15 minutes, by
// the clock, so everybody who looks sees it at the same time. It has a way of its own over the land, from one end of the
// city to the other, another one each time: it is there, whatever part of the city is on the screen. A picture of
// its 3D model for each step of the gallop is made before it comes, and let go of when it has passed.
import * as Phaser from 'phaser';
import { DENSE } from '../device.ts';
import type { Light } from '../../shared/daylight.ts';
import { CROSSES, flightAt } from '../../shared/city/season.ts';
import { noise } from '../../shared/noise.ts';
import { frameOf } from './models.ts';
import { softDot } from './night.ts';
import { heartOf } from '../../shared/city/ornaments.ts';
import type { CityView } from '../../shared/city/view.ts';
import { iso } from '../iso.ts';
import type { Side } from './side.ts';

const READY = 12; // so many seconds before he comes his pictures are made
const STEPS = 4, PACE = 8; //       pictures of the gallop, and how many a second
const LONG = 200, LEAST = 140, BIG = 2; // pixels: how long the train is on the map, and at least on the screen; its pictures are so much bigger
const DEPTH = 8.9e5, UP = 340; //   over the city, under the falling snow; how high over the ground, the same from near and far
const FAST = 230, SOONEST = 20, BEYOND = 1.12; // pixels of the map a second; seconds over the smallest city; how far beyond its farthest building he comes from
const DUST = 260, RISES = 24, NOSE = 0.05; // motes of gold at most; pixels he rises and falls; how far his nose is up
const FEW = matchMedia('(prefers-reduced-motion: reduce)');

type Pic = { key: string; originX: number; originY: number; w: number; h: number };
type Mote = { image: Phaser.GameObjects.Image; age: number; life: number; vx: number; vy: number };

export class Santa {
  private readonly scene: Phaser.Scene;
  private pics?: { turn: number; plain: Pic[]; wave: Pic[]; glow: Pic[]; shade: Pic } | undefined;
  private making = false;
  private image?: Phaser.GameObjects.Image | undefined;
  private glow?: Phaser.GameObjects.Image | undefined;
  private shade?: Phaser.GameObjects.Image | undefined;
  private readonly dust: Mote[] = [];
  private side?: Side;
  private flight = 0;
  private way = { x: 0, y: 0, dx: 1, dy: 0 }; // over the land, in tiles: the middle of his way, and from there to its end
  private lasts = CROSSES; // seconds
  private view?: CityView;
  private heart = { x: 0, y: 0, reach: 1 };
  private seen = false;
  private made = 0;

  constructor(scene: Phaser.Scene) { this.scene = scene; }
  get flying(): boolean { return !!this.image && this.seen; } // where somebody looks
  setCity(view: CityView): void {
    if (view === this.view) return;
    this.view = view; this.heart = heartOf(view);
    const { x, y } = iso(1, 0);
    this.lasts = Math.max(SOONEST, Math.min(CROSSES, 2 * BEYOND * this.heart.reach * Math.hypot(x, y) / FAST));
    if (this.flight && !this.image) this.flight = 0;
  }

  // Onto the side in view: a side takes what is on it when it goes, and a hidden one shows nothing.
  onto(side: Side): void { if (side === this.side) return; this.side = side; side.take([this.shade, this.image, this.glow, ...this.dust.map(d => d.image)].filter(o => !!o)); }

  // now: ms by the clock. on: is it the season? A flight that has begun goes on.
  update(dt: number, side: Side, cam: Phaser.Cameras.Scene2D.Camera, light: Light, now: number, on: boolean): void {
    this.onto(side);
    this.settle(dt);
    if (this.flight && now > this.flight + this.lasts * 1000) this.land();
    if (!this.flight) { if (!on) return; this.flight = flightAt(now, this.lasts); this.choose(); }
    const since = (now - this.flight) / 1000;
    if (since > -READY && this.pics?.turn !== side.by.turn && !this.making) this.prepare(side);
    if (since < 0 || !this.pics) return;
    const { worldView: v } = cam, zoom = cam.zoom / DENSE, { way: w } = this, size = Math.max(1.6, LEAST / LONG / zoom);
    // Over the land on a straight line, that rises and falls a little; (x, y) is where he is in the picture, `below` the ground under him.
    const t = since / this.lasts, k = 2 * t - 1, p = side.by.point({ x: w.x + w.dx * k, y: w.y + w.dy * k }), below = iso(p.x, p.y), go = this.heads(side), right = Math.sign(go.x) || 1;
    const x = below.x, y = below.y - UP + Math.sin(since * 1.15) * RISES * size;
    const tilt = -right * (NOSE - Math.cos(since * 1.15) * 0.07); // up while he climbs, level while he sinks
    const step = Math.floor(since * PACE) % STEPS, waves = since % 14 > 9 && Math.floor(since * 3) % 2 === 0, pic = (waves ? this.pics.wave : this.pics.plain)[step]!, scale = size / 2 / BIG; // his shadow is far below him, and small: he is high up
    if (!this.image) {
      const one = () => this.scene.add.image(0, 0, pic.key).setData('light', 1);
      this.shade = one().setDepth(DEPTH - 2).setTint(0x101830); this.image = one().setDepth(DEPTH); this.glow = one().setDepth(DEPTH + 1);
      side.take([this.shade, this.image, this.glow]);
    }
    const lay = (o: Phaser.GameObjects.Image, p: Pic, px: number, py: number) => o.setTexture(p.key).setDisplayOrigin(p.originX, p.originY).setScale(scale).setPosition(px, py);
    lay(this.image, pic, x, y).setRotation(tilt).setTint(Phaser.Display.Color.ObjectToColor(Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.ValueToColor(light.tint), Phaser.Display.Color.ValueToColor(0xffffff), 100, 70)).color);
    lay(this.glow!, this.pics.glow[step]!, x, y).setRotation(tilt).setVisible(light.glow > 0.02).setAlpha(light.glow);
    lay(this.shade!, this.pics.shade, below.x, below.y).setScale(scale * 0.7).setAlpha(0.26 * (1 - 0.6 * light.glow));
    const far = LONG * size, turned = this.pics.turn === side.by.turn; // or his new pictures are on their way
    for (const o of [this.image, this.shade!]) o.setVisible(turned);
    if (!turned) this.glow!.setVisible(false);
    this.seen = x > v.x - far && x < v.right + far && y > v.y - far && y < v.bottom + far;
    if (!FEW.matches && this.seen && turned) this.trail(dt, side, x, y, go, size, tilt);
  }

  // Which way that is in this side's picture, 1 long.
  private heads(side: Side): { x: number; y: number } {
    const { x, y, dx, dy } = this.way, a = side.by.point({ x, y }), b = side.by.point({ x: x + dx, y: y + dy }), p = iso(b.x - a.x, b.y - a.y), long = Math.hypot(p.x, p.y) || 1;
    return { x: p.x / long, y: p.y / long };
  }

  // Gold dust off the runners, and under the hooves: they run on it, not on the land.
  private trail(dt: number, side: Side, x: number, y: number, go: { x: number; y: number }, size: number, tilt: number): void {
    for (this.made += dt * 120; this.made >= 1; this.made--) {
      let d = this.dust.find(d => d.age >= d.life);
      if (!d) {
        if (this.dust.length >= DUST) return;
        d = { image: this.scene.add.image(0, 0, softDot(this.scene)).setData('light', 1).setDepth(DEPTH - 1), age: 0, life: 0, vx: 0, vy: 0 };
        this.dust.push(d); side.take([d.image]);
      }
      d.age = 0; d.life = 1.4 + Math.random() * 1.8; d.vx = go.x * (6 + Math.random() * 16) * size; d.vy = (5 + Math.random() * 16) * size;
      const ahead = Math.random() < 0.45 ? Math.random() * LONG * 0.85 : -(6 + Math.random() * 20); // of the sleigh
      d.image.setPosition(x + go.x * ahead * size, y + (go.y * ahead + Math.sin(tilt) * go.x * ahead + Math.random() * 10) * size).setTint(Math.random() < 0.8 ? 0xffc037 : 0xfff0c0).setDisplaySize((3.5 + Math.random() * 5) * size, 0).setVisible(true);
      d.image.scaleY = d.image.scaleX;
    }
  }
  private settle(dt: number): void {
    for (const d of this.dust) {
      if (d.age >= d.life) continue;
      d.age += dt;
      const left = 1 - d.age / d.life;
      d.image.setPosition(d.image.x + d.vx * dt, d.image.y + d.vy * dt).setAlpha(Math.max(0, left) * (0.6 + 0.4 * Math.random())).setVisible(left > 0);
    }
  }

  // Which way he goes this time: along the streets, more or less, so he is seen from the side whichever way the city is turned.
  private choose(): void {
    const k = Math.round(this.flight / 60e3), luck = (n: number) => noise(k, n, 1225), a = (Math.floor(luck(1) * 4) + (luck(2) - 0.5) * 0.4) * Math.PI / 2, { x, y, reach } = this.heart, off = (luck(3) - 0.5) * 0.7 * reach;
    this.way = { x: x - Math.sin(a) * off, y: y + Math.cos(a) * off, dx: Math.cos(a) * reach * BEYOND, dy: Math.sin(a) * reach * BEYOND };
  }
  // His pictures, as this side sees him.
  private prepare(side: Side): void {
    this.making = true;
    const { turn } = side.by, { x, y, dx, dy } = this.way, from = side.by.point({ x, y }), to = side.by.point({ x: x + dx, y: y + dy }), heading = Math.atan2(to.x - from.x, to.y - from.y), made: Pic[] = [], was = this.pics;
    const shot = async (n: number, more: { wave?: boolean; glow?: boolean; shade?: boolean } = {}): Promise<Pic> => {
      const { canvas, originX, originY } = await frameOf({ model: `xmas-santa-${n}${more.wave ? '-wave' : ''}`, heading, big: BIG, ...(more.glow ? { glow: true } : {}), ...(more.shade ? { shade: true } : {}) });
      const pic = { key: 'santa-' + Phaser.Utils.String.UUID(), originX, originY, w: canvas.width, h: canvas.height };
      this.scene.textures.addCanvas(pic.key, canvas); made.push(pic);
      return pic;
    };
    const all = (more = {}) => Promise.all(Array.from({ length: STEPS }, (_, n) => shot(n, more)));
    void Promise.all([all(), all({ wave: true }), all({ glow: true }), shot(0, { shade: true })]).then(([plain, wave, glow, shade]) => { this.pics = { turn, plain, wave, glow, shade }; if (was) this.drop(was); }, (err: unknown) => { console.warn('no sleigh', err); for (const p of made) this.scene.textures.remove(p.key); }).finally(() => { this.making = false; });
  }

  private drop({ plain, wave, glow, shade }: NonNullable<Santa['pics']>): void { for (const p of [...plain, ...wave, ...glow, shade]) this.scene.textures.remove(p.key); }
  private land(): void {
    for (const o of [this.image, this.glow, this.shade]) o?.destroy();
    this.image = this.glow = this.shade = undefined;
    if (this.pics) this.drop(this.pics);
    this.pics = undefined; this.flight = 0;
  }
}
