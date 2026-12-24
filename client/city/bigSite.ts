// A large project going up in the city (docs/building-works.md): the picture of it as far as it is (siteShot.ts), a new one
// every few seconds, in the slices its building will stand in; and a tower crane that swings its load over it.
import type * as Phaser from 'phaser';
import type { Rect } from '../../shared/town.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { BOWLS } from '../../shared/city/stands.ts';
import { risen, secondsFor, STEPS } from '../../shared/city/bigWorks.ts';
import { slicesOf } from '../../shared/city/slices.ts';
import { iso, TILE_W } from '../iso.ts';
import { shade, through } from './night.ts';
import type { Ask, Shot } from './siteShot.ts';

const EVERY = 6; // seconds between two pictures
const SHARP = 2, COLOURS = [0xf2b01e, 0x3d454c, 0xb9b7ae, 0xa5603c, 0xfffdf7, 0x26313d]; // yellow, cable, concrete, rust, white, glass

type Drawn = Omit<Shot, 'picture'> & { canvas: HTMLCanvasElement };
let worker: Worker | undefined, count = 0;
const waiting = new Map<number, { done: (shot: Shot) => void; fail: (err: Error) => void }>();
function ready(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./siteWorker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data: { n, shot, problem } }: MessageEvent<{ n: number; shot?: Shot; problem?: string }>) => {
    const w = waiting.get(n);
    waiting.delete(n);
    if (shot) w?.done(shot); else w?.fail(new Error(problem));
  };
  worker.onerror = e => { for (const w of waiting.values()) w.fail(new Error(e.message || 'the worker stopped')); waiting.clear(); };
  return worker;
}
const kept = new Map<string, { step: number; shot: Drawn }>(); // the last picture of each site from each side: the city's sides come and go
async function draw(key: string, step: number, ask: Ask): Promise<Drawn> {
  const last = kept.get(key);
  if (last?.step === step) return last.shot;
  const { picture, ...at } = await new Promise<Shot>((done, fail) => { waiting.set(++count, { done, fail }); ready().postMessage({ n: count, ask }); });
  const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
  canvas.getContext('2d')!.drawImage(picture, 0, 0);
  picture.close();
  const shot = { ...at, canvas };
  kept.set(key, { step, shot });
  return shot;
}

export class BigSite {
  private readonly scene: Phaser.Scene;
  private readonly id: string; private readonly design: string; private readonly turn: number;
  private readonly rect: Rect;
  private readonly tall: number;
  private readonly cranes: { foot: { x: number; y: number }; behind: Phaser.GameObjects.Graphics; load: Phaser.GameObjects.Graphics; luck: number }[];
  private readonly soil: Phaser.GameObjects.Graphics; // till its first picture is there
  private images: Phaser.GameObjects.Image[] = [];
  private texture = '';
  private step = -1;
  private asked = false;
  private gone = false;
  private tint = 0xffffff;

  // rect: its plot in tiles, as this side has it; turn: the picture's; tall: pixels; flat: the ground's depth.
  constructor(scene: Phaser.Scene, id: string, design: string, turn: number, rect: Rect, tall: number, flat: number) {
    this.scene = scene; this.id = id; this.design = design; this.turn = turn; this.rect = rect; this.tall = tall;
    const { x, y, w, h } = rect, c = [iso(x, y), iso(x + w, y), iso(x + w, y + h), iso(x, y + h)];
    this.soil = scene.add.graphics().setDepth(flat + 0.8).fillStyle(0x9a7350).fillPoints(c as Phaser.Math.Vector2[], true);
    ready(); // it loads the models
    const feet = design in BOWLS ? [{ x: x + 2, y: y + 1 }, { x: x + w - 2, y: y + h * 0.35 }] : [{ x: x + 0.6, y: y + 0.6 }];
    this.cranes = feet.map((foot, i) => ({ foot, luck: i * 2.3, behind: scene.add.graphics().setDepth(foot.x + foot.y - 0.4), load: scene.add.graphics().setDepth(x + w + y + h - 0.4) }));
  }
  get objects(): Phaser.GameObjects.GameObject[] { return [this.soil, ...this.images, ...this.cranes.flatMap(c => [c.behind, c.load])]; }

  // p: how far along, 0 to 1; time: the scene's, in ms.
  // tint: the light, which the crane is drawn in: it moves, so it is drawn anew each time.
  update(p: number, time: number, tint: number): void {
    this.tint = tint;
    const { rect: r, scene } = this, at = iso(r.x + r.w / 2, r.y + r.h / 2), view = scene.cameras.main.worldView, half = (r.w + r.h) * TILE_W / 4;
    const seen = at.x + half > view.left && at.x - half < view.right && at.y + half / 2 > view.top && at.y - half / 2 - this.tall - 60 < view.bottom;
    const step = Math.floor(p * secondsFor(this.design)! / EVERY);
    if (seen && step !== this.step && !this.asked) {
      this.asked = true;
      const side = this.turn % 2, ask = { design: this.design, turn: this.turn, w: (side ? r.h : r.w) / CELL, d: (side ? r.w : r.h) / CELL, p, luck: [...this.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) / 997 };
      draw(`${this.id}:${this.turn}:${this.design}`, step, ask).then(shot => { if (!this.gone) this.show(shot); }).catch((err: unknown) => { console.warn('could not draw a building site:', err); })
        .finally(() => { this.step = step; this.asked = false; });
    }
    const on = seen && !!this.texture && p > STEPS.footing[0] && p < 0.985, high = Math.max(70, Math.ceil(risen(p).frame * this.tall / 22) * 22 + 48);
    for (const c of this.cranes) { c.behind.setVisible(on); c.load.setVisible(on); if (on) this.swing(c, high, time, tint); }
  }

  private show({ canvas, originX, originY }: Drawn): void {
    const { scene, rect: r } = this, at = iso(r.x + r.w / 2, r.y + r.h / 2), left = at.x - originX / SHARP, top = at.y - originY / SHARP, half = TILE_W / 2;
    const name = `site:${this.id}:${this.turn}:${scene.textures.exists(this.texture) && this.texture.endsWith('a') ? 'b' : 'a'}`;
    if (scene.textures.exists(name)) scene.textures.remove(name);
    const texture = scene.textures.addCanvas(name, canvas)!, slices = slicesOf(r), old = this.images, was = this.texture;
    const cut = (across: number) => Math.round(originX + (across * half - at.x) * SHARP);
    this.images = slices.map(({ from, to, depth }, n) => {
      const a = n ? cut(from) : 0, b = n < slices.length - 1 ? cut(to) : canvas.width;
      texture.add(n, 0, a, 0, b - a, canvas.height);
      return scene.add.image(left + a / SHARP, top, name, n).setOrigin(0).setScale(1 / SHARP).setDepth(depth);
    });
    this.texture = name;
    // On its own side at once, in the light there is: another side being drawn takes whatever lies loose.
    for (const i of this.images) shade(i, this.tint);
    const on = this.soil.displayList as Phaser.GameObjects.Layer | null;
    if (on?.type === 'Layer') on.add(this.images);
    this.soil.setVisible(false);
    for (const i of old) i.destroy();
    if (was) scene.textures.remove(was);
  }

  private swing({ foot, behind, load, luck }: BigSite['cranes'][number], high: number, time: number, tint: number): void {
    const [YELLOW, CABLE, CONCRETE, RUST, WHITE, GLASS] = COLOURS.map(c => through(c, tint)) as [number, number, number, number, number, number];
    const g = behind.clear(), l = load.clear(), f = iso(foot.x, foot.y), top = f.y - high, { w, h } = this.rect, reach = Math.max(5, Math.min(13, (w + h) * 0.48));
    const turn = Math.PI * 0.25 + Math.sin(time / 5200 + luck) * 0.7 + (luck ? 1.6 : 0), tip = iso(Math.cos(turn) * reach, Math.sin(turn) * reach), tail = iso(-Math.cos(turn) * reach * 0.34, -Math.sin(turn) * reach * 0.34);
    g.fillStyle(CONCRETE).fillEllipse(f.x, f.y, 16, 8);
    g.lineStyle(1.3, YELLOW, 1).lineBetween(f.x - 3.5, f.y, f.x - 3.5, top).lineBetween(f.x + 3.5, f.y, f.x + 3.5, top).lineStyle(0.9, YELLOW, 1);
    for (let z = 0; z < high - 7; z += 7) g.lineBetween(f.x - 3.5, f.y - z, f.x + 3.5, f.y - z - 7).lineBetween(f.x + 3.5, f.y - z, f.x - 3.5, f.y - z - 7);
    // Its arm: two rails and the rods between them.
    const arm = (to: { x: number; y: number }, n: number) => { l.lineStyle(1.2, YELLOW, 1).lineBetween(f.x, top, f.x + to.x, top + to.y).lineBetween(f.x, top - 5, f.x + to.x, top + to.y - 5).lineStyle(0.8, YELLOW, 1); for (let i = 0; i < n; i++) l.lineBetween(f.x + to.x * i / n, top + to.y * i / n, f.x + to.x * (i + 0.5) / n, top + to.y * (i + 0.5) / n - 5).lineBetween(f.x + to.x * (i + 0.5) / n, top + to.y * (i + 0.5) / n - 5, f.x + to.x * (i + 1) / n, top + to.y * (i + 1) / n); };
    arm(tip, Math.round(reach * 1.6)); arm(tail, 3);
    l.lineStyle(0.8, CABLE, 1).lineBetween(f.x, top - 24, f.x + tip.x * 0.75, top + tip.y * 0.75 - 5).lineBetween(f.x, top - 24, f.x + tail.x * 0.9, top + tail.y * 0.9 - 5);
    l.lineStyle(1.6, YELLOW, 1).lineBetween(f.x - 2, top, f.x, top - 24).lineBetween(f.x + 2, top, f.x, top - 24);
    l.fillStyle(CONCRETE).fillRect(f.x + tail.x - 4, top + tail.y - 3, 8, 9).fillStyle(WHITE).fillRect(f.x - 4, top - 2, 9, 8).fillStyle(GLASS).fillRect(f.x, top, 5, 4);
    const k = 0.62 + Math.sin(time / 4100 + luck) * 0.2, hx = f.x + tip.x * k, hy = top + tip.y * k, drop = 16 + (Math.sin(time / 2700 + luck) + 1) * 13;
    l.lineStyle(0.8, CABLE, 1).lineBetween(hx, hy, hx, hy + drop - 5).lineBetween(hx, hy + drop - 5, hx - 6, hy + drop).lineBetween(hx, hy + drop - 5, hx + 6, hy + drop).fillStyle(RUST).fillRect(hx - 8, hy + drop, 16, 2.5);
  }

  destroy(): void {
    this.gone = true;
    for (const o of this.objects) o.destroy();
    this.images = [];
    if (this.texture) this.scene.textures.remove(this.texture);
  }
  // It stands: its pictures aren't needed any more.
  done(): void { for (const k of kept.keys()) if (k.startsWith(this.id + ':')) kept.delete(k); this.destroy(); }
}
