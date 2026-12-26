// Everybody on foot in the 3D city: the agents (client/city/everybody.ts), the townspeople (shared/city/strollers.ts), who
// carries goods to and from the lorries, and those before the airport. They stay the pictures they are, standing in the city.
import * as THREE from 'three';
import type { AirportLevel } from '../../shared/city/airport.ts';
import { placedAt, type Placed } from '../../shared/city/airportSite.ts';
import type { When } from '../../shared/city/day.ts';
import { DropOff } from '../../shared/city/dropOff.ts';
import { CREW_SHOWS, folkFrame, FOLK_SHOWS, PORTER_IDS, PORTER_SHOWS, type FolkSheet } from '../../shared/city/folk.ts';
import { handOf, waiting } from '../../shared/city/freight.ts';
import type { Name, Sheet } from '../../shared/city/people.ts';
import { Riders } from '../../shared/city/riders.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import type { Sea } from '../../shared/city/shipping.ts';
import type { Figure } from '../../shared/city/emergencies.ts';
import { Strollers } from '../../shared/city/strollers.ts';
import type { CityView } from '../../shared/city/view.ts';
import type { Place } from '../../shared/city/walking.ts';
import type { Point } from '../../shared/town.ts';
import { facingOf } from '../../shared/walk.ts';
import { Agent, type Look } from '../city/agent.ts';
import { Everybody, UP } from '../city/everybody.ts';
import { ART, Moves, SIGNS, UNIT } from '../city/moves.ts';
import { CRATE, drawCrates } from '../city/porters.ts';
import { SIZE } from '../city/townspeople.ts';
import { colourOf, drawUmbrellas, rainOf, TALL, UMBRELLA, underOne } from '../city/umbrellas.ts';
import { Cards } from './cards.ts';
import type { Cars } from './cars.ts';
import type { Gang3 } from './crews.ts';
import type { Moving } from './moving.ts';

const HELP_SHOWS = { townspeople: FOLK_SHOWS, crew: CREW_SHOWS, porters: PORTER_SHOWS };
const CREW = 0.85; // the size of a crew
const FROM = 0.3, PLATFORM = 0.13 * UP; //  zoomed out further than this nobody is seen, but the agents are; as client/city/townspeople.ts
const LIT = 0.3; //                         agents are a little brighter than the city, to find them at night
const RING = 8, WORD = 24, SHARP = 4; //    half a ring, and a word's square, in the city's pixels; drawn so much sharper
type OfSheet<S> = { sheet: S; cards: Cards };

const onCanvas = (width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) => { const c = Object.assign(document.createElement('canvas'), { width, height }); draw(c.getContext('2d')!); return c; };

export class Agents3 extends Everybody<Agent> {
  private readonly moving: Moving;
  private readonly dress: (a: Agent) => void;
  constructor(view: CityView, scenery: Scenery, moving: Moving, dress: (a: Agent) => void) { super(); this.moving = moving; this.dress = dress; this.setCity(view, scenery); }
  get sea(): Sea { return this.moving.sea; }
  setCity(view: CityView, scenery: Scenery): void { this.settle(view, scenery, this.moving.walking); }
  protected make(look: Look, home: Place): Agent { const a = new Agent(this.walking, look, home, new Moves()); this.dress(a); return a; }
  // busy: where somebody works, for the smoke and the lights there.
  busy = new Map<string, { door: Point; luck: number }>();
  private looked = 0;
  live(dt: number, now: number, turn: (d: Point) => Point): void {
    for (const [k, a] of this.all) if (a.gone) { a.destroy(); this.all.delete(k); this.onGone(a); }
    for (const a of this.all.values()) a.live(dt, turn);
    if (this.traffic) this.traffic.people = [...this.all.values()].filter(a => a.moving && !a.driving && !a.ride).map(a => a.pos);
    if (now - this.looked > 90) { this.looked = now; this.busy = this.look(); }
  }
  onGone: (a: Agent) => void = () => {};
  // Pixels over the ground, or over the water on a ferry.
  over(a: Agent): number { return (a.onDeck ? this.moving.ferries.of(a)?.deck.up : undefined) ?? this.up(a.pos, a.heading); }
}

export class People {
  readonly group = new THREE.Group();
  readonly agents: Agents3;
  readonly strollers: Strollers;
  private readonly moving: Moving; private readonly cars: Cars | undefined;
  private readonly sheets = new Map<string, OfSheet<unknown> | null>(); // null: on its way
  private readonly umbrellas = new Cards(onCanvas(UMBRELLA.width, UMBRELLA.height, drawUmbrellas));
  private readonly crates = new Cards(onCanvas(CRATE.width, CRATE.height, drawCrates));
  private readonly marks = new Cards(onCanvas((Object.keys(SIGNS).length * WORD) * SHARP, (WORD + RING * 2) * SHARP, c => drawMarks(c))); // rings, and what floats up beside somebody
  private readonly rings = new Map<number, Cards>();
  private readonly dirs = new WeakMap<object, number>();
  private front?: { goes: DropOff; placed: Placed } | undefined; private frontOf = '';
  private readonly seed: number;
  private rain = 0; private cos = 1; private sin = 0;

  constructor(view: CityView, scenery: Scenery, moving: Moving, cars: Cars | undefined, when: When, share: number) {
    this.moving = moving; this.cars = cars; this.seed = view.world.seed;
    this.agents = new Agents3(view, scenery, moving, a => { void this.sheet<Sheet>(a.look.who).then(s => { if (s) a.person.sheet = s.sheet; }); });
    this.strollers = new Strollers(view, moving.walking, when, share, moving.bars);
    this.agents.bars = moving.bars; this.agents.lifts = this.strollers.lifts = moving.lifts;
    this.agents.flies = { call: (who, colour) => moving.flying.field.call(who, colour), answer: who => moving.flying.field.answer(who) };
    moving.bars.users.push(this.strollers, this.agents);
    moving.lifts.users.push(l => this.strollers.onLift(l), l => this.agents.onLift(l));
    if (cars) { const { traffic } = cars; this.agents.traffic = traffic; this.strollers.clear = (spots, seconds) => !traffic.over(spots, seconds); }
    this.group.add(this.umbrellas.mesh, this.crates.mesh, this.marks.mesh);
    this.carry(view, scenery);
    if (share) void this.sheet('townspeople');
  }
  setCity(view: CityView, scenery: Scenery): void { this.agents.setCity(view, scenery); this.strollers.setCity(view, this.moving.walking); this.carry(view, scenery); }
  private carry(view: CityView, scenery: Scenery): void {
    this.strollers.carry(new Riders(this.cars?.traffic, this.moving.trains), scenery);
    const at = view.airport, s = at?.now, face = at && s?.ground && s.open ? [at.kind, at.shape, s.ground].join() : '';
    if (face !== this.frontOf) { this.frontOf = face; const placed = face ? placedAt(at!) : undefined; this.front = placed && { placed, goes: new DropOff(placed.airport, s!.ground as AirportLevel, this.seed) }; }
  }

  // A sheet is fetched when somebody on it is first about.
  private async sheet<S>(name: Name | 'townspeople' | 'porters' | 'crew' | 'guests'): Promise<OfSheet<S> | undefined> {
    const picture = new Image(); this.sheets.set(name, this.sheets.get(name) ?? null);
    const had = this.sheets.get(name); if (had) return had as OfSheet<S>;
    try {
      picture.src = `${ART.from}cast/${name}.png`;
      const [sheet] = await Promise.all([fetch(`${ART.from}cast/${name}.json`).then(r => r.json() as Promise<S>), picture.decode()]), now = this.sheets.get(name);
      if (now) return now as OfSheet<S>; // asked for twice
      const of = { sheet, cards: new Cards(picture) }; this.sheets.set(name, of); this.group.add(of.cards.mesh);
      return of;
    } catch (e) { this.sheets.delete(name); console.warn(`${name} can't be shown:`, (e as Error).message); return undefined; }
  }
  private readonly turned = (d: Point): Point => ({ x: d.x * this.cos + d.y * this.sin, y: d.y * this.cos - d.x * this.sin });
  private facing(who: object, way: Point): number { const w = this.turned(way), dir = facingOf(w.x, w.y, this.dirs.get(who) ?? 3); this.dirs.set(who, dir); return dir; }

  // Before what they ride: where the agents are. Then draw().
  live(dt: number, when: When, angle: number): void {
    this.cos = Math.cos(angle); this.sin = Math.sin(angle);
    const { strollers, agents } = this;
    strollers.when = when; strollers.update(dt);
    agents.live(dt, performance.now(), this.turned);
    this.moving.riders = [...agents.all.values()];
    if (this.cars) this.cars.traffic.crossing = strollers.crossing();
    this.front?.goes.update(dt, when.hour);
    const most = dt / 12, rain = rainOf(when.air); this.rain += Math.max(-most, Math.min(most, rain - this.rain)); // within some seconds all umbrellas are up, or down
  }

  crews: () => Iterable<Gang3> = () => []; // at work on what goes up (works.ts)
  trouble: () => readonly Figure[] = () => []; // whom something happened to, and who helps (trouble.ts)
  draw(angle: number, x: number, y: number, reach: number, zoom: number): void {
    const { agents, strollers, umbrellas, crates, marks } = this, near = (p: Point) => Math.hypot(p.x - x, p.y - y) < reach;
    for (const c of [umbrellas, crates, marks, ...this.rings.values()]) c.begin(angle);
    for (const s of this.sheets.values()) s?.cards.begin(angle);
    for (const a of agents.all.values()) {
      if (!a.drawn || !near(a.pos)) continue;
      const { cards, sheet } = this.sheets.get(a.look.who) as OfSheet<Sheet>, up = agents.over(a), { person, scale } = a;
      this.ring(a.look.colour, angle).put(a.pos, up, [0, 0, RING * 2 * SHARP, RING * SHARP, -RING * SHARP, -RING / 2 * SHARP], scale / SHARP, { lit: 1, flat: true });
      cards.put(a.pos, up, sheet.frames[person.frame]!, UNIT / sheet.tall * scale, { lit: LIT });
      const { sign } = person; if (sign) marks.put(a.pos, up, [Object.keys(SIGNS).indexOf(sign.name) * WORD * SHARP, 0, WORD * SHARP, WORD * SHARP, (sign.x - WORD / 2) * SHARP, (sign.y - WORD / 2) * SHARP], scale / SHARP, { alpha: sign.alpha, lit: 1 });
    }
    const folk = zoom > FROM ? this.sheets.get('townspeople') as OfSheet<FolkSheet> | null | undefined : undefined;
    if (folk) {
      const { sheet, cards } = folk, size = UNIT * SIZE / sheet.tall;
      for (const party of strollers.parties) {
        if (party.away || !near(strollers.stand(party, party.members[0]!).at)) continue;
        for (const m of party.members) {
          const s = strollers.stand(party, m), up = s.floor ? s.floor.up * PLATFORM : agents.up(s.at, s.way), alpha = s.seen;
          cards.put(s.at, up, sheet.frames[folkFrame(sheet, FOLK_SHOWS, m.who, s.walking ? 'walk' : 'stand', this.facing(m, s.way), s.step)]!, size, { alpha });
          if (!s.roof && !s.floor && underOne(m, this.rain)) umbrellas.put(s.at, up, [colourOf(m) * UMBRELLA.w, 0, UMBRELLA.w, UMBRELLA.h, -UMBRELLA.w / 2, -UMBRELLA.h - (TALL - UNIT * SIZE) / UMBRELLA.scale], UMBRELLA.scale, { alpha });
        }
      }
      if (this.front) {
        const { goes, placed } = this.front;
        for (const w of goes.walkers) {
          const at = placed.tile(goes.on(w)); if (!near(at)) continue;
          cards.put(at, 0, sheet.frames[folkFrame(sheet, FOLK_SHOWS, w.who, 'walk', this.facing(w, placed.step({ x: w.to.x - w.from.x, y: w.to.y - w.from.y })), w.walked * 2.6)]!, size, { alpha: Math.max(0, Math.min(1, w.walked / 0.1, (w.long - w.walked) / 0.1)) });
        }
      }
      this.porters(near);
    }
    if (zoom > FROM) for (const crew of this.crews()) for (const { at, up = 0, who, show, dir, step } of crew.seen(performance.now())) {
      const of = this.sheets.get(crew.wears) as OfSheet<FolkSheet> | null | undefined; if (!of) { if (of === undefined) void this.sheet(crew.wears); break; }
      of.cards.put(at, up, of.sheet.frames[folkFrame(of.sheet, CREW_SHOWS, who, show, dir, step)]!, UNIT / of.sheet.tall * CREW, { alpha: crew.alpha });
    }
    if (zoom > FROM) for (const f of this.trouble()) {
      const of = this.sheets.get(f.sheet) as OfSheet<FolkSheet> | null | undefined; if (!of) { if (of === undefined) void this.sheet(f.sheet); continue; }
      const w = this.turned(f.way), lean = f.lies ? Math.atan2((w.x + w.y) / 2, w.x - w.y) + Math.PI / 2 : 0; // as it is on the screen
      of.cards.put(f.at, 0, of.sheet.frames[folkFrame(of.sheet, HELP_SHOWS[f.sheet], f.who, f.walks ? 'walk' : 'stand', f.lies ? 3 : facingOf(w.x, w.y, 3), f.step)]!, UNIT * SIZE / of.sheet.tall, { alpha: f.seen, lean, flat: f.lies });
    }
    for (const c of [umbrellas, crates, marks, ...this.rings.values()]) c.done();
    for (const s of this.sheets.values()) s?.cards.done();
  }

  // Who carries the goods between a lorry and a building, with what waits beside the way.
  private porters(near: (p: Point) => boolean): void {
    for (const car of this.cars?.traffic.cars ?? []) {
      const h = car.haul, hand = h && handOf(h); if (!h || !hand || !near(hand.at)) continue;
      const of = this.sheets.get('porters') as OfSheet<FolkSheet> | null | undefined; if (!of) { if (of === undefined) void this.sheet('porters'); return; }
      const { sheet, cards } = of, heap = waiting(h);
      cards.put(hand.at, 0, sheet.frames[folkFrame(sheet, PORTER_SHOWS, PORTER_IDS[car.id % PORTER_IDS.length]!, hand.show, this.facing(car, hand.way), hand.step)]!, UNIT * SIZE / sheet.tall, { alpha: hand.seen });
      if (heap) this.crates.put(heap.at, 0, [(heap.n - 1) * CRATE.w, 0, CRATE.w, CRATE.h, -CRATE.w / 2, -CRATE.h * 0.84], CRATE.scale, { alpha: heap.seen });
    }
  }
  // The airport's street has cars of its own.
  drive(cars: Cars, x: number, y: number, reach: number): void {
    if (!this.front) return; const { goes, placed } = this.front;
    for (const c of goes.cars) { const p = goes.pose(c), at = placed.tile(p); if (Math.hypot(at.x - x, at.y - y) < reach) cars.put({ at, way: placed.step({ x: Math.sin(p.head), y: Math.cos(p.head) }), z: 0, climb: 0 }, c.kind, c.paint, goes.seen(c), { brake: c.brake, turn: c.turn }); }
  }

  // The ring an agent stands on, one sheet for each colour.
  private ring(colour: number, angle: number): Cards {
    let r = this.rings.get(colour);
    if (!r) {
      const css = '#' + colour.toString(16).padStart(6, '0');
      r = new Cards(onCanvas(RING * 2 * SHARP, RING * SHARP, c => { c.scale(SHARP, SHARP); c.beginPath(); c.ellipse(RING, RING / 2, 7, 3.5, 0, 0, Math.PI * 2); c.globalAlpha = 0.55; c.fillStyle = css; c.fill(); c.globalAlpha = 1; c.strokeStyle = css; c.lineWidth = 0.9; c.stroke(); }));
      this.rings.set(colour, r); r.mesh.renderOrder = 4; this.group.add(r.mesh); r.begin(angle);
    }
    return r;
  }
}

function drawMarks(c: CanvasRenderingContext2D): void {
  c.scale(SHARP, SHARP); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  Object.values(SIGNS).forEach(([text, colour], i) => { const small = text.length > 3; c.font = `bold ${small ? 7 : 11}px system-ui, sans-serif`; c.lineWidth = small ? 2 : 3; c.strokeStyle = '#fff'; c.fillStyle = colour; const x = (i + 0.5) * WORD; c.strokeText(text, x, WORD / 2); c.fillText(text, x, WORD / 2); });
}
