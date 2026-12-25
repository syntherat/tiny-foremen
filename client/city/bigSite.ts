// A large project going up in the city (docs/building-works.md): the picture of it as far as it is (siteShot.ts), a new one
// every few seconds, in the slices its building will stand in; who and what moves on it (siteLife.ts); and a tower crane.
import type * as Phaser from 'phaser';
import type { Point, Rect } from '../../shared/town.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { BOWLS } from '../../shared/city/stands.ts';
import { quickAt, risen, secondsFor, STEPS, workAt } from '../../shared/city/bigWorks.ts';
import { lift } from '../../shared/city/siteWork.ts';
import { slicesOf } from '../../shared/city/slices.ts';
import { iso, TILE_W } from '../iso.ts';
import { shade, through } from './night.ts';
import { SiteLife, UP } from './siteLife.ts';
import type { Ask, Jobs, Picture, Sheet, Shot } from './siteShot.ts';

const EVERY = 6, OFTEN = 1.5; // seconds between two pictures, and of a small building seen from near
const CRANE = 95; // pixels: a small building at least this tall has a crane
const SHARP = 2, COLOURS = [0xf2b01e, 0x3d454c, 0xb9b7ae, 0xa5603c, 0xfffdf7, 0x26313d]; // yellow, cable, concrete, rust, white, glass

type Canvas = Omit<Picture, 'picture'> & { canvas: HTMLCanvasElement };
type Drawn = Canvas & { over?: Canvas; jobs: Jobs };
let worker: Worker | undefined, count = 0;
const waiting = new Map<number, { done: (got: never) => void; fail: (err: Error) => void }>();
function ready(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./siteWorker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data: { n, got, problem } }: MessageEvent<{ n: number; got?: Shot | Sheet; problem?: string }>) => {
    const w = waiting.get(n);
    waiting.delete(n);
    if (got) w?.done(got as never); else w?.fail(new Error(problem));
  };
  worker.onerror = e => { for (const w of waiting.values()) w.fail(new Error(e.message || 'the worker stopped')); waiting.clear(); };
  return worker;
}
const from = <T>(ask: Ask | { sheet: number }): Promise<T> => new Promise<T>((done, fail) => { waiting.set(++count, { done, fail }); ready().postMessage({ n: count, ask }); });
function canvasOf({ picture, originX, originY }: Picture): Canvas {
  const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
  canvas.getContext('2d')!.drawImage(picture, 0, 0);
  picture.close();
  return { canvas, originX, originY };
}
// The parts that move, as one side sees them: drawn once, for every site.
const sheets = new WeakMap<Phaser.Textures.TextureManager, Map<number, Promise<SiteLife['sheet']>>>();
export function sheetOf({ textures }: Phaser.Scene, turn: number): Promise<SiteLife['sheet']> {
  const all = sheets.get(textures) ?? new Map<number, Promise<SiteLife['sheet']>>(), key = `site-parts:${turn}`;
  sheets.set(textures, all);
  let sheet = all.get(turn);
  if (!sheet) {
    all.set(turn, sheet = from<Sheet>({ sheet: turn }).then(({ picture, frames }) => {
      const texture = textures.addCanvas(key, canvasOf({ picture, originX: 0, originY: 0 }).canvas)!;
      for (const [name, [x, y, w, h]] of Object.entries(frames)) texture.add(name, 0, x, y, w, h);
      return { key, frames };
    }));
    sheet.catch(() => all.delete(turn)); // the next site tries again
  }
  return sheet;
}
const kept = new Map<string, { step: number; shot: Drawn }>(); // the last picture of each site from each side: the city's sides come and go
async function draw(key: string, step: number, ask: Ask): Promise<Drawn> {
  const last = kept.get(key);
  if (last?.step === step) return last.shot;
  const { over, jobs, ...own } = await from<Shot>(ask), shot = { ...canvasOf(own), ...(over ? { over: canvasOf(over) } : {}), jobs };
  kept.set(key, { step, shot });
  return shot;
}

let made = 0;
export class BigSite {
  private readonly scene: Phaser.Scene;
  private readonly id: string; private readonly design: string; private readonly turn: number;
  private readonly rect: Rect;
  private readonly tall: number;
  private readonly quick: number | undefined;
  private readonly festive: boolean; // a tree on a square, or the year in golden numbers (shared/city/festiveWorks.ts)
  private readonly takes: number; // seconds, in all
  readonly old: { design: string; turn: number; rect: Rect } | undefined;
  private readonly cranes: { foot: { x: number; y: number }; behind: Phaser.GameObjects.Graphics; load: Phaser.GameObjects.Graphics; luck: number }[];
  private readonly soil: Phaser.GameObjects.Graphics; // till its first picture is there
  private images: Phaser.GameObjects.Image[] = [];
  private textures: string[] = [];
  private jobs: Jobs = {}; // where there is something to do, as the last picture has it
  private life?: SiteLife | undefined;
  private readonly luck: number;
  private readonly own = ++made; // its pictures' names: the old and the new drawing of a city are there together for a moment
  private step = -1;
  private asked = false;
  private gone = false;
  private tint = 0xffffff;

  // rect: its plot in tiles, as this side has it; turn: the picture's; tall: pixels; flat: the ground's depth; old: what is taken down first;
  // quick: a small building, and how many seconds it takes; takes: the same of a large one that isn't in bigWorks.ts.
  constructor(scene: Phaser.Scene, id: string, design: string, turn: number, rect: Rect, tall: number, flat: number, old?: BigSite['old'], quick?: number, takes?: number) {
    this.scene = scene; this.old = old; this.quick = quick; this.takes = quick ?? takes ?? secondsFor(design)!; this.id = id; this.design = design; this.turn = turn; this.rect = rect; this.tall = tall;
    const { x, y, w, h } = rect, c = [iso(x, y), iso(x + w, y), iso(x + w, y + h), iso(x, y + h)];
    this.soil = scene.add.graphics().setDepth(flat + 0.8).fillStyle(0x9a7350).fillPoints(c as Phaser.Math.Vector2[], true).setVisible(!old);
    this.luck = [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) / 997;
    sheetOf(scene, turn).then(sheet => { if (!this.gone) this.life = new SiteLife(scene, id, sheet, design, turn, rect, slicesOf(rect), this.luck); }).catch((err: unknown) => { console.warn('could not draw the machines:', err); });
    this.festive = /^(xmas|newyear)-/.test(design);
    const feet = quick && tall < CRANE ? [] : design in BOWLS ? [{ x: x + 2, y: y + 1 }, { x: x + w - 2, y: y + h * 0.35 }] : [{ x: x + 0.6, y: y + 0.6 }];
    this.cranes = feet.map((foot, i) => ({ foot, luck: i * 0.43, behind: scene.add.graphics().setDepth(foot.x + foot.y - 0.4), load: scene.add.graphics().setDepth(x + w + y + h - 0.4) }));
  }
  get objects(): Phaser.GameObjects.GameObject[] { return [this.soil, ...this.images, ...this.life?.objects ?? [], ...this.cranes.flatMap(c => [c.behind, c.load])]; }

  // Its first picture is there.
  get drawn(): boolean { return this.textures.length > 0; }

  // p: how far along, 0 to 1.
  // tint: the light, which the crane is drawn in: it moves, so it is drawn anew each time.
  update(all: number, tint: number): void {
    const { p, down } = this.quick ? quickAt(all) : workAt(all, !!this.old), { old } = this;
    this.tint = tint;
    const { rect: r, scene } = this, at = iso(r.x + r.w / 2, r.y + r.h / 2), view = scene.cameras.main.worldView, half = (r.w + r.h) * TILE_W / 4;
    const seen = at.x + half > view.left && at.x - half < view.right && at.y + half / 2 > view.top && at.y - half / 2 - this.tall - 60 < view.bottom;
    const seconds = all * this.takes, every = this.quick && scene.cameras.main.zoom > 0.45 ? OFTEN : EVERY, step = Math.floor(seconds / every) * every;
    if (seen && step !== this.step && !this.asked) {
      this.asked = true;
      const side = this.turn % 2, ask = { design: this.design, turn: this.turn, w: (side ? r.h : r.w) / CELL, d: (side ? r.w : r.h) / CELL, p, luck: this.luck, ...(old && down !== undefined ? { old: { design: old.design, turn: old.turn, x: (old.rect.x + old.rect.w / 2 - r.x - r.w / 2) / CELL, z: (old.rect.y + old.rect.h / 2 - r.y - r.h / 2) / CELL, down } } : {}) };
      draw(`${this.id}:${this.turn}:${this.design}`, step, ask).then(shot => { if (!this.gone) this.show(shot); }).catch((err: unknown) => { console.warn('could not draw a building site:', err); })
        .finally(() => { this.step = step; this.asked = false; });
    }
    const drawn = seen && this.textures.length > 0, fells = this.festive && down !== undefined, on = drawn && (fells ? down < 0.84 : p > STEPS.footing[0] && p < 0.985), high = Math.max(70, Math.ceil((fells ? 1 : risen(p).frame) * this.tall / 22) * 22 + 48);
    for (const c of this.cranes) { c.behind.setVisible(on); c.load.setVisible(on); if (on) this.swing(c, high, fells ? 1e5 - seconds : seconds, tint); } // taking down is putting up, backwards
    if (drawn) this.life?.update(p, seconds, this.jobs, tint, this.add, down); else this.life?.show(false);
  }

  // On its own side at once: another side being drawn takes whatever lies loose.
  private readonly add = (objects: Phaser.GameObjects.GameObject[]): void => {
    const on = this.soil.displayList as Phaser.GameObjects.Layer | null;
    if (on?.type === 'Layer') on.add(objects);
  };

  private show({ over, jobs, ...own }: Drawn): void {
    const { scene, images: old, textures: was } = this, turn = was[0]?.endsWith('a') ? 'b' : 'a';
    this.images = []; this.textures = []; this.jobs = jobs;
    this.cut(own, `site:${this.own}:${turn}`, 0);
    if (over) this.cut(over, `site-over:${this.own}:${turn}`, 0.02);
    for (const i of this.images) shade(i, this.tint); // in the light there is
    this.add(this.images);
    this.soil.setVisible(false);
    for (const i of old) i.destroy();
    for (const name of was) scene.textures.remove(name);
  }
  // In the slices the building will stand in, this much before them.
  private cut({ canvas, originX, originY }: Canvas, name: string, lift: number): void {
    const { scene, rect: r } = this, at = iso(r.x + r.w / 2, r.y + r.h / 2), left = at.x - originX / SHARP, top = at.y - originY / SHARP, half = TILE_W / 2;
    if (scene.textures.exists(name)) scene.textures.remove(name);
    const texture = scene.textures.addCanvas(name, canvas)!, slices = slicesOf(r), to = (across: number) => Math.round(originX + (across * half - at.x) * SHARP);
    slices.forEach((s, n) => {
      const a = n ? to(s.from) : 0, b = n < slices.length - 1 ? to(s.to) : canvas.width;
      texture.add(n, 0, a, 0, b - a, canvas.height);
      this.images.push(scene.add.image(left + a / SHARP, top, name, n).setOrigin(0).setScale(1 / SHARP).setDepth(s.depth + lift));
    });
    this.textures.push(name);
  }

  // One crane at its work (shared/city/siteWork.ts): it fetches a load from the pile by the fence and sets it down where they build.
  private swing({ foot, behind, load, luck }: BigSite['cranes'][number], high: number, seconds: number, tint: number): void {
    const [YELLOW, CABLE, CONCRETE, RUST, WHITE, GLASS] = COLOURS.map(c => through(c, tint)) as [number, number, number, number, number, number];
    const g = behind.clear(), l = load.clear(), f = iso(foot.x, foot.y), top = f.y - high, { x, y, w, h } = this.rect, reach = Math.max(5, Math.min(13, (w + h) * 0.48)), now = lift(seconds, luck);
    const deck = this.jobs.deck, spots = deck?.spots ?? [], to = spots.length ? this.place(spots[now.n % spots.length]!) : { x: x + w * (0.35 + 0.3 * (now.n * 0.37 % 1)), y: y + h * (0.35 + 0.3 * (now.n * 0.61 % 1)) };
    const polar = (p: Point) => ({ turn: Math.atan2(p.y - foot.y, p.x - foot.x), out: Math.max(1.6, Math.min(reach - 0.8, Math.hypot(p.x - foot.x, p.y - foot.y))) }), from = polar({ x: x + 1.2, y: y + h - 0.8 }), work = polar(to);
    const turn = from.turn + (Math.atan2(Math.sin(work.turn - from.turn), Math.cos(work.turn - from.turn))) * now.round, out = from.out + (work.out - from.out) * now.round;
    const tip = iso(Math.cos(turn) * reach, Math.sin(turn) * reach), tail = iso(-Math.cos(turn) * reach * 0.34, -Math.sin(turn) * reach * 0.34);
    g.fillStyle(CONCRETE).fillEllipse(f.x, f.y, 16, 8);
    g.lineStyle(1.3, YELLOW, 1).lineBetween(f.x - 3.5, f.y, f.x - 3.5, top).lineBetween(f.x + 3.5, f.y, f.x + 3.5, top).lineStyle(0.9, YELLOW, 1);
    for (let z = 0; z < high - 7; z += 7) g.lineBetween(f.x - 3.5, f.y - z, f.x + 3.5, f.y - z - 7).lineBetween(f.x + 3.5, f.y - z, f.x - 3.5, f.y - z - 7);
    // Its arm: two rails and the rods between them.
    const arm = (to: { x: number; y: number }, n: number) => { l.lineStyle(1.2, YELLOW, 1).lineBetween(f.x, top, f.x + to.x, top + to.y).lineBetween(f.x, top - 5, f.x + to.x, top + to.y - 5).lineStyle(0.8, YELLOW, 1); for (let i = 0; i < n; i++) l.lineBetween(f.x + to.x * i / n, top + to.y * i / n, f.x + to.x * (i + 0.5) / n, top + to.y * (i + 0.5) / n - 5).lineBetween(f.x + to.x * (i + 0.5) / n, top + to.y * (i + 0.5) / n - 5, f.x + to.x * (i + 1) / n, top + to.y * (i + 1) / n); };
    arm(tip, Math.round(reach * 1.6)); arm(tail, 3);
    l.lineStyle(0.8, CABLE, 1).lineBetween(f.x, top - 24, f.x + tip.x * 0.75, top + tip.y * 0.75 - 5).lineBetween(f.x, top - 24, f.x + tail.x * 0.9, top + tail.y * 0.9 - 5);
    l.lineStyle(1.6, YELLOW, 1).lineBetween(f.x - 2, top, f.x, top - 24).lineBetween(f.x + 2, top, f.x, top - 24);
    l.fillStyle(CONCRETE).fillRect(f.x + tail.x - 4, top + tail.y - 3, 8, 9).fillStyle(WHITE).fillRect(f.x - 4, top - 2, 9, 8).fillStyle(GLASS).fillRect(f.x, top, 5, 4);
    const hook = iso(Math.cos(turn) * out, Math.sin(turn) * out), hx = f.x + hook.x, hy = top + hook.y, floor = now.round > 0.5 && deck ? deck.up * UP : 0, drop = 14 + now.down * Math.max(0, high - floor - 14 - (now.loaded ? 3 : 8));
    l.lineStyle(0.8, CABLE, 1).lineBetween(hx, hy, hx, hy + drop - 5).fillStyle(YELLOW).fillRect(hx - 1.5, hy + drop - 7, 3, 3);
    if (now.loaded) l.lineBetween(hx, hy + drop - 5, hx - 6, hy + drop).lineBetween(hx, hy + drop - 5, hx + 6, hy + drop).fillStyle(RUST).fillRect(hx - 8, hy + drop, 16, 2.5);
  }
  // A place of the model, in tiles as this side has them.
  private place({ x, z }: { x: number; z: number }): Point { const { rect: r, turn } = this, a = turn * Math.PI / 2, s = Math.sin(a), c = Math.cos(a); return { x: r.x + r.w / 2 + (x * c + z * s) * CELL, y: r.y + r.h / 2 + (z * c - x * s) * CELL }; }

  destroy(): void {
    this.gone = true;
    for (const o of this.objects) o.destroy();
    this.images = [];
    this.life = undefined;
    for (const name of this.textures.splice(0)) this.scene.textures.remove(name);
  }
  // It stands: its pictures aren't needed any more.
  done(): void { for (const k of kept.keys()) if (k.startsWith(this.id + ':')) kept.delete(k); this.destroy(); }
}
