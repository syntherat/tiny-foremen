// The ferries of a new city: one boat each, between its two landings. It goes when somebody waits,
// and stays where it last tied up.
import * as Phaser from 'phaser';
import type { Walking } from '../../shared/city/walking.ts';
import { smooth } from '../../shared/city/walking.ts';
import type { CityView } from '../../shared/city/view.ts';
import { pictureKey } from '../../shared/modernLooks.ts';
import type { Point } from '../../shared/town.ts';
import { originOf } from '../modernBuildings.ts';
import type { Agent, Eyes } from './agent.ts';
import { shade } from './night.ts';

export const BOAT = 'ships-boat-tow-b';
const CROSSING = 6; //   seconds, about, however far
const SLOWEST = 8; //    tiles a second out at sea
const WAIT = 0.9; //     seconds tied up once somebody's aboard, for others
const SWING = 2.6; //    radians a second it turns
const DECK: [number, number][] = [[1.1, 0], [1.6, 0.35], [1.6, -0.35], [-1.6, 0.3], [-1.6, -0.3], [0.7, 0.4], [0.7, -0.4]]; // spots on deck: along, across
const DECK_UP = 9; //    pixels

type Boat = { ferry: number; route: Point[]; lengths: number[]; total: number; end: 0 | 1; at: number; sailing: boolean; speed: number; waited: number; angle: number; image: Phaser.GameObjects.Image; aboard: Agent[] };

export class Boats {
  private readonly boats: Boat[] = [];

  constructor(scene: Phaser.Scene, view: CityView, walking: Walking) {
    view.ferries.forEach((f, ferry) => {
      const piers = walking.piers[ferry];
      if (!piers) return;
      const [a, b] = piers, out = (p: typeof a) => ({ x: p.berth.x - p.spot.x, y: p.berth.y - p.spot.y });
      const clear = (p: typeof a) => { const o = out(p), d = Math.hypot(o.x, o.y) || 1; return { x: p.berth.x + o.x / d * 5, y: p.berth.y + o.y / d * 5 }; };
      const water = f.water.filter((_, i) => i % 6 === 0).map(i => ({ x: i % view.width + 0.5, y: Math.floor(i / view.width) + 0.5 }));
      const far = (p: Point) => Math.min(Math.hypot(p.x - a.berth.x, p.y - a.berth.y), Math.hypot(p.x - b.berth.x, p.y - b.berth.y)) > 8;
      const route = smooth([a.berth, clear(a), ...water.filter(far), clear(b), b.berth]), lengths = [0];
      for (let i = 1; i < route.length; i++) lengths.push(lengths[i - 1]! + Math.hypot(route[i]!.x - route[i - 1]!.x, route[i]!.y - route[i - 1]!.y));
      const o = out(a);
      this.boats.push({ ferry, route, lengths, total: lengths.at(-1)!, end: 0, at: 0, sailing: false, speed: 0, waited: 0, angle: Math.atan2(o.y, o.x), image: scene.add.image(0, 0, pictureKey(BOAT, 0)), aboard: [] });
    });
  }

  get images(): Phaser.GameObjects.Image[] { return this.boats.map(b => b.image); }

  update(dt: number, agents: Agent[], eyes: Eyes): void {
    for (const b of this.boats) {
      b.aboard = b.aboard.filter(a => !a.gone);
      const waiting = agents.filter(a => a.waiting && a.ride!.ferry === b.ferry);
      if (!b.sailing) {
        for (const a of waiting) if (a.ride!.from === b.end) { b.aboard.push(a); b.waited = 0; }
        b.waited += dt;
        const go = b.aboard.length ? b.waited > WAIT && b.aboard.every(a => a.onDeck) : waiting.length > 0;
        if (go) { b.sailing = true; b.speed = 0; }
      }
      const was = b.at;
      if (b.sailing) {
        const goal = b.end ? 0 : b.total, left = Math.abs(goal - b.at), top = Math.max(SLOWEST, b.total / CROSSING);
        b.speed = Math.min(top, b.speed + top * dt / 0.8, Math.max(2, left * 1.8));
        b.at += Math.sign(goal - b.at) * Math.min(left, b.speed * dt);
        if (left < 0.05) {
          b.at = goal; b.sailing = false; b.end = b.end ? 0 : 1; b.waited = 0;
          for (const a of b.aboard) a.land();
          b.aboard = [];
        }
      }
      // Bow first, swinging round once it's clear of the pier it backed away from.
      const pos = at(b, b.at), way = b.end ? -1 : 1, near = Math.min(b.at, b.total - b.at);
      if (b.sailing && b.at !== was && near > 3) {
        const p = at(b, b.at + way * 1.5), want = Math.atan2(p.y - pos.y, p.x - pos.x), off = Math.atan2(Math.sin(want - b.angle), Math.cos(want - b.angle));
        b.angle += Phaser.Math.Clamp(off, -SWING * dt, SWING * dt);
      }
      const h = { x: Math.cos(b.angle), y: Math.sin(b.angle) };
      this.draw(b, pos, eyes, eyes.turn(h));
      b.aboard.forEach((a, i) => { const [u, v] = DECK[i % DECK.length]!; a.sail({ x: pos.x + h.x * u - h.y * v, y: pos.y + h.y * u + h.x * v }, dt); });
    }
  }

  // An agent stands this high over the water it's on, and in front of the boat.
  deckOf(a: Agent): { up: number; depth: number } | undefined {
    const b = this.boats.find(b => b.aboard.includes(a));
    return b && a.onDeck ? { up: DECK_UP, depth: b.image.depth + 0.1 } : undefined;
  }

  private draw(b: Boat, pos: Point, eyes: Eyes, h: Point): void {
    const p = eyes.at(pos, h), eighth = ((Math.round(Math.atan2(h.x, h.y) / (Math.PI / 4)) % 8) + 8) % 8; // 0: bow down the y axis, then to x, as the pictures turn
    const key = eighth % 2 ? `${pictureKey(BOAT, 0)}-h${(eighth - 1) / 2}` : pictureKey(BOAT, eighth / 2), o = originOf(b.image.scene, key);
    if (b.image.texture.key !== key || !b.image.getData('set')) b.image.setTexture(key).setOrigin(o.originX / o.width, o.originY / o.height).setScale(0.5).setData('set', 1);
    b.image.setPosition(p.x, p.y);
    if (b.image.depth !== p.depth) b.image.setDepth(p.depth);
  }

  // For the live turn: where each boat is, and which way it points.
  get placed(): { x: number; y: number; angle: number }[] { return this.boats.map(b => ({ ...at(b, b.at), angle: b.angle })); }
  light(tint: number): void { for (const b of this.boats) shade(b.image, tint); }
  destroy(): void { for (const b of this.boats) b.image.destroy(); }
}

function at(b: Boat, d: number): Point {
  const s = Math.max(0, Math.min(b.total, d));
  let lo = 0, hi = b.lengths.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b.lengths[m]! <= s) lo = m; else hi = m; }
  const p = b.route[lo]!, q = b.route[hi]!, k = (s - b.lengths[lo]!) / ((b.lengths[hi]! - b.lengths[lo]!) || 1);
  return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k };
}
