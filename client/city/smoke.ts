// The smoke over the chimneys (docs/land.md). shared/city/chimneys.ts says which smoke and when; here each puff rises,
// grows, leans with the wind and fades. Only over what is in view, and nothing of it is kept.
import type * as Phaser from 'phaser';
import type { Light } from '../../shared/daylight.ts';
import { noise } from '../../shared/noise.ts';
import { smoking, STACKS, type Stack } from '../../shared/city/chimneys.ts';
import type { CityView } from '../../shared/city/view.ts';
import { iso } from '../iso.ts';
import { softDot, through } from './night.ts';
import type { Side } from './side.ts';

export const LIFE = 6, EVERY = 0.2, RISE = 88, FROM = 0.28; // seconds a puff lives, and between two; how high it gets in pixels, for a plume of 1; from this zoom on
export const GREY = 0xc3c7cd, WHITE = 0xffffff;
const MARGIN = 160;
const FEW = matchMedia('(prefers-reduced-motion: reduce)');

export type Puff = { image?: Phaser.GameObjects.Image; age: number; way: number; thick: number }; // way: its own drift, -1 to 1
type Chimney = { site: string; seed: number; stack: Stack; top: [number, number, number]; puffs: Puff[]; next: number; seen: boolean };
export type Puffed = { at: { x: number; y: number }; up: number; dx: number; dy: number; size: number; alpha: number; colour: number; faces?: { x: number; y: number } }; // for the live turn: faces: a lamp, seen only from where it points; dx, dy: from the chimney's top, in pixels

export class Smoke {
  private readonly scene: Phaser.Scene;
  private chimneys: Chimney[] = [];
  private readonly spots = new Map<string, { x: number; y: number }>(); // the middle of each plot, in tiles
  private readonly worked = new Map<string, number>(); // when an agent last worked there
  private readonly spare: Phaser.GameObjects.Image[] = [];
  private clock = 0;
  private side?: Side;

  constructor(scene: Phaser.Scene, view: CityView) { this.scene = scene; this.setCity(view); }

  setCity(view: CityView): void {
    const old = new Map(this.chimneys.map(c => [c.site + c.top, c]));
    this.spots.clear();
    this.chimneys = view.sites.flatMap(({ id, design, rect: r }) => {
      const stack = STACKS[design];
      if (!stack) return [];
      this.spots.set(id, { x: (r.x + r.w / 2) * 3, y: (r.y + r.h / 2) * 3 });
      return stack.at.map((top): Chimney => { const had = old.get(id + top); old.delete(id + top); return had ?? { site: id, seed: r.x * 1000 + r.y, stack, top, puffs: [], next: 0, seen: false }; });
    });
    for (const c of old.values()) this.clear(c);
  }

  // Onto the side in view: a side takes what is on it when it goes, and a hidden one shows nothing.
  onto(side: Side): void {
    if (side === this.side) return;
    this.side = side;
    side.take([...this.spare, ...this.chimneys.flatMap(c => c.puffs.flatMap(p => p.image ? [p.image] : []))]);
  }

  // busy: where agents work now. clock: seconds of the day, so that it is the same for everybody looking.
  update(dt: number, side: Side, cam: Phaser.Cameras.Scene2D.Camera, light: Light, wind: number, busy: ReadonlyMap<string, unknown>, clock: number, closed: (id: string) => boolean): void {
    this.onto(side);
    this.clock += dt;
    for (const id of busy.keys()) this.worked.set(id, this.clock);
    const { worldView: v, zoom } = cam, pace = FEW.matches ? 0.3 : 1;
    for (const c of this.chimneys) {
      const q = side.by.point(this.spots.get(c.site)!), foot = iso(q.x, q.y); // looked up only where it can be seen
      const near = zoom > FROM && foot.x > v.x - MARGIN * 2 && foot.x < v.right + MARGIN && foot.y > v.y - MARGIN && foot.y < v.bottom + MARGIN * 2.5, at = near && !closed(c.site) ? side.structures.topOf(c.site, c.top) : undefined;
      if (!at) { if (c.seen) this.clear(c); continue; }
      const now = smoking(c.stack, c.seed, this.clock - (this.worked.get(c.site) ?? -Infinity), clock), add = (age: number, thick: number) => { c.puffs.push({ age, thick, way: Math.random() * 2 - 1 }); };
      // Come into view: it has smoked for a while.
      if (!c.seen) { c.seen = true; if (now) for (let a = LIFE - EVERY; a > 0; a -= EVERY) add(a, now); c.next = EVERY * noise(c.seed, 2, 642); }
      c.next -= dt * pace;
      if (c.next <= 0) { c.next = EVERY * (0.8 + Math.random() * 0.4); if (now) add(0, now); }
      const colour = through(c.stack.steam ? WHITE : GREY, light.tint);
      c.puffs = c.puffs.filter(p => {
        p.age += dt * pace;
        if (!p.image && !this.spare.length) { const made = this.scene.add.image(0, 0, softDot(this.scene)); side.take([made]); this.spare.push(made); }
        const image = p.image ??= this.spare.pop()!.setVisible(true).setData('light', 1);
        if (p.age >= LIFE) { this.spare.push(image.setVisible(false)); return false; }
        const { x, y, size, alpha } = shapeOf(p, c.stack.big * at.size, wind);
        image.setPosition(at.x + x, at.y + y).setDisplaySize(size, size).setAlpha(alpha * at.alpha).setTint(colour).setDepth(at.depth + 0.35);
        return true;
      });
    }
  }

  private clear(c: Chimney): void {
    c.seen = false;
    for (const { image } of c.puffs.splice(0)) if (image) this.spare.push(image.setVisible(false));
  }

  // Those on the screen as they are, for the live turn.
  puffs(wind: number, light: Light, side: Side): Puffed[] {
    return this.chimneys.flatMap(c => {
      if (!c.seen) return [];
      const spot = side.structures.topOf(c.site, c.top);
      if (!spot) return [];
      const at = side.by.back(spot.tile), colour = through(c.stack.steam ? WHITE : GREY, light.tint);
      return c.puffs.map(p => { const { x, y, size, alpha } = shapeOf(p, c.stack.big * spot.size, wind); return { at, up: spot.up, dx: x, dy: y, size, alpha, colour }; });
    });
  }
}

// Fast and narrow at first, then slower, wide and thin. In wind it leans over and rises less.
export function shapeOf({ age, way, thick }: Puff, big: number, wind: number): { x: number; y: number; size: number; alpha: number } {
  const t = age / LIFE, rise = 1 - (1 - t) ** 1.4;
  return { x: big * (wind * (22 * t + 95 * t * t) + way * (1 + 7 * t)), y: -2 - RISE * big * rise * (1 - 0.35 * wind), size: big * (11 + 54 * t), alpha: thick * 0.9 * Math.min(1, t * 16) * (1 - t) };
}
