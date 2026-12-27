// Large projects going up in the 3D city, and road works (docs/building-works.md): the building as far as it is, made anew every
// few seconds off the page's thread (siteWorker.ts), the machines and the crew at work on it, and its cranes. They do what
// they do in the pictures (client/city/bigSite.ts, roadSite.ts): all of it goes by the clock.
import * as THREE from 'three';
import type { MOVING } from '../../scripts/render/siteModels.ts';
import { quickAt, risen, secondsFor, stepAt, STEPS, workAt } from '../../shared/city/bigWorks.ts';
import { lookOf } from '../../shared/city/houseLooks.ts';
import { LANE } from '../../shared/city/lanes.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { part, TAPER, type Side as Lane, type Stretch } from '../../shared/city/roadWorks.ts';
import { builderAt, cage, lift, type Place } from '../../shared/city/siteWork.ts';
import { BOWLS } from '../../shared/city/stands.ts';
import type { Point, Rect } from '../../shared/town.ts';
import { facingOf } from '../../shared/walk.ts';
import type { Ask, Jobs } from '../city/siteBuild.ts';
import { gangsOf, machinesOf } from '../city/siteCrew.ts';
import { UP_PX } from '../city/turn.ts';
import { Crane3 } from './crane.ts';
import { Member, type Gang3, type Seen } from './crews.ts';
import { cut, joined } from './cut.ts';
import { CLEAR, Shape, SOLID, STREET } from './solids.ts';
import { shapeOf, siteOf } from './shapes.ts';
import type { Site } from './siteWorker.ts';
import type { Stands } from './stands.ts';
import { Stock } from './stock.ts';

const EVERY = 6, OFTEN = 1.5; //      seconds between two shapes of a site, and of a small building seen from near
const CRANE = 95 / UP_PX; //          cells: a small building at least this tall has a crane
const PUMP_ARM = 0.075 * 1.15; //     cells from a pump's middle to its arm
const NEAR = 0.45, FAR = 0.35; //     zoomed out past these there is less to see
export type Before = { design: string; turn: number; rect: Rect }; // rect: in tiles

// The parts that move on all sites, each kind drawn in one go.
export class Machines {
  readonly stock = new Stock('site');
  private readonly m = new THREE.Matrix4(); private readonly q = new THREE.Quaternion(); private readonly at = new THREE.Vector3(); private readonly one = new THREE.Vector3(1, 1, 1);
  private static readonly UP = new THREE.Vector3(0, 1, 0);
  // at: in tiles; up: cells; way: where it is headed, 0 to +z, a quarter turn to +x.
  put(name: keyof typeof MOVING, at: Point, up: number, way: number, seen = 1): void {
    if (seen > 0.01) this.stock.put(name, this.m.compose(this.at.set(at.x / CELL, up, at.y / CELL), this.q.setFromAxisAngle(Machines.UP, way), this.one), seen, Math.max(0, up - 0.02));
  }
}

export class Site3 implements Gang3 {
  readonly group = new THREE.Group();
  readonly wears = 'crew'; readonly alpha = 1;
  readonly old: Before | undefined;
  private readonly id: string; private readonly design: string; private readonly turn: number; private readonly rect: Rect; private readonly tall: number;
  private readonly quick: number | undefined; private readonly takes: number; private readonly festive: boolean; private readonly luck: number;
  private readonly cranes: { crane: Crane3; foot: Point; luck: number }[]; private readonly reach: number;
  private shape?: THREE.Group; private jobs: Jobs = {};
  private step = -1; private asked = false; private gone = false;
  private now: { p: number; down: number | undefined; seconds: number } | undefined;
  private readonly members: Member[] = [];
  private readonly turned: (way: Point) => Point;

  // rect: its plot, in tiles. tall: cells. old, quick, takes: as client/city/bigSite.ts. turned: a way on the plan, as it is seen.
  constructor(id: string, design: string, turn: number, rect: Rect, tall: number, turned: (way: Point) => Point, { old, quick, takes }: { old?: Before | undefined; quick?: number | undefined; takes?: number | undefined } = {}) {
    this.id = id; this.design = design; this.turn = turn; this.rect = rect; this.tall = tall; this.turned = turned; this.old = old; this.quick = quick; this.takes = quick ?? takes ?? secondsFor(design)!;
    this.luck = [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) / 997; this.festive = /^(xmas|newyear)-/.test(design);
    const { x, y, w, h } = rect; this.reach = Math.max(5, Math.min(13, (w + h) * 0.48));
    const feet = quick && tall < CRANE ? [] : design in BOWLS ? [{ x: x + 2, y: y + 1 }, { x: x + w - 2, y: y + h * 0.35 }] : [{ x: x + 0.6, y: y + 0.6 }];
    this.cranes = feet.map((foot, i) => { const crane = new Crane3(tall + 1.8, this.reach / CELL); crane.group.position.set(foot.x / CELL, 0, foot.y / CELL); crane.group.visible = false; this.group.add(crane.group); return { crane, foot, luck: i * 0.43 }; });
    if (!old) { const quad = new Shape().quad([x / CELL, 0.012, (y + h) / CELL], [(x + w) / CELL, 0.012, (y + h) / CELL], [(x + w) / CELL, 0.012, y / CELL], [x / CELL, 0.012, y / CELL], 0x9a7350); this.soil = new THREE.Mesh(quad.geometry(), SOLID); this.group.add(this.soil); }
  }
  private soil?: THREE.Mesh | undefined; // till its first shape is there
  get drawn(): boolean { return !!this.shape; }
  get middle(): Point { const { x, y, w, h } = this.rect; return { x: x + w / 2, y: y + h / 2 }; }

  // all: how far along, 0 to 1. near: is it in view?
  update(all: number, machines: Machines, near: boolean, zoom: number): void {
    const { p, down } = this.quick ? quickAt(all) : workAt(all, !!this.old), { old, rect: r } = this, seconds = all * this.takes, every = this.quick && zoom > NEAR ? OFTEN : EVERY, step = Math.floor(seconds / every);
    if (near && step !== this.step && !this.asked) {
      this.asked = true; const side = this.turn % 2, mid = this.middle;
      const ask: Ask = { design: lookOf(this.design, this.id), turn: this.turn, w: (side ? r.h : r.w) / CELL, d: (side ? r.w : r.h) / CELL, p, luck: this.luck, round: true, ...(old && down !== undefined ? { old: { design: lookOf(old.design, this.id), turn: old.turn, x: (old.rect.x + old.rect.w / 2 - mid.x) / CELL, z: (old.rect.y + old.rect.h / 2 - mid.y) / CELL, down } } : {}) };
      siteOf(ask).then(got => { if (!this.gone) this.show(got); }, (err: unknown) => { console.warn('could not draw a building site:', err); }).finally(() => { this.step = step; this.asked = false; });
    }
    this.now = near && this.shape && zoom >= FAR ? { p, down, seconds } : undefined;
    const fells = this.festive && down !== undefined, on = this.drawn && (fells ? down < 0.84 : p > STEPS.footing[0] && p < 0.985), high = Math.max(70 / UP_PX, Math.ceil((fells ? 1 : risen(p).frame) * this.tall * UP_PX / 22) * 22 / UP_PX + 48 / UP_PX);
    for (const c of this.cranes) { c.crane.group.visible = on; if (on && near) this.swing(c, high, fells ? 1e5 - seconds : seconds); } // taking down is putting up, backwards
    if (this.now) this.work(machines, p, down, seconds);
  }
  private show({ solid, clear, jobs }: Site): void {
    const all = new THREE.Group(), mid = this.middle, was = this.shape;
    for (const [bare, look] of [[solid, SOLID], [clear, CLEAR]] as const) if (bare) { const m = new THREE.Mesh(shapeOf(bare), look); m.frustumCulled = false; if (look === CLEAR) m.renderOrder = 6; all.add(m); }
    all.position.set(mid.x / CELL, 0, mid.y / CELL); this.group.add(this.shape = all); this.jobs = jobs;
    if (was) { this.group.remove(was); was.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
    if (this.soil) { this.group.remove(this.soil); this.soil.geometry.dispose(); this.soil = undefined; }
  }

  // From its model to the plan.
  private onPlan({ x, z }: Place): Place { const a = this.turn * Math.PI / 2, s = Math.round(Math.sin(a)), c = Math.round(Math.cos(a)); return { x: x * c + z * s, z: z * c - x * s }; }
  private tile({ x, z }: Place): Point { const m = this.middle; return { x: m.x + x * CELL, y: m.y + z * CELL }; }
  private get plot() { const a = this.rect.w / CELL, b = this.rect.h / CELL; return { seen: [a, b] as const, own: this.turn % 2 ? [b, a] as const : [a, b] as const }; }

  private work(machines: Machines, p: number, down: number | undefined, seconds: number): void {
    const { jobs, luck } = this, step = down === undefined ? stepAt(p) : 'down', { machines: all, floor } = machinesOf(this.design, step, down, this.plot.own, jobs, seconds, luck), quarter = this.turn * Math.PI / 2;
    for (const m of all) {
      const at = this.tile(this.onPlan(m)), way = m.way + quarter;
      if (m.kind === 'excavator') { machines.put('tracks', at, floor, way); machines.put(m.show === 'full' || m.show === 'empty' ? m.show : 'down', at, floor, m.arm! + quarter); }
      else if (m.kind === 'pump') { machines.put('pump', at, floor, way); machines.put('arm', this.tile(this.onPlan({ x: m.x + Math.sin(m.way) * PUMP_ARM, z: m.z + Math.cos(m.way) * PUMP_ARM })), floor, m.arm! + quarter); }
      else machines.put(m.kind === 'tipper' ? `tipper-${m.show as 'full' | 'empty' | 'tipping'}` : m.kind, at, floor, way);
    }
    if (jobs.hoist && step === 'frame') machines.put('cage', this.tile(jobs.hoist), Math.max(0, jobs.hoist.high - 0.25) * cage(seconds), 0);
  }
  // Its builders, for people.ts to draw.
  *seen(): Generator<Seen> {
    if (!this.now) return;
    const { p, down, seconds } = this.now, { luck, jobs } = this, time = performance.now(); let n = 0;
    for (const [g, { places, of, up, seen }] of gangsOf(this.design, down === undefined ? stepAt(p) : 'down', this.plot.seen, this.plot.own, jobs).entries()) for (let i = 0; places.length && i < of; i++, n++) {
      const m = this.members[n] ??= new Member(n), now = builderAt(places, i, of, seconds, (luck + g * 0.31) % 1), at = seen ? now : this.onPlan(now), walks = now.walks && (seen ? now.walks : this.onPlan(now.walks));
      if (walks) { const w = this.turned({ x: walks.x, y: walks.z }); m.dir = facingOf(w.x, w.y, m.dir); } else if (now.does !== 'stand' && m.dir !== 3 && m.dir !== 5) m.dir = m.dir < 4 ? 3 : 5; // at work we see their faces
      m.show(walks ? 'walk' : now.does === 'dig' ? 'tend' : now.does === 'hammer' ? 'hammer' : 'stand', m.dir, i * 0.37);
      yield { at: this.tile(at), up: up * UP_PX, who: m.who, show: m.does, dir: m.dir, step: m.at(time) };
    }
  }

  // It fetches a load from the pile by the fence and sets it down where they build (shared/city/siteWork.ts).
  private swing({ crane, foot, luck }: Site3['cranes'][number], high: number, seconds: number): void {
    const { x, y, w, h } = this.rect, now = lift(seconds, luck), deck = this.jobs.deck, spots = deck?.spots ?? [], to = spots.length ? this.tile(this.onPlan(spots[now.n % spots.length]!)) : { x: x + w * (0.35 + 0.3 * (now.n * 0.37 % 1)), y: y + h * (0.35 + 0.3 * (now.n * 0.61 % 1)) };
    const polar = (p: Point) => ({ turn: Math.atan2(p.y - foot.y, p.x - foot.x), out: Math.max(1.6, Math.min(this.reach - 0.8, Math.hypot(p.x - foot.x, p.y - foot.y))) }), from = polar({ x: x + 1.2, y: y + h - 0.8 }), work = polar(to);
    const way = from.turn + Math.atan2(Math.sin(work.turn - from.turn), Math.cos(work.turn - from.turn)) * now.round, out = from.out + (work.out - from.out) * now.round, floor = now.round > 0.5 && deck ? deck.up : 0;
    crane.update(high, way, out / CELL, 14 / UP_PX + now.down * Math.max(0, high - floor - 0.24 - (now.loaded ? 0.05 : 0.14)), now.loaded);
  }
  drop(): void { this.gone = true; this.group.removeFromParent(); this.group.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
}

// ---------- road works ----------

const DUG = 0x8d8172, FRESH = 0x3b3e47; //        the ground under a road, and asphalt that is still warm
const EDGE = 0.87, MIDDLE = 0.02; //              tiles from the street's middle: how wide they dig
const PLANER = 2.1, PAVER = 1.75, ROLLER = 1.9; // tiles from a machine to the tipper before it, and to the roller behind
const LORRY = 0.87, STEP = 1.1, WALK = 0.22; //   half a tipper; tiles a builder goes on at a time, and the part of that time they walk
const ROAD = 0.02; //                             cells: how high the street lies

export class Road3 implements Gang3 {
  readonly group = new THREE.Group();
  readonly wears = 'crew'; readonly alpha = 1;
  private readonly s: Stretch; private readonly cols: number; private readonly turned: (way: Point) => Point;
  private readonly halves: { was: THREE.Mesh; now: THREE.Mesh }[]; private readonly dug: THREE.Mesh; private readonly laid: THREE.Mesh;
  private readonly members: Member[] = [];
  private crews: Seen[] = [];

  constructor(s: Stretch, cols: number, stands: Stands, turned: (way: Point) => Point) {
    this.s = s; this.cols = cols; this.turned = turned;
    // The street as it was and as it will be, each lane by itself: cut along its middle.
    const { ahead: { x, y } } = s, c = s.cells[0]!, mid = { x: c % cols + 0.5, z: Math.floor(c / cols) + 0.5 };
    this.halves = ([0, 1] as const).map(lane => {
      const k = lane ? -1 : 1, right = new THREE.Vector3(-y * k, 0, x * k), side = [new THREE.Plane(right, -(right.x * mid.x + right.z * mid.z))];
      const half = (from: string) => { const all = s.cells.flatMap(cell => stands.of(from + cell).map(t => cut(t.solid.levels[0]!, side, t.at))), m = new THREE.Mesh(joined(all), STREET); m.frustumCulled = false; m.visible = false; this.group.add(m); return m; };
      return { was: half('was-street:'), now: half('street:') };
    });
    const strip = (colour: number) => { const m = new THREE.Mesh(new Shape().quad([0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0], colour, true, 1).geometry(), SOLID); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; this.group.add(m); return m; };
    this.dug = strip(DUG); this.laid = strip(FRESH);
  }
  private get long(): number { return this.s.cells.length * CELL; }
  private way(lane: Lane): Point { const { x, y } = this.s.ahead, k = lane ? -1 : 1; return { x: x * k, y: y * k }; }
  // u: tiles along the lane from where its cars come in; v: to the right of the street's middle.
  private at(lane: Lane, u: number, v: number): Point {
    const { cells, ahead: { x, y } } = this.s, c = cells[0]!, k = lane ? -1 : 1, along = (lane ? this.long - u : u) - CELL / 2;
    return { x: (c % this.cols + 0.5) * CELL + x * along - y * k * v, y: (Math.floor(c / this.cols) + 0.5) * CELL + y * along + x * k * v };
  }

  update(seconds: number, machines: Machines, near: (p: Point) => boolean): void {
    const { s, long } = this, lane = s.shut, k = lane === undefined ? 0 : Math.min(1, s.at / s.of), clear = part(k, 'clear'), off = part(k, 'off'), on = part(k, 'on');
    this.halves.forEach(({ was, now }, i) => { now.visible = i < s.done || i === lane && clear > 0.5; was.visible = !now.visible; });
    const from = TAPER - 0.2, to = long - TAPER + 0.2, span = to - from - 0.5, digs = from + 0.5 + span * off, lays = from + 0.5 + span * on, open = lane !== undefined && off > 0 && clear <= 0.5;
    this.piece(this.dug, lane, open ? on <= 0 ? from : on < 1 ? lays : to : 0, open ? off < 1 ? digs : to : 0); this.piece(this.laid, lane, from, open ? on <= 0 ? from : on < 1 ? lays : to : 0);
    this.crews = []; if (!near(this.at(0, long / 2, 0))) return;
    if (lane === undefined) return;
    const put = (name: keyof typeof MOVING, on: Lane, u: number, v: number, seen = 1, turn = 0) => { const d = this.way(on); machines.put(name, this.at(on, u, v), ROAD, Math.atan2(d.x, d.y) + turn, seen); };
    // One after the other, the cones, and the boards across the end of the lane.
    const out = k < 0.5 ? part(k, 'cones') : 1 - clear, cones: [number, number][] = [[0.7, 0.66], [1.08, 0.42], [1.4, 0.2]], n = Math.max(1, Math.round((long - 2 * TAPER - 0.3) / 0.75));
    for (let i = 0; i <= n; i++) cones.push([TAPER + 0.15 + (long - 2 * TAPER - 0.3) * i / n, 0.05]);
    cones.push([long - 1.4, 0.2], [long - 1.08, 0.42], [long - 0.7, 0.66]);
    cones.forEach(([u, v], i) => { if (i < out * cones.length) put('cone', lane, u, v); });
    if (out > 0.3) put('barrier', lane, 1.62, 0.5, 1, Math.PI);
    for (const side of [0, 1] as const) put(s.open && s.go === side ? 'light-go' : 'light-stop', side, -0.15, 1.04, 1, Math.PI); // at both ends: who may drive in now
    if (k > 0.04 && k < 0.96) this.crews = this.crewAt(lane, k < 0.5 ? digs : lays, seconds);
    // Each comes and goes softly: at the start and the end of its part, and the tipper where the closed lane ends.
    const soft = (p: number) => Math.max(0, Math.min(1, p / 0.03, (1 - p) / 0.03)), lorry = (u: number) => Math.max(0, Math.min(1, (long - TAPER + 0.4 - LORRY - u) / 0.12));
    if (off > 0 && off < 1) { put('planer', lane, digs, LANE, soft(off)); put(off > 0.25 ? 'tipper-full' : 'tipper-empty', lane, digs + PLANER, LANE, soft(off) * lorry(digs + PLANER)); }
    if (on > 0 && on < 1) {
      put('paver', lane, lays, LANE, soft(on)); put('tipper-tipping', lane, lays + PAVER, LANE, soft(on) * lorry(lays + PAVER));
      const last = lays - ROLLER, back = last - from; // over the new road and back again
      if (back > 0.6) { const t = seconds / 7 % 2, u = t < 1 ? t : 2 - t; put('roller', lane, last - (back - 0.4) * (0.5 - 0.5 * Math.cos(u * Math.PI)), LANE, Math.min(1, (back - 0.6) / 0.5) * soft(on)); }
    }
  }
  // Where the old road is off already, and where the new one lies.
  private piece(mesh: THREE.Mesh, lane: Lane | undefined, a: number, b: number): void {
    mesh.visible = lane !== undefined && b > a; if (!mesh.visible) return;
    const p = this.at(lane!, a, MIDDLE), q = this.at(lane!, b, MIDDLE), r = this.at(lane!, a, EDGE);
    mesh.matrix.set((q.x - p.x) / CELL, 0, (r.x - p.x) / CELL, p.x / CELL, 0, 1, 0, ROAD + 0.012, (q.y - p.y) / CELL, 0, (r.y - p.y) / CELL, p.y / CELL, 0, 0, 0, 1);
  }
  // On the pavement: one by the machine, one behind it, and one who sweeps where it has been.
  private crewAt(lane: Lane, at: number, seconds: number): Seen[] {
    const d = this.turned(this.way(lane)), time = performance.now();
    return ([[-0.5, 1.08, 'hammer'], [1.3, 1.08, 'tend'], [3.1, 1.08, 'tend']] as const).map(([back, v, does], i) => {
      const m = this.members[i] ??= new Member(i + this.s.cells[0]! % 5), n = (at + i * 0.4) / STEP, go = Math.min(1, n % 1 / WALK), u = Math.max(TAPER + 0.2, Math.min(this.long - TAPER, (Math.floor(n) - 1 + go) * STEP - back)), walks = go < 1 && u > TAPER + 0.2, p = this.at(lane, u, v), to = this.at(lane, u, 0), w = this.turned({ x: to.x - p.x, y: to.y - p.y });
      m.dir = walks ? facingOf(d.x, d.y, m.dir) : facingOf(w.x, w.y, m.dir);
      m.show(walks ? 'walk' : (Math.floor(seconds / 6) + i) % 4 ? does : 'stand', m.dir, i * 0.37);
      return { at: p, who: m.who, show: m.does, dir: m.dir, step: m.at(time) };
    });
  }
  seen(): Iterable<Seen> { return this.crews; }
  drop(): void { this.group.removeFromParent(); this.group.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
}
