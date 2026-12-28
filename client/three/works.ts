// What goes up in the 3D city, for you to watch: how far along each piece is comes from client/city/growth.ts, and here it
// shows: walls that rise inside their scaffolding, streets laid cell by cell, bridges and quays from one end to the other, the
// crews that do it, dust, and the boards of teammates' sites.
import * as THREE from 'three';
import { LARGE } from '../../shared/city/airportWorks.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import type { Stretch } from '../../shared/city/roadWorks.ts';

import { HYDRANT_PICTURES } from '../../shared/city/hydrants.ts';
import { Turn, TURN_OF } from '../../shared/city/turned.ts';
import { lookOf } from '../../shared/city/houseLooks.ts';
import { cellsOf, crossingKey } from '../../shared/modernBridges.ts';
import type { Point } from '../../shared/town.ts';
import type { CrewJob } from '../builders.ts';
import { drawBoard, guests, SHARP } from '../city/guests.ts';
import { Growth, type Work } from '../city/growth.ts';
import { RISE } from '../city/scaffold.ts';
import { isCarried, standingOf, stood, tilesOf, type Dig, type World } from '../city/side.ts';
import { AGAIN, DOWN, SWAP } from '../city/structures.ts';
import { modelsOf, UP_PX, type Placed } from '../city/turn.ts';
import type { Base } from '../../shared/plotLayout.ts';
import { Cards } from './cards.ts';
import { Crew3, type Gang3 } from './crews.ts';
import type { Drawn } from './drawn.ts';
import { Dust } from './dust.ts';
import { Scaffold3, type Plot } from './scaffold.ts';
import { Machines, Road3, Site3, type Before } from './sites.ts';
import { CLEAR, SOLID } from './solids.ts';
import type { Stands } from './stands.ts';

type Shape = { mesh: THREE.Mesh; of: number }; // its triangles in the order they come; how many corners
const clamp = (k: number) => Math.max(0, Math.min(1, k));

export class Works {
  readonly growth = new Growth();
  readonly group = new THREE.Group();
  readonly dust = new Dust();
  digs: Dig[] = [];
  facing = 0; turned: (way: Point) => Point = d => d;
  private there = new Set<Work>(); // those whose city stands: the others were only just asked for, and what they put up isn't there yet
  again = false; // something drawn by hand is finished: it is to be drawn with the rest
  private world!: World;
  private readonly stands: Stands; private readonly says: (text: string, at: Point, up: number) => void; private readonly baseOf: (key: string) => Base;
  private readonly crews = new Map<string, Crew3>(); private readonly leaving = new Set<Crew3>();
  private readonly sites = new Map<string, { scaffold: Scaffold3; tall: number; wasTall: number }>();
  private readonly large = new Map<string, Site3>(); private readonly roads = new Map<number, Road3>(); // the large projects, and the road works by their first cell
  readonly machines = new Machines();
  private readonly shapes = new Map<string, Shape[]>(); // by work, and 'was:' + it
  private readonly boards = new Map<string, Cards>();

  constructor(stands: Stands, baseOf: (key: string) => Base, says: (text: string, at: Point, up: number) => void) { this.stands = stands; this.says = says; this.baseOf = baseOf; this.group.add(this.dust.mesh, this.machines.stock.group); }
  *all(): Iterable<Gang3> { yield* this.crews.values(); yield* this.leaving; yield* this.large.values(); yield* this.roads.values(); }
  going(id: string): boolean { return this.growth.works.has(id); }

  // ---------- what else stands there ----------

  // What was there before, where a crew hasn't got to yet.
  before(world: World): Placed[] {
    const out: Placed[] = [], { cols } = world.view;
    for (const w of this.growth.works.values()) for (const s of stood(w, cols)) out.push({ model: lookOf(s.design, w.id), x: (s.rect.x + s.rect.w / 2) / CELL, z: (s.rect.y + s.rect.h / 2) / CELL, turn: s.turn, id: 'was:' + w.id });
    const laying = this.growth.works.get('streets'), lots = [...laying?.old ? [{ cells: laying.cells!, old: laying.old }] : [], ...this.digs];
    for (const { cells, old } of lots) {
      const part = new Set(cells), only = { ...old, streets: old.streets.filter(s => part.has(s.cy * cols + s.cx)), stations: [], signals: [], landings: [], harbour: undefined } as unknown as World['scenery'];
      for (const p of modelsOf({ view: { ...world.view, sites: [], airport: undefined } as unknown as World['view'], scenery: only }, this.baseOf)) if (p.id) out.push({ ...p, id: 'was-' + p.id.replace('hydrant:', 'street:') });
    }
    return out;
  }
  // The new city stands: its works as far as they are. drawn: what of it is drawn by hand; spans: its road bridges.
  stand(world: World, drawn: Drawn, spans: readonly THREE.Mesh[]): void {
    this.world = world;
    for (const list of this.shapes.values()) for (const { mesh } of list) if (mesh.parent === this.group) { this.group.remove(mesh); mesh.geometry.dispose(); }
    this.shapes.clear();
    for (const [id, { solid, clear }] of drawn.apart) {
      const along = this.along(id.replace('was:', '')), list: Shape[] = [];
      for (const [shape, look] of [[solid, SOLID], [clear, CLEAR]] as const) if (shape.triangles) { const mesh = new THREE.Mesh(shape.geometry(), look); mesh.frustumCulled = false; this.group.add(mesh); list.push(inOrder(mesh, along)); }
      this.shapes.set(id, list);
    }
    for (const mesh of spans) { const id = 'span:' + mesh.userData.bridge; if (mesh.userData.bridge && this.growth.works.has(id)) this.shapes.set(id, [...this.shapes.get(id) ?? [], inOrder(mesh, this.along(id))]); }
    for (const [id, s] of this.sites) if (!this.growth.works.has(id) || !this.stands.has(id)) { s.scaffold.drop(); this.sites.delete(id); }
    for (const s of this.sites.values()) s.scaffold.drop(); this.sites.clear(); // the plot may be another
    for (const [id, l] of this.large) if (!this.growth.works.has(id) || !this.stands.has(id)) { l.drop(); this.large.delete(id); }
    this.dig();
    this.there = new Set(this.growth.works.values());
    const now = performance.now(); for (const w of this.there) this.show(w, this.growth.progress(w, now), now);
  }

  // The road works, from the start: the old street lies there till their crew comes.
  dig(): void {
    for (const r of this.roads.values()) r.drop(); this.roads.clear();
    for (const cell of this.digs.flatMap(d => d.cells)) this.pave(cell, false);
  }

  // How far along a bridge, a quay or a fence a place (in cells) comes, 0 to 1.
  private along(id: string): (x: number, z: number) => number {
    const { scenery, view } = this.world, line = scenery.bridges.find(b => 'bridge:' + crossingKey(b) === id)?.line ?? this.growth.works.get(id)?.span?.now.line ?? scenery.roadBridges.find(b => 'span:' + b.key === id)?.line;
    if (line) {
      const far = (x: number, z: number) => { let best = Infinity, at = 0; line.forEach((p, i) => { const d = (p.x - x * CELL) ** 2 + (p.y - z * CELL) ** 2; if (d < best) { best = d; at = i; } }); return at / (line.length - 1); };
      return id.startsWith('span:') ? (x, z) => { const t = far(x, z); return Math.min(t, 1 - t) * 2; } : far; // a road bridge from both shores at once, till they meet
    }
    const site = view.sites.find(s => s.id === id), r = site?.rect;
    if (r) return (x, z) => Math.atan2(z - r.y - r.h / 2, x - r.x - r.w / 2) / Math.PI / 2 + 0.5;
    const { out } = scenery.harbour ?? { out: { x: 0, y: 1 } }, list = scenery.harbour?.frontage ?? [], on = (x: number, y: number) => out.x ? y : x, ends = list.flatMap(f => [on(f.x, f.y), on(f.x + f.w, f.y + f.h)]), from = Math.min(...ends) / CELL, to = Math.max(...ends) / CELL;
    return (x, z) => clamp((on(x, z) - from) / Math.max(0.01, to - from));
  }

  // ---------- how far it is ----------

  // The new street lies there: these road works are over.
  finish(cells: number[]): void { this.roads.get(cells[0]!)?.drop(); this.roads.delete(cells[0]!); for (const cell of cells) this.pave(cell, true); }
  private pave(cell: number, done: boolean): void { this.stands.have('street:' + cell, done); this.stands.have('was-street:' + cell, !done); }
  private reveal(id: string, from: number, to: number): void { for (const { mesh, of } of this.shapes.get(id) ?? []) { const a = Math.floor(of / 3 * from) * 3, b = Math.floor(of / 3 * to) * 3; mesh.geometry.setDrawRange(a, b - a); mesh.visible = b > a; } }

  // A large project, or a small building that takes the place of another: a site of its own (sites.ts).
  private site(w: Work): Site3 | undefined {
    const had = this.large.get(w.id); if (had) return had;
    const { view } = this.world, site = view.sites.find(s => s.id === w.id), carried = (s: typeof site) => !!s && (isCarried(s) || s.use === 'parking'), quick = !w.since && !!site && !!w.was && w.was.design !== site.design && !carried(site) && !carried(w.was);
    if (!(w.air ? w.air === 'new' && w.seconds >= LARGE : site && (w.since || quick))) return undefined;
    const box = this.stands.boxOf(w.id), it = standingOf(this.world).find(s => s.id === w.id || s.id.startsWith(w.id + '#')), was = w.since ? site?.was : quick ? w.was : undefined; if (!box || !it) return undefined;
    const old: Before | undefined = was && { design: was.design, turn: TURN_OF[was.front], rect: tilesOf(was.rect) }, made = new Site3(w.id, it.design, it.turn, it.rect, box.max.y, d => this.turned(d), { old, quick: quick ? w.seconds : undefined, takes: w.air ? w.seconds : undefined });
    this.large.set(w.id, made); this.group.add(made.group);
    for (const id of [w.id, 'was:' + w.id]) this.stands.part(id, undefined); // from smaller works that were going on there
    return made;
  }
  private near: (p: Point) => boolean = () => true; private zoom = 1;

  private show(w: Work, p: number, now: number): void {
    const { stands } = this, { id } = w, large = p < 1 ? this.site(w) : this.large.get(id);
    if (large) {
      if (p >= 1) { large.drop(); this.large.delete(id); stands.have(id, true); stands.have('was:' + id, false); return; }
      stands.have(id, false); if (p <= 0 && w.was) { large.group.visible = false; return; } // not its turn yet: the old one stands
      large.group.visible = true; large.update(p, this.machines, this.near(large.middle), this.zoom);
      if (large.drawn || !large.old) stands.have('was:' + id, false);
      return;
    }
    if (w.cells && id === 'streets') { w.cells.forEach((cell, i) => this.pave(cell, p >= 1 || p * w.cells!.length > i + 0.5)); return; }
    if (w.cells) { w.cells.forEach((cell, i) => stands.have('hydrant:' + cell, p >= 1 || p * w.cells!.length > i + 0.7)); return; }
    this.reveal(id, 0, p); this.reveal('was:' + id, p, 1);
    if (id.startsWith('bridge:')) { // its road is laid as far as it goes
      const { scenery, view } = this.world, b = scenery.bridges.find(b => 'bridge:' + crossingKey(b) === id), cells = b ? cellsOf(b, view.cols) : [];
      cells.forEach((cell, i) => stands.have('street:' + cell, p >= 1 || p * cells.length > i + 0.5));
    }
    if (/^(bridge|span|sea):/.test(id)) return;
    if (id === 'harbour') { if (w.kind === 'new') stands.part(id, p < 1 ? { alpha: 1, low: -9, high: p * 2.5 } : undefined); return; }
    const box = stands.boxOf(id); if (!box) return;
    if (w.air === 'gone') { if (p >= 1) { stands.part(id, undefined); stands.have(id, false); } else stands.part(id, { alpha: 1, low: -9, high: box.max.y * (1 - p) + 0.03 }); return; } // taken down, from the top
    const old = stands.boxOf('was:' + id);
    if (p >= 1) { stands.part(id, undefined); stands.part('was:' + id, undefined); stands.have('was:' + id, false); this.sites.get(id)?.scaffold.drop(); this.sites.delete(id); return; }
    let s = this.sites.get(id);
    if (!s) {
      const plot: Plot = { x0: box.min.x, z0: box.min.z, x1: box.max.x, z1: box.max.z, tall: Math.max(0.15, box.max.y, old?.max.y ?? 0) };
      this.sites.set(id, s = { scaffold: new Scaffold3(plot, w.kind === 'new', old ? [DOWN[0], AGAIN[1]] : RISE), tall: box.max.y, wasTall: old?.max.y ?? 0 }); this.group.add(s.scaffold.group);
    }
    const [from, to] = old ? AGAIN : RISE, k = clamp((p - from) / (to - from)), LOW = 0.12;
    let high = s.tall * k;
    if (old) {
      const over = clamp((p - SWAP[0]) / (SWAP[1] - SWAP[0])), stays = LOW + (s.wasTall - LOW) * (1 - clamp((p - DOWN[0]) / (DOWN[1] - DOWN[0]))), rises = LOW + (s.tall - LOW) * k;
      stands.part('was:' + id, { alpha: Math.min(1, 2 - over * 2), low: -9, high: stays }); stands.part(id, { alpha: Math.min(1, over * 2), low: -9, high: rises });
      high = over < 0.5 ? stays : rises;
    } else if (w.kind === 'new') stands.part(id, { alpha: 1, low: -9, high: high > 0 ? high + 0.03 : -8 });
    s.scaffold.update(p, high, now);
  }

  // Where its builders are now, and at what. Their places are on the sides you see.
  private job(w: Work, p: number): CrewJob | null {
    const { view, scenery } = this.world, { cols } = view, at = w.cells?.[Math.min(w.cells.length - 1, Math.floor(p * w.cells.length))];
    if (w.id === 'streets') return { x: at! % cols * CELL + 1, y: Math.floor(at! / cols) * CELL + 1, task: 'lay' };
    if (w.id === 'hydrants') { const post = scenery.streets.find(s => s.cy * cols + s.cx === at)?.props.find(q => q.id === HYDRANT_PICTURES[0]); return post ? { x: Math.floor(post.x), y: Math.floor(post.y), task: 'build' } : null; }
    if (w.id === 'harbour') { const { harbour } = scenery; if (!harbour) return null; const all = harbour.frontage, f = all[Math.min(all.length - 1, Math.floor(p * all.length))]; return f ? { x: Math.floor(f.x + f.w / 2 + harbour.out.x), y: Math.floor(f.y + f.h / 2 + harbour.out.y), task: 'lay' } : null; }
    const road = scenery.roadBridges.find(b => 'span:' + b.key === w.id);
    if (road) { const first = Math.max(2, Math.round(road.wet[0] / road.long * (road.line.length - 1)) - 3), q = road.line[Math.min(first, Math.floor(p * road.line.length / 2) + 2)]!; return { x: Math.floor(q.x), y: Math.floor(q.y), task: 'build' }; } // no further than the shore
    const line = scenery.bridges.find(b => 'bridge:' + crossingKey(b) === w.id)?.line ?? w.span?.now.line;
    if (line) { const q = line[Math.min(line.length - 1, Math.floor(p * line.length))]!; return { x: Math.floor(q.x), y: Math.floor(q.y), task: 'lay' }; }
    const box = this.stands.boxOf(w.id), site = view.sites.find(s => s.id === w.id), land = box ? { x: box.min.x * CELL, y: box.min.z * CELL, w: (box.max.x - box.min.x) * CELL, h: (box.max.z - box.min.z) * CELL } : site && tilesOf(site.rect);
    if (!land) return null;
    const by = new Turn(this.facing, view.width, view.height), { x, y, w: wide, h } = by.rect(land), round = wide + h, shift = Math.floor(p * 5) * 0.23, out = 0.35;
    return { x: land.x + land.w / 2 - 0.5, y: land.y + land.h / 2 - 0.5, task: 'build', spots: [0.18, 0.52, 0.86].map(k => { const d = (k + shift) % 1 * round; return by.back(d < wide ? { x: x + d, y: y + h + out } : { x: x + wide + out, y: y + h - (d - wide) }); }) };
  }

  // near: is this place in view? roads: the road works the traffic has now, and its clock. level: how simple shapes are (solids.ts).
  update(dt: number, now: number, angle: number, { near, zoom, level, roads, clock }: { near: (p: Point) => boolean; zoom: number; level: number; roads: readonly Stretch[]; clock: number }): { done: Work[] } {
    const { growth, stands, dust, machines } = this; this.near = near; this.zoom = zoom;
    machines.stock.begin(level);
    for (const s of roads) {
      const cell = s.cells[0]!; if (!this.digs.some(d => d.cells[0] === cell)) continue;
      let r = this.roads.get(cell);
      if (!r) { this.roads.set(cell, r = new Road3(s, this.world.view.cols, stands, d => this.turned(d))); this.group.add(r.group); for (const c of s.cells) { stands.have('street:' + c, false); stands.have('was-street:' + c, false); } }
      r.update(clock, machines, p => zoom >= 0.35 && near(p));
    }
    for (const w of growth.works.values()) {
      if (!this.there.has(w)) continue;
      const p = growth.progress(w, now);
      this.show(w, Math.min(p, 0.9999), now);
      if (p <= 0) continue;
      let c = this.crews.get(w.id); const job = this.large.has(w.id) ? null : this.job(w, p);
      if (!c && job) { const s = job.spots?.[0] ?? job; this.crews.set(w.id, c = new Crew3({ x: Math.floor(s.x), y: Math.floor(s.y) }, w.id, d => this.turned(d), (at, colour) => dust.add(at, 3, colour, 5, 350, 0.45))); }
      c?.update(dt, job);
      const old = stands.boxOf('was:' + w.id); // dust, where they take the old one down
      if (old && !this.large.has(w.id) && p > DOWN[0] && p < DOWN[1] && Math.random() < dt * 3) { const k = (p - DOWN[0]) / (DOWN[1] - DOWN[0]); dust.add({ x: (old.min.x + (old.max.x - old.min.x) * Math.random()) * CELL, y: (old.min.z + (old.max.z - old.min.z) * Math.random()) * CELL }, old.max.y * (1 - k) * UP_PX, 0xd8cfbd, 6, 900, 1.1); }
    }
    const done = growth.finished(now);
    for (const w of done) {
      guests.delete(w.id); this.show(w, 1, now); if (this.shapes.has(w.id)) this.again = true;
      const c = this.crews.get(w.id), box = stands.boxOf(w.id), site = this.world.view.sites.find(s => s.id === w.id);
      if (c) { c.leave(); this.leaving.add(c); this.crews.delete(w.id); }
      if (box) {
        const by = new Turn(this.facing, this.world.view.width, this.world.view.height), r = by.rect({ x: box.min.x * CELL, y: box.min.z * CELL, w: (box.max.x - box.min.x) * CELL, h: (box.max.z - box.min.z) * CELL });
        for (let i = 0; i < 5; i++) { const d = (i + 0.5) / 5 * (r.w + r.h); dust.add(by.back(d < r.w ? { x: r.x + d, y: r.y + r.h } : { x: r.x + r.w, y: r.y + r.h - (d - r.w) }), 8, 0xe8dfc8, 10, 700, 1.4); }
        if (site) this.says(site.level && site.use === 'folder' ? `⭐ Level ${site.level}` : '✅ Built', { x: (box.min.x + box.max.x) / 2 * CELL, y: (box.min.z + box.max.z) / 2 * CELL }, box.max.y * UP_PX + 14);
      }
    }
    for (const [id, c] of this.crews) if (!growth.works.has(id)) { c.leave(); this.leaving.add(c); this.crews.delete(id); }
    for (const c of this.leaving) { c.update(dt, null); if (c.gone) this.leaving.delete(c); }
    machines.stock.done(); dust.draw(angle); this.signs(angle);
    return { done };
  }

  // Whose site it is, on a board outside its front corner, where it hides little of it.
  private signs(angle: number): void {
    for (const [name, c] of this.boards) if (![...guests.values()].includes(name)) { this.group.remove(c.mesh); this.boards.delete(name); }
    if (!guests.size) return;
    const { view } = this.world, by = new Turn(this.facing, view.width, view.height);
    for (const name of new Set(guests.values())) { let c = this.boards.get(name); if (!c) { const canvas = drawBoard(name); this.boards.set(name, c = new Cards(canvas)); this.group.add(c.mesh); } c.begin(angle); }
    for (const [id, name] of guests) {
      const site = view.sites.find(s => s.id === id), c = this.boards.get(name)!; if (!site) continue;
      const r = by.rect(tilesOf(site.rect)), { width, height } = c.sheet;
      c.put(by.back({ x: r.x + r.w + 0.3, y: r.y + r.h + 0.3 }), 0, [0, 0, width, height, -width / 2, -height], 1 / SHARP);
    }
    for (const c of this.boards.values()) c.done();
  }
}

// The same triangles, those that come first along it first.
function inOrder(mesh: THREE.Mesh, along: (x: number, z: number) => number): Shape {
  const g = mesh.geometry, at = g.getAttribute('position'), had = g.index, n = (had?.count ?? at.count) / 3, corner = (i: number) => had ? had.getX(i) : i;
  const key = Float32Array.from({ length: n }, (_, i) => { let x = 0, z = 0; for (let k = 0; k < 3; k++) { const c = corner(i * 3 + k); x += at.getX(c) / 3; z += at.getZ(c) / 3; } return along(x, z); });
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => key[a]! - key[b]!);
  g.setIndex(order.flatMap(i => [corner(i * 3), corner(i * 3 + 1), corner(i * 3 + 2)]));
  return { mesh, of: n * 3 };
}
