// One worker: a little person that walks a path of tiles and then does something.
//
// Looks (a character of the cast, the same one every time for the same session and agent:
// shared/cast.ts, played by client/people.ts):
//   walking          -> walks, facing the way it goes; with a crate in its arms after a delivery
//   reading, testing -> reads a book, facing what it works at
//   editing          -> hammers away (building)
//   running          -> types
//   docking          -> waits by its ship or truck (web research and installs),
//                       then carries a crate of what came in to wherever it goes next
//   planting, tending-> bends down to the crops or the animals
//   resting          -> stands; asleep after its turn; worried while stuck
//   a result         -> cheers when tests or a build pass, slumps when something fails, for a moment
//   hand up          -> faces you with its hand up, and a yellow bubble
// A coloured ring under its feet says which team it's on, and a hat says who it is
// (client/hats.ts): a crown for the lead, and one per helper type.
//
// States:
//   walking  -> (arrives) -> its goal: reading / editing / testing / running, or resting
//   walking  -> (next tile is a bridge or filled land still being laid) -> waits there, then on
//   walking  -> (a pier, with the sea to cross) -> waits for the ferry -> aboard -> lands, walks on
//   working  -> finish(), once shown >= 0.8s -> resting (stays put, bubble fades)
//   any      -> goTo(path)      -> walking
//   any      -> leave(path)     -> leaving -> (reaches the gate) -> gone
// And on top of any state:
//   raiseHand() -> hand up, yellow bubble, until the next goTo / finish / sleep
//
// Speed: Claude can read several files a second, so a worker that always walked
// at the same pace would fall behind. Each trip takes at most MAX_TRIP_SECONDS:
// short trips are a stroll, long ones a sprint.

import * as Phaser from 'phaser';
import { depthOf, iso } from './iso.ts';
import { directionOf, TOWARDS_YOU } from './art.ts';
import { Person } from './people.ts';
import type { MoveName } from '../shared/cast.ts';
import { endOf, type Crossing, type Journey } from '../shared/journey.ts';
import type { Point } from '../shared/town.ts';
import { drawHat, type HatKind } from './hats.ts';
import { StormCloud } from './storm.ts';
import type { StuckReason } from '../shared/stuck.ts';
import { facingOf, STEPS, walkLine, type Ground } from '../shared/walk.ts';

// What a worker needs to know about the ground it walks on.
export type WorkerGround = Ground & {
  mayStep: (tile: Point) => boolean; // false: a bridge still being laid, wait here
};

const BASE_SPEED = 5; // tiles per second
const MAX_TRIP_SECONDS = 2;
const MIN_WORK_SECONDS = 0.8; // a read that takes 5ms still shows long enough to see
const UI_DEPTH = 2_000_000; // bubbles and name tags: above building labels
const TURN_HOLD_SECONDS = 0.12; // a new walking direction must hold this long before it turns
const STORM_ABOVE_HEAD = 14; // px from the top of its head up to the storm cloud
const MOOD_SECONDS = 1.6; // how long it cheers or slumps at a result

export type Activity = 'reading' | 'editing' | 'testing' | 'running' | 'docking' | 'planting' | 'tending';
export type Goal = Activity | 'resting';
type State = 'walking' | Goal | 'leaving';

export const ICON: Record<Activity, string> = {
  reading: '📖', editing: '🔨', testing: '🧪', running: '⌨️', docking: '⚓', planting: '🌱', tending: '🐑',
};
// The move for each thing it does there.
export const MOVE: Record<Goal, MoveName> = {
  reading: 'read', testing: 'read', editing: 'hammer', running: 'type', docking: 'stand', planting: 'tend', tending: 'tend', resting: 'stand',
};

const BUBBLE = { normal: '#ffffffee', hand: '#ffe066', failed: '#ffc2bdee' };
export const SHOWS_RESULT = new Set<Goal>(['testing', 'tending', 'docking']); // ✅ when these pass, not just ❌ when they fail

export class Worker {
  private tile: Point; // the tile it stands on (it changes half way between two)
  private pos: { x: number; y: number }; // feet position in tile units (tile centre = +0.5)
  private path: Point[] = []; // the tiles still to step onto; path[0] is the one it's heading for
  private line: Point[] = []; //  the smooth line it walks (shared/walk.ts), STEPS points a tile
  private lineTiles: Point[] = []; // the tiles that line goes through
  private next = 0; //               the point of the line it's walking towards
  private entered = 0; //            how many of lineTiles it has stepped onto
  private speed = BASE_SPEED;
  private state: State = 'resting';
  private goal: Goal = 'resting'; // what to do on arrival
  private doneRequested = false; // finish() came, maybe before we even arrived
  private workingSince = 0;
  private handUp = false;
  private onGone: (() => void) | null = null;
  private clock = 0;
  private faceTo: Point | undefined; // what it works at (a desk), to turn towards
  private facing = TOWARDS_YOU; // direction 0-7, see art.ts
  private turning: { to: number; since: number } | null = null; // a new direction, not taken yet
  private carrying = false; // a crate of what came in, after a delivery
  private asleep = false; // its turn is over
  private mood: { move: 'cheer' | 'upset'; until: number } | null = null; // a result, for a moment
  private label = ''; // what its bubble says it's doing
  private destroyed = false; // destroyed: nothing more to draw
  private name: string; // the name tag without any storm note
  private storm: StormCloud | null = null; // made the first time it gets stuck
  private stuck: StuckReason | null = null;
  private ground: WorkerGround;
  private waiting = false; // on its way, but waiting for the next tile to be laid
  // The sea still to cross on this journey, once its path is walked; and is it on the ferry now?
  private crossing: NonNullable<Journey['by']> | null = null;
  private aboard = false;

  private root: Phaser.GameObjects.Container;
  private person: Person; // bobs up and down
  private hat: Phaser.GameObjects.Graphics; // follows the head, frame by frame
  private bubble: Phaser.GameObjects.Text;
  private nameTag: Phaser.GameObjects.Text;

  readonly color: number; // its team colour

  // `character`: who plays it (castFor() in shared/cast.ts).
  constructor(
    scene: Phaser.Scene, start: Point, color: number, name: string, small: boolean, hat: HatKind, ground: WorkerGround, character: string,
  ) {
    this.color = color;
    this.ground = ground;
    this.name = name;
    this.tile = start;
    this.pos = { x: start.x + 0.5, y: start.y + 0.5 };

    const ring = scene.add.graphics()
      .fillStyle(color, 0.55).fillEllipse(0, 0, 16, 8)
      .lineStyle(1.5, color, 1).strokeEllipse(0, 0, 16, 8);
    this.person = new Person(scene, character);
    this.hat = drawHat(scene, hat, color);
    this.root = scene.add.container(0, 0, [ring, this.person.sprite, this.hat]);
    if (small) this.root.setScale(0.8); // subagents are a bit smaller than their lead

    const text = (style: Phaser.Types.GameObjects.Text.TextStyle) =>
      scene.add
        .text(0, 0, '', { fontFamily: 'system-ui, sans-serif', ...style })
        .setResolution(4)
        .setDepth(UI_DEPTH);
    this.bubble = text({ fontSize: '11px', color: '#1d1d1d', backgroundColor: BUBBLE.normal, padding: { x: 4, y: 2 } })
      .setOrigin(0.5, 1)
      .setVisible(false);
    this.nameTag = text({ fontSize: '9px', color: '#ffffff', stroke: '#1d1d1d', strokeThickness: 3 })
      .setOrigin(0.5, 0)
      .setText(name);

    this.place();
  }

  // ---------- what the scene can ask ----------

  get body(): Phaser.GameObjects.Container {
    return this.root; // what the camera follows
  }

  get isLeaving(): boolean {
    return this.state === 'leaving';
  }

  get isAsking(): boolean {
    return this.handUp;
  }

  // The tile to plan the next path from: where it stands, or the tile it is
  // already stepping onto (it finishes that step first).
  planFrom(): Point {
    if (this.aboard) return this.crossing!.land; // wherever it's sent now, it lands first
    return this.path[0] ?? this.tile;
  }

  // Where it will end up: other workers avoid this tile.
  destination(): Point {
    if (this.crossing) return endOf({ path: [], by: this.crossing })!;
    return this.path.at(-1) ?? this.tile;
  }

  // The ferry it stands on the pier for, if it does.
  get waitsFor(): Crossing | null {
    return this.crossing && !this.aboard && this.next >= this.line.length ? this.crossing : null;
  }

  // Stand on `tile` right away, no walking (a worker already there when the page opened).
  placeAt(tile: Point): void {
    this.crossing = null;
    this.aboard = false;
    this.setLine([]);
    this.tile = tile;
    this.pos = { x: tile.x + 0.5, y: tile.y + 0.5 };
    this.place();
  }

  // Keep the bubble and name tag the same size on screen whatever the zoom.
  setUiScale(scale: number): void {
    this.bubble.setScale(scale);
    this.nameTag.setScale(scale);
  }

  // ---------- commands ----------

  // Stuck (shared/stuck.ts): a storm cloud over its head and a note on its
  // name tag; null clears both. Safe to call every frame with the same value.
  setStorm(reason: StuckReason | null): void {
    if (reason === this.stuck || this.destroyed) return;
    this.stuck = reason;
    if (reason === null) {
      this.storm?.object.setVisible(false);
      this.nameTag.setText(this.name);
      return;
    }
    if (!this.storm) {
      this.storm = new StormCloud(this.root.scene);
      this.root.add(this.storm.object);
    }
    this.storm.object.setVisible(true);
    this.nameTag.setText(`${this.name} ⛈ ${reason === 'failing' ? 'keeps failing' : 'stuck a while'}`);
  }

  // `faceTo`: the tile it works at (a desk), so it turns to face it on arrival.
  // `icon`: in place of the goal's own (a truck, not an anchor, for a job that goes by road).
  goTo(journey: Journey, goal: Goal, label: string, faceTo?: Point, icon?: string): void {
    if (this.isLeaving) return;
    this.setOut(journey);
    this.goal = goal;
    this.faceTo = faceTo;
    this.doneRequested = false;
    this.asleep = false;
    this.lowerHand();
    if (this.path.length > 0 || this.crossing) this.state = 'walking';
    else this.arrive();
    const mark = goal === 'resting' ? '' : `${icon ?? ICON[goal]} `;
    this.label = label;
    this.say(`${mark}${label}`, 1);
  }

  // What it's doing or on its way to do; null when resting.
  get activity(): Activity | null {
    return this.goal === 'resting' ? null : this.goal;
  }

  // What it's doing right now, there (not on its way); null otherwise.
  get working(): Activity | null {
    return this.state in ICON ? (this.state as Activity) : null;
  }

  // The read/edit/run ended (`ok`: false if it failed). Rest once it has
  // arrived and worked a moment. A failure, or a test run or build either
  // way, shows in its bubble.
  finish(ok = true): void {
    this.doneRequested = true;
    this.lowerHand();
    if (!ok) {
      this.say(`❌ ${this.label}`, 1);
      this.bubble.setBackgroundColor(BUBBLE.failed);
    } else if (SHOWS_RESULT.has(this.goal)) {
      this.say(`✅ ${this.label}`, 1);
    }
    if (!ok) this.mood = { move: 'upset', until: this.clock + MOOD_SECONDS };
    else if (SHOWS_RESULT.has(this.goal) && this.goal !== 'docking') this.mood = { move: 'cheer', until: this.clock + MOOD_SECONDS };
    if (ok && this.goal === 'docking') this.carrying = true; // takes the goods with it
  }

  // Needs your permission: hand up until something else happens.
  raiseHand(label: string): void {
    if (this.isLeaving) return;
    this.handUp = true;
    this.asleep = false;
    this.say(`✋ ${label}`, 1);
    this.bubble.setBackgroundColor(BUBBLE.hand);
  }

  // Turn over: rest where it is, waiting for you.
  sleep(label: string): void {
    if (this.isLeaving) return;
    this.lowerHand();
    this.goal = 'resting';
    this.asleep = true;
    if (this.state !== 'walking') this.state = 'resting';
    this.say(label, 0.6);
  }

  // Walk to the gate, then disappear.
  leave(journey: Journey, onGone: () => void): void {
    this.lowerHand();
    this.setOut(journey);
    this.state = 'leaving';
    this.onGone = onGone;
    this.say('👋 bye', 1);
    if (this.path.length === 0 && !this.crossing) this.gone();
  }

  // ---------- crossing the sea (client/ferries.ts) ----------

  board(): void {
    this.aboard = true;
    this.facing = TOWARDS_YOU;
  }

  // Every frame aboard: where it stands on deck, on screen.
  ride(at: { x: number; y: number }, depth: number): void {
    if (this.destroyed) return;
    this.root.setPosition(at.x, at.y).setDepth(depth);
    this.placeText(at);
  }

  // The ferry tied up (or stopped running): ashore, and on with the journey.
  land(): void {
    if (!this.crossing || this.destroyed) return;
    const { land, then } = this.crossing;
    this.aboard = false;
    this.tile = land;
    this.pos = { x: land.x + 0.5, y: land.y + 0.5 };
    this.path = [];
    this.setOut(then);
    if (this.path.length === 0 && !this.crossing) this.arrive();
    this.place();
  }

  destroy(): void {
    this.destroyed = true;
    this.root.destroy();
    this.bubble.destroy();
    this.nameTag.destroy();
  }

  // ---------- every frame ----------

  update(dt: number): void {
    this.clock += dt;
    this.walk(dt);
    if (this.destroyed) return; // it walked out of the gate just now, and was removed
    const working = this.state in ICON;
    if (working && this.doneRequested && this.clock - this.workingSince >= MIN_WORK_SECONDS) {
      this.state = 'resting';
      this.bubble.setAlpha(0.45);
    }
    this.animate();
    if (this.stuck) this.storm?.update(dt); // rain and lightning only while it shows
    this.place();
  }

  // ---------- inside ----------

  // The first stretch on foot, and what comes after. Aboard, all of it is for after landing.
  private setOut(journey: Journey): void {
    if (this.aboard) {
      this.crossing = { ...this.crossing!, then: journey };
      return;
    }
    this.crossing = journey.by ?? null;
    this.setPath(journey.path);
  }

  private setPath(path: Point[]): void {
    const stepInProgress = this.path[0];
    this.setLine(stepInProgress ? [stepInProgress, ...path] : [...path]);
    this.speed = Math.max(BASE_SPEED, this.path.length / MAX_TRIP_SECONDS);
  }

  // Walk from where it stands through these tiles.
  private setLine(tiles: Point[]): void {
    this.path = [...tiles];
    this.lineTiles = [...tiles];
    this.line = tiles.length > 0 ? walkLine(this.pos, tiles, this.ground) : [];
    this.next = 1;
    this.entered = 0;
  }

  private arrive(): void {
    if (this.state === 'leaving') return this.gone();
    this.carrying = false; // delivered
    this.state = this.goal;
    this.workingSince = this.clock;
    this.facing = this.faceTo
      ? directionOf(this.faceTo.x - this.tile.x, this.faceTo.y - this.tile.y)
      : TOWARDS_YOU;
  }

  private gone(): void {
    const onGone = this.onGone;
    this.onGone = null;
    onGone?.();
  }

  private say(text: string, alpha: number): void {
    this.bubble.setText(text).setAlpha(alpha).setVisible(true).setBackgroundColor(BUBBLE.normal);
  }

  private lowerHand(): void {
    if (!this.handUp) return;
    this.handUp = false;
    this.bubble.setBackgroundColor(BUBBLE.normal);
  }

  // Along the line, point by point. Half way from one tile to the next it's on
  // the next; it doesn't leave a tile's middle for one it may not step on yet.
  private walk(dt: number): void {
    if (this.aboard) return;
    const moving = this.next < this.line.length;
    let budget = this.speed * dt; // tiles we may move this frame
    this.waiting = false;
    while (budget > 0 && this.next < this.line.length) {
      const j = this.next, ahead = Math.ceil(j / STEPS) - 1; // the tile (in lineTiles) it's heading for
      if (ahead === this.entered && j === ahead * STEPS + 1 && !this.ground.mayStep(this.lineTiles[ahead]!)) {
        this.waiting = true;
        break;
      }
      const target = this.line[j]!;
      const dx = target.x - this.pos.x, dy = target.y - this.pos.y;
      const dist = Math.hypot(dx, dy);
      if (dist > budget) {
        this.pos.x += (dx / dist) * budget;
        this.pos.y += (dy / dist) * budget;
        break;
      }
      this.pos = { ...target };
      budget -= dist;
      this.next++;
      if (ahead === this.entered && j >= ahead * STEPS + STEPS / 2) this.enter();
    }
    if (!moving || this.next < this.line.length) return;
    while (this.entered < this.lineTiles.length) this.enter();
    if (this.crossing) return; // on the pier: the ferry takes it from here
    this.arrive(); // at the end of the line, not just on the last tile
  }

  private enter(): void {
    this.tile = this.lineTiles[this.entered++]!;
    this.path.shift();
  }

  // Pick the animation for what it's doing, plus a small bob that still
  // shows from far away.
  private animate(): void {
    const t = this.clock;
    if (this.next < this.line.length) {
      // Look a little way ahead along the line, so a wobble doesn't turn it.
      // And only once the new direction has held a moment (a kink where a new route starts).
      const ahead = this.line[Math.min(this.line.length - 1, this.next + 4)]!;
      const want = facingOf(ahead.x - this.pos.x, ahead.y - this.pos.y, this.facing);
      if (want === this.facing) this.turning = null;
      else if (this.turning?.to !== want) this.turning = { to: want, since: t };
      else if (t - this.turning.since >= TURN_HOLD_SECONDS) [this.facing, this.turning] = [want, null];
    }

    const walking = this.state === 'walking' || this.state === 'leaving';
    if (this.mood && this.clock >= this.mood.until) this.mood = null;
    if (this.waiting || this.aboard || this.waitsFor) this.person.show(this.carrying ? 'carry' : 'stand', this.facing); // looking at the bridge being laid, or out to sea
    else if (walking) this.person.show(this.carrying ? 'carry' : 'walk', this.facing);
    else if (this.handUp) this.person.show('ask', TOWARDS_YOU);
    else if (this.mood) this.person.show(this.mood.move, TOWARDS_YOU);
    else if (this.state === 'resting' && this.asleep) this.person.show('sleep', TOWARDS_YOU);
    else if (this.state === 'resting' && this.stuck) this.person.show('worry', TOWARDS_YOU);
    else this.person.show(MOVE[this.state as Goal], this.state === 'resting' && !this.faceTo ? TOWARDS_YOU : this.facing);

    const bob: Record<State, number> = {
      walking: 0, leaving: 0, editing: 0, planting: 0, tending: 0, resting: 0, reading: 0, running: 0, // the move says it all
      docking: Math.sin(t * 1.5) * 0.6, // looking out to sea
      testing: -Math.abs(Math.sin(t * 6)) * 1.5, // waiting on the tests
    };
    this.person.sprite.y = this.handUp || this.mood ? 0 : bob[this.state];
    const [hx, hy] = this.person.head();
    this.hat.setPosition(hx, hy);
    if (this.stuck) this.storm?.object.setPosition(hx, hy - STORM_ABOVE_HEAD);
  }

  private placeText(p: { x: number; y: number }): void {
    this.bubble.setPosition(p.x, p.y - 34 * this.root.scale);
    this.nameTag.setPosition(p.x, p.y + 4);
  }

  private place(): void {
    if (this.aboard) return; // the ferry places it: ride()
    const p = iso(this.pos.x, this.pos.y);
    this.root.setPosition(p.x, p.y);
    this.placeText(p);

    // Draw it just after the tiles it touches, so walls nearer the viewer cover it.
    const next = this.path[0] ?? this.tile;
    this.root.setDepth(Math.max(depthOf(this.tile.x, this.tile.y), depthOf(next.x, next.y)) + 0.5);
  }
}
