// Everybody at work in a new city: each event (shared/events.ts) sends its agent to the right
// place, the same as in today's town.
//
//   enter, leave            Central station
//   read, edit              the door of the file's folder, or of the nearest folder above it
//   test, build, plan       the testing ground, the pasture, the farmland
//   install, research       the harbour's quay, or the depot while there is no harbour
//   run, ask, done, idle    where it stands
import { heightOn, HIGH } from '../../shared/city/flyover.ts';
import type { Barriers, Live } from '../../shared/city/barriers.ts';
import type * as Phaser from 'phaser';
import { DENSE } from '../device.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { whoPlays, type Name } from '../../shared/city/people.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import type { CityView, ViewSite } from '../../shared/city/view.ts';
import type { Traffic } from '../../shared/city/traffic.ts';
import { Walking, type Place } from '../../shared/city/walking.ts';
import type { WorldEvent } from '../../shared/events.ts';
import { StuckWatch } from '../../shared/stuck.ts';
import { waitingSpots } from '../../shared/harbour.ts';
import { folderOf } from '../../shared/work.ts';
import type { Point } from '../../shared/town.ts';
import { ACTIVITY, askLabel, HELPER_COLORS, HELPER_TYPE_COLORS, labelFor, LEAD_COLORS, type Goal } from '../agentLooks.ts';
import { Agent } from './agent.ts';
import { nameOf } from './ui/alertBook.ts';
import { el, inkOn } from './ui/parts.ts';
import { Boats } from './boats.ts';
import type { Lift, Lifts } from '../../shared/city/lifts.ts';
import type { Fleet, Sea, SeaDay } from '../../shared/city/shipping.ts';
import { UP, type Side } from './side.ts';

export const DECK = 29;
const SPAN = 2, PIER = 5; // pixels up: a road over the railway, a bridge over water, a ferry's pier
const YARDS: Partial<Record<Goal, string>> = { testing: 'yard-testing', tending: 'yard-pasture', planting: 'yard-farmland' };

export class Agents {
  readonly all = new Map<string, Agent>();
  private readonly scene: Phaser.Scene;
  private readonly tags = document.createElement('div');
  private readonly made = new Map<Agent, { root: HTMLElement; bubble: HTMLElement; note: HTMLElement; was: string }>();
  private view!: CityView;
  private scenery!: Scenery;
  walking!: Walking;
  private boats!: Boats;
  day: () => SeaDay = () => ({ hour: new Date().getHours(), storm: false }); // for what sails
  still = false; //      the picture stands while you turn it: ships wait
  private fleet?: Fleet | undefined;
  lifts?: Lifts; //      the bridges that open for ships
  // The city's ships and their ways, from the painter. The sea's own clock goes on.
  sail(fleet: Fleet): void { this.fleet = fleet; this.boats.moor(this.scenery.moored, fleet, this.day()); }
  get sea(): Sea { return this.boats.sea; }
  private home!: Place;
  private readonly byFolder = new Map<string, ViewSite>();
  private readonly raised = new Map<number, { ramp: boolean; turn: number }>();
  private readonly wet = new Set<number>();
  private readonly sessions: string[] = [];
  flies?: { call: (who: string, colour: number) => void; answer: (who: string) => void }; // the airport's tower
  bars?: Barriers; //    the level crossings: whoever is on foot waits there
  traffic?: Traffic; // the streets, with the cars the agents call (shared/city/drivers.ts)
  private readonly played = new Map<string, string>(playedBefore()); // who played which agent
  private stuck = new StuckWatch();
  private readonly listed = new Set<string>(); // agents whose to-do list is all done
  private helpers = 0;
  private looked = 0;
  private tint = 0xffffff;
  private glow = 0;
  private sailings = '';

  constructor(scene: Phaser.Scene, page: HTMLElement, view: CityView, scenery: Scenery) {
    this.scene = scene;
    this.tags.className = 'city-agents';
    page.appendChild(this.tags);
    this.setCity(view, scenery);
  }

  // The city grew: everybody carries on, on the streets there are now.
  setCity(view: CityView, scenery: Scenery): void {
    const sailings = JSON.stringify(scenery.sailings);
    this.view = view; this.scenery = scenery;
    this.walking = new Walking(view, scenery);
    for (const a of this.all.values()) a.walking = this.walking;
    if (sailings !== this.sailings) { // boats keep sailing unless there's another ferry or another way
      this.sailings = sailings;
      for (const a of this.all.values()) if (a.aboard) a.land();
      this.boats?.destroy();
      this.boats = new Boats(this.scene, view, scenery, this.walking, this.boats?.sea, this.day());
      this.boats.moor(scenery.moored, this.fleet, this.day());
      this.boats.light(this.tint, this.glow);
    } else if (!this.fleet) this.boats.moor(scenery.moored);
    this.byFolder.clear();
    for (const s of view.sites) for (const f of s.folders ?? []) if (!this.byFolder.has(f.path)) this.byFolder.set(f.path, s);
    this.raised.clear();
    this.wet.clear();
    for (const s of scenery.streets) {
      const i = s.cy * view.cols + s.cx, kind = s.upgrade?.kind;
      if (s.wet) this.wet.add(i);
      if (kind === 'ramp') this.raised.set(i, { ramp: true, turn: s.piece.turn });
      if (kind === 'flyover') this.raised.set(i, { ramp: false, turn: 1 - s.piece.turn % 2 });
    }
    this.home = this.station();
  }

  // Central's doors, on the side its street is.
  private station(): Place {
    const { stations } = this.scenery, main = stations.find(s => s.id.endsWith('-central')) ?? stations.find(s => s.id.endsWith('-hall'));
    if (!main) return this.walking.door(this.byFolder.get('') ?? this.view.sites[0]!);
    const { rect: r, turn } = main, step = [{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: 0, y: -1 }, { x: -1, y: 0 }][turn]!, middle = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    const at = { x: middle.x + step.x * (r.w / 2 + 0.4), y: middle.y + step.y * (r.h / 2 + 0.4) };
    return { cell: this.walking.nearest({ x: at.x + step.x * CELL, y: at.y + step.y * CELL }), at, face: { x: at.x + step.x, y: at.y + step.y } };
  }

  // ---------- events ----------

  // `instant`: it was already there when the page opened.
  tell(event: WorldEvent, instant = false): void {
    const key = `${event.sessionId}:${event.agentId}`, lead = event.agentId === 'main', known = this.all.get(key), failing = this.stuck.reason(key, 0) === 'failing';
    this.stuck.record(key, event);
    if (event.kind === 'plan' && event.todos?.length && event.todos.every(t => t.status === 'completed')) this.listed.add(key); else if (event.kind !== 'done') this.listed.delete(key);
    // Its plane: out with the question, back as soon as it is at something else.
    if (event.kind === 'flight') { if (!instant) this.flies?.call(key, this.agentFor(event).look.colour); } else this.flies?.answer(key);
    switch (event.kind) {
      case 'enter': {
        const a = this.agentFor(event), boss = this.all.get(`${event.sessionId}:main`);
        const root = this.byFolder.get(''), to = !lead && boss && boss !== a ? this.beside(boss) : root ? this.walking.door(root, this.at(root, a)) : this.home;
        a.goTo(to, 'resting', lead ? 'arrived' : 'joining to help', undefined, instant);
        if (!instant) a.greet();
        return;
      }
      case 'leave':
        for (const [k, a] of this.all) if (k === key || (lead && k.startsWith(`${event.sessionId}:`))) a.leave(this.home);
        return;
      case 'done': known?.finish(event.ok !== false, failing, this.listed.delete(key)); return;
      case 'ask': this.agentFor(event).ask(`needs your OK: ${askLabel(event)}`); return;
      case 'idle': known?.sleep('💤 your turn', instant); return;
    }
    const goal = ACTIVITY[event.kind];
    if (!goal) return;
    const a = this.agentFor(event), { to, site, icon } = this.placeFor(event, goal, a);
    a.goTo(to, goal, labelFor(event), icon, instant);
    if (site) a.site = site; else delete a.site;
  }

  private placeFor(event: WorldEvent, goal: Goal, a: Agent): { to: Place; site?: string; icon?: string } {
    if ((goal === 'reading' || goal === 'editing') && event.file) {
      const site = this.siteOf(folderOf(event.file));
      if (site) return { to: this.walking.door(site, this.at(site, a)), site: site.id };
    }
    const yard = this.view.sites.find(s => s.id === YARDS[goal]);
    if (yard) return { to: this.walking.inside(yard, this.at(yard, a)) };
    if (goal === 'docking') {
      const { harbour } = this.scenery, depot = this.view.sites.find(s => s.use === 'depot');
      if (harbour) {
        this.boats.sea.fetch(); // a boat goes for it
        const spots = waitingSpots(harbour), n = [...this.all.values()].filter(b => b !== a && b.goal === 'docking').length, t = spots[Math.min(spots.length - 1, 1 + n)]!;
        const at = { x: t.x + 0.5, y: t.y + 0.5 };
        return { to: { cell: this.walking.nearest({ x: harbour.landing.x + 0.5, y: harbour.landing.y + 0.5 }), at, face: { x: at.x + harbour.out.x, y: at.y + harbour.out.y } } };
      }
      if (depot) return { to: this.walking.door(depot, this.at(depot, a)), icon: '🚚' };
    }
    return { to: a.place }; // a command, or a file outside the project: wherever it is or was going
  }

  private siteOf(folder: string): ViewSite | undefined {
    for (let f = folder; ; f = folderOf(f)) { const s = this.byFolder.get(f); if (s || !f) return s; }
  }
  // How many others are there already: it stands beside them.
  private at(site: ViewSite, a: Agent): number {
    const taken = [...this.all.values()].filter(b => b !== a && !b.isLeaving).map(b => b.place.at);
    for (let n = 0; ; n++) { const { at } = this.walking.door(site, n), { at: inside } = this.walking.inside(site, n); if (n > 8 || !taken.some(t => near(t, at) || near(t, inside))) return n; }
  }
  private beside(boss: Agent): Place { const { cell, at } = boss.place; return { cell, at: { x: at.x + 0.8, y: at.y + 0.3 }, ...(boss.place.face ? { face: boss.place.face } : {}) }; }

  private agentFor(event: WorldEvent): Agent {
    const key = `${event.sessionId}:${event.agentId}`, have = this.all.get(key), lead = event.agentId === 'main';
    if (have && !have.isLeaving) return have;
    have?.destroy();
    if (!this.sessions.includes(event.sessionId)) this.sessions.push(event.sessionId);
    const colour = lead ? LEAD_COLORS[this.sessions.indexOf(event.sessionId) % LEAD_COLORS.length]! : HELPER_TYPE_COLORS[event.agentType] ?? HELPER_COLORS[this.helpers++ % HELPER_COLORS.length]!;
    const a = new Agent(this.scene, this.walking, { key, name: lead ? 'lead' : event.agentType, colour, who: this.cast(key), small: !lead }, this.home);
    a.bars = this.bars; a.lifts = this.lifts;
    a.light(this.tint);
    a.call = (from, to) => this.traffic?.drivers.call(key, colour, from, to);
    this.all.set(key, a);
    return a;
  }

  // Whoever it was the last time this agent was here, also after the page is opened again.
  private cast(key: string): Name {
    const who = whoPlays(key, [...this.all.values()].filter(a => a.look.key !== key).map(a => a.look.who), this.played.get(key));
    this.played.delete(key);
    this.played.set(key, who);
    try { localStorage.setItem(PLAYED, JSON.stringify([...this.played].slice(-200))); } catch { /* then only while the page is open */ }
    return who;
  }

  // The page connected: exactly these are here, where they are.
  restore(events: WorldEvent[]): void {
    const here = new Set(events.map(e => `${e.sessionId}:${e.agentId}`));
    for (const [k, a] of this.all) if (!here.has(k)) a.destroy();
    this.stuck = new StuckWatch(); // some of it may have been missed
    for (const e of events) this.tell(e, true);
  }

  // ---------- every frame ----------

  // Pixels above the ground at a place, for somebody heading this way.
  readonly up = (p: Point, h: Point): number => {
    const x = Math.floor(p.x / CELL), y = Math.floor(p.y / CELL), cell = y * this.view.cols + x, r = this.raised.get(cell);
    if (r) {
      if (!r.ramp) return Math.abs(r.turn % 2 ? h.y : h.x) > 0.5 ? DECK : 0;
      const u = p.x / CELL - x, v = p.y / CELL - y; // turn 0 climbs to +x, 1 to -y, 2 to -x, 3 to +y
      return DECK * [u, 1 - v, 1 - u, v][r.turn]!;
    }
    for (const f of this.scenery.flyovers) if (f.cells.includes(cell)) return DECK * HIGH * (heightOn(f, p) ?? 0);
    const high = this.walking.heightAt(p); // on a bridge over the sea
    if (high !== undefined) return high * UP / CELL;
    if (this.wet.has(cell)) return SPAN;
    return this.scenery.landings.some(l => Math.hypot(p.x - l.x, p.y - l.y) < 2.7) ? PIER : 0;
  };

  update(dt: number, now: number, side: Side, cam: Phaser.Cameras.Scene2D.Camera): void {
    for (const [k, a] of this.all) if (a.gone) { a.destroy(); this.all.delete(k); this.made.get(a)?.root.remove(); this.made.delete(a); }
    const list = [...this.all.values()], ground = side.eyes(this.up), water = side.eyes(() => 0);
    { const v = cam.worldView; this.boats.update(dt, list, water, this.day(), side, { x: v.x, y: v.y, right: v.right, bottom: v.bottom }, this.still); }
    side.take([...this.boats.images, ...list.map(a => a.root)].filter(o => o.displayList !== side.list));
    for (const a of list) {
      const deck = this.boats.deckOf(a);
      a.update(dt, deck ? { turn: ground.turn, at: (p, h) => { const q = water.at(p, h); return { x: q.x, y: q.y - deck.up, depth: Math.max(q.depth, deck.depth) }; } }
        : { turn: ground.turn, at: (p, h) => { const q = ground.at(p, h), on = this.walking.bridgeAt(p); return on ? { ...q, depth: side.onSpan(on.bridge, on.s, 0.5, q.depth) } : this.pierAt(p) ? { ...q, depth: q.depth + 3 } : q; } });
    }
    if (this.traffic) this.traffic.people = list.filter(a => a.moving && !a.driving && !a.ride).map(a => a.pos);
    this.name(list, cam);
    if (now - this.looked < 90) return;
    this.looked = now;
    for (const [k, a] of this.all) a.trouble = this.stuck.reason(k, Date.now());
    if (cam.zoom > 0.3) side.structures.reveal(list.map(a => ({ ...side.by.point(a.pos), high: a.head })), now);
    const busy = new Map<string, { door: Point; luck: number }>();
    for (const a of list) if (a.working && a.site && this.view.sites.some(s => s.id === a.site)) busy.set(a.site, { door: this.step(a), luck: luckOf(a.look.key + a.site) });
    side.busy = busy;
  }
  // For the level crossings (shared/city/barriers.ts).
  holds(c: Live): boolean { return [...this.all.values()].some(a => a.isOver(c)); }
  comes(c: Live, _: Barriers, seconds: number): boolean { return [...this.all.values()].some(a => a.comesOver(c, seconds)); }
  // Somebody on foot between the barriers of a bridge that opens?
  onLift(l: Lift): boolean { return [...this.all.values()].some(a => { if (!a.drawn || a.driving) return false; const on = this.walking.bridgeAt(a.pos); return on?.bridge.key === l.bridge.key && on.s > l.from && on.s < l.to; }); }
  private pierAt(p: Point): boolean { return this.scenery.landings.some(l => Math.hypot(p.x - l.x, p.y - l.y) < 2.7); }
  // Half way from where it stands to the building: its doorstep.
  private step(a: Agent): Point { const { at, face } = a.place, d = face ? Math.hypot(face.x - at.x, face.y - at.y) || 1 : 1; return face ? { x: at.x + (face.x - at.x) / d * 0.5, y: at.y + (face.y - at.y) / d * 0.5 } : at; }

  // Bubbles and names, in HTML like the city's own names: sharp, and one size at any zoom.
  private name(list: Agent[], cam: Phaser.Cameras.Scene2D.Camera): void {
    const { midPoint: m } = cam, [zoom, width, height] = [cam.zoom / DENSE, cam.width / DENSE, cam.height / DENSE];
    for (const a of list) {
      let t = this.made.get(a);
      if (!t) {
        const name = a.look.who, colour = colourOf(a), dot = el('i', '', name[0]!), bubble = el('p'), note = el('strong'), root = el('div', '', dot, el('b', '', name), el('em', '', kindOf(a)), bubble, note);
        dot.style.background = colour; dot.style.color = inkOn(colour);
        this.tags.appendChild(root);
        this.made.set(a, t = { root, bubble, note, was: '' });
      }
      const say = a.tone + a.note + a.bubble;
      if (say !== t.was) { t.was = say; t.bubble.textContent = a.bubble.replace(/^✋ /, ''); t.root.className = a.note ? a.tone + ' stuck' : a.tone; t.bubble.hidden = !a.bubble; t.note.textContent = a.note; t.note.hidden = !a.note; }
      const x = (a.root.x - m.x) * zoom + width / 2, y = (a.root.y - a.head - m.y) * zoom + height / 2 - 6;
      t.root.style.visibility = x < -100 || x > width + 100 || y < -20 || y > height + 60 ? 'hidden' : 'visible';
      t.root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }
  show(on: boolean): void { this.tags.style.display = on ? '' : 'none'; }

  // Who is at this place on the map?
  hit(x: number, y: number): Agent | undefined {
    return [...this.all.values()].filter(a => Math.abs(x - a.root.x) < 11 && y < a.root.y + 5 && y > a.root.y - a.head - 4).sort((a, b) => b.root.depth - a.root.depth)[0];
  }

  light(tint: number, glow: number): void { this.tint = tint; this.glow = glow; for (const a of this.all.values()) a.light(tint); this.boats.light(tint, glow); }

  // Flat pictures of them all, for the live turn: feet in tiles, pixels up.
  ships() { return this.boats.models(); }
  hulls() { return [...this.boats.models(), ...this.fleet ?? []]; }
  cards(): { at: Point; up: number; frame: Phaser.Textures.Frame; scale: number; originX: number; originY: number }[] {
    return [...this.all.values()].filter(a => a.drawn).map(a => ({ at: a.pos, up: this.boats.deckOf(a)?.up ?? this.up(a.pos, { x: 0, y: 0 }), ...a.card() }));
  }
}

export const kindOf = (a: Agent) => nameOf(a.look.name === 'lead' ? 'main' : a.look.name);
export const colourOf = (a: Agent) => '#' + a.look.colour.toString(16).padStart(6, '0');
const PLAYED = 'tiny-foremen-played';
function playedBefore(): [string, string][] { try { const all: unknown = JSON.parse(localStorage.getItem(PLAYED) ?? '[]'); return Array.isArray(all) ? all as [string, string][] : []; } catch { return []; } }
const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 0.6;
// The same number, 0 to 1, for the same words.
function luckOf(text: string): number { let n = 7; for (const c of text) n = (n * 31 + c.charCodeAt(0)) % 9973; return n / 9973; }
