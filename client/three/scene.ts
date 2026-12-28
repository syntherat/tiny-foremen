// The city in 3D as you use it (docs/city-3d.md): moving, zooming and turning, names and cards over it, what you click, whom
// you follow, and how it grows. What the app asks of it: client/city/shown.ts.
import * as THREE from 'three';
import { airportNext, airportStaged, isMain, REST } from '../../shared/city/airportWorks.ts';
import { workAt } from '../../shared/city/bigWorks.ts';
import { drawsOf, type Draw } from '../../shared/city/crowds.ts';
import { airOf, whenOf } from '../../shared/city/day.ts';
import { doing, tradeOf } from '../../shared/city/freight.ts';
import type { Lanes } from '../../shared/city/lanes.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { heartOf } from '../../shared/city/ornaments.ts';
import { pickWorks } from '../../shared/city/roadWorks.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import { naturalSky, Results, sayingOfSky, withResults, type Sky } from '../../shared/city/sky.ts';
import { isHouse, pieceKey } from '../../shared/city/stations.ts';
import { christmas, decorOf } from '../../shared/city/season.ts';
import { todayIn, type Happening } from '../../shared/city/today.ts';
import type { Car } from '../../shared/city/traffic.ts';
import { Turn } from '../../shared/city/turned.ts';
import { cityName, type CityView } from '../../shared/city/view.ts';
import type { WorldEvent } from '../../shared/events.ts';
import type { Crews } from '../../shared/pulled.ts';
import type { Point, Rect } from '../../shared/town.ts';
import type { Base } from '../../shared/plotLayout.ts';
import { DIFF_COLORS } from '../agentLooks.ts';
import type { Agent } from '../city/agent.ts';
import { airportDetails, airportName, Card, detailsOf, type Details } from '../city/card.ts';
import { colourOf, kindOf } from '../city/everybody.ts';
import type { Land } from '../city/fireworks.ts';
import { looksOf, type Work } from '../city/growth.ts';
import { guestOf, guests } from '../city/guests.ts';
import { Labels, type Label } from '../city/labels.ts';
import { tilesOf, type World } from '../city/side.ts';
import type { Opening } from '../city/shown.ts';
import { Tags } from '../city/tags.ts';
import { UP_PX, type Placed } from '../city/turn.ts';
import { nameOf } from '../city/ui/alertBook.ts';
import { TOUCH } from '../device.ts';
import { iso, tileAt, TILE_W } from '../iso.ts';
import { City3 } from './city.ts';
import { Lights, POOL } from './lights.ts';
import { LIT_FLOOR } from './solids.ts';
import type { Gang3 } from './crews.ts';
import type { Fairy3 } from './fairy.ts';
import type { Festive3, Santa3 } from './festive.ts';
import { Films3 } from './films.ts';
import { Shows3 } from './shows.ts';
import { Smoke3 } from './smoke.ts';
import { Trouble3 } from './trouble.ts';
import { Soft, type Ray } from './stands.ts';
import { Words } from './words.ts';
import { Works } from './works.ts';

const BAR = 72; // the height of the buttons at the top, while they aren't there yet
const MAX_ZOOM = 2.5, CLOSE = 1.3, TURN_MS = 350; // CLOSE: as near as it goes to follow somebody
const SLIP = TOUCH ? 10 : 6; // pixels a click may slip before it's a drag; a finger is less steady
const RING = 0.6, LINE = 0.21; // tiles the outline of what's picked lies outside its land, and how wide it is
const PICKED = 0xffd36a, WARM = 0xffc23d, FLOOR = 11; // FLOOR: pixels a storey is high
const UP = Math.PI / 6, ROUND = Math.PI / 4;
const QUARTER = Math.PI / 2;

export class Scene3 extends City3 {
  readonly dense = 1;
  covered = { left: 0, right: 0 }; // the page's pixels under the panels beside the city
  private readonly opening: Opening; private readonly page: HTMLElement; private readonly pane: HTMLElement;

  constructor(pane: HTMLElement, opening: Opening, baseOf: (key: string) => Base) { super(pane, baseOf); this.pane = pane; this.opening = opening; this.page = opening.page; }

  protected override set(): void {
    const { page, world, stands } = this, { traffic } = this.cars ?? {};
    page.classList.add('city-ui');
    this.labels = new Labels(page); this.tags = new Tags(page); this.words = new Words(page);
    this.told = new Card(page, {
      close: () => this.pick(undefined), routes: () => this.city.routes ?? [], follow: key => this.follow(this.folk.agents.all.get(key)),
      here: site => { const a = this.everybody.find(a => a.site === site && !a.isLeaving); return a && { key: a.look.key, name: a.look.who }; },
    });
    this.moves.add(this.up.group, this.doors.mesh, this.floors.group, this.shows.group, this.films.stock.group, this.trouble.group, this.glare.mesh);
    this.town.add(this.outline);
    this.up.stand(world, this.drawn, this.spans ?? []);
    this.folk.crews = () => this.everyCrew(); this.folk.trouble = () => this.trouble.people;
    this.folk.agents.onGone = a => this.tags.drop(a);
    if (traffic) {
      traffic.trucks.works = () => [...[...this.up.growth.works.values()].flatMap(w => { const s = w.since && this.city.sites.find(s => s.id === w.id); return s ? [{ id: s.id, design: s.design, ...workAt(this.up.growth.progress(w, performance.now()), !!s.was) }] : []; }), ...this.feast?.festive?.works ?? []];
      traffic.emergencies.hidden = q => stands.hits({ from: new THREE.Vector3(q.x / CELL, 0.1, q.y / CELL), way: this.eyeWay() }).length > 0; // behind a building nobody would see it
      if (this.opening.emergency) { traffic.emergencies.ask = this.opening.emergency; traffic.emergencies.next = 5; }
      for (const { cells } of this.up.digs) traffic.dig(cells);
    }
    this.plumes.setCity(this.city); this.closed();
    this.fit(); this.name(); this.hold(); this.ready = true;
    stands.changed = true;
  }
  get city(): CityView { return this.world?.view ?? this.opening.view; }
  private get everybody(): Agent[] { return [...this.folk?.agents.all.values() ?? []]; }

  // ---------- with every picture ----------

  protected override before(dt: number, now: number): void {
    if (this.turnAt >= 0) {
      const k = Math.min(1, (now - this.turnAt) / TURN_MS), e = 1 - (1 - k) ** 3, was = this.angle;
      this.angle = this.turnFrom + (this.goal - this.turnFrom) * e;
      this.about(was);
      if (k === 1) { this.turnAt = -1; this.labels.show(true); this.name(); this.look(); for (const done of this.turned.splice(0)) done(); }
    }
    if (!this.growing3 && Date.now() >= airportNext(this.city)) void this.setView(this.city); // the airport's works go on
  }
  // The middle of what is open stays where it is while the city turns.
  private about(was: number): void { const { aside } = this; if (!aside) return; const now = this.angle; this.angle = was; const from = this.step(aside, 0); this.angle = now; const to = this.step(aside, 0); this.centre = { x: this.centre.x + from.x - to.x, y: this.centre.y + from.y - to.y }; }

  protected override alive(dt: number, now: number): void {
    this.track(dt); this.told?.tick();
    this.up.facing = this.facing; this.up.turned = this.turnedWay;
    const { traffic } = this.cars ?? {}, reach = this.reach() + 14, near = (p: Point) => Math.hypot(p.x - this.centre.x, p.y - this.centre.y) < reach;
    if (this.up.update(dt, now, this.angle, { near, zoom: this.zoom, level: this.level, roads: traffic?.works.all ?? [], clock: traffic?.clock ?? 0 }).done.length) { this.name(); this.closed(); }
    if (this.up.again && !this.growing3) { this.up.again = false; void this.grow(this.city); } // drawn with the rest from now on
    this.repair();
    this.glare.clear();
    this.shows.update(dt, this.city, this.drawing(), this.now().getTime(), this.angle, this.turnedWay, near, this.zoom, this.level, this.light.glow, id => this.up.going(id), this.glare);
    this.films.update(this.city, this.world.terrain.biome, this.now().getTime(), near, this.zoom, this.level, id => this.up.going(id), this.glare);
    if (traffic) { const { now: e } = traffic.emergencies; this.trouble.update(e, traffic.clock, near, e?.broken && !e.broken.gone ? traffic.pose(e.broken) : undefined, this.glare, this.pixel(), this.light.tint, this.light.glow); }
    this.glare.done();
    this.season(dt, now, near);
  }
  protected override after(dt: number, now: number): void {
    const { width, height, zoom } = this, { agents } = this.folk;
    this.at2 = { cos: Math.cos(this.angle), sin: Math.sin(this.angle) };
    this.tags.put(this.everybody, a => this.spot(a.pos, agents.over(a) + a.head), width, height);
    this.words.put((at, up) => this.spot(at, up));
    if (!this.isTurning) this.labels.update({ m: this.onMap(this.centre), zoom, width, height }, this.picked?.ids[0]);
    this.work(now, dt);
    if (now - this.looked > 90 && zoom > 0.3 && this.everybody.length) {
      this.looked = now;
      this.stands.reveal(this.everybody.filter(a => !a.isLeaving).map(a => [0.15, 0.5, 0.85].map(k => new THREE.Vector3(a.pos.x / CELL, (agents.over(a) + a.head * k) / UP_PX, a.pos.y / CELL))), this.eyeWay(), now);
    }
  }
  private looked = 0;

  // One of the city's pixels to the right, on the plan, in cells.
  private pixel(): THREE.Vector3 { const r = this.step(this.zoom, 0); return new THREE.Vector3(r.x / CELL, 0, r.y / CELL); }
  private readonly trouble = new Trouble3();
  // What is on in the stadiums, and all the light there.
  private readonly shows = new Shows3(); private readonly films = new Films3(); private readonly glare = new Lights();
  // Christmas and New Year (docs/christmas.md), fetched when it is time: what stands and hangs there, the lights along the roofs, and Santa.
  private *everyCrew(): Iterable<Gang3> { yield* this.up.all(); if (this.feast?.festive) yield* this.feast.festive.crews(); }
  private parts?: typeof import('./feast.ts') | undefined; private asked = false;
  private feast?: { festive?: Festive3 | undefined; fairy: Fairy3; santa: Santa3; shines: Lights; view?: CityView | undefined } | undefined;
  private season(dt: number, now: number, near: (p: Point) => boolean): void {
    const date = this.now(), decor = decorOf(date);
    if (!decor && !christmas(date) && !this.feast) return;
    if (!this.parts) { if (!this.asked) { this.asked = true; void import('./feast.ts').then(p => { this.parts = p; }, (err: unknown) => console.warn('no Christmas:', err)); } return; }
    const { Fairy3, Festive3, Santa3 } = this.parts, { world, zoom, level } = this;
    if (!this.feast) { const f = this.feast = { fairy: new Fairy3(), santa: new Santa3(), shines: new Lights() }; this.moves.add(f.fairy.group, f.santa.stock.group, f.shines.mesh); }
    const f = this.feast;
    if (f.festive && f.festive.feast !== decor?.feast) { f.festive.drop(); f.festive = undefined; f.view = undefined; }
    if (decor && !f.festive) this.moves.add((f.festive = new Festive3(decor.feast, date, this.turnedWay)).group);
    if (f.view !== world.view) { f.view = world.view; f.festive?.setCity(world.view, world.scenery, world.terrain); f.santa.setCity(world.view); f.fairy.setCity(world.view.sites.map(s => s.id), heartOf(world.view), CELL); }
    f.shines.clear();
    if (decor) f.festive!.update(decor, now, zoom, level, near, id => this.up.going(id), this.light.glow, f.shines);
    f.fairy.update(this.slots, model => this.shapeOf(model)?.levels[0], decor, zoom, now);
    f.santa.update(dt, date.getTime() + (this.opening.santa ?? 0), date, near, zoom, level, f.shines);
    f.shines.done(); this.page.classList.toggle('santa-passes', f.santa.flying);
  }
  // Where somebody works: a warm light at the door, and one floor lit in a tall building.
  private readonly doors = new Lights(); private readonly floors = new Soft([[LIT_FLOOR, 3]]);
  private readonly plumes = new Smoke3();
  private work(now: number, dt: number): void {
    const { doors: glows, floors, stands } = this, pulse = 0.72 + 0.2 * Math.sin(now / 320), any = this.folk.agents.busy.size > 0;
    glows.clear(); floors.begin();
    if (any) for (const [id, { door, luck }] of this.folk.agents.busy) {
      const box = stands.boxOf(id); if (!box) continue;
      glows.add(POOL, door.x / CELL, 0.035, door.y / CELL, 1, WARM, pulse * 0.55, pulse * 0.2);
      if (box.max.y * UP_PX > 45) { const at = Math.max(1, Math.round((0.2 + luck * 0.5) * box.max.y * UP_PX / FLOOR)) * FLOOR / UP_PX; for (const t of stands.of(id)) floors.put(t, pulse, at, at + FLOOR / UP_PX, this.level); }
    }
    this.plumes.update(dt, glows, stands, this.light, this.weather.wind, this.folk.agents.busy, this.now().getTime() / 1000, this.centre.x, this.centre.y, this.reach(), this.zoom, this.pixel(), id => this.up.growth.works.has(id));
    glows.done(); floors.done();
  }

  // ---------- places ----------

  private at2 = { cos: 1, sin: 0 };
  private readonly turnedWay = (d: Point): Point => ({ x: d.x * this.at2.cos + d.y * this.at2.sin, y: d.y * this.at2.cos - d.x * this.at2.sin });
  get facing(): number { return ((Math.round(this.goal / QUARTER) % 4) + 4) % 4; }
  private get by(): Turn { return new Turn(this.facing, this.city.width, this.city.height); }
  // On this side's map, in its pixels.
  private onMap(p: Point): Point { const q = this.by.point(p); return iso(q.x, q.y); }
  // On the page: a place, so many of the city's pixels over the ground.
  private spot(p: Point, up = 0): Point { const d = this.along(p.x - this.centre.x, p.y - this.centre.y); return { x: this.width / 2 + d.x, y: this.height / 2 + d.y - up * this.zoom }; }
  private tile(sx: number, sy: number): Point { const d = this.step(sx - this.width / 2, sy - this.height / 2); return { x: this.centre.x + d.x, y: this.centre.y + d.y }; }
  // From the city to the eye, as the plan lies.
  private eyeWay(): THREE.Vector3 { return new THREE.Vector3(Math.cos(UP) * Math.sin(ROUND), Math.sin(UP), Math.cos(UP) * Math.cos(ROUND)).applyAxisAngle(new THREE.Vector3(0, 1, 0), -this.angle); }
  private ray(sx: number, sy: number): Ray { const p = this.tile(sx, sy), way = this.eyeWay(); return { from: new THREE.Vector3(p.x / CELL, 0, p.y / CELL).addScaledVector(way, 60), way: way.clone().negate() }; }

  // ---------- the camera ----------

  private least = 0.05;
  private goal = 0; private turnFrom = 0; private turnAt = -1; // the side it turns to
  private readonly turned: (() => void)[] = [];
  private glide?: number | undefined; // the zoom it's going to
  private get aside(): number { return (this.covered.left - this.covered.right) / 2; }
  private aim(p: Point): void { const d = this.step(this.aside, 0); this.centre = { x: p.x - d.x, y: p.y - d.y }; }
  private keepIn(): void { // the middle of the view stays over the land
    const d = this.step(this.aside, 0), { width, height } = this.city, x = this.centre.x + d.x, y = this.centre.y + d.y;
    this.centre = { x: this.centre.x + Math.max(0, Math.min(width, x)) - x, y: this.centre.y + Math.max(0, Math.min(height, y)) - y };
  }
  private zoomTo(zoom: number): void { this.zoom = Math.max(this.least, Math.min(MAX_ZOOM, zoom)); }
  zoomAt(sx: number, sy: number, wish: number): void {
    this.glide = undefined;
    const from = this.tile(sx, sy); this.zoomTo(wish); const to = this.tile(sx, sy);
    this.centre = { x: this.centre.x + from.x - to.x, y: this.centre.y + from.y - to.y };
    this.keepIn();
  }
  zoomBy(k: number): void { if (this.ready) this.zoomAt(this.width / 2 + this.aside, this.height / 2, this.zoom * k); }
  get isTurning(): boolean { return this.turnAt >= 0; }
  // It may be asked again on the way: it goes on from where it is.
  rotate(way: 1 | -1): Promise<void> {
    if (!this.ready) return Promise.resolve();
    this.goal += way * QUARTER; this.turnFrom = this.angle; this.turnAt = performance.now(); this.labels.show(false);
    return new Promise(done => { this.turned.push(done); });
  }
  // All of the city's islands.
  fit(): void {
    this.unfollow();
    const bar = this.page.querySelector('.city-top')?.getBoundingClientRect().bottom || BAR; // what lies over its top
    const { by } = this, { cols, isle, width, height } = this.city, box = (rects: Rect[]) => {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const r of rects) { x0 = Math.min(x0, iso(r.x, r.y + r.h).x); x1 = Math.max(x1, iso(r.x + r.w, r.y).x); y0 = Math.min(y0, iso(r.x, r.y).y); y1 = Math.max(y1, iso(r.x + r.w, r.y + r.h).y); }
      return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, zoom: Math.min((this.width - this.covered.left - this.covered.right) / (x1 - x0), (this.height - bar) / (y1 - y0)) };
    };
    const whole = by.rect({ x: 0, y: 0, w: width, h: height }), land = [...isle.keys()].filter(i => isle[i]! >= 0).map(i => by.rect({ x: i % cols * CELL, y: Math.floor(i / cols) * CELL, w: CELL, h: CELL })), all = box(land.length ? land : [whole]);
    this.least = box([whole]).zoom * 0.9;
    this.zoomTo(Math.min(1, all.zoom * 0.96)); this.aim(by.back(tileAt(all.x, all.y)));
    const down = this.step(0, bar / 2); this.centre = { x: this.centre.x - down.x, y: this.centre.y - down.y };
  }
  // For the checks: a place in tiles, how near, and from which side.
  view3(x: number, y: number, zoom: number, side = this.goal / QUARTER): void { this.unfollow(); this.angle = this.goal = this.turnFrom = side * QUARTER; this.turnAt = -1; this.zoomTo(zoom); this.aim({ x, y }); this.name(); this.look(); }

  // Go to somebody, a building, a station or a place in tiles. `keep`: at the zoom it has.
  goTo(to: { agent?: string; site?: string; station?: number; at?: Point }, keep = false): void {
    if (!this.ready) return;
    if (to.agent) { const a = this.folk.agents.all.get(to.agent); if (a) this.follow(a); return; }
    this.unfollow(); this.glide = undefined;
    const view = this.city, site = view.sites.find(s => s.id === to.site), stop = to.station === undefined ? undefined : view.stations[to.station], rect = site?.rect ?? stop?.rect;
    const at = rect ? { x: (rect.x + rect.w / 2) * CELL, y: (rect.y + rect.h / 2) * CELL } : to.at;
    if (!at) return;
    this.zoomTo(keep ? this.zoom : Math.max(this.zoom, 0.8)); this.aim(at); this.keepIn();
    if (site) this.pick(site.id);
    if (stop) { const i = this.world.scenery.stations.findIndex((p, i) => isHouse(p.id) && this.stationOf(i) === to.station); if (i >= 0) this.pick(pieceKey(this.world.scenery.stations[i]!)); }
  }

  // ---------- following ----------

  private followed?: Agent | undefined;
  // The lorry whose card is open: the camera keeps to it, and the card says what it does now.
  private lorry?: Car | undefined; private lorryCard = '';
  private unfollow(): void { this.followed = undefined; if (this.lorry) this.pick(undefined); }
  follow(agent: Agent | undefined): void { if (agent && this.lorry) this.pick(undefined); this.followed = agent; if (agent && this.zoom < 1) this.glide = CLOSE; }
  followNext(): void { const all = this.everybody.filter(a => !a.isLeaving); this.follow(all[all.indexOf(this.followed!) + 1] ?? (this.followed ? undefined : all[0])); }
  get followedName(): string | undefined { return this.followed?.look.who; }
  private track(dt: number): void {
    const { lorry, followed: a } = this;
    if (lorry) {
      const d = this.tellOf(lorry), text = JSON.stringify(d ?? '');
      if (!d) { this.pick(undefined); return; }
      if (text !== this.lorryCard) { this.lorryCard = text; this.told?.show(d); }
    }
    if (a?.gone) { this.follow(undefined); return; }
    const at = a?.pos ?? (lorry && this.cars?.traffic.pose(lorry).at); if (!at) return;
    const k = 1 - Math.exp((a && !a.driving ? -5 : -12) * dt);
    if (this.glide) { this.zoom += (this.glide - this.zoom) * k; if (Math.abs(this.glide - this.zoom) < 0.01) this.glide = undefined; }
    const p = this.spot(at, (a ? this.folk.agents.over(a) : 0) + 20), d = this.step((p.x - this.width / 2 - this.aside) * k, (p.y - this.height / 2) * k);
    this.centre = { x: this.centre.x + d.x, y: this.centre.y + d.y };
  }
  private tellOf(car: Car): Details | undefined {
    if (car.gone || car.away > 0 || !car.haul) return undefined;
    const d = doing(car.haul);
    return { title: d.goods, kind: car.kind.name, lines: [['From', d.from], ['To', d.to], ['Now', d.now]] };
  }

  // ---------- mouse, fingers and keys ----------

  private hears = true;
  listen(on: boolean): void { this.hears = on; if (!on) this.fingers.clear(); }
  private readonly fingers = new Map<number, Point & { from: Point; slipped: boolean }>();
  private pinched = false; // two fingers were down: what follows is no click
  private pointed = 0;
  private hold(): void {
    const { pane, fingers } = this, place = (e: MouseEvent) => { const r = pane.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }, cursor = (kind: string) => { if (pane.style.cursor !== kind) pane.style.cursor = kind; };
    cursor('grab');
    pane.addEventListener('pointerdown', e => {
      if (!this.hears || (e.pointerType === 'mouse' && e.button)) return;
      const p = place(e); fingers.set(e.pointerId, { ...p, from: p, slipped: false }); pane.setPointerCapture(e.pointerId);
      if (fingers.size === 2) this.pinched = true;
    });
    pane.addEventListener('pointermove', e => {
      if (!this.hears) return;
      const p = place(e), f = fingers.get(e.pointerId);
      if (!f) { const now = performance.now(); if (now - this.pointed > 60 && e.pointerType === 'mouse') { this.pointed = now; cursor(this.agentAt(p) || this.lorryAt(p) || this.idAt(p) ? 'pointer' : 'grab'); } return; }
      const was = { x: f.x, y: f.y }; f.x = p.x; f.y = p.y;
      if (fingers.size === 2) {
        // Nearer and farther, about the place between them, which they also carry along.
        const other = [...fingers].find(([id]) => id !== e.pointerId)![1], apart = (q: Point) => Math.hypot(q.x - other.x, q.y - other.y);
        this.unfollow(); this.slide((p.x - was.x) / 2, (p.y - was.y) / 2);
        if (apart(was) > 1) this.zoomAt((p.x + other.x) / 2, (p.y + other.y) / 2, this.zoom * apart(p) / apart(was));
        return;
      }
      if (!f.slipped && Math.hypot(p.x - f.from.x, p.y - f.from.y) < SLIP) return; // a click, so far
      f.slipped = true; cursor('grabbing'); this.unfollow(); this.slide(p.x - was.x, p.y - was.y); this.keepIn();
    });
    const up = (e: PointerEvent, click: boolean) => {
      const f = fingers.get(e.pointerId); if (!f) return;
      fingers.delete(e.pointerId); cursor('grab');
      if (click && !this.pinched && !f.slipped) this.pickAt(f.x, f.y);
      if (!fingers.size) this.pinched = false;
    };
    pane.addEventListener('pointerup', e => up(e, true)); pane.addEventListener('pointercancel', e => up(e, false));
    pane.addEventListener('wheel', e => { e.preventDefault(); if (!this.hears) return; const p = place(e); this.zoomAt(p.x, p.y, this.zoom * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    const keys: Record<string, () => void> = { q: () => void this.rotate(-1), e: () => void this.rotate(1), f: () => this.fit(), v: () => this.seeStreets(), w: () => this.followNext(), escape: () => { this.pick(undefined); this.followed = undefined; } };
    addEventListener('keydown', e => { if (!this.hears || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]')) return; keys[e.key.toLowerCase()]?.(); });
  }
  private slide(dx: number, dy: number): void { const d = this.step(-dx, -dy); this.centre = { x: this.centre.x + d.x, y: this.centre.y + d.y }; }

  // ---------- picking ----------

  onAgent?: (key: string) => void; // told when one is clicked
  private picked?: { ids: string[]; rect: Rect; details: Details } | undefined;
  private streets = false;
  private told?: Card; // once the city is there, as all that is asked of it here
  private near<T>(all: Iterable<T>, at: (t: T) => Point | undefined, p: Point, [wide, over, under]: [number, number, number]): T | undefined {
    let best: T | undefined, front = -Infinity;
    for (const t of all) { const s = at(t); if (!s) continue; const dx = (p.x - s.x) / this.zoom, dy = (p.y - s.y) / this.zoom; if (Math.abs(dx) < wide && dy < under && dy > -over && s.y > front) { front = s.y; best = t; } }
    return best;
  }
  private agentAt(p: Point): Agent | undefined { return this.near(this.everybody, a => this.spot(a.pos, this.folk.agents.over(a)), p, [11, 40, 5]); }
  private lorryAt(p: Point): Car | undefined { return this.near(this.cars?.traffic.cars ?? [], c => c.haul && !c.gone && c.away <= 0 ? this.spot(this.cars!.traffic.pose(c).at) : undefined, p, [17, 20, 9]); }
  private idAt(p: Point): string | undefined {
    const hit = this.stands.at(this.ray(p.x, p.y)); if (hit) return hit;
    const t = this.tile(p.x, p.y); return this.city.sites.find(s => { const r = tilesOf(s.rect); return (['yard', 'structure', 'depot'].includes(s.use) || this.up.going(s.id)) && t.x >= r.x && t.x < r.x + r.w && t.y >= r.y && t.y < r.y + r.h; })?.id;
  }
  pickAt(x: number, y: number): void {
    const p = { x, y }, agent = this.agentAt(p);
    if (agent) { this.follow(agent); this.onAgent?.(agent.look.key); return; }
    const lorry = this.lorryAt(p);
    if (lorry) { this.pick(undefined); this.follow(undefined); this.lorry = lorry; if (this.zoom < 1) this.glide = CLOSE; return; }
    this.pick(this.idAt(p));
  }
  pick(id: string | undefined): void {
    if (!this.ready) return;
    const view = this.city, site = view.sites.find(s => s.id === id), { stations } = this.world.scenery, now = view.airport?.now;
    this.picked = undefined; this.lorry = undefined; this.lorryCard = '';
    if (site) this.picked = { ids: [site.id], rect: tilesOf(site.rect), details: detailsOf(site, view.name, tradeOf(site.id, this.cars?.traffic.trucks.jobsOf(site.id) ?? this.cars?.traffic.freight.jobs ?? [])) };
    else if (view.airport?.level && (id === 'airport' || id?.startsWith('air:'))) this.picked = { ids: ['airport', ...[...now?.standing ?? [], ...now?.jobs.map(j => j.piece) ?? []].map(p => 'air:' + p.id)], rect: tilesOf(view.airport.rect), details: airportDetails(view.airport, cityName(view)) };
    else if (id?.startsWith('station-')) {
      const i = stations.findIndex(p => pieceKey(p) === id); if (i < 0) return this.pick(undefined);
      const n = this.stationOf(i), s = view.stations[n]!, ids = stations.map((_, i) => i).filter(i => this.stationOf(i) === n).sort((a, b) => Number(isHouse(stations[b]!.id)) - Number(isHouse(stations[a]!.id)));
      this.picked = { ids: ids.map(i => pieceKey(stations[i]!)), rect: tilesOf(s.rect), details: { title: s.name, kind: 'Railway station', lines: [], routes: (s.routes ?? []).filter(r => view.routes?.[r]?.stops) } };
    }
    this.told?.show(this.picked?.details);
    this.look();
  }
  get showsCard(): boolean { return !!this.told?.isOpen; }
  get seesStreets(): boolean { return this.streets; }
  seeStreets(on = !this.streets): void { this.streets = on; if (this.ready) this.look(); }

  // The outline of what's picked, on the ground, and what stands before it seen through.
  private readonly outline = new THREE.Group(); private marked = '';
  private look(): void {
    const { picked, outline: mark, stands } = this, was = this.marked; this.marked = picked ? JSON.stringify(picked.rect) : '';
    if (was !== this.marked) {
      for (const m of [...mark.children] as THREE.Mesh[]) { mark.remove(m); m.geometry.dispose(); }
      if (picked) {
        const { x, y, w, h } = picked.rect, x0 = x - RING, y0 = y - RING, x1 = x + w + RING, y1 = y + h + RING, l = LINE / 2, flats: [number, number[][]][] = [[0.28, [[x0, y0, x1, y1]]], [1, [[x0 - l, y0 - l, x1 + l, y0 + l], [x0 - l, y1 - l, x1 + l, y1 + l], [x0 - l, y0 + l, x0 + l, y1 - l], [x1 - l, y0 + l, x1 + l, y1 - l]]]];
        for (const [alpha, rects] of flats) {
          const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(rects.flatMap(([a, b, c, d]) => [[a, b], [a, d], [c, d], [a, b], [c, d], [c, b]].flatMap(([x, z]) => [x! / CELL, 0.03, z! / CELL])), 3));
          const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: PICKED, transparent: true, opacity: alpha, depthWrite: false })); m.frustumCulled = false; m.renderOrder = 2; mark.add(m);
        }
      }
      this.stale = true;
    }
    const r = picked?.rect, land = r && { x: r.x / CELL, y: r.y / CELL, w: r.w / CELL, h: r.h / CELL }, rays: Ray[] = [];
    if (picked && land) {
      // All over its place in the picture.
      const box = new THREE.Box3(new THREE.Vector3(land.x, 0, land.y), new THREE.Vector3(land.x + land.w, 0, land.y + land.h)); for (const id of picked.ids) { const b = stands.boxOf(id); if (b) box.union(b); }
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const x of [box.min.x, box.max.x]) for (const z of [box.min.z, box.max.z]) for (const y of [0, box.max.y]) { const s = this.spot({ x: x * CELL, y: z * CELL }, y * UP_PX); x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y); }
      const gap = Math.max(TILE_W / 4 * this.zoom, Math.sqrt((x1 - x0) * (y1 - y0) / 500));
      for (let y = y0 + gap / 2; y < y1; y += gap) for (let x = x0 + gap / 2; x < x1; x += gap) rays.push(this.ray(x, y));
    }
    stands.seeThrough(picked?.ids ?? [], land, rays, this.streets);
  }

  // ---------- names ----------

  private labels!: Labels; private tags!: Tags; private words!: Words;
  private stationOf(i: number): number {
    const p = this.world.scenery.stations[i]!, away = (r: Rect) => Math.hypot(Math.max(r.x * CELL - p.x, 0, p.x - (r.x + r.w) * CELL), Math.max(r.y * CELL - p.y, 0, p.y - (r.y + r.h) * CELL));
    return this.city.stations.reduce((best, s, n, all) => away(s.rect) < away(all[best]!.rect) ? n : best, 0);
  }
  private name(): void {
    const view = this.city, { scenery } = this.world, { by, facing, up } = this, list: Label[] = [];
    // Over the highest of it, as it is seen from here.
    const high = (x: number, y: number, z: number) => { const q = by.step({ x: x * CELL, y: z * CELL }); return y * UP_PX - iso(q.x, q.y).y; };
    const put = (id: string, text: string, rank: number, from: number, rect: Rect, look: Partial<Label>, thing = id) => {
      const r = tilesOf(rect), box = this.stands.boxOf(thing), mid = box ? { x: (box.min.x + box.max.x) / 2, y: (box.min.z + box.max.z) / 2 } : { x: (r.x + r.w / 2) / CELL, y: (r.y + r.h / 2) / CELL }, at = this.onMap({ x: mid.x * CELL, y: mid.y * CELL });
      list.push({ id, text, rank, from, ...look, x: at.x, y: at.y - (this.stands.crown(thing, mid, facing, high) ?? 20) - 4 });
    };
    for (const s of view.sites) {
      const [own, ...others] = s.folders ?? [], works = up.going(s.id);
      if (own) put(s.id, own.path.split('/').pop() || view.name, own.path ? own.level * 1e4 + Math.min(9999, own.edits) : 1e6, own.path ? own.level > 2 ? 0.2 : 0.35 : 0, s.rect, { ...(own.path ? {} : { look: 'hall' as const }), more: others.length, works });
      else if (s.use === 'yard' || s.use === 'depot') put(s.id, s.name, 5e4, 0.5, s.rect, { look: 'yard' });
    }
    if (view.airport?.level) {
      // It hangs over the building in its middle: the biggest that stands or goes up.
      const { now } = view.airport, main = [...now?.standing ?? [], ...now?.jobs.filter(j => j.kind === 'new').map(j => j.piece) ?? []].sort((a, b) => Number(isMain(b)) - Number(isMain(a)) || b.w * b.d - a.w * a.d)[0];
      put('airport', airportName(view.airport.level, cityName(view)), 6e5, 0, view.airport.rect, { look: 'yard', works: now?.stage !== REST }, main ? 'air:' + main.id : undefined);
    }
    view.stations.forEach((s, n) => {
      const main = scenery.stations.findIndex((p, i) => isHouse(p.id) && this.stationOf(i) === n);
      put(main < 0 ? 'station-none-' + n : pieceKey(scenery.stations[main]!), s.name, 5e5, s.name === 'Central' ? 0 : 0.12, s.rect, { station: (s.routes ?? []).flatMap(r => view.routes?.[r]?.stops ? [view.routes[r].colour] : []) });
    });
    this.labels.set(list);
  }

  // ---------- the agents ----------

  private readonly diffs = new Map<string, [number, number]>();
  // Something an agent did. `instant`: it was already so when the page opened.
  tell(event: WorldEvent, instant = false): void {
    const key = `${event.sessionId}:${event.agentId}`, { agents } = this.folk, had = agents.all.get(key);
    if (event.kind === 'done' && had && !instant && event.ok !== false) {
      const [added, removed] = this.diffs.get(key) ?? [0, 0], up = agents.over(had) + had.head + 44 / this.zoom;
      if (added) this.words.add(`+${added}`, had.pos, up, DIFF_COLORS.added, removed ? -12 : 0);
      if (removed) this.words.add(`-${removed}`, had.pos, up, DIFF_COLORS.removed, added ? 12 : 0);
    }
    if (event.kind === 'edit') this.diffs.set(key, [event.added ?? 0, event.removed ?? 0]); else this.diffs.delete(key);
    agents.tell(event, instant); this.results.tell(event); this.opening.onTell(event);
  }
  restore(events: WorldEvent[]): void { this.folk.agents.restore(events); for (const e of [...events].sort((a, b) => a.time - b.time)) this.results.tell(e); this.opening.onRestore(events); }
  people() { return this.everybody.filter(a => !a.isLeaving).map(a => ({ key: a.look.key, name: a.look.who as string, kind: kindOf(a), colour: colourOf(a), at: a.pos, tone: a.tone, text: a.bubble.replace(/^✋ /, '') + (a.note && `, ${a.note}`) })); }
  callOf(key: string, type: string): string { return this.folk?.agents.all.get(key)?.look.who ?? nameOf(type); }
  get busy(): boolean { return this.everybody.some(a => a.busy); }

  // ---------- the city grows ----------

  private readonly up: Works = new Works(this.stands, this.baseOf, (text, at, up) => this.words.add(text, at, up, '#ffd36a'));
  private growing3 = false; private next?: CityView | undefined;
  protected override works(): ReadonlyMap<string, Work> { return this.up.growth.works; }
  protected override more(world: World): Placed[] { return this.up.before(world); }
  protected override starting(view: CityView): void { this.up.growth.resume(view); } // large projects that were going up already

  // The city as the server has it now. New picture first, then crews build what's new in it.
  async setView(view: CityView): Promise<void> {
    this.next = airportStaged(view, Date.now());
    if (this.growing3 || !this.ready) return;
    this.growing3 = true;
    try {
      while (this.next) {
        const next = this.next; this.next = undefined;
        if (looksOf(this.city) === looksOf(next)) { this.world.view = next; this.name(); this.refresh(); } else await this.grow(next);
      }
    } finally { this.growing3 = false; }
  }
  protected override grew(was: World, now: World, lanes: Lanes): void {
    const { view, scenery } = now, before = was.view, old = was.scenery, { up } = this;
    if (before === view) return;
    // Some of the streets that change get road works; those under way go on, if their street is still the same.
    const look = (s: Scenery) => new Map(s.streets.map(q => [q.cy * view.cols + q.cx, q.piece.id + q.piece.turn + (q.upgrade?.kind ?? '')])), [had, has] = [look(old), look(scenery)];
    const kept = up.digs.filter(d => d.cells.every(i => had.get(i) === has.get(i))), fresh = this.opening.traffic && !before.unlaid ? pickWorks(view, old, scenery, lanes, kept.map(d => d.cells)) : [];
    up.digs = [...kept, ...fresh.map(cells => ({ cells, old }))]; this.fresh = fresh; this.kept3 = kept.map(d => d.cells[0]!);
    // The railway of a new city, and the streets that go round it: nobody built them just now, so they are simply there.
    if (before.unlaid) up.growth.resume(view); else up.growth.add(before, view, old, scenery, performance.now() + 500, up.digs.flatMap(d => d.cells));
    this.invite();
  }
  private fresh: number[][] = []; private kept3: number[] = [];
  protected override digsOn(cells: number[]): boolean { return this.kept3.includes(cells[0]!); }
  protected override begun(): void { this.up.stand(this.world, this.drawn, this.spans ?? []); }
  protected override grown(): void {
    this.up.dig(); // the traffic has new ones
    for (const cells of this.fresh.splice(0)) this.cars?.traffic.dig(cells);
    this.plumes.setCity(this.city); this.closed(); this.drawnAt = -Infinity; this.name(); this.refresh();
  }
  // Nobody goes in, and nobody parks, where the crews still work.
  private closed(): void {
    const { growth } = this.up; this.folk.strollers.closed = id => growth.works.has(id) || !!this.feast?.festive?.busy(id);
    if (this.cars) this.cars.traffic.parkers.closed = p => growth.works.has(p.id.replace(/^[^@]+@([\d.]+),([\d.]+)$/, 'station-$1-$2')) || (p.kerb && !!growth.works.get('streets')?.cells?.includes(Number(p.id.slice(4))));
  }
  // Road works that are finished: the new street lies there.
  private repair(): void {
    const { up } = this, on = this.cars?.traffic.works.all ?? [];
    for (const d of [...up.digs]) if (!on.some(s => s.cells[0] === d.cells[0]) && !this.fresh.length) { up.digs.splice(up.digs.indexOf(d), 1); up.finish(d.cells); }
  }
  // The card and the outline of what's picked, as it is now.
  private refresh(): void { if (this.picked) this.pick(this.picked.ids[0]); else this.look(); }

  // Teammates' work that was pulled (guests.ts): whose, by folder, and the sites that go up for it.
  private pulled: Crews = {};
  setPulled(crews: Crews): void { this.pulled = crews; this.invite(); }
  private invite(): void { guests.clear(); for (const s of this.city.sites) { const name = this.up.going(s.id) ? guestOf(s, this.pulled) : undefined; if (name) guests.set(s.id, name); } }
  // The buildings of these folders that it raised, those still going up first.
  raised(folders: string[]): { id: string; going: boolean }[] { return this.city.sites.filter(s => folders.includes(s.folders?.[0]?.path ?? '-') && guestOf(s, this.pulled)).map(s => ({ id: s.id, going: this.up.going(s.id) })).sort((a, b) => Number(b.going) - Number(a.going)); }

  // ---------- the clock and the sky ----------

  private readonly results = new Results();
  protected override skyNow(): Sky { return this.opening.sky ?? withResults(naturalSky(this.world.terrain.biome, this.city.world.seed, this.now()), this.results.weather(Date.now()), this.results.failed); }
  // The matches and concerts people go to now, looked up every second.
  private draws: Draw[] = []; private drawnAt = -Infinity;
  protected drawing(): Draw[] { const t = performance.now(); if (t - this.drawnAt > 900) { this.drawnAt = t; this.draws = drawsOf(this.city, this.world.terrain.biome, this.now()); } return this.draws; }
  // The hour the traffic goes by. It follows the clock, also while the light is kept at day or night.
  protected override looks(): void { this.sky = this.skyNow(); this.when = { ...whenOf(this.now(), !this.everybody.some(a => a.working)), air: airOf(this.sky), draws: this.drawing() }; }
  get night(): number { return this.light.glow; }
  get airNow() { const { sky, snow } = this; return sky && { sky, snow, hour: whenOf(this.now()).hour }; }
  get skyWords(): string { return this.sky ? sayingOfSky(this.sky) : ''; }
  get clock(): number { return this.now().getTime(); }
  protected override now(): Date { return this.opening.now(); } // also before the city is there
  get hour(): number { return (this.when ?? whenOf(this.now())).hour; }

  // ---------- for the interface ----------

  get isReady(): boolean { return this.ready; }
  // Today's events, what is on first; looked up once a minute (ui/today.ts).
  get today(): readonly Happening[] {
    if (!this.world) return [];
    const minute = Math.floor(this.now().getTime() / 6e4), view = this.city;
    if (this.happening?.view !== view || this.happening.minute !== minute) this.happening = { view, minute, list: todayIn(view, this.world.terrain, this.now(), this.world.scenery.bare) };
    return this.happening.list;
  }
  private happening?: { view: CityView; minute: number; list: Happening[] };
  // What's on screen and not under a panel, in the pixels of this side's map.
  window(): { left: number; right: number; top: number; bottom: number } {
    const m = this.onMap(this.centre), w = this.width / this.zoom / 2, h = this.height / this.zoom / 2;
    return { left: m.x - w + this.covered.left / this.zoom, right: m.x + w - this.covered.right / this.zoom, top: m.y - h, bottom: m.y + h };
  }
  // Where fireworks go up in the city, as this side has it, and what of it is on the screen.
  private launching?: { facing: number; view: CityView; pads: Point[]; plots: Point[] };
  pads(): Land {
    const { facing, zoom } = this, view = this.city, { left, top } = this.window();
    if (this.launching?.facing !== facing || this.launching.view !== view) {
      const at = (list: CityView['sites']) => list.map(({ rect: r }) => this.onMap({ x: (r.x + r.w / 2) * CELL, y: (r.y + r.h / 2) * CELL }));
      this.launching = { facing, view, pads: at(view.sites.filter(s => /^(Monument|Fountain|Garden|Botanic garden|Playground|Park|Festival ground|Stadium|Farm)/.test(s.kind))), plots: at(view.sites) };
    }
    return { x: left, y: top, zoom, pads: this.launching.pads, plots: this.launching.plots }; // the sky they are in has only the open part
  }
}
