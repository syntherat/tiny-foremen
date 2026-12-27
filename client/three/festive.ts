// Christmas and New Year in the 3D city (docs/christmas.md): what hangs on the lamps, over the streets and at the doors, the big
// trees that are put up as building sites, the lights along the roofs (fairy.ts), and Santa, who crosses the sky by the clock.
import * as THREE from 'three';
import { workAt } from '../../shared/city/bigWorks.ts';
import { LANDMARK, pieceAt } from '../../shared/city/festiveWorks.ts';
import { heartOf, ornamentsOf, type Ornament } from '../../shared/city/ornaments.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { christmas, CROSSES, flightAt, shownAt, type Decor, type Feast } from '../../shared/city/season.ts';
import type { SiteWork } from '../../shared/city/siteTrucks.ts';
import type { CityView } from '../../shared/city/view.ts';
import { noise } from '../../shared/noise.ts';
import type { Terrain } from '../../shared/terrain.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import type { Point } from '../../shared/town.ts';
import { iso } from '../iso.ts';
import { UP_PX } from '../city/turn.ts';
import type { Gang3 } from './crews.ts';
import { GLOW, PUFF, PX, type Lights } from './lights.ts';
import type { Shine } from './shines.ts';
import { pieceOf } from './shapes.ts';
import { Machines, Site3 } from './sites.ts';
import { Stock } from './stock.ts';

// From this zoom on each can be seen; the rest from FROM on.
const FROM = 0.3, SOONER: Record<string, number> = { 'xmas-tree-grand': 0, 'xmas-tree-town': 0.1, 'xmas-fir': 0.22, 'xmas-arch-span': 0.22, 'xmas-arch-post': 0.22 };
const SHINES = 0.55; // the zoom from which every bulb has light round it; from further off each thing has one
const crowd = new Map<string, number>(); // of each model: how bright each of its lights shines round it; fainter where they stand close, or they would burn out
const UP = new THREE.Vector3(0, 1, 0), ONES = -1; // ONES: what shines is as bright at night (solids.ts)

type Spot = { o: Ornament; model: string; at: THREE.Vector3; turn: THREE.Quaternion; from: number; id?: string | undefined; big?: Site3 | undefined };

export class Festive3 {
  readonly group = new THREE.Group();
  readonly feast: Feast;
  private readonly stock = new Stock();
  private readonly machines = new Machines();
  private readonly shines = new Map<string, { each: Shine[]; all?: Shine | undefined }>(); // of each model; asked for once
  private readonly year: number; private readonly turned: (way: Point) => Point;
  private spots: Spot[] = []; private sites = new Map<string, CityView['sites'][number]['rect']>();
  private readonly now = new Map<string, SiteWork>(); // the squares that are building sites just now

  constructor(feast: Feast, date: Date, turned: (way: Point) => Point) { this.feast = feast; this.year = date.getFullYear() + (date.getMonth() === 11 ? 1 : 0); this.turned = turned; this.group.add(this.stock.group, this.machines.stock.group); }

  setCity(view: CityView, scenery: Scenery, land: Terrain): void {
    for (const s of this.spots) s.big?.drop();
    this.sites = new Map(view.sites.map(s => [s.id, s.rect]));
    this.spots = ornamentsOf(view, scenery, land).map(o => ({
      o, model: this.modelOf(o), at: new THREE.Vector3(o.x / CELL, 0, o.y / CELL), turn: new THREE.Quaternion().setFromAxisAngle(UP, o.turn * Math.PI / 2), from: SOONER[o.model] ?? FROM, id: LANDMARK.test(o.model) ? 'festive:' + (o.site ?? `${o.x},${o.y}`) : undefined }));
    for (const id of new Set(this.spots.map(s => s.model))) if (!this.shines.has(id)) { this.shines.set(id, { each: [] }); pieceOf(id).then(p => { this.stock.lay(id, p.solid); this.shines.set(id, p.shines); crowd.set(id, 0.6 * Math.min(1, 0.45 * (p.shines.all?.wide ?? 1) / p.shines.each.reduce((sum, e) => sum + e.wide, 0.001) * 3)); }, (err: unknown) => console.warn('could not draw', id, err)); }
  }
  private modelOf({ model }: Ornament): string { return this.feast === 'christmas' ? model : model.replace('xmas', 'newyear') + (model === 'xmas-tree-grand' ? '-' + this.year : ''); }

  // closed: is this site still being built? near: is a place in view?
  update(decor: Decor, now: number, zoom: number, level: number, near: (p: Point) => boolean, closed: (id: string) => boolean, dark: number, lights: Lights): void {
    const { stock, machines } = this, m = new THREE.Matrix4(), size = new THREE.Vector3(); stock.begin(level); machines.stock.begin(level); this.now.clear();
    for (const s of this.spots) {
      const { o } = s, shut = !!o.site && closed(o.site), there = s.id && !shut ? this.piece(s, decor, near(o), zoom) : decor.up < 1 ? shownAt(decor.up, o.when ?? 0) : 1;
      if (there <= 0 || shut || zoom < s.from || !near(o) || !stock.has(s.model)) continue;
      const grown = 0.6 + 0.4 * there; stock.put(s.model, m.compose(s.at, s.turn, size.setScalar(grown)), there, 0, ONES); // it fades in and grows
      if (dark > 0.02) this.shine(s, there * grown * (0.84 + 0.16 * Math.sin(now / 480 + o.x * 3 + o.y * 5)), zoom, lights);
    }
    stock.done(); machines.stock.done();
  }
  // Light round what shines on it.
  private shine({ model, at, turn }: Spot, bright: number, zoom: number, lights: Lights): void {
    const s = this.shines.get(model)!;
    const p = new THREE.Vector3(), put = ({ x, y, z, wide, colour }: Shine, k: number) => { p.set(x, y, z).applyQuaternion(turn).add(at); lights.add(GLOW, p.x, p.y, p.z, wide, colour, 0, bright * k); };
    if (zoom >= SHINES) for (const one of s.each) put(one, crowd.get(model) ?? 0.6);
    if (s.all) put(s.all, 0.3);
  }

  // One of the big ones: whether it stands, or what they are building or taking down in its place.
  private piece(s: Spot, decor: Decor, near: boolean, zoom: number): number {
    const { o, model } = s, at = decor.up >= 1 ? 'stands' : pieceAt(model, o.when ?? 0, decor);
    if (typeof at === 'string') { s.big?.drop(); s.big = undefined; return at === 'stands' ? 1 : 0; }
    if (!s.big) {
      const grand = /grand/.test(model), wide = grand ? CELL * 1.3 : CELL, plot = o.site && this.sites.get(o.site), rect = plot ? { x: plot.x * CELL, y: plot.y * CELL, w: plot.w * CELL, h: plot.h * CELL } : { x: o.x - wide / 2, y: o.y - wide / 2, w: wide, h: wide };
      s.big = new Site3(s.id!, model, 0, rect, (grand ? 135 : 80) / UP_PX, this.turned, { takes: at.takes, old: at.down ? { design: model, turn: 0, rect } : undefined }); this.group.add(s.big.group);
    }
    s.big.update(at.all, this.machines, near, zoom);
    if (o.site) this.now.set(o.site, { id: o.site, design: model, ...workAt(at.all, at.down) });
    return at.down && !s.big.drawn ? 1 : 0;
  }
  // What goes on there, for the lorries, and which squares nobody walks on.
  get works(): SiteWork[] { return [...this.now.values()]; }
  busy(id: string): boolean { return this.now.has(id); }
  *crews(): Iterable<Gang3> { for (const s of this.spots) if (s.big) yield s.big; }
  drop(): void { for (const s of this.spots) s.big?.drop(); this.spots = []; this.group.removeFromParent(); }
}

// ---------- Santa ----------

const READY = 20; //                    seconds before he comes his models are made
const STEPS = 4, PACE = 8; //          of the gallop, and how many a second
const LONG = 200, LEAST = 140; //      pixels: how long the train is on the map, and at least on the screen
const HIGH = 340, FAST = 230, SOONEST = 20, BEYOND = 1.12; // the city's pixels over the ground; pixels of the map a second; seconds over the smallest city; how far beyond its farthest building he comes from
const DUST = 260, RISES = 24, NOSE = 0.05; // motes of gold at most; pixels he rises and falls; how far his nose is up
const FEW = matchMedia('(prefers-reduced-motion: reduce)');
type Mote = { at: THREE.Vector3; age: number; life: number; way: THREE.Vector3; wide: number; colour: number };

export class Santa3 {
  readonly stock = new Stock(); private asked = false;
  flying = false; // where somebody looks
  private view?: CityView; private heart = { x: 0, y: 0, reach: 1 };
  private lasts = CROSSES; private flight = 0; private made = 0;
  private way = { x: 0, y: 0, dx: 1, dy: 0 }; // over the land, in tiles: the middle of his way, and from there to its end
  private readonly dust: Mote[] = [];

  setCity(view: CityView): void {
    if (view === this.view) return;
    this.view = view; this.heart = heartOf(view); const { x, y } = iso(1, 0);
    this.lasts = Math.max(SOONEST, Math.min(CROSSES, 2 * BEYOND * this.heart.reach * Math.hypot(x, y) / FAST));
  }
  // now: ms by the clock. on: is it the season? A flight that has begun goes on.
  update(dt: number, now: number, date: Date, near: (p: Point) => boolean, zoom: number, level: number, lights: Lights): void {
    const { stock, dust, way: w } = this; stock.begin(level); this.flying = false;
    if (this.flight && now > this.flight + this.lasts * 1000) this.flight = 0;
    if (!this.flight && christmas(date)) { this.flight = flightAt(now, this.lasts); this.choose(); }
    const since = (now - this.flight) / 1000;
    if (this.flight && since > -READY) this.fetch();
    if (this.flight && since >= 0) {
      const size = Math.max(1.6, LEAST / LONG / zoom), k = 2 * since / this.lasts - 1, x = w.x + w.dx * k, y = w.y + w.dy * k, long = Math.hypot(w.dx, w.dy) || 1, go = new THREE.Vector3(w.dx / long, 0, w.dy / long);
      const up = (HIGH - Math.sin(since * 1.15) * RISES * size) / UP_PX, nose = NOSE - Math.cos(since * 1.15) * 0.07, waves = since % 14 > 9 && Math.floor(since * 3) % 2 === 0; // up while he climbs, level while he sinks
      const at = new THREE.Vector3(x / CELL, up, y / CELL), turn = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(w.dx, w.dy)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -nose));
      this.flying = near({ x: x - up * CELL * 0.6, y: y - up * CELL * 0.6 }) || near({ x, y });
      const id = `xmas-santa-${Math.floor(since * PACE) % STEPS}${waves ? '-wave' : ''}`;
      if (stock.has(id)) stock.put(id, new THREE.Matrix4().compose(at, turn, new THREE.Vector3().setScalar(size)), 1, 0, -1.7);
      if (this.flying && !FEW.matches) this.trail(dt, at, go, size, nose);
    }
    stock.done();
    // Gold dust off the runners, and under the hooves: they run on it, not on the land.
    for (const d of dust) { if (d.age >= d.life) continue; d.age += dt; d.at.addScaledVector(d.way, dt); const left = 1 - d.age / d.life; if (left > 0) lights.add(PUFF, d.at.x, d.at.y, d.at.z, d.wide * 1.6, d.colour, left * (0.6 + 0.4 * Math.random()), 0); }
  }
  private fetch(): void {
    if (this.asked) return; this.asked = true;
    for (let k = 0; k < STEPS * 2; k++) { const id = `xmas-santa-${k % STEPS}${k < STEPS ? '' : '-wave'}`; pieceOf(id).then(p => this.stock.lay(id, p.solid), (err: unknown) => console.warn('no sleigh', err)); }
  }
  private trail(dt: number, at: THREE.Vector3, go: THREE.Vector3, size: number, nose: number): void {
    for (this.made += dt * 120; this.made >= 1; this.made--) {
      let d = this.dust.find(d => d.age >= d.life);
      if (!d) { if (this.dust.length >= DUST) return; this.dust.push(d = { at: new THREE.Vector3(), way: new THREE.Vector3(), age: 0, life: 0, wide: 0, colour: 0 }); }
      const ahead = (Math.random() < 0.45 ? Math.random() * LONG * 0.85 : -(6 + Math.random() * 20)) * size / PX; // of the sleigh
      d.age = 0; d.life = 1.4 + Math.random() * 1.8; d.wide = (3.5 + Math.random() * 5) * size / PX; d.colour = Math.random() < 0.8 ? 0xffc037 : 0xfff0c0;
      d.way.copy(go).multiplyScalar((6 + Math.random() * 16) * size / PX).setY(-(5 + Math.random() * 16) * size / UP_PX);
      d.at.copy(at).addScaledVector(go, ahead); d.at.y += Math.sin(nose) * ahead - Math.random() * 10 * size / UP_PX;
    }
  }
  // Which way he goes this time: along the streets, more or less.
  private choose(): void {
    const k = Math.round(this.flight / 60e3), luck = (n: number) => noise(k, n, 1225), a = (Math.floor(luck(1) * 4) + (luck(2) - 0.5) * 0.4) * Math.PI / 2, { x, y, reach } = this.heart, off = (luck(3) - 0.5) * 0.7 * reach;
    this.way = { x: x - Math.sin(a) * off, y: y + Math.cos(a) * off, dx: Math.cos(a) * reach * BEYOND, dy: Math.sin(a) * reach * BEYOND };
  }
}
