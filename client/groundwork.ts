// Before a building goes up, its land is made ready, so you can watch that too:
//
//   1. way:    road, path and bridge tiles drop into place, from the far end
//              (where the town already is) towards the lot; whatever grows
//              there is cut down just ahead of them
//   2. clear:  the trees, bushes and boulders on the lot go
//   3. fill:   water on the lot is filled in, from the shore inwards
//
// A phase with nothing to do is skipped and the others take its time.
//
// Like a Construction, this only draws a progress from 0 to 1 that the scene
// keeps. What stands where follows from that number alone, so the town can be
// redrawn half way and a new Groundwork carries on. Dust, leaves and splashes
// are extras: they play as progress passes them, never for what's already done.

import * as Phaser from 'phaser';
import { depthOf, iso } from './iso.ts';
import { puff } from './construction.ts';
import type { Rect } from '../shared/town.ts';

type Drawn = Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;

export type GroundPlan = {
  lot: Rect; // tiles being prepared
  felled: { x: number; y: number; image: Phaser.GameObjects.Image; big: boolean }[]; // wild things that go; big = trees, boulders
  fills: { x: number; y: number; objects: Drawn[] }[]; // filled-land patches over water
  way: { x: number; y: number; bridge: boolean; raised?: boolean; objects: Drawn[] }[]; // new road, path and bridge tiles
};

export const GROUNDWORK_SECONDS = 12;

// How much of the work each thing is, and the least time it needs to be seen
// (as a share of the whole). When there's a lot to do, neighbours overlap.
const EFFORT = {
  tree: { work: 2.5, least: 0.1 },
  plant: { work: 0.6, least: 0.02 },
  road: { work: 1, least: 0.04 },
  bridge: { work: 2, least: 0.08 },
  fill: { work: 1.5, least: 0.07 },
};
const DROP_TIME = 0.035; // a road tile or plank falling into place (~0.4 s)
const BLOW_TIME = 0.035; // one axe blow (~0.4 s)
const STAY = 0.08; //     the least time the crew works in one place (~1 s)
const TIP_AT = 0.6; //   share of a tree's time when it starts to tip over...
const DOWN_AT = 0.85; // ...and when it hits the ground, and fades

const EARTH = 0x8a6440;
const DUST = 0xcdbb9a;
const LEAF = 0x6fa04a;
const CHIPS = 0xb3ab9c;
const WATER = 0xd8f1fb;

type Tile = { x: number; y: number };
type Task = 'chop' | 'fill' | 'lay';

type Job = Tile & {
  task: Task;
  overWater: boolean; // a bridge or filled tile: nobody can walk on it before it's done
  effort: { work: number; least: number };
  from: number; // progress when it starts...
  to: number; //   ...and is done
  draw: (job: Job, p: number) => void; // show it as it is at progress p
  plan: (job: Job) => void; //            put its dust and splashes on the timetable
};

export class Groundwork {
  private jobs: Job[] = [];
  private stops: { job: Job; until: number }[] = []; // where the crew works, one after the other
  private extras: { at: number; play: () => void }[] = [];
  private nextExtra = 0;
  private last: number | null = null; // progress at the last update
  private effects = new Set<Phaser.GameObjects.Graphics>(); // splashes and clods in the air

  private scene: Phaser.Scene;

  constructor(scene: Phaser.Scene, plan: GroundPlan) {
    this.scene = scene;

    const way = wayOrder(plan.way, plan.lot);
    const onWay = new Set(way.map(key));
    const inTheWay = plan.felled.filter((f) => onWay.has(key(f)));
    const onLot = plan.felled.filter((f) => !onWay.has(key(f)));
    const arrival = way.at(-1) ?? plan.lot; // where the crew comes onto the lot

    const lay = (t: typeof way[number]) => [...inTheWay.filter((f) => key(f) === key(t)).map((f) => this.fell(f)), this.lay(t)];
    const raised = way.filter(t => t.raised).flatMap(lay);
    const phases = [
      way.filter(t => !t.raised).flatMap(lay),
      raised, // keep the link usable before raising the deck
      nearestFirst(onLot, arrival).map((f) => this.fell(f)),
      fillOrder(plan.fills, plan.lot, arrival).map((f) => this.fill(f)),
    ];

    // Long phases get more time, but not so much that a short one is a blink.
    const weight = (jobs: Job[]) => Math.sqrt(jobs.reduce((sum, j) => sum + j.effort.work, 0));
    const total = phases.reduce((sum, jobs) => sum + weight(jobs), 0);
    let start = 0;
    for (const jobs of phases) {
      if (jobs.length === 0) continue;
      const share = weight(jobs) / total;
      this.schedule(jobs, start, share, jobs === raised);
      start += share;
    }

    this.planStops();
    for (const job of this.jobs) job.plan(job);
    this.extras.sort((a, b) => a.at - b.at);
  }

  // Show the land at this progress (0 to 1; below 0 nothing has begun). True once it's ready.
  update(progress: number): boolean {
    const p = Math.min(1, progress);
    for (const job of this.jobs) job.draw(job, p);

    // Only what happened since the last update: a fresh Groundwork that
    // starts half way skips everything before.
    const first = this.last === null;
    while (this.nextExtra < this.extras.length && this.extras[this.nextExtra]!.at <= p) {
      const extra = this.extras[this.nextExtra++]!;
      if (!first && p - extra.at < 0.05) extra.play(); // not after a long pause (a hidden tab) either
    }
    this.last = p;
    return p >= 1;
  }

  // The bridge and filled tiles not laid yet at this progress: workers can't
  // cross them, and wait at the last finished tile (see TownScene.mayStep).
  unlaid(progress: number): Tile[] {
    return this.jobs.filter((j) => j.overWater && j.to > progress).map(({ x, y }) => ({ x, y }));
  }

  // Where the crew works now; null before it starts and once it's done.
  job(progress: number): { x: number; y: number; task: Task } | null {
    if (progress < 0 || progress >= 1) return null;
    const now = this.stops.find((s) => s.until > progress) ?? this.stops.at(-1);
    return now ? { x: now.job.x, y: now.job.y, task: now.job.task } : null;
  }

  destroy(): void {
    for (const g of this.effects) {
      this.scene.tweens.killTweensOf(g);
      g.destroy();
    }
    this.effects.clear();
    this.jobs = [];
    this.stops = [];
    this.extras = [];
  }

  // ---------- the timetable ----------

  // One after the other over `share` of the time. A job with less than it
  // needs starts early, while the ones before it are still going on.
  private schedule(jobs: Job[], start: number, share: number, wait: boolean): void {
    const total = jobs.reduce((sum, j) => sum + j.effort.work, 0);
    let done = 0;
    for (const job of jobs) {
      const from = start + (share * done) / total;
      done += job.effort.work;
      job.to = start + (share * done) / total;
      job.from = Math.max(wait ? start : 0, Math.min(from, job.to - job.effort.least));
      this.jobs.push(job);
    }
  }

  // The crew is off to the next job as soon as a tree tips or a tile is down.
  // With a lot to do that would be all running and no work, so it stays a
  // moment at each stop, and what's done meanwhile is close by anyway.
  private planStops(): void {
    const ends = this.jobs
      .map((job) => ({ job, until: job.task === 'chop' ? job.from + (job.to - job.from) * DOWN_AT : job.to }))
      .sort((a, b) => a.until - b.until);
    let last = 0;
    for (const stop of ends) {
      if (stop.until - last < STAY) continue;
      this.stops.push(stop);
      last = stop.until;
    }
    if (this.stops.length === 0 && ends.length > 0) this.stops.push(ends.at(-1)!);
  }

  private at(progress: number, play: () => void): void {
    this.extras.push({ at: progress, play });
  }

  // ---------- felling ----------

  private fell(f: GroundPlan['felled'][number]): Job {
    if (!f.big) return this.pullUp(f);
    return isLow(f.image) ? this.breakUp(f) : this.chop(f);
  }

  // A tree shakes at every blow, tips over and fades.
  private chop({ x, y, image }: GroundPlan['felled'][number]): Job {
    const was = { angle: image.angle, alpha: image.alpha };
    const side = (x * 7 + y * 13) % 2 === 0 ? 1 : -1; // which way it falls
    const depth = image.depth + 0.6;
    const size = image.displayHeight;
    const blows = (job: Job) => Math.max(2, Math.round(((job.to - job.from) * TIP_AT) / BLOW_TIME));
    return {
      x, y, task: 'chop', overWater: false, effort: EFFORT.tree, from: 0, to: 0,
      draw: (job, p) => {
        const k = share(p, job.from, job.to);
        let lean = 0;
        if (k > 0 && k < TIP_AT) {
          const sinceBlow = ((k / TIP_AT) * blows(job)) % 1;
          lean = 5 * side * Math.exp(-4 * sinceBlow) * Math.cos(sinceBlow * 18);
        } else if (k >= TIP_AT) {
          const fall = share(k, TIP_AT, DOWN_AT);
          lean = side * 84 * fall * fall * fall; // slowly at first, like a real one
        }
        image.setAngle(was.angle + lean).setVisible(k < 1).setAlpha(was.alpha * (1 - share(k, DOWN_AT, 1)));
      },
      plan: (job) => {
        const length = job.to - job.from;
        for (let i = 0; i < blows(job); i++) {
          this.at(job.from + (length * TIP_AT * i) / blows(job), () => this.leaves(image.x, image.y - size * 0.4, depth, 3));
        }
        this.at(job.from + length * DOWN_AT, () => {
          for (const d of [0.1, 0.3, 0.5]) puff(this.scene, image.x + side * size * d, image.y, depth, DUST, 6, 600);
          this.leaves(image.x + side * size * 0.4, image.y - 6, depth, 8);
        });
      },
    };
  }

  // A boulder (or a stump) jolts and gets smaller with every blow, until it's rubble.
  private breakUp({ x, y, image }: GroundPlan['felled'][number]): Job {
    const was = { x: image.x, scaleX: image.scaleX, scaleY: image.scaleY };
    const blows = (job: Job) => Math.max(3, Math.round((job.to - job.from) / BLOW_TIME));
    return {
      x, y, task: 'chop', overWater: false, effort: EFFORT.tree, from: 0, to: 0,
      draw: (job, p) => {
        const k = share(p, job.from, job.to);
        const hits = k > 0 ? Math.floor(k * blows(job)) : 0;
        const sinceBlow = (k * blows(job)) % 1;
        const left = 1 - 0.6 * (hits / blows(job));
        const jolt = k > 0 && k < 1 ? Math.exp(-6 * sinceBlow) * Math.cos(sinceBlow * 20) : 0;
        image.setX(was.x + jolt).setScale(was.scaleX * left, was.scaleY * left).setVisible(k < 1);
      },
      plan: (job) => {
        for (let i = 1; i <= blows(job); i++) {
          const size = i === blows(job) ? 1.2 : 0.6;
          this.at(job.from + ((job.to - job.from) * i) / blows(job), () => puff(this.scene, was.x, image.y - 3, image.depth + 0.6, CHIPS, 6, 450, size));
        }
      },
    };
  }

  // A bush or flower is just pulled up: a little stretch, and gone.
  private pullUp({ x, y, image }: GroundPlan['felled'][number]): Job {
    const was = { scaleX: image.scaleX, scaleY: image.scaleY };
    return {
      x, y, task: 'chop', overWater: false, effort: EFFORT.plant, from: 0, to: 0,
      draw: (job, p) => {
        const k = share(p, Math.max(job.from, job.to - EFFORT.plant.least), job.to);
        const s = k < 0.5 ? 1 + k * 0.5 : 2.5 * (1 - k); // up to 1.25, then down to nothing
        image.setScale(was.scaleX * s, was.scaleY * s).setVisible(k < 1);
      },
      plan: (job) => this.at(job.to - EFFORT.plant.least / 2, () => puff(this.scene, image.x, image.y - 2, image.depth + 0.6, LEAF, 5, 400, 0.7)),
    };
  }

  // ---------- laying and filling ----------

  // Road and path tiles drop in whole; a bridge comes plank by plank.
  private lay({ x, y, bridge, objects }: GroundPlan['way'][number]): Job {
    const parts = objects.map((obj) => ({ obj, y: obj.y, alpha: obj.alpha }));
    const landing = (job: Job, i: number) =>
      bridge ? job.from + DROP_TIME + ((job.to - job.from - DROP_TIME) * (i + 1)) / parts.length : job.to;
    return {
      x, y, task: 'lay', overWater: bridge, effort: bridge ? EFFORT.bridge : EFFORT.road, from: 0, to: 0,
      draw: (job, p) => parts.forEach(({ obj, y: restY, alpha }, i) => {
        const land = landing(job, i);
        const k = share(p, Math.max(job.from, land - DROP_TIME), land);
        obj.setVisible(k > 0).setAlpha(alpha * Math.min(1, k * 4));
        obj.y = restY - 14 * (1 - bounce(k));
      }),
      plan: (job) => {
        const p = middle({ x, y });
        // It first touches down before the little bounce at the end.
        const touch = DROP_TIME * (1 - FIRST_TOUCH);
        if (!bridge) this.at(job.to - touch, () => puff(this.scene, p.x, p.y, depthOf(x, y) + 0.4, DUST, 3, 400, 0.8));
        else parts.forEach((_, i) => this.at(landing(job, i) - touch, () => this.splash(p.x, p.y + 3, depthOf(x, y) + 0.4, 2)));
      },
    };
  }

  // Earth is thrown in, then the new land comes up out of the water.
  private fill({ x, y, objects }: GroundPlan['fills'][number]): Job {
    const parts = objects.map((obj) => ({ obj, y: obj.y, alpha: obj.alpha }));
    // However long the job is, the patch itself takes the last bit of it.
    const rise = (job: Job) => Math.max(job.from, job.to - EFFORT.fill.least * 0.6);
    return {
      x, y, task: 'fill', overWater: true, effort: EFFORT.fill, from: 0, to: 0,
      draw: (job, p) => {
        const k = share(p, rise(job), job.to);
        for (const part of parts) {
          part.obj.setVisible(k > 0).setAlpha(part.alpha * Math.min(1, k * 2));
          part.obj.y = part.y + 4 * (1 - k) - 2 * Math.sin(k * Math.PI); // a bit too high, then it settles
        }
      },
      plan: (job) => {
        const p = middle({ x, y });
        const depth = depthOf(x, y) + 0.6;
        const clods = Math.max(3, Math.min(6, Math.round((job.to - job.from) / 0.03)));
        for (let i = 0; i < clods; i++) {
          const at = job.from + ((rise(job) - job.from) * i) / clods;
          this.at(at, () => this.throwEarth(p.x + (i % 3 - 1) * 6, p.y + (i % 2) * 3 - 1, depth));
        }
        this.at(job.to, () => puff(this.scene, p.x, p.y, depth, DUST, 3, 500, 0.9));
      },
    };
  }

  // ---------- effects ----------

  // A drawing that moves for a moment and is then thrown away.
  private effect(depth: number, duration: number, draw: (g: Phaser.GameObjects.Graphics, t: number) => void, done?: () => void): void {
    const g = this.scene.add.graphics().setDepth(depth);
    this.effects.add(g);
    this.scene.tweens.add({
      targets: g, duration, alpha: { from: 1, to: 1 },
      onUpdate: (tween) => {
        g.clear();
        draw(g, tween.progress);
      },
      onComplete: () => {
        this.effects.delete(g);
        g.destroy();
        done?.();
      },
    });
  }

  // Leaves that flutter down.
  private leaves(x: number, y: number, depth: number, count: number): void {
    const bits = Array.from({ length: count }, () => ({
      dx: (Math.random() - 0.5) * 16, dy: (Math.random() - 0.5) * 10, sway: Math.random() * 6, color: Math.random() < 0.5 ? LEAF : 0x8fbf5a,
    }));
    this.effect(depth, 800, (g, t) => {
      for (const b of bits) {
        g.fillStyle(b.color, 1 - t * t);
        g.fillEllipse(x + b.dx * (1 + t) + Math.sin(t * 9 + b.sway) * 2, y + b.dy + t * 18, 2.6, 1.6);
      }
    });
  }

  private throwEarth(x: number, y: number, depth: number): void {
    const side = Math.random() < 0.5 ? -1 : 1;
    this.effect(depth, 320, (g, t) => {
      const cx = x + side * 14 * (1 - t), cy = y - 34 * (1 - t * t); // thrown in an arc
      g.fillStyle(EARTH).fillEllipse(cx, cy, 7, 5);
      g.fillStyle(0x6e4d2f).fillEllipse(cx + 1, cy + 1, 4, 2.5);
    }, () => this.splash(x, y, depth, 5));
  }

  // Drops fly up, a ring spreads.
  private splash(x: number, y: number, depth: number, drops: number): void {
    this.effect(depth, 480, (g, t) => {
      g.lineStyle(1, WATER, 0.9 * (1 - t)).strokeEllipse(x, y, 6 + 16 * t, 3 + 8 * t);
      g.fillStyle(WATER, 1 - t * t);
      for (let i = 0; i < drops; i++) {
        const out = ((i + 0.5) / drops - 0.5) * 20;
        g.fillCircle(x + out * t, y - 44 * t * (1 - t) * (1.2 - Math.abs(out) / 20), 1.3);
      }
    });
  }
}

// ---------- in which order ----------

const key = (t: Tile) => `${t.x},${t.y}`;
const middle = (t: Tile) => iso(t.x + 0.5, t.y + 0.5);
const apart = (a: Tile, b: Tile) => Math.hypot(a.x - b.x, a.y - b.y);

// Always on to the nearest one left, so the crew never runs to and fro.
function nearestFirst<T extends Tile>(tiles: T[], start: Tile): T[] {
  const left = [...tiles];
  const order: T[] = [];
  let here = start;
  while (left.length > 0) {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (apart(left[i]!, here) < apart(left[best]!, here)) best = i;
    const [next] = left.splice(best, 1);
    order.push(next!);
    here = next!;
  }
  return order;
}

// The way starts at the town it joins, which is its end furthest from the lot.
function wayOrder<T extends Tile>(way: T[], lot: Rect): T[] {
  const toLot = (t: Tile) => apart(t, { x: lot.x + (lot.w - 1) / 2, y: lot.y + (lot.h - 1) / 2 });
  const start = [...way].sort((a, b) => toLot(b) - toLot(a))[0];
  return start ? nearestFirst(way, start) : [];
}

// From the shore inwards: first the tiles next to dry land on the lot, then
// the ones next to those... A lot that's all water starts where the way arrives.
function fillOrder<T extends Tile>(fills: T[], lot: Rect, arrival: Tile): T[] {
  let left = [...fills];
  const wet = new Set(left.map(key));
  const inLot = (t: Tile) => t.x >= lot.x && t.y >= lot.y && t.x < lot.x + lot.w && t.y < lot.y + lot.h;
  const isShore = (t: Tile) =>
    [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const n = { x: t.x + dx!, y: t.y + dy! };
      return inLot(n) && !wet.has(key(n));
    });

  const order: T[] = [];
  while (left.length > 0) {
    const here = order.at(-1) ?? arrival;
    let ring = left.filter(isShore);
    if (ring.length === 0) ring = nearestFirst(left, here).slice(0, 1);
    for (const t of nearestFirst(ring, here)) {
      order.push(t);
      wet.delete(key(t));
    }
    left = left.filter((t) => wet.has(key(t)));
  }
  return order;
}

// ---------- small helpers ----------

// The plan only says "big"; a boulder or a stump that tips over like a tree
// looks silly, so ask the picture's name.
function isLow(image: Phaser.GameObjects.Image): boolean {
  return /rock|stone|boulder|stump|log/i.test(`${image.texture.key} ${image.frame.name}`);
}

// How far p is between from and to, 0 to 1.
function share(p: number, from: number, to: number): number {
  if (p >= to) return 1; // also when from === to
  return p <= from ? 0 : (p - from) / (to - from);
}

// Falls, touches down, hops once and stays: 0 = up in the air, 1 = in place.
const FIRST_TOUCH = 0.6;
function bounce(k: number): number {
  if (k < FIRST_TOUCH) return (k / FIRST_TOUCH) ** 2;
  const hop = (k - FIRST_TOUCH) / (1 - FIRST_TOUCH);
  return 1 - 0.25 * 4 * hop * (1 - hop);
}
