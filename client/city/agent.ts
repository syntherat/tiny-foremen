// One agent in a new city: who it is, where it's going and what it does there. It lives in tiles as
// the plan has them, so turning the view changes only how it's drawn (agents.ts gives it `Eyes`).
//
//   walking -> its place -> working -> (done, and shown a moment) -> resting
//   walking -> its car (shared/city/drivers.ts) -> the kerb by its place -> walks on
//   walking -> a pier -> waits -> aboard the ferry (boats.ts) -> ashore, walks on
//
// New work comes faster than anybody walks, so a trip never takes much longer than LONGEST:
// close by is a stroll, across the city a run.
import type * as Phaser from 'phaser';
import type { Barriers, Live } from '../../shared/city/barriers.ts';
import type { Lifts } from '../../shared/city/lifts.ts';
import { FAR, type Drive } from '../../shared/city/drivers.ts';
import type { Leg, Place, Walking } from '../../shared/city/walking.ts';
import { turnedTo, YOU, type Name, type Show } from '../../shared/city/people.ts';
import type { Point } from '../../shared/town.ts';
import { facingOf } from '../../shared/walk.ts';
import { directionOf } from '../art.ts';
import { ICON, SHOWS_RESULT, type Activity, type Goal } from '../agentLooks.ts';
import type { StuckReason } from '../../shared/stuck.ts';
import { Foreman } from './foreman.ts';
import { inkable, shade } from './night.ts';

const STROLL = 5; //      tiles a second
const LONGEST = 5; //     seconds on foot, about, for the longest trip
const WORK = 0.8; //      seconds anything it does shows for, at least
const MOOD = 1.6; //      seconds it shows a feeling, at least
const PUZZLED = 4, AT_IT = 6; // seconds a stuck one stops to think, and goes on with it
const RUNS = 11; //       tiles a second: faster, and nobody's legs keep up
const MOVE: Record<Goal, Show> = { reading: 'read', testing: 'read', editing: 'work', running: 'type', docking: 'stand', flying: 'type', planting: 'work', tending: 'work', resting: 'stand' };
const BOARDING = 0.7; //  seconds from the pier's end to the deck

export type Look = { key: string; name: string; colour: number; who: Name; small: boolean }; // who: plays it
// How the side of the city now shown sees a place: on screen, and a direction turned with it.
export type Eyes = { at: (p: Point, heading: Point) => { x: number; y: number; depth: number }; turn: (d: Point) => Point };
const DOOR = 0.55, INCAR = 17; // tiles from the car's middle to beside it, and pixels up to its roof
type Ride = { ferry: number; from: 0 | 1 };

export class Agent {
  readonly look: Look;
  readonly root: Phaser.GameObjects.Container;
  pos: Point;
  goal: Goal = 'resting';
  bubble = '';
  tone: 'plain' | 'hand' | 'failed' | 'faint' = 'plain';
  place: Place; //           where it is, or is going
  ride?: Ride; //            the ferry it stands on the pier for, or is on
  aboard = false;
  car?: Drive | undefined; //            its car, from when it's called till it has got out
  driving = false; //        it sits in it
  call?: (from: number, to: number) => Drive | undefined; // a car, if one can go there
  gone = false;
  site?: string; //          the building it works at
  bars?: Barriers | undefined; // the level crossings
  lifts?: Lifts | undefined; //   the bridges that open for ships
  private barred = false; //   it stands at one that is closed
  private legs: (Leg | { drive: Drive })[] = [];
  private line: Point[] = [];
  private next = 0;
  private speed = STROLL;
  private state: 'walking' | 'there' = 'there';
  private leaving = false;
  private done = false;
  private asleep = false;
  private mood?: { move: Show; left?: number } | undefined; // left: seconds, once it's seen
  trouble: StuckReason | null = null; // shared/stuck.ts
  private failed = false; // the last thing it did
  private clock = 0;
  private since = 0;
  private label = '';
  private heading: Point = { x: 1, y: 1 };
  private facing = YOU;
  private carrying = false;
  private readonly person: Foreman;
  walking: Walking; // the streets as they are now

  constructor(scene: Phaser.Scene, walking: Walking, look: Look, start: Place) {
    this.look = look; this.walking = walking; this.place = start; this.pos = { ...start.at };
    const done = inkable(scene), ring = scene.add.graphics().setData('light', 1)
      .fillStyle(look.colour, 0.55).fillEllipse(0, 0, 14, 7).lineStyle(1.3, look.colour, 1).strokeEllipse(0, 0, 14, 7);
    this.person = new Foreman(scene, look.who);
    done();
    this.root = scene.add.container(0, 0, [ring, this.person.sprite, this.person.sign]).setData('light', 1);
    if (look.small) this.root.setScale(0.85);
  }

  get isLeaving(): boolean { return this.leaving; }
  get isAsking(): boolean { return this.tone === 'hand'; }
  get moving(): boolean { return this.state === 'walking'; }
  get waiting(): boolean { return !!this.ride && !this.aboard && this.next >= this.line.length; } // on the pier
  // At a job, or on the way to one.
  get busy(): boolean { return this.goal !== 'resting' && !this.asleep; }
  get working(): Activity | undefined { return this.state === 'there' && this.goal !== 'resting' && !this.asleep ? this.goal : undefined; }
  // Where the camera should look: a ride goes on the boat's deck.
  get head(): number { return this.driving ? INCAR : this.person.tall * this.root.scale; }

  goTo(to: Place, goal: Goal, label: string, icon?: string, instant = false): void {
    if (this.leaving) return;
    this.goal = goal;
    this.done = this.asleep = false;
    this.mood = undefined;
    this.label = label;
    this.say(goal === 'resting' ? label : `${icon ?? ICON[goal]} ${label}`);
    if (instant) this.put(to); else this.setOut(to);
  }

  // `relief`: at last, after failing again and again. `proud`: that was the last thing on its list.
  finish(ok: boolean, relief = false, proud = false): void {
    this.done = true;
    this.failed = !ok;
    if (!ok) this.say(`❌ ${this.label}`, 'failed');
    else if (SHOWS_RESULT.has(this.goal)) this.say(`✅ ${this.label}`);
    else if (this.tone === 'hand') this.say(this.label);
    if (!ok) this.mood = { move: 'upset' };
    else if (relief || this.goal === 'testing' || this.goal === 'tending') this.mood = { move: 'cheer' };
    else if (proud) this.mood = { move: 'emote' };
    if (ok && this.goal === 'docking') this.carrying = true;
  }

  greet(): void { this.mood = { move: 'emote' }; } // once it's there

  ask(label: string): void { if (this.leaving) return; this.asleep = false; this.say(`✋ ${label}`, 'hand'); }

  sleep(label: string, instant = false): void {
    if (this.leaving) return;
    this.goal = 'resting';
    if (!this.asleep && !this.failed && !instant) this.mood ??= { move: 'emote' }; // that went well
    this.asleep = true;
    this.say(label, 'faint');
  }

  leave(to: Place): void {
    if (this.leaving) return;
    this.goal = 'resting';
    this.say('👋 bye');
    this.setOut(to);
    this.leaving = true;
    if (!this.moving) this.gone = true;
  }

  private say(text: string, tone: Agent['tone'] = 'plain'): void { this.bubble = text; this.tone = tone; }

  // Just be there: it already was when the page opened, or nothing goes there.
  private put(to: Place): void {
    this.getOut();
    this.place = to;
    this.pos = { ...to.at };
    this.legs = []; this.line = []; this.next = 0;
    this.ride = undefined;
    this.aboard = false;
    this.arrive();
  }

  // ---------- getting about ----------

  private setOut(to: Place, onFoot = false): void {
    if (this.driving) { // it's on the road: the car goes there instead, or it gets out and walks
      const cell = this.walking.cellAt(this.pos), legs = cell === undefined ? undefined : this.walking.route({ cell, at: this.pos }, to), first = legs?.[0];
      this.place = to;
      this.state = 'walking';
      if (first && 'line' in first) {
        const { last } = this.streetsOf(first.line);
        if (last >= 0 && this.car!.divert(this.walking.cellAt(first.line[last]!)!)) { this.legs = [{ line: first.line.slice(last) }, ...legs!.slice(1)]; this.pace(); return; }
      }
      this.car!.divert(-1); // it stops as soon as it can; rideOn() sees that this isn't the place
      this.legs = [];
      return;
    }
    if (this.aboard) { // it lands first, whatever comes next
      const { cell } = this.pier(this.ride!, 1), rest = this.walking.route({ cell, at: this.walking.piers[this.ride!.ferry]![this.ride!.from ? 0 : 1].path[0]! }, to);
      this.place = to;
      this.legs = [{ line: [...this.pier(this.ride!, 1).path].reverse() }, ...(rest ?? [])];
      this.pace();
      return;
    }
    const { back, from } = this.street(), legs = this.walking.route(from, to);
    if (!legs) { this.put(to); return; } // no street and no ferry goes there
    // Already on the pier for the ferry this trip needs: stay.
    const same = this.ride && legs[1] && 'ferry' in legs[1] && legs[1].ferry === this.ride.ferry && legs[1].from === this.ride.from;
    this.place = to;
    this.state = 'walking';
    if (same) { this.legs = legs.slice(2); this.pace(); return; }
    this.ride = undefined;
    const [first, ...rest] = legs;
    this.legs = rest;
    this.take([...back, ...(first as { line: Point[] }).line]);
    if (onFoot || !this.byCar()) this.getOut();
    this.pace();
  }

  // The first and last points of a line that are on a street, where a car can stop: not on the railway.
  private streetsOf(line: Point[]): { first: number; last: number } { const on = (p: Point) => { const cell = this.walking.cellAt(p); return cell !== undefined && !this.bars?.on(cell); }; return { first: line.findIndex(on), last: line.findLastIndex(on) }; }

  // A long way: to the car, by car, and on from where it stops.
  private byCar(): boolean {
    const { line } = this, { first, last } = this.streetsOf(line);
    let far = 0;
    for (let i = first + 1; i <= last; i++) far += Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y);
    if (first < 0 || far < FAR) return false;
    const to = this.walking.cellAt(line[last]!)!;
    if (!this.car?.divert(to)) { // the one that waits for it already will do
      this.getOut();
      this.car = this.call?.(this.walking.cellAt(line[first]!)!, to);
    }
    const drive = this.car;
    if (!drive) return false;
    this.take([...line.slice(0, first + 1), this.beside(drive, line[first]!)]);
    this.legs = [{ drive }, { line: line.slice(last) }, ...this.legs];
    return true;
  }
  // Beside its car, on this side of it.
  private beside(car: Drive, p: Point): Point { const { at, way } = car.pose(), side = Math.sign((p.x - at.x) * -way.y + (p.y - at.y) * way.x) || 1; return { x: at.x - way.y * DOOR * side, y: at.y + way.x * DOOR * side }; }
  private getOut(): void { this.car?.out(); this.car = undefined; this.driving = false; }

  // Every frame with a car: gets in when it's there, sits in it, and gets out.
  private rideOn(): void {
    const car = this.car!;
    if (!this.driving) {
      if (car.stage === 'gone' || car.lost) this.setOut(this.place, true);
      else if (car.stage === 'waiting' && this.next >= this.line.length && this.legs[0] && 'drive' in this.legs[0]) { this.legs.shift(); this.driving = true; car.board(); }
      return;
    }
    this.pos = car.here ? car.now.at : this.pos;
    if (car.stage !== 'there' && car.stage !== 'gone' && !car.lost) return;
    const next = this.legs[0], there = car.stage === 'there' && next && 'line' in next && this.walking.cellAt(this.pos) === car.cell && this.walking.cellAt(next.line[0]!) === car.cell;
    if (car.here) this.pos = this.beside(car, there ? next.line[0]! : this.place.at);
    this.getOut();
    if (!there) { this.setOut(this.place, true); return; }
    this.legs.shift();
    this.take([this.pos, ...next.line]);
    this.pace();
  }

  // Back onto the street from a yard, a footpath or a pier: on along its line, or back along it.
  private street(): { back: Point[]; from: Place } {
    const cellAt = (p: Point) => this.walking.cellAt(p), here = cellAt(this.pos);
    if (here !== undefined) return { back: [], from: { cell: here, at: this.pos } };
    const on = this.line.slice(this.next), before = this.line.slice(0, this.next).reverse();
    for (const way of [on, before]) {
      const n = way.findIndex(p => cellAt(p) !== undefined);
      if (n >= 0) return { back: [this.pos, ...way.slice(0, n)], from: { cell: cellAt(way[n]!)!, at: way[n]! } };
    }
    return { back: [], from: { cell: this.place.cell, at: this.pos } };
  }

  private pier({ ferry, from }: Ride, end: 0 | 1) { return this.walking.piers[ferry]![(from ^ end) as 0 | 1]; }

  private take(line: Point[]): void { this.line = line; this.next = 0; }
  private pace(): void {
    let far = 0;
    const toCar = this.car && !this.driving;
    for (const line of [this.line.slice(this.next), ...(toCar ? [] : this.legs).flatMap(l => 'line' in l ? [l.line] : [])]) for (let i = 1; i < line.length; i++) far += Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y);
    this.speed = Math.max(STROLL * (this.look.small ? 1.1 : 1), far / (toCar ? 1.2 : LONGEST));
  }

  // Where it will be within so many tiles, a step at a time. For the level crossings.
  private *ahead(far: number): Generator<Point> {
    let at = this.pos;
    for (let i = this.next; i < this.line.length && far > 0; i++) {
      const to = this.line[i]!, d = Math.hypot(to.x - at.x, to.y - at.y);
      for (let s = 0.2; s < d && s < far; s += 0.2) yield { x: at.x + (to.x - at.x) * s / d, y: at.y + (to.y - at.y) * s / d };
      if (d <= far) yield to;
      far -= d; at = to;
    }
  }
  get onFoot(): boolean { return this.moving && !this.driving && !this.aboard && !this.ride; }
  comesOver(c: Live, seconds: number): boolean { if (this.onFoot) for (const p of this.ahead(this.speed * seconds)) if (this.bars?.at(p) === c) return true; return false; }
  isOver(c: Live): boolean { return this.onFoot && this.bars?.at(this.pos) === c; }

  private walk(dt: number): void {
    let left = this.speed * dt;
    const was = this.barred;
    this.barred = false;
    if (this.bars) { let from = this.pos; for (const p of this.ahead(left + 0.25)) { if (this.bars.stops(from, p)) { this.barred = true; return; } from = p; } }
    if (this.lifts?.all.length) { let from = this.pos; for (const p of this.ahead(left + 0.25)) { if (this.lifts.stops(from, p, this.speed)) { this.barred = true; return; } from = p; } }
    if (was) this.pace(); // no time lost: the rest goes quicker
    while (left > 0 && this.next < this.line.length) {
      const to = this.line[this.next]!, dx = to.x - this.pos.x, dy = to.y - this.pos.y, d = Math.hypot(dx, dy);
      if (d > 0.001) this.heading = { x: dx / d, y: dy / d };
      if (d > left) { this.pos = { x: this.pos.x + dx / d * left, y: this.pos.y + dy / d * left }; return; }
      this.pos = { ...to };
      left -= d;
      this.next++;
    }
    if (this.next < this.line.length || this.ride || (this.legs[0] && 'drive' in this.legs[0])) return;
    const leg = this.legs.shift() as Leg | undefined;
    if (!leg) this.arrive();
    else if ('ferry' in leg) this.ride = leg; // the ferry takes it from here
    else this.take(leg.line);
  }

  private arrive(): void {
    this.state = 'there';
    this.since = this.clock;
    this.carrying = false;
    if (this.leaving) this.gone = true;
  }

  // ---------- the ferry (boats.ts) ----------

  private step = 0; // 0 on the pier, 1 on deck
  // Every frame aboard: where its spot on deck is. `off`: the ferry is in at the other side.
  sail(deck: Point, dt: number): void {
    this.aboard = true;
    this.step = Math.min(1, this.step + dt / BOARDING);
    const from = this.pier(this.ride!, 0).spot, k = this.step;
    this.pos = k < 1 ? { x: from.x + (deck.x - from.x) * k, y: from.y + (deck.y - from.y) * k } : deck;
  }
  get onDeck(): boolean { return this.aboard && this.step >= 1; }
  land(): void {
    const spot = this.pier(this.ride!, 1).spot;
    this.aboard = false;
    this.step = 0;
    this.ride = undefined;
    const leg = this.legs.shift();
    this.take([{ ...this.pos }, spot, ...(leg && 'line' in leg ? leg.line : [])]);
    this.byCar();
    this.pace();
  }

  // ---------- every frame ----------

  update(dt: number, eyes: Eyes): void {
    this.clock += dt;
    if (this.car) this.rideOn();
    if (this.moving && !this.aboard && !this.driving) this.walk(dt);
    if (this.gone) return;
    if (this.working && this.done && this.clock - this.since > WORK) { this.goal = 'resting'; if (this.tone === 'plain') this.tone = 'faint'; }

    const stepping = this.moving && !this.ride && !this.barred, there = this.place.face;
    const look = stepping || this.barred || !there ? this.heading : { x: there.x - this.pos.x, y: there.y - this.pos.y }, seen = eyes.turn(this.ride ? { x: 1, y: 1 } : look);
    this.facing = stepping || this.barred ? facingOf(seen.x, seen.y, this.facing) : this.goal === 'resting' || this.ride ? YOU : directionOf(seen.x, seen.y);
    const at = eyes.at(this.pos, this.heading);
    this.root.setPosition(at.x, at.y).setVisible(!this.driving);
    if (this.driving) return;
    if (this.root.depth !== at.depth) this.root.setDepth(at.depth);

    // Walking keeps up with the ground as well as it can: a step is quicker the faster it goes.
    const quick = Math.min(this.speed, RUNS) / STROLL * 1.3;
    if (stepping) this.person.show(this.carrying ? 'carry' : 'walk', this.facing, dt * quick);
    else this.person.show(this.feels(dt), turnedTo(this.facing, this.goal === 'editing' ? 1 : 2), dt);
  }

  // What it does as it stands there: what it feels goes first.
  private feels(dt: number): Show {
    if (this.ride || this.barred) return 'stand';
    if (this.isAsking) return 'ask';
    if (this.mood) {
      this.mood.left = (this.mood.left ?? this.person.lasts(this.mood.move, MOOD)) - dt;
      if (this.mood.left > 0) return this.mood.move;
      this.mood = undefined;
    }
    if (this.asleep) return 'rest';
    if (this.trouble && (this.goal === 'resting' || this.clock % (PUZZLED + AT_IT) < PUZZLED)) return 'stuck';
    return MOVE[this.goal];
  }
  // What's wrong, for its label.
  get note(): string { return !this.trouble || this.asleep || this.isAsking || this.leaving ? '' : this.trouble === 'failing' ? 'keeps failing' : 'stuck a while'; }

  // The picture of it now, for the live turn.
  get drawn(): boolean { return this.person.ready && !this.driving; }
  card() { const { frame, originX, originY, scaleX } = this.person.sprite; return { frame, originX, originY, scale: scaleX * this.root.scale }; }

  light(tint: number): void { for (const o of this.root.list) shade(o, tint); }
  destroy(): void { this.getOut(); this.gone = true; this.root.destroy(); }
}
