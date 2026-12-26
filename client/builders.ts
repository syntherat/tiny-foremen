// The builders: two or three little people in hard hats who cut down trees, fill in water, lay roads and put up buildings.
// They are part of the scenery, not Claude's agents, so they're smaller and have no name tag, bubble or team ring. Here is what
// they do; crew.ts and client/three/crews.ts draw them.
//
//   update(dt, job)  -> each runs to its own spot by the job, and works there
//   update(dt, null) -> stand and wait
//   leave()          -> walk off a few tiles and fade; keep calling update until `gone`
import { TOWARDS_YOU } from './art.ts';
import type { Point } from '../shared/town.ts';

// `spots`: where each of them stands, for something bigger than a tile (x, y: then its middle).
export type CrewJob = { x: number; y: number; task: 'chop' | 'fill' | 'lay' | 'build'; spots?: Point[] };

export type MoveName = 'walk' | 'stand' | 'hammer' | 'tend'; // tend: bent down with a shovel
// Who plays them. step: the frame it shows; lands: the one where the blow does; tools: in its hands
export type Mover = { show(move: MoveName, dir: number, start?: number): void; step: number; lands?: number; tools?: boolean };
const SPEED = 6; //          tiles per second, at least...
const TRIP_SECONDS = 0.4; // ...but no run takes much longer than this, so they keep up
const LEAVE_TILES = 4;
const LEAVE_SECONDS = 1.6;
// The move for each job: a hammer (or axe) for trees and buildings, bent down with a shovel for the rest.
const MOVE: Record<CrewJob['task'], MoveName> = { chop: 'hammer', build: 'hammer', fill: 'tend', lay: 'tend' };
// The frame of each move where the blow lands (hammer: up slowly, down fast; tend: bent right down).
const LANDS: Partial<Record<MoveName, number>> = { hammer: 4, tend: 2 };

const DUST: Record<CrewJob['task'], number> = { chop: 0xe0bd86, fill: 0x8a6440, lay: 0xcdbb9a, build: 0xcdbb9a };

// Where each one stands around a tree or a building, in tiles from the middle
// of the tile: on the near sides, so what they work on doesn't hide them.
const AROUND: Point[] = [{ x: 0.85, y: 0.05 }, { x: 0.05, y: 0.85 }, { x: 0.75, y: 0.75 }];
// And for roads and filling: [back, sideways]. On what's already done, side
// by side, because the other side may be water.
const BEHIND: [number, number][] = [[0.8, 0.32], [0.8, -0.32], [1.35, 0]];

export type Builder<P extends Mover> = {
  person: P;
  pos: Point; //    feet, in tiles
  target: Point; // where it's going
  speed: number;
  facing: number; // 0-7, see art.ts
  move: MoveName; // what it does now
  swung: boolean; // this bend has made its dust
};

export abstract class Builders<P extends Mover> {
  protected builders: Builder<P>[];
  protected job: CrewJob | null = null;
  private cameFrom: Point; // the middle of the tile they worked on before this one
  private leaving = 0; // seconds left of walking off; 0 = not leaving
  private left = false;

  // `size`: how many builders, 1 to 3.
  constructor(start: Point, size: number, play: (i: number) => P) {
    this.cameFrom = { x: start.x + 0.5, y: start.y + 0.5 };
    this.builders = AROUND.slice(0, size).map((spot, i) => {
      const pos = { x: start.x + spot.x, y: start.y + spot.y };
      return { person: play(i), pos, target: { ...pos }, speed: SPEED, facing: TOWARDS_YOU, move: 'stand' as MoveName, swung: false };
    });
  }
  // A blow lands: dust, a step ahead of one.
  protected abstract blow(b: Builder<P>, at: Point, colour: number): void;
  protected turned(way: Point): Point { return way; } // as the city is seen now

  get gone(): boolean { return this.left; }
  get alpha(): number { return this.leaving > 0 ? Math.min(1, this.leaving / (LEAVE_SECONDS * 0.6)) : 1; }

  update(dt: number, job: CrewJob | null): void {
    if (this.left) return;
    if (this.leaving > 0) {
      this.leaving -= dt;
      if (this.leaving <= 0) return this.destroy();
    } else if (job?.x !== this.job?.x || job?.y !== this.job?.y || job?.task !== this.job?.task || job?.spots?.[0]?.x !== this.job?.spots?.[0]?.x || job?.spots?.[0]?.y !== this.job?.spots?.[0]?.y) {
      this.start(job);
    }
    for (const b of this.builders) this.walk(b, dt);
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

  destroy(): void { this.builders = []; this.left = true; }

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
      if (job.spots) this.send(b, job.spots[i % job.spots.length]!);
      else if (job.task === 'chop' || job.task === 'build') {
        this.send(b, { x: job.x + 0.5 + AROUND[i]!.x - 0.05, y: job.y + 0.5 + AROUND[i]!.y - 0.05 });
      } else {
        const [behind, aside] = BEHIND[i]!;
        this.send(b, { x: at.x + back.x * behind - back.y * aside, y: at.y + back.y * behind + back.x * aside });
      }
    });
  }

  private send(b: Builder<P>, target: Point): void {
    b.target = { ...target };
    b.speed = Math.max(SPEED, apart(b.pos, target) / TRIP_SECONDS);
  }

  private walk(b: Builder<P>, dt: number): void {
    const left = apart(b.pos, b.target);
    const step = b.speed * dt;
    if (left <= step || left < 0.001) {
      b.pos = { ...b.target };
      this.work(b);
      return;
    }
    const way = towards(b.pos, b.target);
    b.facing = facingOf(this.turned(way));
    b.pos.x += way.x * step;
    b.pos.y += way.y * step;
    this.show(b, 'walk');
  }

  // It's there: at the job, with a bit of dust at every blow.
  private work(b: Builder<P>): void {
    if (!this.job) {
      b.facing = TOWARDS_YOU;
      this.show(b, 'stand');
      return;
    }
    const at = middle(this.job);
    const way = towards(b.pos, at);
    b.facing = facingOf(this.turned(way));
    const move = MOVE[this.job.task];
    this.show(b, move);

    const low = b.person.step === (b.person.lands ?? LANDS[move]);
    if (low && !b.swung) {
      this.blow(b, { x: b.pos.x + way.x * 0.4, y: b.pos.y + way.y * 0.4 }, DUST[this.job.task]);
    }
    b.swung = low;
  }

  private show(b: Builder<P>, move: MoveName): void {
    const working = move !== 'walk' && move !== 'stand';
    // Not all in step: each starts its work at another point of the move.
    b.person.show(move, b.facing, working && b.move !== move ? this.builders.indexOf(b) / 3 : 0);
    b.move = move;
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
