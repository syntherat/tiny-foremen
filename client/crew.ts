// The builders: two or three little people in yellow hard hats who cut down
// trees, fill in water, lay roads and put up buildings. They are part of the
// scenery, not Claude's agents, so they're smaller than the workers and have no
// name tag, bubble or team ring.
//
//   update(dt, job)  -> each runs to its own spot by the job, and works there
//   update(dt, null) -> stand and wait
//   leave()          -> walk off a few tiles and fade; keep calling update until `gone`

import * as Phaser from 'phaser';
import { depthOf, iso } from './iso.ts';
import { idleKey, TOWARDS_YOU, workerSprite } from './art.ts';
import { HEADS } from './heads.ts';
import { puff } from './construction.ts';
import type { Point } from '../shared/town.ts';

export type CrewJob = { x: number; y: number; task: 'chop' | 'fill' | 'lay' | 'build' };

const SIZE = 0.68; //        next to a worker's 1 (and a subagent's 0.8)
const SPEED = 6; //          tiles per second, at least...
const TRIP_SECONDS = 0.4; // ...but no run takes much longer than this, so they keep up
const LEAVE_TILES = 4;
const LEAVE_SECONDS = 1.6;
const SWING_FRAME = 4; // of the Pickup animation: bent down, the blow lands

const DUST: Record<CrewJob['task'], number> = { chop: 0xe0bd86, fill: 0x8a6440, lay: 0xcdbb9a, build: 0xcdbb9a };

// Where each one stands around a tree or a building, in tiles from the middle
// of the tile: on the near sides, so what they work on doesn't hide them.
const AROUND: Point[] = [{ x: 0.85, y: 0.05 }, { x: 0.05, y: 0.85 }, { x: 0.75, y: 0.75 }];
// And for roads and filling: [back, sideways]. On what's already done, side
// by side, because the other side may be water.
const BEHIND: [number, number][] = [[0.8, 0.32], [0.8, -0.32], [1.35, 0]];

type Builder = {
  root: Phaser.GameObjects.Container;
  figure: Phaser.GameObjects.Sprite;
  tool: Phaser.GameObjects.Graphics;
  hat: Phaser.GameObjects.Graphics;
  pos: Point; //    feet, in tiles
  target: Point; // where it's going
  speed: number;
  facing: number; // 0-7, see art.ts
  look: string; //  the animation or still it shows now
  swung: boolean; // this bend has made its dust
};

export class Crew {
  private builders: Builder[];
  private job: CrewJob | null = null;
  private cameFrom: Point; // the middle of the tile they worked on before this one
  private leaving = 0; // seconds left of walking off; 0 = not leaving
  private left = false;

  private scene: Phaser.Scene;

  // `size`: how many builders, 1 to 3.
  constructor(scene: Phaser.Scene, start: Point, size = 3) {
    this.scene = scene;
    this.cameFrom = { x: start.x + 0.5, y: start.y + 0.5 };
    this.builders = AROUND.slice(0, size).map((spot) => {
      const pos = { x: start.x + spot.x, y: start.y + spot.y };
      const shadow = scene.add.graphics().fillStyle(0x000000, 0.18).fillEllipse(0, 0, 13, 6);
      const figure = workerSprite(scene).setTint(0xffd2a1); // an orange work vest, more or less
      const tool = scene.add.graphics();
      const hat = hardHat(scene);
      const root = scene.add.container(0, 0, [shadow, tool, figure, hat]).setScale(SIZE);
      return { root, figure, tool, hat, pos, target: { ...pos }, speed: SPEED, facing: TOWARDS_YOU, look: '', swung: false };
    });
    this.draw();
  }

  get gone(): boolean {
    return this.left;
  }

  update(dt: number, job: CrewJob | null): void {
    if (this.left) return;
    if (this.leaving > 0) {
      this.leaving -= dt;
      if (this.leaving <= 0) return this.destroy();
      for (const b of this.builders) b.root.setAlpha(Math.min(1, this.leaving / (LEAVE_SECONDS * 0.6)));
    } else if (job?.x !== this.job?.x || job?.y !== this.job?.y || job?.task !== this.job?.task) {
      this.start(job);
    }
    for (const b of this.builders) this.walk(b, dt);
    this.draw();
  }

  // Off the way they came, or just ahead if they never went anywhere.
  leave(): void {
    if (this.left || this.leaving > 0) return;
    this.leaving = LEAVE_SECONDS;
    const here = this.job ? middle(this.job) : this.builders[0]!.pos;
    const way = towards(here, this.cameFrom);
    this.job = null;
    for (const b of this.builders) {
      this.send(b, { x: b.pos.x + way.x * LEAVE_TILES, y: b.pos.y + way.y * LEAVE_TILES });
      b.speed = LEAVE_TILES / LEAVE_SECONDS;
    }
  }

  destroy(): void {
    for (const b of this.builders) b.root.destroy();
    this.builders = [];
    this.left = true;
  }

  // ---------- inside ----------

  private start(job: CrewJob | null): void {
    if (this.job) this.cameFrom = middle(this.job);
    this.job = job && { ...job };
    if (!job) {
      for (const b of this.builders) this.send(b, b.pos); // stop here
      return;
    }
    const at = middle(job);
    const back = towards(at, this.cameFrom);
    this.builders.forEach((b, i) => {
      if (job.task === 'chop' || job.task === 'build') {
        this.send(b, { x: job.x + 0.5 + AROUND[i]!.x - 0.05, y: job.y + 0.5 + AROUND[i]!.y - 0.05 });
      } else {
        const [behind, aside] = BEHIND[i]!;
        this.send(b, { x: at.x + back.x * behind - back.y * aside, y: at.y + back.y * behind + back.x * aside });
      }
    });
  }

  private send(b: Builder, target: Point): void {
    b.target = { ...target };
    b.speed = Math.max(SPEED, apart(b.pos, target) / TRIP_SECONDS);
  }

  private walk(b: Builder, dt: number): void {
    const left = apart(b.pos, b.target);
    const step = b.speed * dt;
    if (left <= step || left < 0.001) {
      b.pos = { ...b.target };
      this.work(b);
      return;
    }
    const way = towards(b.pos, b.target);
    b.facing = facingOf(way);
    b.pos.x += way.x * step;
    b.pos.y += way.y * step;
    this.show(b, `Run-${b.facing}`);
  }

  // It's there: bend down to the job, with a bit of dust at every blow.
  private work(b: Builder): void {
    if (!this.job) {
      this.show(b, idleKey(TOWARDS_YOU));
      return;
    }
    const at = middle(this.job);
    const way = towards(b.pos, at);
    b.facing = facingOf(way);
    this.show(b, `Pickup-${b.facing}`);

    const low = frameOf(b.figure) >= SWING_FRAME;
    if (low && !b.swung) {
      const p = iso(b.pos.x + way.x * 0.4, b.pos.y + way.y * 0.4);
      puff(this.scene, p.x, p.y - 3, b.root.depth + 0.1, DUST[this.job.task], 5, 350, 0.45);
    }
    b.swung = low;
  }

  private show(b: Builder, look: string): void {
    if (look === b.look) return;
    const startsWork = look.startsWith('Pickup') && !b.look.startsWith('Pickup');
    b.look = look;
    if (!this.scene.anims.exists(look)) {
      b.figure.stop().setTexture(look);
      return;
    }
    b.figure.play(look);
    // Not all in step: each starts its work at another point of the bend.
    if (startsWork) b.figure.anims.setProgress(this.builders.indexOf(b) / 3);
  }

  private draw(): void {
    this.builders.forEach((b, i) => {
      const p = iso(b.pos.x, b.pos.y);
      b.root.setPosition(p.x, p.y);
      // Just after the tile it's on, like a Worker, so nearer walls cover it.
      // A nearer builder on the same tile goes in front.
      b.root.setDepth(depthOf(Math.floor(b.pos.x), Math.floor(b.pos.y)) + 0.5 + i * 0.01);
      const [x, y] = headTop(b);
      b.hat.setPosition(x, y);
      this.drawTool(b);
    });
  }

  // The Pickup animation has empty hands, so an axe, shovel or hammer swings
  // in front of the builder, down as it bends.
  private drawTool(b: Builder): void {
    const g = b.tool.clear();
    if (!this.job || !b.look.startsWith('Pickup')) return;
    const side = [1, 1, 1, 1, -1, -1, -1, -1][b.facing]!; // which side of it the job is on screen
    const bend = Math.sin((frameOf(b.figure) / 9) * Math.PI); // 0 upright, 1 right down
    const angle = -1.9 + bend * 2.1; // from over the shoulder to the ground
    const hand = { x: side * 4, y: -13 + bend * 4 };
    const end = { x: hand.x + side * Math.cos(angle) * 11, y: hand.y + Math.sin(angle) * 11 };
    g.lineStyle(1.8, 0x7a5a32).lineBetween(hand.x, hand.y, end.x, end.y);
    g.fillStyle(this.job.task === 'fill' ? 0x8f98a3 : 0xc9d1d9);
    g.fillCircle(end.x, end.y, this.job.task === 'chop' ? 2.8 : 2.3);
  }
}

// ---------- small helpers ----------

const middle = (t: Point): Point => ({ x: t.x + 0.5, y: t.y + 0.5 });
const apart = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

// One tile's length from a in the direction of b.
function towards(a: Point, b: Point): Point {
  const d = apart(a, b);
  return d < 0.001 ? { x: 0, y: 1 } : { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
}

// They walk in straight lines, so unlike a Worker they use all 8 directions.
function facingOf(way: Point): number {
  return (2 + Math.round(Math.atan2(way.y, way.x) / (Math.PI / 4)) + 8) % 8;
}

function frameOf(figure: Phaser.GameObjects.Sprite): number {
  const { currentAnim, currentFrame } = figure.anims;
  return currentAnim && currentFrame ? Math.max(0, currentAnim.frames.indexOf(currentFrame)) : 0;
}

// Where the top of its head is in the frame it shows (see heads.ts).
function headTop(b: Builder): [number, number] {
  const [name, dir] = b.look.split('-');
  if (name === 'Run' || name === 'Pickup') {
    const spot = HEADS[name][Number(dir)]?.[frameOf(b.figure)];
    if (spot) return spot;
  }
  return HEADS.Idle[TOWARDS_YOU]![0]!;
}

// (0, 0) is the top of the head. Bigger than an agent's own hard hat
// (hats.ts), so it still reads on such a small person.
function hardHat(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  g.fillStyle(0xffc91f).beginPath().arc(0, 2.8, 5.2, Math.PI, 0, false).closePath().fillPath(); // dome
  g.fillStyle(0xe0a800).fillEllipse(0, 3.3, 13, 3.4); // brim
  g.fillStyle(0xffe27a).fillRect(-0.8, -2.5, 1.6, 4.8); // ridge
  g.lineStyle(0.75, 0x8a6510).strokeEllipse(0, 3.3, 13, 3.4);
  return g;
}
