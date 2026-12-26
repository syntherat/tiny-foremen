// How a new city's ferries sail (docs/sea.md), one each between its two landings: by the timetable (shared/city/ferryTimes.ts),
// or at once and fast when an agent waits. The ships never change their way (shared/city/shipping.ts), so a ferry looks
// ahead and leaves when it will be clear of them. How they look: boats.ts, client/three/ships.ts.
import type { Scenery } from '../../shared/city/scenery.ts';
import { bridged, CALM, leaves, left as lastLeft, lies } from '../../shared/city/ferryTimes.ts';
import type { Sea, SeaDay } from '../../shared/city/shipping.ts';
import { longOf, type FerryKind } from '../../shared/city/ships.ts';
import type { CityView } from '../../shared/city/view.ts';
import { smooth, type Walking } from '../../shared/city/walking.ts';
import type { Point } from '../../shared/town.ts';

const CROSSING = 6; //   seconds, about, however far, with an agent aboard
const SLOWEST = 8; //    tiles a second out at sea then
const PATIENT = 40; //   seconds a ferry by the timetable waits for a ship at most, before it leaves this crossing out
const WAIT = 0.9; //     seconds tied up once somebody's aboard, for others
const SWING = 2.6; //    radians a second it turns
// The open deck at the stern: where people stand, along and across in tiles, and its height in pixels.
export const DECKS: Record<FerryKind, { up: number; spots: [number, number][] }> = {
  foot: { up: 7, spots: [[-0.75, -0.3], [-1.5, 0.3], [-2.1, -0.25], [-0.75, 0.3], [-1.5, -0.3], [-2.1, 0.25], [-1.1, 0]] },
  fast: { up: 18, spots: [[-4.3, 0], [-4.4, 0.6], [-4.4, -0.6], [-4.2, 1.1], [-4.2, -1.1], [-4.5, 0.3], [-4.5, -0.3]] },
};

// Somebody who takes it: an agent (agent.ts).
export type Rider = { gone: boolean; waiting: boolean; onDeck: boolean; ride?: { ferry: number; from: 0 | 1 } | undefined; land(): void; sail(at: Point, dt: number): void };
export type Ferry<R extends Rider = Rider> = {
  ferry: number; paint: number; route: Point[]; lengths: number[]; total: number; end: 0 | 1; at: number; sailing: boolean; speed: number; waited: number; angle: number; kind: FerryKind; pos: Point; h: Point; deck: (typeof DECKS)[FerryKind]; aboard: R[];
  calm: number; bridged: boolean; phase: number; top: number; quick: boolean; plan: Place[]; // calm: its speed by the timetable; top: on this crossing; quick: for an agent; plan: where it will be; pos, h: where it is, and where its bow points
};
type Place = { t: number; at: Point };

export class Ferries<R extends Rider = Rider> {
  readonly all: Ferry<R>[] = [];
  private readonly sea: Sea;
  constructor(view: CityView, scenery: Scenery, walking: Walking, sea: Sea, hour = 12) {
    this.sea = sea;
    view.ferries.forEach((f, ferry) => {
      const piers = walking.piers[ferry];
      if (!piers) return;
      const { kind, paint, way } = scenery.sailings[ferry]!;
      if (way.length < 2) return;
      const route = smooth(way), lengths = [0];
      for (let i = 1; i < route.length; i++) lengths.push(lengths[i - 1]! + Math.hypot(route[i]!.x - route[i - 1]!.x, route[i]!.y - route[i - 1]!.y));
      const b: Ferry<R> = { ferry, paint, route, lengths, total: lengths.at(-1)!, end: 0, at: 0, sailing: false, speed: 0, waited: 0, angle: 0, kind, pos: route[0]!, h: { x: 0, y: 1 }, deck: DECKS[kind], aboard: [],
        calm: CALM[kind], bridged: bridged(f.from, f.to, scenery.ways, scenery.roadBridges), phase: ferry * 17.3, top: CALM[kind], quick: false, plan: [] };
      // As the page opens it is where the timetable has it.
      const { end, ago } = lastLeft(sea.clock, this.gap(b, hour), b.phase), gone = b.calm * Math.max(0, ago - 2);
      b.end = end; b.at = end ? b.total : 0;
      if (gone < b.total - 6 && gone > 0) { b.sailing = true; b.speed = b.calm; b.at = end ? b.total - gone : gone; } else if (gone > 0) { b.end = end ? 0 : 1; b.at = end ? 0 : b.total; }
      const [p, q] = b.sailing ? [at(b, b.at), at(b, b.at + (b.end ? -1.5 : 1.5))] : [piers[b.end]!.spot, piers[b.end]!.berth];
      b.angle = Math.atan2(q.y - p.y, q.x - p.x);
      b.pos = at(b, b.at); b.h = { x: Math.cos(b.angle), y: Math.sin(b.angle) };
      this.all.push(b);
    });
  }
  private gap(b: Ferry<R>, hour: number): number { return b.total / b.calm + 6 + lies(hour, b.bridged); }

  // One moment of a crossing: slow away from the pier, and slow at the other.
  private step(b: Pick<Ferry, 'at' | 'speed' | 'top' | 'quick'>, goal: number, dt: number): void {
    const left = Math.abs(goal - b.at);
    b.speed = Math.min(b.top, b.speed + b.top * dt / (b.quick ? 0.8 : 6), Math.max(b.quick ? 2 : 0.5, left * (b.quick ? 1.8 : 0.35)));
    b.at += Math.sign(goal - b.at) * Math.min(left, b.speed * dt);
  }
  // Where it would be, second by second, if it left now this fast; undefined if a ship or another ferry would be in its way.
  private crossing(b: Ferry<R>, top: number, quick: boolean): Place[] | undefined {
    const out: Place[] = [], goal = b.end ? 0 : b.total, me = { at: b.at, speed: 0, top, quick }, round = longOf(b.kind) / 2;
    for (let t = 0; t < 400 && Math.abs(goal - me.at) > 0.05; t += 0.25) { this.step(me, goal, 0.25); if (t % 1 === 0) out.push({ t: this.sea.clock + t, at: at(b, me.at) }); }
    const free = this.sea.keeps(out, round) && this.all.every(o => o === b || !o.sailing || o.plan.every(p => { const q = out[Math.round(p.t - this.sea.clock)]; return !q || p.t < this.sea.clock || Math.hypot(q.at.x - p.at.x, q.at.y - p.at.y) > round + longOf(o.kind) / 2 + 1; }));
    return free ? out : undefined;
  }

  update(dt: number, agents: R[], day: SeaDay): void {
    for (const b of this.all) {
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
        b.angle += Math.max(-most, Math.min(most, off));
      }
      b.pos = pos; b.h = { x: Math.cos(b.angle), y: Math.sin(b.angle) };
      b.aboard.forEach((a, i) => { const [u, v] = b.deck.spots[i % b.deck.spots.length]!; a.sail({ x: pos.x + b.h.x * u - b.h.y * v, y: pos.y + b.h.y * u + b.h.x * v }, dt); });
    }
  }
  private go(b: Ferry<R>, top: number, quick: boolean, plan: Place[]): void { b.sailing = true; b.speed = 0; b.top = top; b.quick = quick; b.plan = plan; }
  private hurries(b: Ferry<R>): boolean { const me = { ...b }, out: Place[] = [], goal = b.end ? 0 : b.total; for (let t = 0; t < 60 && Math.abs(goal - me.at) > 0.05; t += 0.25) { this.step(me, goal, 0.25); if (t % 1 === 0) out.push({ t: this.sea.clock + t, at: at(b, me.at) }); } if (!this.sea.keeps(out, longOf(b.kind) / 2)) return false; b.plan = out; return true; }
  // The one this agent is aboard of.
  of(a: R): Ferry<R> | undefined { return this.all.find(b => b.aboard.includes(a)); }
}

function at(b: Pick<Ferry, 'total' | 'lengths' | 'route'>, d: number): Point {
  const s = Math.max(0, Math.min(b.total, d));
  let lo = 0, hi = b.lengths.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b.lengths[m]! <= s) lo = m; else hi = m; }
  const p = b.route[lo]!, q = b.route[hi]!, k = (s - b.lengths[lo]!) / ((b.lengths[hi]! - b.lengths[lo]!) || 1);
  return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k };
}
