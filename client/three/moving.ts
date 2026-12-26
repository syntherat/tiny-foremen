// What moves in the 3D city besides those who drive: trains, ships and planes, the arms and lamps of the level crossings, the railway's signals, the
// traffic lights, the bridges that open for ships, the airport's beacon. They are the city's own (shared/city), at work all
// the time.
import * as THREE from 'three';
import { FLASH, PIVOT, Barriers } from '../../shared/city/barriers.ts';
import { placedAt } from '../../shared/city/airportSite.ts';
import { lightsOf, type Glow } from '../../shared/city/airportLights.ts';
import type { When } from '../../shared/city/day.ts';
import { LAMPS, lampOf, postAt, type Lamp } from '../../shared/city/junctions.ts';
import { Lifts } from '../../shared/city/lifts.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { standing } from '../../shared/city/roadBridges.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import { Sea, type Fleet } from '../../shared/city/shipping.ts';
import { LAMP_UP, signalPiece } from '../../shared/city/signals.ts';
import type { Traffic } from '../../shared/city/traffic.ts';
import { Trains } from '../../shared/city/trains.ts';
import type { CityView } from '../../shared/city/view.ts';
import { Walking } from '../../shared/city/walking.ts';
import { AGES, lengthOf, type TrainSheets } from '../../shared/trains.ts';
import { Ferries, type Rider } from '../city/ferries.ts';
import { lampsOf, UP_PX } from '../city/turn.ts';
import { DOT, GLOW, Lights, POOL, PX, SOFT } from './lights.ts';
import type { Bulb, Crane, Drawn } from './drawn.ts';
import { Flying } from './planes.ts';
import { Afloat3 } from './ships.ts';
import { Shape, SOLID, type Solid } from './solids.ts';
import { Rolling } from './trains.ts';

const STANDS = 1.45, BEHIND = 0.2, STRIPES = 7, FLASHES = 0.55; // as client/city/barriers.ts
const RED = 0xff3b30, HUE: Record<Lamp, number> = { red: RED, yellow: 0xffc21a, green: 0x2bea74 }, SIGNAL = { red: 0xff5a48, green: 0x4cf08c }, LENS = 0.035;
const FIELD: Record<Glow, number> = { white: 0xfff0cc, warm: 0xffc873, yellow: 0xffd23c, red: 0xff4030, green: 0x38f08a, blue: 0x5a90ff, amber: 0xffa21f }, GROW = 2.3, SHINE = 0.42;
const LAMP = 0xffd685; // a street lamp

const armOf = (long: number): THREE.BufferGeometry => {
  const s = new Shape(), piece = (from: number, to: number, wide: number, colour: number) => s.box(from / CELL, -wide / 2, -wide / 2, to / CELL, wide / 2, wide / 2, colour);
  piece(-BEHIND, 0, 0.034, 0x2b3038);
  for (let i = 0; i < STRIPES; i++) piece(long * i / STRIPES, long * (i + 1) / STRIPES, 0.026, i % 2 ? 0xfaf6ec : 0xd4322c);
  return s.geometry();
};

// The trolley of a container crane, its ropes, and the box it carries: out over the ship, down, up with a box, back over the
// quay, down, up empty. No ship: parked part of the way out. In the crane's own size, as client/modernStructures.ts has it.
const CYCLE = 7, TOP = 0.48, QUAY = { along: 0.02, up: 0.02 }, SHIP = { along: 0.74, up: 0.08 }, PARKED = 0.3; // seconds a box; how high the hook hangs; where it lets down
const BOXES = [0xd8584e, 0x5b7fd0, 0x58a65c, 0xf2b134, 0xe8e4da];
const smooth = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); }, between = (a: number, b: number, k: number) => a + (b - a) * smooth(k);
class Load {
  readonly group = new THREE.Group();
  readonly crane: Crane;
  private readonly hook = new THREE.Group(); private readonly ropes: THREE.Mesh; private readonly boxes: THREE.Mesh[];
  constructor(crane: Crane) {
    this.crane = crane;
    const box = (x: number, y0: number, y1: number, z: number, colour: number) => new THREE.Mesh(new Shape().box(-x, y0, -z, x, y1, z, colour).geometry(), SOLID), rope = new Shape();
    for (const z of [-0.05, 0.05]) rope.box(-0.003, -1, z - 0.003, 0.003, 0, z + 0.003, 0x3a3a40);
    this.ropes = new THREE.Mesh(rope.geometry(), SOLID); this.ropes.position.y = 0.56;
    this.boxes = BOXES.map(c => box(0.035, 0, 0.065, 0.085, c));
    this.hook.add(box(0.03, 0.066, 0.084, 0.085, 0xffc14a), ...this.boxes);
    this.group.add(box(0.045, 0.55, 0.59, 0.06, 0xf2f4f7), this.ropes, this.hook);
    this.group.scale.setScalar(crane.scale); this.group.rotation.y = Math.atan2(-crane.out.y, crane.out.x);
  }
  update(time: number, busy: boolean): void {
    const p = time / CYCLE % 1, over = p < 0.55 ? SHIP : QUAY, { crane, group } = this;
    const along = !busy ? PARKED : p < 0.55 ? between(QUAY.along, SHIP.along, p / 0.22) : between(SHIP.along, QUAY.along, (p - 0.55) / 0.23);
    const [down, low, up] = p < 0.55 ? [0.22, 0.38, 0.55] : [0.78, 0.89, 1], y = !busy ? TOP : p < low ? between(TOP, over.up, (p - down) / (low - down)) : between(over.up, TOP, (p - low) / (up - low));
    group.position.set(crane.x + crane.out.x * along * crane.scale, 0, crane.z + crane.out.y * along * crane.scale);
    this.hook.position.y = y; this.ropes.scale.y = 0.56 - y - 0.08;
    this.boxes.forEach((b, i) => { b.visible = busy && p >= 0.38 && p < 0.89 && i === Math.floor(time / CYCLE) % BOXES.length; });
  }
}

export class Moving {
  readonly group = new THREE.Group();
  readonly bars: Barriers; readonly lifts = new Lifts(); readonly sea = new Sea(Date.now() / 1000);
  readonly trains: Trains;
  walking: Walking; ferries: Ferries; private sailings: string; private moored = true;
  private readonly rolling: Rolling; private readonly afloat = new Afloat3(); readonly flying: Flying;
  readonly still = new Lights(); // lamps that are always there
  private readonly lit = new Lights();
  private view: CityView; private scenery: Scenery; private readonly sheets: TrainSheets;
  private readonly traffic: Traffic | undefined;
  private arms: { mesh: THREE.InstancedMesh; of: { at: { x: number; y: number }; over: { x: number; y: number }; up: () => number }[] }[] = [];
  private posts: THREE.InstancedMesh[] = []; private shown = '';
  private cranes: Load[] = [];
  private time = 0;
  leaf: (key: string, state: { open: number; bars: number; red: boolean }) => void = () => {};

  constructor(view: CityView, scenery: Scenery, sheets: TrainSheets, when: When, traffic?: Traffic) {
    this.view = view; this.scenery = scenery; this.sheets = sheets; this.traffic = traffic;
    this.bars = new Barriers(view.cols, scenery.barriers, scenery.track);
    this.trains = new Trains(view, scenery.signals, this.lengths(), when, this.bars);
    if (traffic) { traffic.bars = this.bars; traffic.lifts = this.lifts; this.bars.users.push(traffic); this.lifts.users.push(l => traffic.onLift(l)); }
    this.lifts.next = (b, after) => this.sea.pass(b.key, after);
    this.walking = new Walking(view, scenery); this.ferries = new Ferries(view, scenery, this.walking, this.sea, when.hour); this.sailings = JSON.stringify(scenery.sailings);
    this.rolling = new Rolling(sheets); this.flying = new Flying(view);
    this.group.add(this.still.mesh, this.lit.mesh, this.rolling.stock.group, this.afloat.stock.group, this.flying.stock.group);
    this.trains.update(0); this.bars.start();
  }
  private lengths() { const { line, goods } = { line: this.sheets[AGES[Math.min(4, this.view.townLevel) as 0]]!, goods: this.sheets.goods! }; return { line: lengthOf(line), goods: lengthOf(goods) }; }

  // The city as it is now. signal: the model of a signal; drawn: what is drawn by hand, for its lamps and cranes.
  async set(view: CityView, scenery: Scenery, { bulbs, cranes }: Drawn, signal: (id: string) => Promise<Solid>): Promise<void> {
    if (view !== this.view) { this.view = view; this.scenery = scenery; this.bars.set(view.cols, scenery.barriers, scenery.track); this.trains.lengths = this.lengths(); this.trains.setCity(view, scenery.signals); this.flying.field.setCity(view); this.sails(); }
    this.lifts.set(scenery.roadBridges.filter(b => standing(b)));
    const posts: THREE.InstancedMesh[] = [];
    for (const id of new Set(scenery.signals.flatMap(s => (['red', 'green'] as const).map(light => signalPiece({ facing: s.facing, light }).id)))) { const mesh = new THREE.InstancedMesh((await signal(id)).levels[0]!, SOLID, scenery.signals.length); mesh.name = id; posts.push(mesh); }
    for (const m of this.posts) { this.group.remove(m); m.dispose(); }
    this.posts = posts; this.shown = '';
    for (const { mesh } of this.arms) { this.group.remove(mesh); mesh.geometry.dispose(); mesh.dispose(); }
    const kinds = new Map<string, Moving['arms'][number]['of']>();
    for (const c of this.bars.all) for (const g of c.plan.gates) for (const { at, over, long } of g.arms) { const key = long.toFixed(3); kinds.set(key, [...kinds.get(key) ?? [], { at, over, up: () => c.up }]); }
    this.arms = [...kinds].map(([long, of]) => ({ of, mesh: new THREE.InstancedMesh(armOf(Number(long)), SOLID, of.length) }));
    for (const m of [...posts, ...this.arms.map(a => a.mesh)]) { m.frustumCulled = false; this.group.add(m); }
    for (const c of this.cranes) { this.group.remove(c.group); c.group.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
    this.cranes = cranes.map(c => new Load(c)); for (const c of this.cranes) this.group.add(c.group);
    this.lamps(bulbs);
  }
  // Its ships, again each time the city grows. The bridges are put right for them only the first time: later somebody may be on one.
  sail(fleet: Fleet, hour: number): void { this.sea.set(fleet, { hour, storm: false }); if (this.moored) this.lifts.start(this.sea.clock); this.moored = false; this.fleet = fleet; }
  private fleet: Fleet = [];
  // The ferries sail on unless there is another one, or another way.
  private sails(): void {
    this.walking = new Walking(this.view, this.scenery); const now = JSON.stringify(this.scenery.sailings);
    if (now !== this.sailings) { this.sailings = now; for (const f of this.ferries.all) for (const r of f.aboard) r.land(); this.ferries = new Ferries(this.view, this.scenery, this.walking, this.sea, this.trains.when.hour); }
  }
  riders: Rider[] = [];
  // All that may come by, before it does.
  first(): Promise<void> { return this.rolling.warm(this.trains, this.view); }
  async warm(): Promise<void> { await this.first(); await this.flying.warm(); await this.afloat.warm(this.fleet, this.ferries); }

  private lamps(bulbs: Bulb[]): void {
    const { still } = this, { airport } = this.scenery; still.clear();
    for (const { x, y, z, pool } of lampsOf(this.scenery)) if (pool) still.add(POOL, x, y, z, 92 / PX, LAMP, 0, 0.42); else still.add(GLOW, x, y, z, 26 / PX, LAMP, 0, 0.95);
    for (const b of bulbs) still.add(GLOW, b.x / CELL, b.z / UP_PX, b.y / CELL, b.size / PX, b.colour, 0, b.bright);
    const { ground: level, raw } = airport?.now ?? {};
    if (airport && level && raw === undefined) {
      const at = placedAt(airport);
      for (const e of lightsOf(at.airport, level).lamps) {
        const p = at.tile(e), x = p.x / CELL, z = p.y / CELL;
        if (e.pool) still.add(POOL, x, 0.015, z, e.pool * 2, 0xffd08a, 0, SHINE);
        if (e.size) still.add(SOFT, x, (e.up ?? 0) + 0.03, z, e.size * GROW, FIELD[e.glow], 0, 1);
      }
    }
    const open = airport?.now?.open, placed = airport && placedAt(airport), at = placed && open ? lightsOf(placed.airport, open).beacon : undefined;
    this.top = at && placed ? { ...placed.tile(at), up: at.up } : undefined;
    still.done();
  }

  update(dt: number, when: When, unseen: (p: { x: number; y: number }) => boolean, x: number, y: number, reach: number, zoom: number, level: number): void {
    this.time += dt;
    this.trains.when = when; this.trains.unseen = unseen; this.trains.update(dt);
    this.sea.update(dt, { hour: when.hour, storm: !!when.air?.storm }); this.lifts.update(this.sea.clock); this.bars.update(dt);
    for (const l of this.lifts.all) this.leaf(l.bridge.key, { open: l.up * l.up * (3 - 2 * l.up), bars: Math.round(l.bars * 40) / 40, red: l.warns });
    const m = new THREE.Matrix4(), turn = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX'), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    for (const { mesh, of } of this.arms) {
      of.forEach((a, i) => { const u = a.up(); mesh.setMatrixAt(i, m.compose(at.set(a.at.x / CELL, PIVOT, a.at.y / CELL), turn.setFromEuler(e.set(0, Math.atan2(-a.over.y, a.over.x), u * u * (3 - 2 * u) * STANDS)), one)); });
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.cranes.length) { const berthed = this.sea.all().filter(({ hull, pose }) => (hull.kind === 'container' || hull.kind === 'coaster') && !pose.away && pose.v < 0.01); for (const c of this.cranes) c.update(this.time, berthed.some(({ pose: { at } }) => Math.hypot(at.x / CELL - c.crane.x, at.y / CELL - c.crane.z) < 8)); }
    this.signals();
    const { lit } = this, near = (p: { x: number; y: number }) => Math.hypot(p.x - x, p.y - y) < reach;
    lit.clear();
    this.ferries.update(dt, this.riders, { hour: when.hour, storm: !!when.air?.storm });
    this.rolling.update(this.trains, this.view, lit, x, y, reach, level);
    this.afloat.update(dt, this.sea, this.ferries, this.moored ? this.scenery.moored : [], lit, x, y, reach, level);
    this.flying.update(dt, when.hour, lit, x, y, reach, level);
    this.scenery.signals.forEach((s, i) => { if (near(s)) { const light = this.trains.lights[i] ?? s.light; lit.add(GLOW, s.x / CELL, LAMP_UP[light], s.y / CELL, 20 / PX, SIGNAL[light], 0, 1, s.facing); } });
    if (zoom >= 0.35) { // small things: only from near
      const flash = Math.floor(this.time / FLASHES) % 2 ? 1 : -1;
      for (const c of this.bars.all) if (c.closing) for (const { way, arms } of c.plan.gates) for (const { at: p } of arms) if (near(p)) {
        const off = flash * FLASH.over, a = p.x / CELL - way.x * FLASH.out - way.y * off, b = p.y / CELL - way.y * FLASH.out + way.x * off, back = { x: -way.x, y: -way.y };
        lit.add(DOT, a, FLASH.up, b, 4 / PX, RED, 1, 0, back); lit.add(GLOW, a, FLASH.up, b, 26 / PX, RED, 0.45, 0.5, back);
      }
      for (const j of this.scenery.junctions) if (j.kind === 'lights') for (const entry of j.entries) {
        const foot = postAt(entry, this.view.cols, j.big); if (!near(foot)) continue;
        const lamp = lampOf(j, entry.way, this.traffic?.clock ?? this.time), { up, over } = LAMPS[j.big ? 'made-traffic-mast' : 'made-traffic-light'][lamp], { x: u, y: v } = entry.way, a = foot.x / CELL + v * over - u * LENS, b = foot.y / CELL - u * over - v * LENS, back = { x: -u, y: -v };
        lit.add(DOT, a, up, b, 4 / PX, HUE[lamp], 1, 0, back, 4.8 / PX); lit.add(GLOW, a, up, b, 26 / PX, HUE[lamp], 0.35, 0.6, back);
      }
    }
    this.beacon();
    lit.done();
  }

  // Each signal's post, with the light it shows now.
  private signals(): void {
    const { lights } = this.trains, now = lights.map(l => l[0]).join('');
    if (now === this.shown) return; this.shown = now;
    const m = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    for (const mesh of this.posts) {
      let n = 0;
      this.scenery.signals.forEach((s, i) => { const p = signalPiece({ facing: s.facing, light: lights[i] ?? s.light }); if (p.id === mesh.name) mesh.setMatrixAt(n++, m.compose(new THREE.Vector3(s.x / CELL, 0, s.y / CELL), turn.setFromAxisAngle(up, p.turn * Math.PI / 2), one)); });
      mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // White one way and green the other, bright when it points at you.
  private top?: { x: number; y: number; up: number } | undefined; // where it is
  private beacon(): void {
    const p = this.top; if (!p) return;
    [0xfff6dc, 0x38f08a].forEach((colour, i) => { const face = Math.max(0, Math.cos(this.time * 1.4 + i * Math.PI)) ** 6; if (face > 0.01) this.lit.add(SOFT, p.x / CELL, p.up + 0.12, p.y / CELL, 0.5 + face * 1.5, colour, 0, face); });
  }
}
