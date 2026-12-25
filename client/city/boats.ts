// The ferries of a new city, one each between its two landings, and its ships (docs/sea.md). A ferry sails by its timetable
// (shared/city/ferryTimes.ts); when an agent waits it goes at once, and fast. The ships go where shared/city/shipping.ts
// says. Those never change their way, so a ferry looks ahead and leaves when it will be clear of them.
import * as Phaser from 'phaser';
import type { Walking } from '../../shared/city/walking.ts';
import { smooth } from '../../shared/city/walking.ts';
import type { CityView } from '../../shared/city/view.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import { bridged, CALM, leaves, left as lastLeft, lies } from '../../shared/city/ferryTimes.ts';
import { Sea, type Fleet, type SeaDay } from '../../shared/city/shipping.ts';
import { longOf, type FerryKind, type Moored } from '../../shared/city/ships.ts';
import type { Point } from '../../shared/town.ts';
import { PHONE } from '../device.ts';
import { iso } from '../iso.ts';
import { Afloat } from './afloat.ts';
import type { Agent, Eyes } from './agent.ts';
import { ModelPics } from './modelPics.ts';
import type { Side } from './side.ts';
import type { Ship3 } from './turn.ts';

const PICTURES = PHONE ? 40 : 90, ROOM = (PHONE ? 16 : 60) * 2 ** 20; // kept of them, and the bytes they may take
const ROUND = 128; //    pictures of each all round: a long ship swings in small steps
const CROSSING = 6; //   seconds, about, however far, with an agent aboard
const SLOWEST = 8; //    tiles a second out at sea then
const PATIENT = 40; //   seconds a ferry by the timetable waits for a ship at most, before it leaves this crossing out
const WAIT = 0.9; //     seconds tied up once somebody's aboard, for others
const SWING = 2.6; //    radians a second it turns
// The open deck at the stern: where people stand, along and across in tiles, and its height in pixels.
const DECKS: Record<FerryKind, { up: number; spots: [number, number][] }> = {
  foot: { up: 7, spots: [[-0.75, -0.3], [-1.5, 0.3], [-2.1, -0.25], [-0.75, 0.3], [-1.5, -0.3], [-2.1, 0.25], [-1.1, 0]] },
  fast: { up: 18, spots: [[-4.3, 0], [-4.4, 0.6], [-4.4, -0.6], [-4.2, 1.1], [-4.2, -1.1], [-4.5, 0.3], [-4.5, -0.3]] },
};

type Boat = {
  ferry: number; paint: number; route: Point[]; lengths: number[]; total: number; end: 0 | 1; at: number; sailing: boolean; speed: number; waited: number; angle: number; ship: Afloat; deck: (typeof DECKS)[FerryKind]; aboard: Agent[];
  calm: number; bridged: boolean; phase: number; top: number; quick: boolean; plan: Place[]; // calm: its speed by the timetable; top: on this crossing; quick: for an agent; plan: where it will be
};
type Place = { t: number; at: Point };
type View = { x: number; y: number; right: number; bottom: number };

export class Boats {
  private readonly boats: Boat[] = [];
  private readonly sailing = new Map<string, Afloat>(); // the ships, by their ids
  private lying: Moored[] = []; //                         till the painter has worked out their ways
  private readonly pics: ModelPics;
  private readonly scene: Phaser.Scene;
  readonly sea: Sea;
  private tint = 0xffffff;
  private glow = 0;

  constructor(scene: Phaser.Scene, view: CityView, scenery: Scenery, walking: Walking, sea = new Sea(Date.now() / 1000), day?: SeaDay) {
    this.scene = scene; this.sea = sea; this.pics = new ModelPics(scene, 'sea', PICTURES, ROUND, ROOM);
    view.ferries.forEach((f, ferry) => {
      const piers = walking.piers[ferry];
      if (!piers) return;
      const { kind, paint, way } = scenery.sailings[ferry]!;
      if (way.length < 2) return;
      const route = smooth(way), lengths = [0];
      for (let i = 1; i < route.length; i++) lengths.push(lengths[i - 1]! + Math.hypot(route[i]!.x - route[i - 1]!.x, route[i]!.y - route[i - 1]!.y));
      const b: Boat = { ferry, paint, route, lengths, total: lengths.at(-1)!, end: 0, at: 0, sailing: false, speed: 0, waited: 0, angle: 0, ship: new Afloat(scene, this.pics, kind, paint, true, true), deck: DECKS[kind], aboard: [],
        calm: CALM[kind], bridged: bridged(f.from, f.to, scenery.ways, scenery.roadBridges), phase: ferry * 17.3, top: CALM[kind], quick: false, plan: [] };
      // As the page opens it is where the timetable has it.
      const { end, ago } = lastLeft(sea.clock, this.gap(b, day?.hour ?? 12), b.phase), gone = b.calm * Math.max(0, ago - 2);
      b.end = end; b.at = end ? b.total : 0;
      if (gone < b.total - 6 && gone > 0) { b.sailing = true; b.speed = b.calm; b.at = end ? b.total - gone : gone; } else if (gone > 0) { b.end = end ? 0 : 1; b.at = end ? 0 : b.total; }
      const [p, q] = b.sailing ? [at(b, b.at), at(b, b.at + (b.end ? -1.5 : 1.5))] : [piers[b.end]!.spot, piers[b.end]!.berth];
      b.angle = Math.atan2(q.y - p.y, q.x - p.x);
      this.boats.push(b);
    });
    this.moor(scenery.moored);
  }
  private gap(b: Boat, hour: number): number { return b.total / b.calm + 6 + lies(hour, b.bridged); }

  // The harbour's ships, as it is now. fleet: all the city's, with their ways.
  moor(moored: Moored[], fleet?: Fleet, day: SeaDay = { hour: 12, storm: false }): void {
    if (fleet) { this.sea.set(PHONE ? fleet.filter((h, i) => h.home || i % 2 === 0) : fleet, day); this.lying = []; } else if (JSON.stringify(moored) !== JSON.stringify(this.lying)) { this.lying = moored; this.sea.set([], day); }
  }

  private get ships(): Afloat[] { return [...this.boats.map(b => b.ship), ...this.sailing.values()]; }
  get images(): Phaser.GameObjects.Image[] { return this.ships.flatMap(s => s.images); }

  // One moment of a crossing: slow away from the pier, and slow at the other.
  private step(b: Pick<Boat, 'at' | 'speed' | 'top' | 'quick'>, goal: number, dt: number): void {
    const left = Math.abs(goal - b.at);
    b.speed = Math.min(b.top, b.speed + b.top * dt / (b.quick ? 0.8 : 6), Math.max(b.quick ? 2 : 0.5, left * (b.quick ? 1.8 : 0.35)));
    b.at += Math.sign(goal - b.at) * Math.min(left, b.speed * dt);
  }
  // Where it would be, second by second, if it left now this fast; undefined if a ship or another ferry would be in its way.
  private crossing(b: Boat, top: number, quick: boolean): Place[] | undefined {
    const out: Place[] = [], goal = b.end ? 0 : b.total, me = { at: b.at, speed: 0, top, quick }, round = longOf(b.ship.kind) / 2;
    for (let t = 0; t < 400 && Math.abs(goal - me.at) > 0.05; t += 0.25) { this.step(me, goal, 0.25); if (t % 1 === 0) out.push({ t: this.sea.clock + t, at: at(b, me.at) }); }
    const free = this.sea.keeps(out, round) && this.boats.every(o => o === b || !o.sailing || o.plan.every(p => { const q = out[Math.round(p.t - this.sea.clock)]; return !q || p.t < this.sea.clock || Math.hypot(q.at.x - p.at.x, q.at.y - p.at.y) > round + longOf(o.ship.kind) / 2 + 1; }));
    return free ? out : undefined;
  }

  // still: the picture stands while you turn it. seen: what of the map is on the screen, in pixels.
  update(dt: number, agents: Agent[], eyes: Eyes, day: SeaDay, side: Pick<Side, 'afloat'>, seen: View, still = false): void {
    if (!still) this.sea.update(dt, day);
    for (const b of this.boats) {
      b.aboard = b.aboard.filter(a => !a.gone);
      const waiting = agents.filter(a => a.waiting && a.ride!.ferry === b.ferry), fast = Math.max(SLOWEST, b.total / CROSSING);
      if (!b.sailing) {
        for (const a of waiting) if (a.ride!.from === b.end) { b.aboard.push(a); b.waited = 0; }
        b.waited += dt;
        const quick = b.aboard.length ? b.waited > WAIT && b.aboard.every(a => a.onDeck) : waiting.length > 0, clock = this.sea.clock, gap = this.gap(b, day.hour), due = leaves(b.end, clock - PATIENT, gap, b.phase);
        if (quick) {
          // A little faster or slower, if a ship is in the way.
          for (const top of [fast, fast * 1.4, fast * 0.7, fast * 0.5]) { const plan = this.crossing(b, top, true); if (plan) { this.go(b, top, true, plan); break; } }
        } else if (!b.aboard.length && !waiting.length && due <= clock && b.waited > 4) { const plan = this.crossing(b, b.calm, false); if (plan) this.go(b, b.calm, false, plan); }
      } else if (!b.quick && waiting.length) { // somebody needs it: it hurries, if nothing is in its way
        const was = b.top; b.top = fast; b.quick = true;
        if (!this.hurries(b)) { b.top = was; b.quick = false; }
      }
      const was = b.at;
      if (b.sailing) {
        const goal = b.end ? 0 : b.total;
        this.step(b, goal, dt);
        if (Math.abs(goal - b.at) < 0.05) {
          b.at = goal; b.sailing = false; b.end = b.end ? 0 : 1; b.waited = 0; b.plan = []; b.quick = false;
          for (const a of b.aboard) a.land();
          b.aboard = [];
        }
      }
      // Bow first, swinging round once it's clear of the pier it backed away from.
      const pos = at(b, b.at), way = b.end ? -1 : 1, near = Math.min(b.at, b.total - b.at);
      if (b.sailing && b.at !== was && near > 3) {
        const p = at(b, b.at + way * 1.5), want = Math.atan2(p.y - pos.y, p.x - pos.x), off = Math.atan2(Math.sin(want - b.angle), Math.cos(want - b.angle)), most = (b.quick ? SWING : 0.7) * dt;
        b.angle += Phaser.Math.Clamp(off, -most, most);
      }
      const h = { x: Math.cos(b.angle), y: Math.sin(b.angle) };
      if (this.inView(pos, eyes, h, seen, 6) || b.aboard.length) b.ship.draw(pos, h, eyes, dt, 1, undefined, side.afloat(pos, h, longOf(b.ship.kind))); else b.ship.hide();
      b.aboard.forEach((a, i) => { const [u, v] = b.deck.spots[i % b.deck.spots.length]!; a.sail({ x: pos.x + h.x * u - h.y * v, y: pos.y + h.y * u + h.x * v }, dt); });
    }
    const here = new Set<string>();
    const show = (id: string, kind: Moored['kind'], paint: number, at: Point, way: Point, alpha = 1, soon?: Point) => {
      here.add(id);
      let ship = this.sailing.get(id);
      if (!ship) { this.sailing.set(id, ship = new Afloat(this.scene, this.pics, kind, paint, true)); ship.light(this.tint, this.glow); }
      if (alpha > 0.01 && this.inView(at, eyes, way, seen, longOf(kind))) ship.draw(at, way, eyes, dt, alpha, soon, side.afloat(at, way, longOf(kind))); else ship.hide();
    };
    for (const { kind, paint, at, way } of this.lying) show(`${kind} ${Math.round(at.x)},${Math.round(at.y)}`, kind, paint, at, way);
    for (const { hull, pose } of this.sea.all()) show(hull.id, hull.kind, hull.paint, pose.at, pose.way, pose.away ? 0 : pose.seen, { x: Math.cos(pose.soon), y: Math.sin(pose.soon) });
    for (const [id, ship] of this.sailing) if (!here.has(id)) { ship.destroy(); this.sailing.delete(id); }
    this.pics.tidy(() => this.ships.flatMap(s => s.textures));
  }
  private go(b: Boat, top: number, quick: boolean, plan: Place[]): void { b.sailing = true; b.speed = 0; b.top = top; b.quick = quick; b.plan = plan; }
  private hurries(b: Boat): boolean { const me = { ...b }, out: Place[] = [], goal = b.end ? 0 : b.total; for (let t = 0; t < 60 && Math.abs(goal - me.at) > 0.05; t += 0.25) { this.step(me, goal, 0.25); if (t % 1 === 0) out.push({ t: this.sea.clock + t, at: at(b, me.at) }); } if (!this.sea.keeps(out, longOf(b.ship.kind) / 2)) return false; b.plan = out; return true; }
  private inView(p: Point, eyes: Eyes, h: Point, seen: View, long: number): boolean { const q = eyes.at(p, h), by = long * iso(1, 0).x * 0.75 + 120; return q.x > seen.x - by && q.x < seen.right + by && q.y > seen.y - by && q.y < seen.bottom + by; }

  // An agent stands this high over the water it's on, and in front of the boat.
  deckOf(a: Agent): { up: number; depth: number } | undefined {
    const b = this.boats.find(b => b.aboard.includes(a));
    return b && a.onDeck ? { up: b.deck.up, depth: b.ship.depth + 0.01 } : undefined;
  }

  // As they are now, for the live turn.
  models(): Ship3[] {
    const h = (a: number) => ({ x: Math.cos(a), y: Math.sin(a) });
    return [...this.boats.map(b => ({ kind: b.ship.kind, paint: b.paint, at: at(b, b.at), way: h(b.angle) })), ...this.lying, ...this.sea.all().filter(s => !s.pose.away && s.pose.seen > 0.5).map(({ hull: { kind, paint }, pose: { at, way } }) => ({ kind, paint, at, way }))];
  }
  light(tint: number, glow: number): void { this.tint = tint; this.glow = glow; for (const s of this.ships) s.light(tint, glow); }
  destroy(): void { for (const s of this.ships) s.destroy(); this.pics.destroy(); }
}

function at(b: Boat, d: number): Point {
  const s = Math.max(0, Math.min(b.total, d));
  let lo = 0, hi = b.lengths.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b.lengths[m]! <= s) lo = m; else hi = m; }
  const p = b.route[lo]!, q = b.route[hi]!, k = (s - b.lengths[lo]!) / ((b.lengths[hi]! - b.lengths[lo]!) || 1);
  return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k };
}
