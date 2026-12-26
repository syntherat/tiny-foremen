// A new city on screen (docs/city-view.md). Drag to move, wheel to zoom, Q and E to turn, F to
// see it all, click a building for what it is, V to see the streets behind tall ones, W (or a click)
// to follow an agent. tell() is an event of the agents'; setView() is the city after it grew. Each side is drawn from its own pictures (side.ts); while the view turns, the same
// city is drawn live from its 3D models (turn.ts), then the next side's pictures take over.
import * as Phaser from 'phaser';
import { PLAIN } from './sheets.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { cuttings } from '../../shared/city/cuttings.ts';
import { Lanes } from '../../shared/city/lanes.ts';
import { Lifts } from '../../shared/city/lifts.ts';
import { standing } from '../../shared/city/roadBridges.ts';
import { LiftArt, stateOf } from './liftArt.ts';
import { workAt } from '../../shared/city/bigWorks.ts';
import { pickWorks } from '../../shared/city/roadWorks.ts';
import { pieceIds, sceneryOf, type Scenery } from '../../shared/city/scenery.ts';
import { Riders } from '../../shared/city/riders.ts';
import { isHouse, pieceKey } from '../../shared/city/stations.ts';
import { Barriers } from '../../shared/city/barriers.ts';
import { CrossingArt } from './barriers.ts';
import type { Trouble } from '../../shared/city/emergencies.ts';
import { cityName, type CityView } from '../../shared/city/view.ts';
import type { Rect } from '../../shared/town.ts';
import { Terrain } from '../../shared/terrain.ts';
import { iso, tileAt } from '../iso.ts';
import { lightAt, mixColor, type Light, type LightMode } from '../../shared/daylight.ts';
import { airportDetails, airportName, Card, detailsOf, type Details } from './card.ts';
import { airportNext, airportStaged, isMain, REST } from '../../shared/city/airportWorks.ts';
import { Labels, type Label } from './labels.ts';
import { through, Windows } from './night.ts';
import { SkyView } from './sky.ts';
import { Planes } from './planes.ts';
import { Smoke } from './smoke.ts';
import { Stadiums } from './stadium.ts';
import { Snow } from './snow.ts';
import { Christmas } from './christmas.ts';
import type { Land } from './fireworks.ts';
import { FairyLights } from './fairyLights.ts';
import { Santa } from './santa.ts';
import { christmas, decorOf } from '../../shared/city/season.ts';
import { lying, lyingNow, naturalSky, Results, sayingOfSky, withResults, type Sky } from '../../shared/city/sky.ts';
import { NATURE_ATLAS, prepareNature, wildLook } from '../nature.ts';
import { PALETTES } from '../palette.ts';
import { bundle } from '../artBundles.ts';
import { loadPieces } from './art.ts';
import { Flats } from './flats.ts';
import { Pictures, type Art } from './pictures.ts';
import { RoadSite } from './roadSite.ts';
import { COARSEST, inSquare, placesOn, Side, standingOf, stood, tilesOf, UP, type Dig, type World } from './side.ts';
import { Structures } from './structures.ts';
import { Agents } from './agents.ts';
import { colourOf, kindOf } from './everybody.ts';
import { drawsOf, type Draw } from '../../shared/city/crowds.ts';
import { todayIn, type Happening } from '../../shared/city/today.ts';
import { airOf, whenOf, type When } from '../../shared/city/day.ts';
import { Cars } from './traffic.ts';
import { tradeOf } from '../../shared/city/freight.ts';
import type { Car } from '../../shared/city/traffic.ts';
import { TrafficLights } from './trafficLights.ts';
import { loadTrains, Rails } from './trains.ts';
import { loadVehicles } from './vehicle.ts';
import { nameOf } from './ui/alertBook.ts';
import type { Agent } from './agent.ts';
import type { DrawnAgent } from './agentDrawn.ts';
import { Growth, looksOf, type Work } from './growth.ts';
import { Crew } from '../crew.ts';
import { free } from '../hills.ts';
import { puff } from '../construction.ts';
import { CrewMember, Townspeople } from './townspeople.ts';
import { Boards, guestOf, guests } from './guests.ts';
import type { Crews } from '../../shared/pulled.ts';
import type { WorldEvent } from '../../shared/events.ts';
import { DIFF_COLORS } from '../agentLooks.ts';
import { DENSE, PHONE, TOUCH } from '../device.ts';
import type { Card as Seen, Floor, LiveTurn } from './turn.ts';
import { whiteTrees } from './treeSnow.ts';
import { Turn, TURN_OF } from '../../shared/city/turned.ts';
import { placesOf } from '../../shared/city/parking.ts';
import { SQUARE, STEP, type Answer, type Ask, type Changed, type Plants, type Wild } from './worker.ts';

const RESTS = 250; // ms the view stands still before the sides next to it get ready
const MAX_ZOOM = 2.5 * DENSE;
const CLOSE = 1.3 * DENSE; // as near as it goes to follow somebody
const SLIP = (TOUCH ? 10 : 6) * DENSE; // pixels a click may slip before it's a drag; a finger is less steady
const SMALL = new Set(['bush', 'flower', 'grass', 'mushroom', 'reeds', 'lily']); // not worth drawing from afar

type SquareAsk = Extract<Ask, { kind: 'square' }>;
// santa: ms that his flights are ahead of the clock, to try one (app.ts)
export type Options = { view: CityView; art: Art; painters: Worker[]; page: HTMLElement; live?: () => Promise<LiveTurn>; pieces?: string; traffic?: number; people?: number; trains?: boolean; emergency?: Trouble; sky?: Sky; santa?: number; now?: () => Date; onPlanned?: () => void; onReady?: () => void; onTell?: (event: WorldEvent) => void; onRestore?: (events: WorldEvent[]) => void };

export class CityScene extends Phaser.Scene {
  readonly times: Record<string, number> = {}; // for the checks: when each part was done, and how long squares took
  readonly painted: [string, number][] = [];
  private readonly options: Options;
  private readonly raw: Terrain; //     as the city was planned on
  private readonly terrain: Terrain; // as it's drawn: cut back along the railway
  private scenery;
  private view: CityView; // as it is now
  private readonly wilds: Promise<Wild[]>;
  private tellWilds!: (wilds: Wild[]) => void;
  private pictures!: Pictures;
  private world!: World;
  private readonly sides: (Side | undefined)[] = [];
  private readonly making = new Map<number, Promise<Side>>();
  private turn = 0;
  private turning = false;
  private live?: LiveTurn;
  private minZoom = 0.05;
  private ready = false;

  constructor(options: Options) {
    super('city');
    this.options = options;
    const { painters } = options, view = airportStaged(options.view, Date.now());
    this.raw = new Terrain(view.world, view.width, view.height);
    this.terrain = cuttings(this.raw, view);
    this.view = view;
    this.scenery = sceneryOf(view, this.raw);
    this.wilds = new Promise(done => { this.tellWilds = done; });
    painters.forEach((painter, i) => {
      painter.onmessage = ({ data }: MessageEvent<Answer>) => {
        if (data.kind === 'square') { this.idle.add(i); if (this.ready && !this.turning) this.heard.push(data); else { this.take(Infinity); this.hear(data); } this.hand(); }
        else if (!i) this.hear(data); // each knows the whole land; one answer is enough
      };
    });
    this.brief({ kind: 'start', view, epoch: 0 }); // it can plan the land while the art loads
  }

  private brief(ask: Ask): void { for (const p of this.options.painters) p.postMessage(ask); }

  // Squares to paint. Each painter has one at a time, so what you're looking at never waits long:
  // this side first, sharp before coarse (but coarse first while turning, which waits for it); then
  // the other sides, and the ground for turning.
  private readonly waiting: SquareAsk[] = [];
  private readonly idle = new Set<number>();
  private paint(ask: SquareAsk): void { this.waiting.push(ask); this.hand(); }
  private hand(): void {
    const urgency = (a: SquareAsk) => (a.key.startsWith('floor') ? 20 : this.turning && a.scale === COARSEST ? -1 : a.turn === this.turn ? 0 : 10) + a.scale / 100;
    for (const i of this.idle) {
      const best = this.waiting.reduce<SquareAsk | undefined>((a, b) => a && urgency(a) <= urgency(b) ? a : b, undefined);
      if (!best) return;
      this.waiting.splice(this.waiting.indexOf(best), 1);
      this.idle.delete(i);
      this.options.painters[i]!.postMessage(best satisfies Ask);
    }
  }

  // Once the city has grown: what the sides that are gone still waited for. Not before, or a turn to one of them would wait in vain.
  private forget(): void { for (const a of this.waiting.splice(0)) if (a.key.startsWith('floor') || a.key.startsWith(`${this.epoch}/`) || this.sideOf(a.key)) this.waiting.push(a); }

  // The bare ground of the whole land, for the live turn, which stands the trees and hills on it itself.
  private readonly floor: Floor[] = [];
  private floorLeft = -1;
  private floorAt = -1; // the epoch it shows
  private readonly floors: { key: string; canvas: HTMLCanvasElement; bare: ImageData; snow: HTMLCanvasElement[] }[] = [];
  private floorSnow = 0; // how much lies on it as it was last drawn
  private treeSnow?: HTMLCanvasElement[]; // only the snow on the trees
  private readonly whiter: number[] = []; // of the floors: those still to be drawn with that much
  // some: this many of them now; the rest in the next pictures. A turn needs them all.
  private snowFloor(some = Infinity): void {
    const { amount, shows } = this.snow;
    if (this.floorLeft !== 0 || !this.live) return;
    if (Math.abs(amount - this.floorSnow) >= 0.03) { this.floorSnow = amount; this.whiter.splice(0, Infinity, ...this.floors.keys()); }
    for (; some > 0 && this.whiter.length; some--) {
      const { canvas, bare, snow } = this.floors[this.whiter.pop()!]!, pen = canvas.getContext('2d')!;
      pen.globalAlpha = 1; pen.putImageData(bare, 0, 0);
      snow.forEach((s, n) => { pen.globalAlpha = shows[n]!; pen.drawImage(s, 0, 0, canvas.width, canvas.height); });
      this.live.relay(canvas);
    }
  }
  private readonly whitening = new Set<number>(); // sides whose hills' snow is on its way
  private layFloor(): void {
    const scale = 8, side = STEP * scale, { width, height } = this.view, asks: SquareAsk[] = [];
    for (let cy = 0; cy * side < iso(width, height).y; cy++) for (let cx = Math.floor(iso(0, height).x / side); cx * side < iso(width, 0).x; cx++) {
      asks.push({ kind: 'square', key: `floor:${cx}:${cy}`, turn: 0, scale, cx, cy, far: false, snow: 'too' });
    }
    // Once it lies there, only the squares where the city grew are painted again.
    const changed = placesOn(new Turn(0, width, height), this.changes.filter(c => c.epoch > this.floorAt).flatMap(c => c.changed.ground)), first = this.floorAt < 0;
    this.floorAt = this.epoch;
    if (first) this.floorLeft = asks.length;
    for (const a of asks) if (first || inSquare(changed, a.cx * side, a.cy * side, SQUARE * scale)) this.paint(a);
  }

  // Squares that came while you look around go in one or two a frame, or a few at once would hold it up.
  private readonly heard: Answer[] = [];
  private take(ms: number): void { const till = performance.now() + ms; while (this.heard.length) { this.hear(this.heard.shift()!); if (performance.now() > till) return; } }

  private hear(a: Answer): void {
    if (a.kind === 'ready') { if (a.epoch) this.surveyed?.(a); else this.tellWilds(a.wilds); }
    else if (a.kind === 'fleet') { if (a.epoch === this.epoch) { this.agents.sail(a.fleet); this.lift(); void this.live?.float(this.agents.hulls()); } }
    else if (a.kind === 'hillsnow') void Promise.all([...this.sides, this.coming].map(s => s?.by.turn === a.turn ? s.setHillSnow(a.sheets) : undefined)).then(() => { free(...a.sheets); this.whitening.delete(a.turn); });
    else if (a.kind === 'hills') { for (const side of this.unhilled(a.turn)) side.setHills(a.hills); if (a.hills) free(...a.hills.sheets, a.hills.shadow.pixels); }
    else {
      this.painted.push([a.key, Math.round(a.ms)]);
      const [name, cx, cy] = a.key.split(':');
      if (name === 'floor') {
        const snow = (a.snow ?? []).map(p => { const c = Object.assign(document.createElement('canvas'), { width: p.width, height: p.height }); c.getContext('2d', PLAIN)!.putImageData(p, 0, 0); return c; });
        const had = this.floors.findIndex(f => f.key === a.key);
        if (had >= 0) { free(this.floors[had]!.bare); Object.assign(this.floors[had]!, { bare: a.pixels!, snow }); this.whiter.push(had); return; } // drawn on its canvas in one of the next pictures
        const canvas = document.createElement('canvas'), size = SQUARE * 8;
        canvas.width = canvas.height = SQUARE;
        canvas.getContext('2d', PLAIN)!.putImageData(a.pixels!, 0, 0);
        this.floors.push({ key: a.key, canvas, bare: a.pixels!, snow });
        this.floor.push({ canvas, x: Number(cx) * STEP * 8, y: Number(cy) * STEP * 8, size });
        if (--this.floorLeft === 0) void this.live?.lay(this.floor);
      } else this.sideOf(a.key)?.addSquare(a.key, a.pixels, a.snow);
    }
  }

  private sideOf(key: string): Side | undefined { return [...this.sides, this.coming].find(s => s && key.startsWith(`${s.epoch}/${s.by.turn}:`)); }

  preload(): void {
    // Phaser keeps a second copy of every picture drawn here, for reading single pixels, which nothing does: a GB in a
    // big city. (Its getPixel, getPixels and setPixel need it.)
    this.textures.on(Phaser.Textures.Events.ADD, (_key: string, t: Phaser.Textures.Texture) => { if (!(t instanceof Phaser.Textures.CanvasTexture)) return; if (t.imageData) free(t.imageData); Object.assign(t, { imageData: null, data: null, pixels: null, buffer: null }); });
    loadPieces(this, pieceIds(this.view, this.scenery), this.options.pieces);
    loadVehicles(this);
    loadTrains(this);
    bundle(this);
    this.pictures = new Pictures(this, this.options.art);
    if (PHONE) this.pictures.soon(Structures.designs(standingOf({ view: this.view, scenery: this.scenery }), new Turn(this.turn, this.view.width, this.view.height)));
  }

  async create(): Promise<void> {
    this.mark('art');
    const { view } = this, { painters } = this.options;
    this.cameras.main.setBackgroundColor(PALETTES[this.terrain.biome].sea);
    this.windows = new Windows(this, this.pictures);
    this.above = new SkyView(this);
    this.snow = new Snow(this);
    this.fairy = new FairyLights(this, this.snow); this.fairy.setCity(this.view);
    this.pictures.onRoof = (id, roof) => this.snow.roof(id, roof);
    this.snow.amount = this.options.sky ? 0 : lyingNow(this.terrain.biome, this.view.world.seed, this.now());
    this.labels = new Labels(this.options.page);
    this.options.page.classList.add('city-ui');
    this.card = new Card(this.options.page, {
      close: () => this.pick(undefined), routes: () => this.view.routes ?? [], follow: key => this.follow(this.agents.all.get(key)),
      here: site => { const a = [...this.agents.all.values()].find(a => a.site === site && !a.isLeaving); return a && { key: a.look.key, name: this.calls(a) }; },
    });
    prepareNature(this, this.terrain.biome);
    const plants = this.plantsOf(await this.wilds);
    this.mark('land');
    this.options.onPlanned?.();
    this.world = { view, terrain: this.terrain, scenery: this.scenery, flats: new Flats(this.scenery, this.terrain), ...plants };
    this.growth.resume(view); // large projects that were going up already
    createImageBitmap(this.textures.get(NATURE_ATLAS).getSourceImage() as HTMLCanvasElement).then(image => {
      this.atlas = image;
      this.brief({ kind: 'plants', plants: { ...plants.plants, image } });
      painters.forEach((_, i) => this.idle.add(i));
      return this.sideFor(0);
    }).then(side => {
      side.show(true);
      this.agents = new Agents(this, this.options.page, view, this.scenery);
      this.cars = new Cars(this, view, this.scenery, this.options.traffic ?? 0, this.when());
      this.agents.traffic = this.cars.traffic;
      this.cars.traffic.trucks.works = () => [...this.growth.works.values()].flatMap(w => { const s = w.since && this.view.sites.find(s => s.id === w.id); return s ? [{ id: s.id, design: s.design, ...workAt(this.growth.progress(w, this.time.now), !!s.was) }] : []; }).concat(this.xmas?.works ?? []);
      if (this.options.traffic) this.snow.onLanes = cell => this.cars!.traffic.ploughs.on(cell);
      if (this.options.emergency) { this.cars.traffic.emergencies.ask = this.options.emergency; this.cars.traffic.emergencies.next = 5; }
      this.bars = new Barriers(view.cols, this.scenery.barriers, this.scenery.track);
      this.agents.bars = this.cars.traffic.bars = this.bars;
      this.folk = new Townspeople(this, view, this.agents, this.options.people ?? 1, this.when(), this.bars);
      const { traffic } = this.cars;
      this.folk.strollers.clear = (spots, seconds) => !traffic.over(spots, seconds);
      if (this.options.trains ?? true) this.rails = new Rails(this, view, this.scenery, this.when(), this.bars);
      this.bars.users.push(traffic, this.folk.strollers, this.agents);
      this.rails?.trains.update(0);
      this.folk.strollers.carry(new Riders(traffic, this.rails?.trains), this.scenery);
      this.agents.day = () => { const w = this.when(); return { hour: w.hour, storm: !!w.air?.storm }; };
      this.agents.lifts = traffic.lifts = this.folk.strollers.lifts = this.lifts;
      this.lifts.users.push(l => traffic.onLift(l), l => this.folk!.strollers.onLift(l), l => this.agents.onLift(l));
      this.lifts.next = (b, after) => this.agents.sea.pass(b.key, after);
      this.lift();
      this.bars.start(); // down already where a train is
      this.arms = new CrossingArt(this, this.bars, UP);
      this.arms.unbuilt = cell => !!this.growth.works.get('streets')?.cells?.includes(cell);
      this.smoke = new Smoke(this, view);
      if (view.airport) this.planes = new Planes(this, view);
      this.agents.flies = { call: (who, colour) => this.planes?.call(who, colour), answer: who => this.planes?.answer(who) };
      this.stadiums = new Stadiums(this, view);
      this.lamps = new TrafficLights(this, this.scenery.junctions, view.cols, UP);
      this.name(side);
      this.setUpCamera();
      this.fit();
      this.ready = true;
      this.mark('drawn');
      const settle = () => {
        if (!side.settled()) return;
        this.events.off('postupdate', settle);
        this.mark('ready');
        this.options.onReady?.();
        painters[0]!.postMessage({ kind: 'fleet', epoch: this.epoch } satisfies Ask); // the ships set sail once the city stands
        void this.prepare();
      };
      this.events.on('postupdate', settle);
    }).catch((e: unknown) => { throw e; });
  }

  private mark(name: string): void { this.times[name] = Math.round(performance.now()); }

  // Everything wild as numbers: small to send to the painter, quick to draw from.
  private plantsOf(wilds: Wild[]): { plants: Plants; names: string[] } {
    const { biome } = this.terrain, atlas = this.textures.get(NATURE_ATLAS), index = new Map<string, number>(), names: string[] = [], frames: number[] = [], small: number[] = [];
    const list = new Float32Array(wilds.length * 6);
    wilds.forEach((w, i) => {
      const look = wildLook(w, biome), f = atlas.get(look.frame);
      let n = index.get(look.frame);
      if (n === undefined) {
        index.set(look.frame, n = names.length);
        names.push(look.frame);
        frames.push(f.cutX, f.cutY, f.cutWidth, f.cutHeight, f.pivotX * f.cutWidth, f.pivotY * f.cutHeight);
        small.push(SMALL.has(w.kind) ? 1 : 0);
      }
      list.set([w.x, w.y, w.up, n, look.scale * look.tall / f.cutHeight, Math.abs(look.scale) * look.tall / f.cutHeight], i * 6);
    });
    return { plants: { image: undefined as unknown as ImageBitmap, wilds: list, frames: Float32Array.from(frames), small: Uint8Array.from(small) }, names };
  }

  // The city from this side, made once and then kept, hidden.
  private sideFor(turn: number): Promise<Side> {
    const { epoch } = this;
    let making = this.making.get(turn);
    if (!making) {
      this.making.set(turn, making = this.picturesFor(this.world, turn, this.ready).then(() => {
        if (epoch !== this.epoch) return this.sideFor(turn); // the city grew meanwhile
        return this.sideAt(turn, this.epoch > 0 || turn !== this.turn).then(side => {
          if (epoch === this.epoch) return this.sides[turn] = side;
          this.leaving[turn]?.destroy();
          this.leaving[turn] = side; // the next one takes over its hills and land
          return this.sideFor(turn);
        });
      }));
    }
    return making;
  }

  private async picturesFor(world: World, turn: number, calm: boolean): Promise<void> {
    await Promise.all([this.pictures.load(this.designsOf(world, turn), calm), this.pictures.spans.load(world.scenery.roadBridges, new Turn(turn, world.view.width, world.view.height))]);
  }

  private designsOf(world: World, turn: number): string[] {
    const { view, scenery } = world;
    const leaving = [...this.growth.works.values()].flatMap(w => stood(w, view.cols).slice(0, 1)), gone = view.sites.flatMap(s => s.was ? [{ id: s.id, design: s.was.design, turn: TURN_OF[s.was.front], rect: s.was.rect }] : []); // what is taken down, which may be the last of its kind
    return [...Structures.designs([...standingOf(world), ...leaving, ...gone], new Turn(turn, view.width, view.height)), ...scenery.landings.map(l => `${l.id}-${(l.turn + turn) % 4}`)]
      .filter((id, i, all) => this.pictures.has(id) && all.indexOf(id) === i);
  }

  // One side of the city. `calm`: a little of it each frame, so nothing stutters; more of it once somebody waits for the turn to it.
  private async sideAt(turn: number, calm: boolean): Promise<Side> {
    const digs = [...this.digs], side = new Side(this, this.world, this.pictures, turn, square => this.paint({ kind: 'square', ...square }), this.growth, this.epoch, digs);
    side.show(false);
    side.setLight(this.light);
    const old = this.leaving[turn];
    if (old && this.hilled.has(old)) { old.handHills(side); this.hilled.add(side); } else if (!calm || !this.sides[turn]) this.options.painters[0]!.postMessage({ kind: 'hills', turn } satisfies Ask);
    const was = old ?? this.sides[turn];
    const since = this.changes.filter(c => was && c.epoch > was.epoch);
    if (was && since.length === this.epoch - was.epoch) side.takeLand(was, since.map(c => c.changed));
    old?.destroy();
    this.leaving[turn] = undefined;
    while (!side.draw(!calm ? Infinity : this.awaited === turn ? 40 : 5) && side.epoch === this.epoch) await new Promise(done => requestAnimationFrame(done));
    for (const d of digs) if (!this.digs.includes(d)) side.pave(d.cells, true); // finished meanwhile
    return side;
  }

  // While nothing else is going on: the sides next to this one, and the 3D models.
  private async prepare(): Promise<void> {
    this.pictures.spans.keep(this.scenery.roadBridges, this.turn);
    if (PHONE) { this.mark('prepared'); return; } // a phone makes a side when it turns to it, and keeps only that one
    const models = async () => {
      this.live ??= await this.options.live?.();
      await this.live?.prepare(this.world, this.textures.get(NATURE_ATLAS).getSourceImage() as HTMLCanvasElement);
      this.layFloor();
    };
    await Promise.all([models(), (async () => { for (const by of [1, 3, 2]) await this.sideFor((this.turn + by) % 4); })()]);
    await this.live?.warm(this.cards());
    void this.live?.float(this.agents.hulls());
    this.mark('prepared');
  }

  override update(time: number, delta: number): void {
    if (!this.ready) return;
    this.take(this.turning ? Infinity : 3);
    this.pictures.tick();
    this.windows.tick();
    this.snow.tick();
    this.fairy.tick();
    if (!this.turning) this.snowFloor(1);
    if (!this.growing && Date.now() >= airportNext(this.view)) void this.setView(this.view); // the airport's works go on
    const side = this.sides[this.turn]!;
    const dt = Math.min(0.1, delta / 1000);
    this.weather(time, dt);
    this.shine(time);
    side.setLight(this.light);
    this.cars?.update(dt, time, side, this.cameras.main, this.light, this.when(), this.turning);
    this.agents.still = this.turning;
    this.agents.update(dt, time, side, this.cameras.main); // after its car has moved
    this.folk?.update(dt, side, this.cameras.main, this.light, this.when(), this.turning);
    if (this.cars && this.folk) this.cars.traffic.crossing = this.folk.strollers.crossing();
    this.lamps?.update(this.cars?.traffic.clock ?? time / 1000, side, this.cameras.main, this.light);
    this.rails?.update(dt, side, this.cameras.main, this.light, this.when(), this.turning);
    if (!this.turning) this.bars?.update(dt); // after the trains have called them
    this.arms?.update(this.turning ? 0 : dt, side, this.cameras.main, this.light);
    this.raise(side);
    this.build(side, dt, time);
    this.smoke?.update(dt, side, this.cameras.main, this.light, this.above.wind, side.busy, this.now().getTime() / 1000, id => this.growth.works.has(id));
    this.planes?.update(dt, side, this.cameras.main, this.light, this.now().getHours());
    this.stadiums?.update(dt, side, this.cameras.main, this.light, this.drawing(), this.now());
    this.festive(side, dt, time);
    this.track(dt);
    this.card.tick();
    const using = side.update(this.cameras.main, time, this.windows, this.snow, this.fairy);
    if (this.coming) { this.coming.setLight(this.light); for (const id of this.coming.update(this.cameras.main, time, this.windows, this.snow, this.fairy)) using.add(id); }
    for (const id of this.lookAhead(side, time)) using.add(id);
    this.above.onto(side);
    this.above.update(dt, this.cameras.main, this.light);
    if (!this.turning) { const { midPoint: m, zoom, width, height } = this.cameras.main; this.labels.update({ m, zoom: zoom / DENSE, width: width / DENSE, height: height / DENSE }, this.picked?.ids[0]); }
    this.pictures.tidy(using, gone => { for (const s of [...this.sides, this.coming]) s?.structures.forget(gone); });
  }

  // What a turn would show from here is made while the view rests: the land, the pictures, the snow and the trees, a little each
  // frame. So a turn finds all of it there, and nothing comes in piece by piece after it.
  private readonly ahead = { at: '', since: 0, using: new Map<number, Set<string>>(), done: new Set<Side>() };
  private lookAhead(side: Side, time: number): Set<string> {
    const { ahead } = this, cam = this.cameras.main, all = new Set<string>();
    if (PHONE || this.turning) return all;
    const { width, height, zoom, midPoint: m } = cam, at = [side.epoch, side.by.turn, Math.round(m.x), Math.round(m.y), zoom.toFixed(3), width, height, this.snow.whole, this.light.glow > 0.02].join();
    if (at !== ahead.at) { ahead.at = at; ahead.since = time; ahead.done.clear(); ahead.using.clear(); }
    if (time - ahead.since > RESTS && side.settled()) {
      const next = [1, 3].map(by => this.sides[(this.turn + by) % 4]).find(s => s && s.epoch === this.epoch && !ahead.done.has(s));
      if (next) {
        const p = next.by.point(side.by.back(tileAt(m.x + this.aside / zoom, m.y))), q = iso(p.x, p.y), x = q.x - this.aside / zoom - width / zoom / 2, y = q.y - height / zoom / 2;
        next.setLight(this.light);
        ahead.using.set(next.by.turn, next.update({ zoom, worldView: { x, y, right: x + width / zoom, bottom: y + height / zoom } }, time, this.windows, this.snow, this.fairy));
        if (next.settled()) ahead.done.add(next);
      }
    }
    for (const ids of ahead.using.values()) for (const id of ids) all.add(id);
    return all;
  }

  settled(): boolean { return this.ready && !this.turning && this.sides[this.turn]!.settled() && !this.windows.busy && !this.snow.busy && this.lit; }
  get facing(): number { return this.turn; }

  // ---------- day and night ----------

  private now(): Date { return this.options.now?.() ?? new Date(); }
  // The hour the traffic goes by. It follows the clock, also while the light is kept at day or night.
  private when(): When { return { ...whenOf(this.now(), ![...this.agents.all.values()].some(a => a.working)), air: airOf(this.sky ??= this.skyNow()), draws: this.drawing() }; }
  // The matches and concerts people go to now, looked up every second.
  private draws: Draw[] = [];
  private drawn = -Infinity;
  private drawing(): Draw[] {
    const t = performance.now();
    if (t - this.drawn > 1000) { this.drawn = t; this.draws = drawsOf(this.view, this.terrain.biome, this.now()); }
    return this.draws;
  }
  private windows!: Windows;
  private mode: LightMode = 'auto';
  private daylight: Light = { phase: 'day', tint: 0xffffff, glow: 0 }; // under a clear sky
  private light: Light = this.daylight; //                                 and under this one
  private lit = false; // the light is as it should be
  private shone = 0;
  setMode(mode: LightMode): void { this.mode = mode; this.lit = false; }

  // The light follows the clock; a change of mode takes about half a second.
  private shine(time: number): void {
    if (this.lit && time - this.shone < 5000) { this.cover(); return; }
    const to = lightAt(this.now(), this.mode), { tint, glow } = this.daylight, first = !this.shone;
    const k = first || Math.abs(to.glow - glow) < 0.02 ? 1 : 0.16;
    this.lit = k === 1;
    this.shone = time;
    this.daylight = { phase: to.phase, tint: mixColor(tint, to.tint, k), glow: glow + (to.glow - glow) * k };
    this.cover();
  }
  private cover(): void {
    const now = this.above.over(this.daylight), was = this.light;
    if (now.tint === was.tint && now.glow === was.glow && now.wet === was.wet) return;
    this.light = now;
    this.agents?.light(mixColor(this.light.tint, 0xffffff, 0.3), this.light.glow); // a little brighter than the city, to find them at night
    this.cameras.main.setBackgroundColor(through(PALETTES[this.terrain.biome].sea, this.light.tint));
  }

  // ---------- the weather (docs/weather.md) ----------

  private above!: SkyView;
  private snow!: Snow; // on the roofs
  private sky?: Sky;
  private skyNow(): Sky { return this.options.sky ?? withResults(naturalSky(this.terrain.biome, this.view.world.seed, this.now()), this.results.weather(Date.now()), this.results.failed); }
  private looked = -Infinity;
  private readonly results = new Results();
  // The city's own weather, or that of the last tests and builds.
  private weather(time: number, dt: number): void {
    if (!this.sky || time - this.looked > 1000) { this.looked = time; this.sky = this.skyNow(); }
    this.above.turn(this.sky, dt);
    this.snow.amount = lying(this.snow.amount, this.sky, dt);
    this.snow.tint = this.light.tint;
    this.cars?.traffic.ploughs.weather(this.snow.amount, this.sky, dt);
    if (this.snow.amount) {
      if (!this.treeSnow) { const { plants, names } = this.world; this.treeSnow = whiteTrees(this.textures, NATURE_ATLAS, plants, names); }
      for (const s of this.sides) if (s && s !== this.sides[this.turn]) s.snowAhead();
      // The hills of one side at a time, the one in view first.
      const next = [this.sides[this.turn], ...this.sides].find(s => s?.hillsBare);
      if (next && !this.whitening.size) { this.whitening.add(next.by.turn); this.options.painters[0]!.postMessage({ kind: 'hillsnow', turn: next.by.turn } satisfies Ask); }
    }
  }
  // ---------- Christmas (docs/christmas.md) ----------

  // Where fireworks go up in the city, as the side in view has it, and what of it is on the screen.
  private launching?: { side: Side; view: CityView; pads: { x: number; y: number }[]; plots: { x: number; y: number }[] };
  pads(): Land {
    const side = this.sides[this.turn]!, { x, y } = this.cameras.main.worldView, { zoom } = this.cameras.main;
    if (this.launching?.side !== side || this.launching.view !== this.view) {
      const at = (list: CityView['sites']) => list.map(({ rect: r }) => { const p = side.by.point({ x: (r.x + r.w / 2) * CELL, y: (r.y + r.h / 2) * CELL }); return iso(p.x, p.y); }), open = this.view.sites.filter(s => /^(Monument|Fountain|Garden|Botanic garden|Playground|Park|Festival ground|Stadium|Farm)/.test(s.kind));
      this.launching = { side, view: this.view, pads: at(open), plots: at(this.view.sites) };
    }
    const { pads, plots } = this.launching;
    return { x: x + this.covered.left / zoom, y, zoom: zoom / DENSE, pads, plots }; // the sky they are in has only the open part
  }

  private fairy!: FairyLights;
  private xmas?: Christmas | undefined;
  private santa?: Santa;
  private festive(side: Side, dt: number, time: number): void {
    const now = this.now(), on = christmas(now), decor = decorOf(now), feast = decor?.feast, cam = this.cameras.main;
    this.fairy.wear(feast, decor?.up ?? 0);
    if (this.xmas && this.xmas.feast !== feast) { this.xmas.destroy(); this.xmas = undefined; }
    if (feast) this.xmas ??= new Christmas(this, this.view, this.scenery, this.terrain, feast, now);
    if (decor) this.xmas?.update(side, cam, this.light, time, decor, id => this.growth.works.has(id));
    if (on) this.santa ??= new Santa(this);
    if (!this.santa) return;
    this.santa.setCity(this.view);
    this.santa.update(dt, side, cam, this.light, now.getTime() + (this.options.santa ?? 0), on);
    this.options.page.classList.toggle('santa-passes', this.santa.flying);
  }

  get night(): number { return this.light.glow; }
  // For the map's power tab.
  get airNow() { const { sky, snow } = this; return sky && { sky, snow: snow.amount, hour: whenOf(this.now()).hour }; }
  get skyWords(): string { return this.sky ? sayingOfSky(this.sky) : ''; }

  // ---------- the agents ----------

  private agents!: Agents;
  private lamps?: TrafficLights;
  private folk?: Townspeople; // the people who live here (docs/townspeople.md)
  private stadiums?: Stadiums; // their lights (docs/events.md)
  private planes?: Planes; // at the airport (docs/airport.md)
  private smoke?: Smoke; // over the chimneys (docs/land.md)
  private bars?: Barriers; // the level crossings
  private arms?: CrossingArt;
  private rails?: Rails; // the trains, and the signals (docs/trains.md)
  private cars?: Cars; // the traffic (docs/traffic.md); only parked cars while it's off
  private followed?: DrawnAgent | undefined;
  private readonly diffs = new Map<string, [number, number]>();

  // Something an agent did. `instant`: it was already so when the page opened.
  tell(event: WorldEvent, instant = false): void {
    const key = `${event.sessionId}:${event.agentId}`, had = this.agents.all.get(key);
    if (event.kind === 'done' && had && !instant) {
      const [added, removed] = this.diffs.get(key) ?? [0, 0], up = had.root.y - had.head - 44;
      if (event.ok !== false && added) this.pop(`+${added}`, had.root.x - (removed ? 12 : 0), up, DIFF_COLORS.added);
      if (event.ok !== false && removed) this.pop(`-${removed}`, had.root.x + (added ? 12 : 0), up, DIFF_COLORS.removed);
    }
    if (event.kind === 'edit') this.diffs.set(key, [event.added ?? 0, event.removed ?? 0]); else this.diffs.delete(key);
    this.agents.tell(event, instant);
    this.results.tell(event);
    this.options.onTell?.(event);
  }
  restore(events: WorldEvent[]): void { this.agents.restore(events); for (const e of [...events].sort((a, b) => a.time - b.time)) this.results.tell(e); this.options.onRestore?.(events); }

  // A word that floats up and is gone.
  private pop(text: string, x: number, y: number, color: string): void {
    const k = DENSE / this.cameras.main.zoom, t = this.add.text(x, y, text, { fontFamily: 'system-ui, sans-serif', fontSize: '14px', fontStyle: 'bold', color, stroke: '#1d1d1d', strokeThickness: 3 }).setOrigin(0.5, 1).setResolution(2).setScale(k).setDepth(1e6).setData('light', 1);
    this.tweens.add({ targets: t, y: y - 26 * k, alpha: 0, delay: 900, duration: 1100, onComplete: () => t.destroy() });
  }

  // Keep the camera on one agent: the one clicked, or with W the lead, then the next one.
  private unfollow(): void { if (this.followed) this.follow(undefined); if (this.lorry) this.pick(undefined); }
  follow(agent: DrawnAgent | undefined): void {
    if (agent && this.lorry) this.pick(undefined);
    this.followed = agent;
    if (agent && this.cameras.main.zoom < DENSE) this.glide = CLOSE;
  }
  followNext(): void {
    const all = [...this.agents.all.values()].filter(a => !a.isLeaving);
    this.follow(all[all.indexOf(this.followed!) + 1] ?? (this.followed ? undefined : all[0]));
  }
  private glide?: number | undefined; // the zoom it's going to
  // The lorry whose card is open: the camera keeps to it, and the card says what it does now.
  private lorry?: Car | undefined;
  private lorryCard = '';
  private lorryAt() { const root = this.lorry && this.cars?.whereIs(this.lorry); return root && { root, gone: false, driving: true }; }
  private track(dt: number): void {
    const { lorry } = this, a = this.followed ?? this.lorryAt(), cam = this.cameras.main;
    if (lorry) {
      const d = this.cars?.tell(lorry), text = JSON.stringify(d ?? '');
      if (!d) { this.pick(undefined); return; }
      if (text !== this.lorryCard) { this.lorryCard = text; this.card.show(d); }
    }
    if (!a || this.turning) return;
    if (a.gone) { this.follow(undefined); return; }
    const k = 1 - Math.exp((a.driving ? -12 : -5) * dt), zoom = this.glide ? cam.zoom + (this.glide - cam.zoom) * k : cam.zoom;
    if (this.glide && Math.abs(this.glide - zoom) < 0.01) this.glide = undefined;
    cam.setZoom(zoom);
    cam.scrollX += (a.root.x - this.aside / zoom - cam.width / 2 - cam.scrollX) * k;
    cam.scrollY += (a.root.y - 20 - cam.height / 2 - cam.scrollY) * k;
  }

  // ---------- the city grows ----------

  private readonly growth = new Growth();
  private readonly crews = new Map<string, { crew: Crew; side: Side }>();
  // Teammates' work that was pulled (guests.ts): whose, by folder, and the sites that go up for it.
  private pulled: Crews = {};
  private readonly boards = new Boards(this);
  setPulled(crews: Crews): void { this.pulled = crews; this.invite(); }
  private invite(): void {
    guests.clear();
    for (const s of this.view.sites) { const name = this.growth.works.has(s.id) ? guestOf(s, this.pulled) : undefined; if (name) guests.set(s.id, name); }
  }
  // The buildings of these folders that it raised, those still going up first.
  raised(folders: string[]): { id: string; going: boolean }[] {
    return this.view.sites.filter(s => folders.includes(s.folders?.[0]?.path ?? '-') && guestOf(s, this.pulled)).map(s => ({ id: s.id, going: this.growth.works.has(s.id) })).sort((a, b) => Number(b.going) - Number(a.going));
  }
  private readonly done: { crew: Crew; side: Side }[] = [];
  private epoch = 0; // counts the pictures made of it
  private atlas!: ImageBitmap;
  private readonly changes: { epoch: number; changed: Changed }[] = []; // what each growth did to the land
  private coming?: Side | undefined; // the next picture of this side, not shown yet
  private later?: CityView | undefined;
  private growing = false;
  private surveyed?: (a: Answer & { kind: 'ready' }) => void;
  private readonly hilled = new WeakSet<Side>(); // has its hills
  private readonly leaving: (Side | undefined)[] = []; // sides of the last picture, not shown any more
  private unhilled(turn: number): Side[] { return [...this.sides, this.coming].filter((s): s is Side => !!s && s.by.turn === turn && !this.hilled.has(s) && !!this.hilled.add(s)); }

  // ---------- bridges that open ----------

  private readonly lifts = new Lifts();
  private readonly liftArt = new LiftArt(this);
  private bridges = 0; // of them finished
  private lift(): void {
    const done = this.scenery.roadBridges.filter(b => standing(b));
    this.bridges = done.length; this.lifts.set(done);
  }
  private raise(side: Side): void {
    if (!this.lifts.all.length && this.bridges === this.scenery.roadBridges.length) return;
    // One is finished: from now on cars and people go over it.
    if (this.time.now > this.asked) { this.asked = this.time.now + 1000; if (!this.growing && this.scenery.roadBridges.filter(b => standing(b)).length !== this.bridges) this.openRoads(); }
    if (!this.turning) this.lifts.update(this.agents.sea.clock);
    const v = this.cameras.main.worldView;
    this.liftArt.update(this.lifts, side, this.light.tint, (x, y) => x > v.x - 400 && x < v.right + 400 && y > v.y - 400 && y < v.bottom + 400);
  }
  private asked = 0;
  private openRoads(): void {
    this.lift();
    const { view, scenery } = this;
    this.agents.setCity(view, scenery); this.folk?.setCity(view, this.agents);
    this.cars?.setCity(view, scenery, new Lanes(view, scenery), () => true);
    if (this.cars) this.folk?.strollers.carry(new Riders(this.cars.traffic, this.rails?.trains), scenery);
  }

  // The city as the server has it now. New picture first, then crews build what's new in it.
  async setView(view: CityView): Promise<void> {
    this.later = airportStaged(view, Date.now());
    if (this.growing || !this.ready) return;
    this.growing = true;
    try { while (this.later) { const next = this.later; this.later = undefined; await this.grow(next); } }
    finally { this.growing = false; }
    void this.prepare();
  }

  private async grow(view: CityView): Promise<void> {
    const before = this.view;
    if (looksOf(before) === looksOf(view)) { this.view = this.world.view = view; this.name(this.sides[this.turn]!); this.refresh(); return; }
    while (this.turning) await new Promise(r => setTimeout(r, 30)); // it needs the painters
    // The painters plan the new land off this thread, and paint it from now on.
    const epoch = this.epoch + 1, surveyed = new Promise<Answer & { kind: 'ready' }>(done => { this.surveyed = done; });
    this.brief({ kind: 'start', view, epoch });
    const { wilds, scenery, changed } = await surveyed, plants = this.plantsOf(wilds), old = this.scenery;
    this.brief({ kind: 'plants', plants: { ...plants.plants, image: this.atlas } });
    const world: World = { view, terrain: this.terrain, scenery, flats: new Flats(scenery, this.terrain), ...plants };
    for (let turn = 0; turn < 4; turn++) if (!PHONE || turn === this.turn) await this.picturesFor(world, turn, true);
    // The longest sums for its traffic beforehand, with room for the page's own work in between.
    const pause = () => new Promise<void>(done => requestAnimationFrame(() => setTimeout(done))); // a picture in between
    await pause();
    const lanes = new Lanes(view, scenery);
    await pause();
    if (this.cars) placesOf(view, scenery, lanes);
    await pause();
    while (this.turning) await new Promise(r => setTimeout(r, 30));
    this.view = view; this.scenery = scenery; this.world = world; this.epoch = epoch;
    this.changes.push({ epoch, changed });
    if (this.changes.length > 60) this.changes.shift(); // a side further behind than that is painted anew
    // Some of the streets that change get road works; those under way go on, if their street is still the same.
    const look = (s: Scenery) => new Map(s.streets.map(q => [q.cy * view.cols + q.cx, q.piece.id + q.piece.turn + (q.upgrade?.kind ?? '')])), [had, has] = [look(old), look(scenery)];
    const kept = this.digs.filter(d => d.cells.every(i => had.get(i) === has.get(i))), fresh = this.options.traffic && !before.unlaid ? pickWorks(view, old, scenery, lanes, kept.map(d => d.cells)) : [];
    this.digs = [...kept, ...fresh.map(cells => ({ cells, old }))];
    // The railway of a new city, and the streets that go round it: nobody built them just now, so they are simply there.
    if (before.unlaid) this.growth.resume(view);
    else this.growth.add(before, view, old, scenery, this.time.now + 500, this.digs.flatMap(d => d.cells));
    this.invite();
    const gone = this.sides.splice(0), shown = gone[this.turn]!;
    this.making.clear();
    this.sides[this.turn] = shown; // until the new one is ready
    gone.forEach((s, turn) => { if (s && s !== shown) this.leaving[turn] = s; }); // kept for their hills until the next picture of that side
    this.forget();
    let side = await this.sideAt(this.turn, true);
    this.coming = side;
    const start = performance.now();
    while (!side.settled() && performance.now() - start < 4000) await new Promise(r => setTimeout(r, 30));
    await pause();
    while (this.turning) await new Promise(r => setTimeout(r, 30));
    this.coming = undefined;
    this.bars?.set(view.cols, scenery.barriers, scenery.track); // first: the others ask it where they can go
    this.arms?.set();
    this.agents.setCity(view, scenery); this.lift();
    if (this.folk) { this.folk.setCity(view, this.agents); this.folk.strollers.closed = id => this.growth.works.has(id) || !!this.xmas?.busy(id); }
    // Nobody parks where the crews still work.
    if (this.cars) this.cars.traffic.parkers.closed = p => this.growth.works.has(p.id.replace(/^[^@]+@([\d.]+),([\d.]+)$/, 'station-$1-$2')) || (p.kerb && !!this.growth.works.get('streets')?.cells?.includes(Number(p.id.slice(4))));
    this.cars?.setCity(view, scenery, lanes, cells => kept.some(d => d.cells[0] === cells[0]));
    for (const cells of fresh) this.cars?.traffic.dig(cells);
    this.rails?.setCity(view, scenery);
    if (this.cars) this.folk?.strollers.carry(new Riders(this.cars.traffic, this.rails?.trains), scenery); // last: their buses and trains are there again
    this.lamps?.set(scenery.junctions, view.cols);
    this.smoke?.setCity(view);
    if (view.airport) { if (this.planes) this.planes.setCity(view); else this.planes = new Planes(this, view); }
    this.stadiums?.setCity(view);
    this.xmas?.setCity(view, scenery, this.terrain); this.fairy.setCity(view);
    this.drawn = -Infinity;
    if (side.by.turn === this.turn) {
      this.sides[this.turn] = side;
      this.making.set(this.turn, Promise.resolve(side));
      side.setLight(this.light);
      side.show(true);
      this.repair(side);
      this.agents.update(0, this.time.now, side, this.cameras.main); // everybody onto the new side before the old one goes
      this.cars?.update(0, this.time.now, side, this.cameras.main, this.light, this.when(), true);
      this.folk?.update(0, side, this.cameras.main, this.light, this.when(), true);
      this.rails?.update(0, side, this.cameras.main, this.light, this.when(), true);
      this.lamps?.update(this.cars?.traffic.clock ?? this.time.now / 1000, side, this.cameras.main, this.light);
      this.above.onto(side);
      this.smoke?.onto(side);
      this.planes?.onto(side);
      this.stadiums?.onto(side);
      this.xmas?.onto(side);
      this.santa?.onto(side);
      if (this.hilled.has(shown)) { shown.handHills(side); this.hilled.add(side); }
      shown.destroy();
    } else { // turned meanwhile, to a side that's new already
      side.destroy();
      this.leaving[shown.by.turn] = shown;
      this.sides[shown.by.turn] = undefined;
      side = this.sides[this.turn]!;
    }
    this.forget();
    this.name(side);
    this.refresh();
    this.options.painters[0]!.postMessage({ kind: 'fleet', epoch } satisfies Ask);
    await pause();
    void this.live?.renew(world);
  }

  // The card and the outline of what's picked, as it is now.
  private refresh(): void { if (this.picked) this.pick(this.picked.ids[0]); else this.sides[this.turn]!.look(undefined, this.streets); }

  // ---------- road works ----------

  private digs: Dig[] = [];
  private readonly roadSites = new Map<string, RoadSite>();
  private repair(side: Side): void {
    const works = this.cars?.traffic.works.all ?? [];
    for (const d of [...this.digs]) {
      const s = works.find(s => s.cells[0] === d.cells[0]), key = 'road:' + d.cells[0];
      let r = this.roadSites.get(key);
      if (r && (!s || r.side !== side)) { r.destroy(); this.roadSites.delete(key); r = undefined; } // finished, or seen from another side now
      if (!s) { for (const q of this.sides) if (q?.epoch === this.epoch) q.pave(d.cells, true); this.digs.splice(this.digs.indexOf(d), 1); continue; }
      if (!r) this.roadSites.set(key, r = new RoadSite(this, s, side));
      r.update(this.cars!.traffic.clock, this.light.tint, this.cameras.main);
    }
    for (const [key, r] of this.roadSites) if (!this.digs.some(d => 'road:' + d.cells[0] === key)) { r.destroy(); this.roadSites.delete(key); }
  }

  private build(side: Side, dt: number, time: number): void {
    if (side.epoch !== this.epoch) return; // the new picture isn't up yet
    this.repair(side);
    for (const w of this.growth.works.values()) {
      const p = this.growth.progress(w, time);
      side.build(w, p, time);
      let c = this.crews.get(w.id);
      if (c && c.side !== side) { c.crew.destroy(); this.crews.delete(w.id); c = undefined; } // seen from another side now
      if (p <= 0) continue;
      const job = side.structures.manned(w.id) ? null : side.job(w, p); // a large site has builders of its own (siteLife.ts)
      if (!c && job) {
        const spot = job.spots?.[0];
        this.crews.set(w.id, c = { side, crew: new Crew(this, spot ? { x: Math.floor(spot.x), y: Math.floor(spot.y) } : job, 3, i => new CrewMember(this, i, w.id), 0.85) });
      }
      c?.crew.update(dt, job);
      const top = side.structures.falls(w.id, p); // dust, where they take the old one down
      if (top && Math.random() < dt * 3) puff(this, top.x + (Math.random() - 0.5) * top.half * 1.6, top.y + 4, 1e6, 0xd8cfbd, 6, 900, 1.1);
    }
    for (const w of this.growth.finished(time)) {
      guests.delete(w.id);
      for (const s of this.sides) if (s?.epoch === this.epoch) s.build(w, 1, time);
      const c = this.crews.get(w.id), box = side.structures.boxOf(w.id), site = this.view.sites.find(s => s.id === w.id);
      if (c) { c.crew.leave(); this.done.push(c); this.crews.delete(w.id); }
      if (box) for (let i = 0; i < 5; i++) puff(this, box.left + (box.right - box.left) * (i + 0.5) / 5, box.bottom - 8, 1e6, 0xe8dfc8, 10, 700, 1.4);
      if (box && site) this.pop(site.level && site.use === 'folder' ? `⭐ Level ${site.level}` : '✅ Built', (box.left + box.right) / 2, box.top - 14, '#ffd36a');
      this.name(side);
    }
    this.boards.update(side, this.light.tint, id => { const s = this.view.sites.find(s => s.id === id); return s && side.by.rect(tilesOf(s.rect)); });
    for (const c of this.done.splice(0)) {
      if (c.side !== side) { c.crew.destroy(); continue; }
      c.crew.update(dt, null);
      if (!c.crew.gone) this.done.push(c);
    }
  }
  works(): Work[] { return [...this.growth.works.values()]; }

  // ---------- names, and what a building is ----------

  private labels!: Labels;
  private card!: Card;
  private picked?: { ids: string[]; rect: Rect; details: Details };
  private streets = false;

  private stationOf(i: number): number {
    const p = this.scenery.stations[i]!, away = (r: Rect) => Math.hypot(Math.max(r.x * CELL - p.x, 0, p.x - (r.x + r.w) * CELL), Math.max(r.y * CELL - p.y, 0, p.y - (r.y + r.h) * CELL));
    return this.view.stations.reduce((best, s, n, all) => away(s.rect) < away(all[best]!.rect) ? n : best, 0);
  }

  private name(side: Side): void {
    const { view } = this, list: Label[] = [];
    const put = (id: string, text: string, rank: number, from: number, rect: Rect, look: Partial<Label>, box = side.structures.boxOf(id)) => {
      const r = side.by.rect(tilesOf(rect)), at = iso(r.x + r.w / 2, r.y + r.h / 2);
      list.push({ id, text, rank, from, ...look, x: box ? (box.left + box.right) / 2 : at.x, y: (box ? box.top : at.y - 20) - 4 });
    };
    for (const s of view.sites) {
      const [own, ...others] = s.folders ?? [];
      const works = this.growth.works.has(s.id);
      if (own) put(s.id, own.path.split('/').pop() || view.name, own.path ? own.level * 1e4 + Math.min(9999, own.edits) : 1e6, own.path ? own.level > 2 ? 0.2 : 0.35 : 0, s.rect, { ...(own.path ? {} : { look: 'hall' as const }), more: others.length, works });
      else if (s.use === 'yard' || s.use === 'depot') put(s.id, s.name, 5e4, 0.5, s.rect, { look: 'yard' });
    }
    if (view.airport?.level) put('airport', airportName(view.airport.level, cityName(view)), 6e5, 0, view.airport.rect, { look: 'yard', works: view.airport.now?.stage !== REST }, this.airportBox(side));
    view.stations.forEach((s, n) => {
      const main = this.scenery.stations.findIndex((p, i) => isHouse(p.id) && this.stationOf(i) === n);
      put(main < 0 ? 'station-none-' + n : pieceKey(this.scenery.stations[main]!), s.name, 5e5, s.name === 'Central' ? 0 : 0.12, s.rect, { station: (s.routes ?? []).flatMap(r => view.routes?.[r]?.stops ? [view.routes[r].colour] : []) }, main < 0 ? undefined : side.structures.boxOf(pieceKey(this.scenery.stations[main]!)));
    });
    this.labels.set(list);
  }

  // Its name hangs over the building in its middle: the biggest that stands or goes up.
  private airportBox(side: Side) {
    const { now } = this.view.airport ?? {}, all = [...now?.standing ?? [], ...now?.jobs.filter(j => j.kind === 'new').map(j => j.piece) ?? []].sort((a, b) => Number(isMain(b)) - Number(isMain(a)) || b.w * b.d - a.w * a.d);
    return all[0] && side.structures.boxOf('air:' + all[0].id);
  }

  // Pick what's at this place on the screen, or nothing.
  onAgent?: (key: string) => void; // told when one is clicked
  pickAt(x: number, y: number): void {
    const p = this.cameras.main.getWorldPoint(x, y), agent = this.agents.hit(p.x, p.y);
    if (agent) { this.follow(agent); this.onAgent?.(agent.look.key); return; }
    const lorry = this.cars?.hit(p.x, p.y);
    if (lorry) { this.pick(undefined); this.follow(undefined); this.lorry = lorry; if (this.cameras.main.zoom < DENSE) this.glide = CLOSE; return; }
    this.pick(this.sides[this.turn]!.at(p.x, p.y));
  }

  pick(id: string | undefined): void {
    const { view } = this, site = view.sites.find(s => s.id === id);
    this.picked = undefined; this.lorry = undefined; this.lorryCard = '';
    if (site) this.picked = { ids: [site.id], rect: tilesOf(site.rect), details: detailsOf(site, view.name, tradeOf(site.id, this.cars?.traffic.trucks.jobsOf(site.id) ?? this.cars?.traffic.freight.jobs ?? [])) };
    else if (view.airport?.level && (id === 'airport' || id?.startsWith('air:'))) this.picked = { ids: ['airport', ...[...view.airport.now?.standing ?? [], ...view.airport.now?.jobs.map(j => j.piece) ?? []].map(p => 'air:' + p.id)], rect: tilesOf(view.airport.rect), details: airportDetails(view.airport, cityName(view)) };
    else if (id?.startsWith('station-')) {
      const { stations } = this.scenery, i = stations.findIndex(p => pieceKey(p) === id);
      if (i < 0) return this.pick(undefined);
      const n = this.stationOf(i), s = view.stations[n]!, ids = this.scenery.stations.map((_, i) => i).filter(i => this.stationOf(i) === n);
      ids.sort((a, b) => Number(isHouse(stations[b]!.id)) - Number(isHouse(stations[a]!.id)));
      this.picked = { ids: ids.map(i => pieceKey(stations[i]!)), rect: tilesOf(s.rect), details: { title: s.name, kind: 'Railway station', lines: [], routes: (s.routes ?? []).filter(r => view.routes?.[r]?.stops) } };
    }
    this.card.show(this.picked?.details);
    this.sides[this.turn]!.look(this.picked, this.streets);
  }

  seeStreets(on = !this.streets): void {
    this.streets = on;
    this.sides[this.turn]!.look(this.picked, on);
  }

  // ---------- turning ----------

  // Everybody and everything that moves, for the live turn.
  private cards(): Seen[] { return [...this.agents.cards(), ...this.cars?.cards(this.light.glow) ?? [], ...this.rails?.cards(this.light.glow) ?? [], ...this.folk?.cards() ?? [], ...this.planes?.cards() ?? [], ...this.xmas?.cards() ?? [], ...this.arms?.cards(this.light.glow) ?? []]; }

  private awaited: number | undefined; // the side a turn waits for
  private again: 1 | -1 | undefined; // asked for during a turn: it comes right after
  async rotate(way: 1 | -1): Promise<void> {
    if (this.turning) this.again = way;
    if (this.turning || !this.ready) return;
    this.turning = this.pictures.hurry = true;
    this.labels.show(false);
    this.agents.show(false);
    this.snowFloor();
    try {
      const next = (this.turn + way + 4) % 4, cam = this.cameras.main, from = this.sides[this.turn]!;
      const centre = from.by.back(tileAt(cam.midPoint.x + this.aside / cam.zoom, cam.midPoint.y)), side = await this.sideFor(this.awaited = next);
      const live = this.live?.ready ? this.live : undefined;
      // Without the live turn (it loads last) this side stays until the next one's land is there.
      for (const start = performance.now(); !live && !side.covered() && performance.now() - start < 8000;) await new Promise(r => setTimeout(r, 30));
      let arrive = () => {};
      const arrived = new Promise<void>(done => { arrive = done; });
      for (const b of this.scenery.roadBridges) { const l = this.lifts.of(b); live?.open(b.key, l && stateOf(l)); }
      const playing = live?.run({ ships: this.agents.ships(), from: this.turn, way, zoom: cam.zoom, centre, ground: from.ground(), decks: from.decks, by: from.by, width: cam.width, height: cam.height, aside: this.aside, light: this.light, puffs: [...this.smoke?.puffs(this.above.wind, this.light, from) ?? [], ...this.stadiums?.cards(this.light, from) ?? []], standing: this.stadiums?.standing(from) ?? [], stages: this.stadiums?.stages() ?? [], screens: this.stadiums?.screens(from, this.light) ?? [], snow: this.snow.amount, treeSnow: this.treeSnow?.[1], cards: this.cards(), bars: this.arms?.arms() ?? [], hidden: this.unbuilt(), signals: this.scenery.signals.map((s, i) => ({ ...s, light: this.rails?.trains.lights[i] ?? s.light })) }, arrived);
      // Underneath, the next side gets ready.
      this.turn = next;
      from.show(false);
      side.setLight(this.light);
      side.look(this.picked, this.streets);
      side.show(true);
      this.name(side);
      const p = side.by.point(centre), at = iso(p.x, p.y);
      this.aim(at.x, at.y);
      const start = performance.now(), check = () => {
        // The last picture of the turn stays until the land is there, at least coarse. Turned soon after
        // opening a big city, that takes a moment longer.
        const waited = performance.now() - start;
        if (!side.settled() && !(waited > 300 && side.covered()) && waited < 8000) return;
        this.events.off('postupdate', check);
        requestAnimationFrame(() => arrive());
      };
      this.events.once('postupdate', () => this.events.on('postupdate', check));
      await playing;
      if (PHONE) { await arrived; from.destroy(); this.pictures.spans.keep(this.scenery.roadBridges, this.turn); this.sides[from.by.turn] = undefined; this.making.delete(from.by.turn); }
    } finally { this.turning = this.pictures.hurry = false; this.awaited = undefined; this.labels.show(true); this.agents.show(true); }
    const { again } = this;
    this.again = undefined;
    if (again) await this.rotate(again);
  }

  // New buildings not finished yet: the live turn leaves them out.
  private unbuilt(): Set<string> {
    return new Set([...this.growth.works.values()].filter(w => w.kind === 'new' || w.since).flatMap(w => this.view.sites.filter(s => s.id === w.id)).map(({ rect: r }) => (r.x + r.w / 2).toFixed(2) + ',' + (r.y + r.h / 2).toFixed(2)));
  }

  // ---------- camera ----------

  // Pixels of the picture under the panels beside the city (ui/sides.ts). They never move it; only what is looked for is put
  // in the middle of what is still open, this far from the picture's own.
  covered = { left: 0, right: 0 };
  readonly dense = DENSE; // of them for each of the page's
  private get aside(): number { return (this.covered.left - this.covered.right) / 2; }
  private aim(x: number, y: number): void { const cam = this.cameras.main; cam.centerOn(x - this.aside / cam.zoom, y); }

  private setUpCamera(): void {
    const cam = this.cameras.main;
    // Two fingers: nearer and farther, about the place between them, which they also carry along.
    this.input.addPointer(1);
    const fingers = () => [this.input.pointer1, this.input.pointer2].filter(q => q.isDown);
    this.input.on('pointerdown', () => { if (fingers().length === 2) this.pinched = true; });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.turning) return;
      const [a, b] = fingers();
      if (a && b) {
        const other = p === a ? b : a, was = p.prevPosition, apart = (q: { x: number; y: number }) => Math.hypot(q.x - other.x, q.y - other.y), moved = { x: (p.x - was.x) / 2, y: (p.y - was.y) / 2 };
        this.unfollow();
        cam.scrollX -= moved.x / cam.zoom; cam.scrollY -= moved.y / cam.zoom;
        if (apart(was) > 1) this.zoomAt((p.x + other.x) / 2, (p.y + other.y) / 2, cam.zoom * apart(p) / apart(was));
        return;
      }
      if (!p.isDown) { this.point(p); return; }
      if (p.getDistance() < SLIP) return; // a click, so far
      this.input.setDefaultCursor('grabbing');
      this.unfollow();
      cam.scrollX -= (p.x - p.prevPosition.x) / cam.zoom;
      cam.scrollY -= (p.y - p.prevPosition.y) / cam.zoom;
      this.keepIn();
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      this.input.setDefaultCursor('grab');
      if (!this.turning && !this.pinched && p.getDistance() < SLIP) this.pickAt(p.x, p.y);
      if (!fingers().length) this.pinched = false;
    });
    this.input.setDefaultCursor('grab');
    this.input.keyboard?.on('keydown-ESC', () => { this.pick(undefined); if (this.followed) this.follow(undefined); });
    this.input.keyboard?.on('keydown-W', () => this.followNext());
    this.input.keyboard?.on('keydown-V', () => { if (!this.turning) this.seeStreets(); });
    this.input.on('wheel', (p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
      if (!this.turning) this.zoomAt(p.x, p.y, cam.zoom * Math.exp(-dy * 0.0015));
    });
    this.input.keyboard?.on('keydown-Q', () => void this.rotate(-1));
    this.input.keyboard?.on('keydown-E', () => void this.rotate(1));
    this.input.keyboard?.on('keydown-F', () => { if (!this.turning) this.fit(); });
  }

  private pinched = false; // two fingers were down: what follows is no click
  // A hand over what can be clicked, looked up a few times a second.
  private pointed = 0;
  private point(p: Phaser.Input.Pointer): void {
    if (this.time.now - this.pointed < 60) return;
    this.pointed = this.time.now;
    const at = this.cameras.main.getWorldPoint(p.x, p.y);
    this.input.setDefaultCursor(this.agents.hit(at.x, at.y) || this.cars?.hit(at.x, at.y) || this.sides[this.turn]!.at(at.x, at.y) ? 'pointer' : 'grab');
  }

  private keepIn(): void { // the middle of the view stays over the land
    const cam = this.cameras.main, side = this.sides[this.turn]!, { width, height } = side.by.size, x = cam.scrollX + cam.width / 2 + this.aside / cam.zoom, y = cam.scrollY + cam.height / 2, t = tileAt(x, y);
    const p = iso(Phaser.Math.Clamp(t.x, 0, width), Phaser.Math.Clamp(t.y, 0, height));
    cam.scrollX += p.x - x; cam.scrollY += p.y - y;
  }

  zoomAt(sx: number, sy: number, wish: number): void {
    this.glide = undefined;
    const cam = this.cameras.main, zoom = Phaser.Math.Clamp(wish, this.minZoom, MAX_ZOOM), by = 1 / cam.zoom - 1 / zoom;
    cam.scrollX += (sx - cam.width / 2) * by;
    cam.scrollY += (sy - cam.height / 2) * by;
    cam.setZoom(zoom);
    this.keepIn();
  }

  // Look at a place: tiles as the plan has them.
  look(x: number, y: number, zoom: number): void {
    const p = this.sides[this.turn]!.by.point({ x, y }), at = iso(p.x, p.y);
    this.cameras.main.setZoom(Phaser.Math.Clamp(zoom, this.minZoom, MAX_ZOOM));
    this.aim(at.x, at.y);
  }

  // ---------- for the interface (ui/desk.ts) ----------

  get city(): CityView { return this.view; }
  get isReady(): boolean { return this.ready; }
  get isTurning(): boolean { return this.turning; }
  get seesStreets(): boolean { return this.streets; }
  get showsCard(): boolean { return this.card.isOpen; }
  // Today's events, what is on first; looked up once a minute (ui/today.ts).
  get today(): readonly Happening[] {
    const minute = Math.floor(this.now().getTime() / 6e4), { view } = this;
    if (this.happening?.view !== view || this.happening.minute !== minute) this.happening = { view, minute, list: todayIn(view, this.terrain, this.now(), this.scenery.bare) };
    return this.happening.list;
  }
  private happening?: { view: CityView; minute: number; list: Happening[] };
  get clock(): number { return this.now().getTime(); }
  get hour(): number { return this.when().hour; }
  get busy(): boolean { return [...this.agents.all.values()].some(a => a.busy); }
  get followedName(): string | undefined { return this.followed && this.calls(this.followed); }
  private calls(a: Agent): string { return a.look.who; }
  // What the one who plays this agent is called, or else what kind it is.
  callOf(key: string, type: string): string { return this.agents?.all.get(key)?.look.who ?? nameOf(type); }

  // Everybody here: where, in tiles, and what they say.
  people(): { key: string; name: string; kind: string; colour: string; at: { x: number; y: number }; tone: Agent['tone']; text: string }[] {
    return [...this.agents.all.values()].filter(a => !a.isLeaving).map(a => ({ key: a.look.key, name: this.calls(a), kind: kindOf(a), colour: colourOf(a), at: a.pos, tone: a.tone, text: a.bubble.replace(/^✋ /, '') + (a.note && `, ${a.note}`) }));
  }
  // What's on screen and not under a panel, in the pixels of this side's picture.
  window(): { left: number; right: number; top: number; bottom: number } {
    const { midPoint: m, width, height, zoom } = this.cameras.main, w = width / zoom / 2, h = height / zoom / 2;
    return { left: m.x - w + this.covered.left / zoom, right: m.x + w - this.covered.right / zoom, top: m.y - h, bottom: m.y + h };
  }
  zoomBy(k: number): void { const cam = this.cameras.main; if (this.ready && !this.turning) this.zoomAt(cam.width / 2 + this.aside, cam.height / 2, cam.zoom * k); }
  // While a sheet lies over the city, keys and clicks are not for it.
  listen(on: boolean): void { this.input.enabled = on; if (this.input.keyboard) { this.input.keyboard.enabled = on; this.input.keyboard.resetKeys(); } }

  // Go to somebody, a building, a station or a place in tiles. `keep`: at the zoom it has.
  goTo(to: { agent?: string; site?: string; station?: number; at?: { x: number; y: number } }, keep = false): void {
    if (!this.ready || this.turning) return;
    if (to.agent) { const a = this.agents.all.get(to.agent); if (a) this.follow(a); return; }
    this.unfollow();
    this.glide = undefined;
    const { view } = this, site = view.sites.find(s => s.id === to.site), stop = to.station === undefined ? undefined : view.stations[to.station], rect = site?.rect ?? stop?.rect;
    const at = rect ? { x: (rect.x + rect.w / 2) * CELL, y: (rect.y + rect.h / 2) * CELL } : to.at;
    if (!at) return;
    this.look(at.x, at.y, keep ? this.cameras.main.zoom : Math.max(this.cameras.main.zoom, 0.8 * DENSE));
    this.keepIn();
    if (site) this.pick(site.id);
    if (stop) { const i = this.scenery.stations.findIndex((p, i) => isHouse(p.id) && this.stationOf(i) === to.station); if (i >= 0) this.pick(pieceKey(this.scenery.stations[i]!)); }
  }

  // All of the city's islands.
  fit(): void {
    this.unfollow();
    const { by } = this.sides[this.turn]!, cam = this.cameras.main, whole = by.size;
    const box = (rects: { x: number; y: number; w: number; h: number }[]) => {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const r of rects) {
        x0 = Math.min(x0, iso(r.x, r.y + r.h).x); x1 = Math.max(x1, iso(r.x + r.w, r.y).x);
        y0 = Math.min(y0, iso(r.x, r.y).y); y1 = Math.max(y1, iso(r.x + r.w, r.y + r.h).y);
      }
      return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, zoom: Math.min((cam.width - this.covered.left - this.covered.right) / (x1 - x0), cam.height / (y1 - y0)) };
    };
    this.minZoom = box([{ x: 0, y: 0, w: whole.width, h: whole.height }]).zoom * 0.9;
    const { cols, isle } = this.view, land = [...isle.keys()].filter(i => isle[i]! >= 0).map(i => by.rect({ x: i % cols * CELL, y: Math.floor(i / cols) * CELL, w: CELL, h: CELL }));
    const all = box(land.length ? land : [{ x: 0, y: 0, w: whole.width, h: whole.height }]);
    cam.setZoom(Phaser.Math.Clamp(all.zoom * 0.96, this.minZoom, DENSE));
    this.aim(all.x, all.y);
  }
}
