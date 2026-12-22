// One agent in a new city: who it is, where it's going and what it does there. It lives in tiles as
// the plan has them, so turning the view changes only how it's drawn (agents.ts gives it `Eyes`).
//
//   walking -> its place -> working -> (done, and shown a moment) -> resting
//   walking -> a pier -> waits -> aboard the ferry (boats.ts) -> ashore, walks on
//
// New work comes faster than anybody walks, so a trip never takes much longer than LONGEST:
// close by is a stroll, across the city a run.
import type * as Phaser from 'phaser';
import type { Leg, Place, Walking } from '../../shared/city/walking.ts';
import type { MoveName } from '../../shared/cast.ts';
import type { Point } from '../../shared/town.ts';
import { facingOf } from '../../shared/walk.ts';
import { directionOf, TOWARDS_YOU } from '../art.ts';
import { drawHat, type HatKind } from '../hats.ts';
import { Person } from '../people.ts';
import { ICON, MOVE, SHOWS_RESULT, type Activity, type Goal } from '../worker.ts';
import { inkable, shade } from './night.ts';

const STROLL = 5; //      tiles a second
const LONGEST = 5; //     seconds on foot, about, for the longest trip
const WORK = 0.8; //      seconds anything it does shows for, at least
const MOOD = 1.6; //      seconds it cheers or slumps
const BOARDING = 0.7; //  seconds from the pier's end to the deck

export type Look = { key: string; name: string; colour: number; hat: HatKind; character: string; small: boolean };
// How the side of the city now shown sees a place: on screen, and a direction turned with it.
export type Eyes = { at: (p: Point, heading: Point) => { x: number; y: number; depth: number }; turn: (d: Point) => Point };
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
  gone = false;
  site?: string; //          the building it works at
  private legs: Leg[] = [];
  private line: Point[] = [];
  private next = 0;
  private speed = STROLL;
  private state: 'walking' | 'there' = 'there';
  private leaving = false;
  private done = false;
  private asleep = false;
  private mood?: { move: MoveName; until: number };
  private clock = 0;
  private since = 0;
  private label = '';
  private heading: Point = { x: 1, y: 1 };
  private facing = TOWARDS_YOU;
  private carrying = false;
  private readonly person: Person;
  private readonly hat: Phaser.GameObjects.Graphics;
  walking: Walking; // the streets as they are now

  constructor(scene: Phaser.Scene, walking: Walking, look: Look, start: Place) {
    this.look = look; this.walking = walking; this.place = start; this.pos = { ...start.at };
    const done = inkable(scene), ring = scene.add.graphics().setData('light', 1)
      .fillStyle(look.colour, 0.55).fillEllipse(0, 0, 16, 8).lineStyle(1.5, look.colour, 1).strokeEllipse(0, 0, 16, 8);
    this.person = new Person(scene, look.character);
    this.hat = drawHat(scene, look.hat, look.colour);
    done();
    this.root = scene.add.container(0, 0, [ring, this.person.sprite, this.hat]).setData('light', 1);
    if (look.small) this.root.setScale(0.85);
  }

  get isLeaving(): boolean { return this.leaving; }
  get isAsking(): boolean { return this.tone === 'hand'; }
  get moving(): boolean { return this.state === 'walking'; }
  get waiting(): boolean { return !!this.ride && !this.aboard && this.next >= this.line.length; } // on the pier
  get working(): Activity | undefined { return this.state === 'there' && this.goal !== 'resting' && !this.asleep ? this.goal : undefined; }
  // Where the camera should look: a ride goes on the boat's deck.
  get head(): number { return -this.person.head()[1] * this.root.scale; }

  goTo(to: Place, goal: Goal, label: string, icon?: string, instant = false): void {
    if (this.leaving) return;
    this.goal = goal;
    this.done = this.asleep = false;
    this.mood = undefined;
    this.label = label;
    this.say(goal === 'resting' ? label : `${icon ?? ICON[goal]} ${label}`);
    if (instant) this.put(to); else this.setOut(to);
  }

  finish(ok: boolean): void {
    this.done = true;
    if (!ok) this.say(`❌ ${this.label}`, 'failed');
    else if (SHOWS_RESULT.has(this.goal)) this.say(`✅ ${this.label}`);
    else if (this.tone === 'hand') this.say(this.label);
    if (!ok) this.mood = { move: 'upset', until: this.clock + MOOD };
    else if (this.goal === 'testing' || this.goal === 'tending') this.mood = { move: 'cheer', until: this.clock + MOOD };
    if (ok && this.goal === 'docking') this.carrying = true;
  }

  ask(label: string): void { if (this.leaving) return; this.asleep = false; this.say(`✋ ${label}`, 'hand'); }

  sleep(label: string): void {
    if (this.leaving) return;
    this.goal = 'resting';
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
    this.place = to;
    this.pos = { ...to.at };
    this.legs = []; this.line = []; this.next = 0;
    this.ride = undefined;
    this.aboard = false;
    this.arrive();
  }

  // ---------- getting about ----------

  private setOut(to: Place): void {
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
    for (const line of [this.line.slice(this.next), ...this.legs.flatMap(l => 'line' in l ? [l.line] : [])]) for (let i = 1; i < line.length; i++) far += Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y);
    this.speed = Math.max(STROLL * (this.look.small ? 1.1 : 1), far / LONGEST);
  }

  private walk(dt: number): void {
    let left = this.speed * dt;
    while (left > 0 && this.next < this.line.length) {
      const to = this.line[this.next]!, dx = to.x - this.pos.x, dy = to.y - this.pos.y, d = Math.hypot(dx, dy);
      if (d > 0.001) this.heading = { x: dx / d, y: dy / d };
      if (d > left) { this.pos = { x: this.pos.x + dx / d * left, y: this.pos.y + dy / d * left }; return; }
      this.pos = { ...to };
      left -= d;
      this.next++;
    }
    if (this.next < this.line.length || this.ride) return;
    const leg = this.legs.shift();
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
  }

  // ---------- every frame ----------

  update(dt: number, eyes: Eyes): void {
    this.clock += dt;
    if (this.moving && !this.aboard) this.walk(dt);
    if (this.gone) return;
    if (this.working && this.done && this.clock - this.since > WORK) { this.goal = 'resting'; if (this.tone === 'plain') this.tone = 'faint'; }
    if (this.mood && this.clock > this.mood.until) this.mood = undefined;

    const stepping = this.moving && !this.ride, there = this.place.face;
    const look = stepping || !there ? this.heading : { x: there.x - this.pos.x, y: there.y - this.pos.y }, seen = eyes.turn(this.ride ? { x: 1, y: 1 } : look);
    this.facing = stepping ? facingOf(seen.x, seen.y, this.facing) : this.goal === 'resting' || this.ride ? TOWARDS_YOU : directionOf(seen.x, seen.y);
    const at = eyes.at(this.pos, this.heading);
    this.root.setPosition(at.x, at.y);
    if (this.root.depth !== at.depth) this.root.setDepth(at.depth);

    if (stepping) this.person.show(this.carrying ? 'carry' : 'walk', this.facing);
    else if (this.ride) this.person.show(this.carrying ? 'carry' : 'stand', TOWARDS_YOU);
    else if (this.isAsking) this.person.show('ask', TOWARDS_YOU);
    else if (this.mood) this.person.show(this.mood.move, TOWARDS_YOU);
    else if (this.asleep) this.person.show('sleep', TOWARDS_YOU);
    else this.person.show(MOVE[this.goal], this.facing);
    const [hx, hy] = this.person.head();
    this.hat.setPosition(hx, hy);
  }

  // The picture of it now, for the live turn.
  card() { const { frame, originX, originY, scaleX } = this.person.sprite; return { frame, originX, originY, scale: scaleX * this.root.scale }; }

  light(tint: number): void { for (const o of this.root.list) shade(o, tint); }
  destroy(): void { this.gone = true; this.root.destroy(); }
}
