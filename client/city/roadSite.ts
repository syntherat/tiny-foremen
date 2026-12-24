// Road works on the screen (docs/building-works.md): one lane coned off, the machine that takes the old road off, the
// one that lays the new, a tipper in front of them and a roller behind. How far they are, and which lane is closed,
// comes from the traffic (shared/city/roadWorks.ts), which drives past them.
import type * as Phaser from 'phaser';
import type { Point } from '../../shared/town.ts';
import { LANE } from '../../shared/city/lanes.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { part, TAPER, type Side as Lane, type Stretch } from '../../shared/city/roadWorks.ts';
import { facingOf } from '../../shared/walk.ts';
import { iso } from '../iso.ts';
import { sheetOf } from './bigSite.ts';
import { shade, through } from './night.ts';
import type { Side } from './side.ts';
import type { SiteLife } from './siteLife.ts';
import { CrewMember } from './townspeople.ts';

const FLAT = -2, SHARP = 2, SMALL = 0.85; //      the ground's depth; the pictures' pixels; builders next to an agent
const DUG = 0x8d8172, FRESH = 0x3b3e47; //        the ground under a road, and asphalt that is still warm
const EDGE = 0.87, MIDDLE = 0.02; //              tiles from the street's middle: how wide they dig
const PLANER = 2.1, PAVER = 1.75, ROLLER = 1.9; // tiles from a machine to the tipper before it, and to the roller behind
const LORRY = 0.87, FAR = 0.35; //                half a tipper; zoomed out past this there is only the road
const STEP = 1.1, WALK = 0.22; //                 tiles a builder goes on at a time, and the part of that time they walk

type Man = { root: Phaser.GameObjects.Container; member: CrewMember; dir: number };

export class RoadSite {
  readonly side: Side;
  private readonly scene: Phaser.Scene; private readonly s: Stretch;
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly halves: [Phaser.GameObjects.Image[], Phaser.GameObjects.Image[]];
  private readonly parts = new Map<string, Phaser.GameObjects.Image>();
  private readonly men: Man[] = [];
  private used = new Set<string>();
  private sheet?: SiteLife['sheet'];
  private drawn = '';
  private gone = false;

  constructor(scene: Phaser.Scene, s: Stretch, side: Side) {
    this.scene = scene; this.s = s; this.side = side;
    this.ground = scene.add.graphics().setDepth(FLAT + 0.345);
    side.pave(s.cells, false);
    this.halves = [0, 1].map(lane => side.half(s.cells, [this.at(lane as Lane, 0, 0), this.at(lane as Lane, this.long, 0), this.at(lane as Lane, this.long, CELL / 2), this.at(lane as Lane, 0, CELL / 2)], `road:${s.cells[0]}:${lane}`)) as RoadSite['halves'];
    side.take([this.ground, ...this.halves.flat()]);
    sheetOf(scene, 0).then(sheet => { if (!this.gone) this.sheet = sheet; }).catch((err: unknown) => { console.warn('could not draw the machines:', err); });
  }

  private get long(): number { return this.s.cells.length * CELL; }
  // The way cars drive on a lane, as this side sees it.
  private way(lane: Lane): Point { const { x, y } = this.s.ahead, k = lane ? -1 : 1; return this.side.by.step({ x: x * k || 0, y: y * k || 0 }); }
  // u: tiles along the lane from where its cars come in; v: to the right of the street's middle.
  private at(lane: Lane, u: number, v: number): Point {
    const { cells, ahead: { x, y } } = this.s, { cols } = this.side, c = cells[0]!, k = lane ? -1 : 1, along = (lane ? this.long - u : u) - CELL / 2;
    return this.side.by.point({ x: (c % cols + 0.5) * CELL + x * along - y * k * v, y: (Math.floor(c / cols) + 0.5) * CELL + y * along + x * k * v });
  }

  update(seconds: number, tint: number, camera: Phaser.Cameras.Scene2D.Camera): void {
    const { s } = this, lane = s.shut, k = lane === undefined ? 0 : Math.min(1, s.at / s.of), clear = part(k, 'clear'), off = part(k, 'off'), on = part(k, 'on');
    this.halves.forEach((list, i) => { const seen = i < s.done ? 1 : i === lane ? clear : 0; for (const o of list) { o.setVisible(seen > 0).setAlpha(seen); shade(o, tint); } });
    this.used = new Set();
    const mid = iso(...Object.values(this.at(0, this.long / 2, 0)) as [number, number]), v = camera.worldView, near = this.long * 40, seen = camera.zoom >= FAR && Math.abs(mid.x - v.centerX) < v.width / 2 + near && Math.abs(mid.y - v.centerY) < v.height / 2 + near;
    const from = TAPER - 0.2, to = this.long - TAPER + 0.2, span = to - from - 0.5, digs = from + 0.5 + span * off, lays = from + 0.5 + span * on;
    this.strip(lane, off, on, from, to, digs, lays, tint);
    let men = 0;
    if (seen && this.sheet && lane !== undefined) {
      const out = k < 0.5 ? part(k, 'cones') : 1 - clear;
      this.signs(lane, out, tint);
      if (k > 0.04 && k < 0.96) men = this.crew(lane, k < 0.5 ? digs : lays, seconds, tint);
      // Each comes and goes softly: at the start and the end of its part, and the tipper where the closed lane ends.
      const soft = (p: number) => Math.max(0, Math.min(1, p / 0.03, (1 - p) / 0.03)), lorry = (u: number) => Math.max(0, Math.min(1, (this.long - TAPER + 0.4 - LORRY - u) / 0.12));
      if (off > 0 && off < 1) { this.put('planer', 'planer', lane, digs, LANE, tint, soft(off)); this.put('tipper', off > 0.25 ? 'tipper-full' : 'tipper-empty', lane, digs + PLANER, LANE, tint, soft(off) * lorry(digs + PLANER)); }
      if (on > 0 && on < 1) {
        this.put('paver', 'paver', lane, lays, LANE, tint, soft(on)); this.put('tipper', 'tipper-tipping', lane, lays + PAVER, LANE, tint, soft(on) * lorry(lays + PAVER));
        const last = lays - ROLLER, back = last - from; // over the new road and back again
        if (back > 0.6) { const t = seconds / 7 % 2, u = t < 1 ? t : 2 - t; this.put('roller', 'roller', lane, last - (back - 0.4) * (0.5 - 0.5 * Math.cos(u * Math.PI)), LANE, tint, Math.min(1, (back - 0.6) / 0.5) * soft(on)); }
      }
    }
    if (seen && this.sheet) this.lights(lane, tint);
    for (; men < this.men.length; men++) this.men[men]!.root.setVisible(false);
    for (const [key, o] of this.parts) if (!this.used.has(key)) o.setVisible(false);
  }

  // Where the old road is off already, and where the new one lies.
  private strip(lane: Lane | undefined, off: number, on: number, from: number, to: number, digs: number, lays: number, tint: number): void {
    const key = `${lane}:${off.toFixed(3)}:${on.toFixed(3)}:${tint}`;
    if (key === this.drawn) return;
    this.drawn = key;
    const g = this.ground.clear();
    if (lane === undefined || !off) return;
    const piece = (a: number, b: number, colour: number) => { if (b > a) g.fillStyle(through(colour, tint)).fillPoints([[a, MIDDLE], [b, MIDDLE], [b, EDGE], [a, EDGE]].map(([u, v]) => { const p = this.at(lane, u!, v!); return iso(p.x, p.y); }) as Phaser.Math.Vector2[], true); };
    const dug = off < 1 ? digs : to, laid = on <= 0 ? from : on < 1 ? lays : to;
    piece(laid, dug, DUG); piece(from, laid, FRESH);
  }

  private signs(lane: Lane, out: number, tint: number): void {
    const { long } = this, cones: [number, number][] = [[0.7, 0.66], [1.08, 0.42], [1.4, 0.2]], n = Math.max(1, Math.round((long - 2 * TAPER - 0.3) / 0.75));
    for (let i = 0; i <= n; i++) cones.push([TAPER + 0.15 + (long - 2 * TAPER - 0.3) * i / n, 0.05]);
    cones.push([long - 1.4, 0.2], [long - 1.08, 0.42], [long - 0.7, 0.66]);
    cones.forEach(([u, v], i) => { if (i < out * cones.length) this.put('cone' + i, 'cone', lane, u, v, tint); }); // one after the other
    if (out > 0.3) this.put('barrier', 'barrier', lane, 1.62, 0.5, tint, 1, Math.PI);
  }
  // At both ends: who may drive in now.
  private lights(lane: Lane | undefined, tint: number): void {
    const { s } = this;
    if (lane === undefined) return;
    for (const side of [0, 1] as const) this.put('light' + side, s.open && s.go === side ? 'light-go' : 'light-stop', side, -0.15, 1.04, tint, 1, Math.PI);
  }

  private put(key: string, name: string, lane: Lane, u: number, v: number, tint: number, alpha = 1, turn = 0): void {
    if (alpha <= 0) return;
    const d = this.way(lane), frame = `${name}:${((Math.round((Math.atan2(d.x, d.y) + turn) / (Math.PI / 2)) % 4) + 4) % 4}`, f = this.sheet!.frames[frame];
    if (!f) return;
    let o = this.parts.get(key);
    if (!o) { this.parts.set(key, o = this.scene.add.image(0, 0, this.sheet!.key, frame).setScale(1 / SHARP)); this.side.take([o]); }
    const [, , w, h, midX, midY] = f, p = this.at(lane, u, v), q = iso(p.x, p.y);
    if (o.frame.name !== frame) o.setFrame(frame, true, false);
    o.setOrigin(midX / w, midY / h).setPosition(q.x, q.y).setDepth(p.x + p.y).setVisible(true).setAlpha(alpha);
    shade(o, tint);
    this.used.add(key);
  }

  // On the pavement: one by the machine, one behind it, and one who sweeps where it has been.
  private crew(lane: Lane, at: number, seconds: number, tint: number): number {
    const spots: [back: number, v: number, does: 'hammer' | 'tend'][] = [[-0.5, 1.08, 'hammer'], [1.3, 1.08, 'tend'], [3.1, 1.08, 'tend']], d = this.way(lane);
    spots.forEach(([back, v, does], i) => {
      let m = this.men[i];
      if (!m) {
        const member = new CrewMember(this.scene, i + this.s.cells[0]! % 5), root = this.scene.add.container(0, 0, [member.sprite]).setScale(SMALL);
        this.men.push(m = { root, member, dir: 3 });
        this.side.take([root]);
      }
      const n = (at + i * 0.4) / STEP, go = Math.min(1, n % 1 / WALK), u = Math.max(TAPER + 0.2, Math.min(this.long - TAPER, (Math.floor(n) - 1 + go) * STEP - back)), walks = go < 1 && u > TAPER + 0.2, p = this.at(lane, u, v), q = iso(p.x, p.y);
      const face = this.at(lane, u, 0);
      m.dir = walks ? facingOf(d.x, d.y, m.dir) : facingOf(face.x - p.x, face.y - p.y, m.dir);
      m.root.setPosition(q.x, q.y).setDepth(p.x + p.y + 0.02).setVisible(true);
      m.member.show(walks ? 'walk' : (Math.floor(seconds / 6) + i) % 4 ? does : 'stand', m.dir, i * 0.37);
      shade(m.root, tint);
    });
    return spots.length;
  }

  destroy(): void {
    this.gone = true;
    for (const o of [this.ground, ...this.halves.flat(), ...this.parts.values(), ...this.men.map(m => m.root)]) o.destroy();
    this.parts.clear(); this.men.length = 0;
  }
}
