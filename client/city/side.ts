// A new city as seen from one of its four sides: everything the page draws of it. Turning the
// view makes the next side and takes this one away (client/city/scene.ts).
import * as Phaser from 'phaser';
import { addPixels, PLAIN } from './sheets.ts';
import { paintsFast, type Painter } from './painter.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { carriedLook, GARDEN, type Scenery } from '../../shared/city/scenery.ts';
import { Turn, TurnedTerrain, TURN_OF } from '../../shared/city/turned.ts';
import { HYDRANT_PICTURES } from '../../shared/city/hydrants.ts';
import { LAMP_UP, signalPiece } from '../../shared/city/signals.ts';
import { airportLook, LARGE, plantedOf, putOf } from '../../shared/city/airportWorks.ts';
import { pieceKey } from '../../shared/city/stations.ts';
import type { CityView, ViewSite } from '../../shared/city/view.ts';
import { pavedOf, type Harbour } from '../../shared/harbour.ts';
import { crossingKey, type Crossing } from '../../shared/modernBridges.ts';
import { pictureKey } from '../../shared/modernLooks.ts';
import { layOutPlot, type Spot } from '../../shared/plotLayout.ts';
import type { Street } from '../../shared/modernRoads.ts';
import { mixColor, type Light } from '../../shared/daylight.ts';
import { noise } from '../../shared/noise.ts';
import type { Terrain } from '../../shared/terrain.ts';
import type { Rect } from '../../shared/town.ts';
import { drawDepot } from '../depot.ts';
import { drawHarbour, type HarbourView } from '../harbour.ts';
import { free, type HillPictures } from '../hills.ts';
import { showHills } from './showHills.ts';
import { depthOf, iso, tileAt, TILE_W } from '../iso.ts';
import { drawModernBridges, type ModernBridgesView } from '../modernBridges.ts';
import { originOf, place } from '../modernBuildings.ts';
import { drawModernFence } from '../modernStructures.ts';
import { airportLamps } from './airportLamps.ts';
import { NATURE_ATLAS } from '../nature.ts';
import { levelCrossings } from '../../shared/city/levelCrossings.ts';
import type { Flats } from './flats.ts';
import { HIGH } from '../../shared/city/flyover.ts';
import { drawFlyover } from './flyover.ts';
import { seaBridgeKey, type SeaBridge } from '../../shared/city/seaBridges.ts';
import { deckAt, liftOf, WIDE, type RoadBridge } from '../../shared/city/roadBridges.ts';
import { roadBridgeId, type Piece } from './roadSpans.ts';
import { drawSeaBridge } from './seaBridge.ts';
import { inkable, lampLights, lightLamps, puddle, shade, signalLight, through, type Windows } from './night.ts';
import type { Pictures } from './pictures.ts';
import { Allowance, showing, type Snow, type StreetLayer } from './snow.ts';
import { surfaceOf } from '../../shared/city/parking.ts';
import { partsOf, PARTS } from '../../shared/city/parkingParts.ts';
import { Structures, type Standing } from './structures.ts';
import type { FairyLights } from './fairyLights.ts';
import type { Growth, Work } from './growth.ts';
import type { Eyes } from './agent.ts';
import type { CrewJob } from '../builders.ts';
import { SQUARE, STEP, type Changed, type Plants } from './worker.ts';
import { country, sideways, type Flyover } from '../../shared/city/flyover.ts';
import { snowStrip, type Band, type Row } from './snowStrips.ts';
import { WHITE } from './treeSnow.ts';

const WET = 0x9ea8b6, PUDDLES = 0.3; // a wet street's colour; streets with a puddle
const FLAT = -2; //        streets and everything else lying on the ground
const GROUND = -10;
const BARE = 0.15; //      with more snow than this a square without any isn't shown
const FAR = 0.4; //        zoomed out past this, trees and hills are part of the ground's picture
export const COARSEST = 16; //    world pixels a pixel: the whole world, always there while the rest arrives
const SQUARES = 90; //     kept, a megabyte each
const PATCH = 24; //       tiles a side: trees come and go in patches
const FEW = 0.75; //       zoomed out past this, no grass or flowers
const RING = 0.6; // tiles the outline of what's picked lies outside its land
export const UP = CELL * TILE_W * Math.sqrt(3 / 8); // pixels a road cell's height comes to
const DECK_UP = 0.5 * UP; // pixels a raised road stands up, as the town's flyovers

export type Dig = { cells: number[]; old: Scenery }; // a stretch of street with road works, and the streets as they were
export type World = { view: CityView; terrain: Terrain; scenery: Scenery; flats: Flats; plants: Plants; names: string[] };
type Ask = (square: { key: string; turn: number; scale: number; cx: number; cy: number; far: boolean; snow?: 'too' | 'only' }) => void;
type Square = { image: Phaser.GameObjects.Image; snow?: Phaser.GameObjects.Image[]; used: number; far: boolean; scale: number }; // snow: white over it

// Pictures of land that more than one side shows, by how many others: they go with the last.
const shared = new Map<string, number>();
const AROUND = 140; // pixels: as far as what stands or lies on a piece of land reaches out of it
type Place = { left: number; right: number; top: number; bottom: number };
// Where these pieces of land are in the picture of a side, and whether one of them reaches into a square of it.
export const placesOn = (by: Turn, land: Changed['ground']): Place[] => land.map(b => {
  const at = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => { const p = by.point({ x: x!, y: y! }); return iso(p.x, p.y); }), xs = at.map(p => p.x), ys = at.map(p => p.y);
  return { left: Math.min(...xs) - AROUND, right: Math.max(...xs) + AROUND, top: Math.min(...ys) - AROUND, bottom: Math.max(...ys) + AROUND };
});
export const inSquare = (places: Place[], x: number, y: number, size: number): boolean => places.some(b => b.left < x + size && b.right > x && b.top < y + size && b.bottom > y);

const LIGHTS = ['red', 'green'] as const;
export const tilesOf = (r: Rect): Rect => ({ x: r.x * CELL, y: r.y * CELL, w: r.w * CELL, h: r.h * CELL });
export const isCarried = (s: ViewSite) => s.use === 'yard' || s.use === 'structure' || s.use === 'depot' || s.kind === GARDEN;
// A car park is dirt or paved like the road in front. Its ground lies flat, and what stands on it comes with it.
const asRoad = (s: Standing, look: ReturnType<typeof surfaceOf>): Standing => ({ ...s, design: look(s.design, s.rect, s.turn) });
const withParts = (s: Standing): Standing[] => s.design in PARTS ? [{ ...s, flat: true }, ...partsOf(s.design, s.rect, s.turn).map((p, n) => ({ id: `${s.id}#${n}`, turn: s.turn, ...p }))] : [s];
const standing = (s: ViewSite): Standing => ({ id: s.id, design: s.design, turn: TURN_OF[s.front], rect: tilesOf(s.rect) });
// Of its airport: what stands, goes up and is taken down now, its trees and its floodlights.
const airportOf = ({ airport: a, world }: CityView): Standing[] => a?.now ? [...[...a.now.standing, ...a.now.jobs.map(j => j.piece)].map(p => putOf(a, p, airportLook(world.seed).id)), ...plantedOf(a)] : [];
export const standingOf = ({ view, scenery }: Pick<World, 'view' | 'scenery'>, look = surfaceOf(scenery.streets, view.cols)): Standing[] => [
  ...view.sites.filter(s => !isCarried(s)).flatMap(s => withParts(asRoad(standing(s), look))),
  ...airportOf(view),
  ...scenery.stations.flatMap(s => withParts(asRoad({ id: pieceKey(s), design: s.id, turn: s.turn, rect: s.rect, over: !!s.over }, look))),
  // Each signal stands there in both its lights, one of them showing (signal()).
  ...scenery.signals.flatMap((s, i) => LIGHTS.map(light => { const { id, turn } = signalPiece({ facing: s.facing, light }); return { id: `signal-${i}-${light}`, design: id, turn, rect: { x: s.x - 0.25, y: s.y - 0.25, w: 0.5, h: 0.5 } }; })),
];

// The land from each side, worked out once: it stays when the city grows.
const turned = new WeakMap<Terrain, TurnedTerrain[]>();
function turnedOnce(terrain: Terrain, by: Turn): TurnedTerrain {
  let four = turned.get(terrain);
  if (!four) turned.set(terrain, four = []);
  return four[by.turn] ??= new TurnedTerrain(terrain, by);
}

// The level crossings as painted: the canvas, and where each cell of it lies, in this side's pixels.
export type Decks = { canvas?: HTMLCanvasElement; cuts: { x: number; y: number; w: number; h: number; at: [number, number, number, number] }[] };

// A ground picture with the snow that lies on it now.
export function snowy(ground: HTMLCanvasElement, snow: { from: HTMLCanvasElement; alpha: number }[] = []): HTMLCanvasElement {
  if (!snow.length) return ground;
  const c = Object.assign(document.createElement('canvas'), { width: ground.width, height: ground.height }), pen = c.getContext('2d', PLAIN)!;
  pen.drawImage(ground, 0, 0);
  for (const { from, alpha } of snow) { pen.globalAlpha = alpha; pen.drawImage(from, 0, 0, c.width, c.height); }
  return c;
}

// What stood where a crew works now, and its parts; a car park as the road in front was then.
export function stood(w: Work, cols: number): Standing[] {
  const was: Standing | undefined = w.station?.was ? { ...w.station.was, id: w.id, design: w.station.was.id } : w.was && standing(w.was);
  return was ? withParts(w.old ? asRoad(was, surfaceOf(w.old.streets, cols)) : was) : [];
}

const LAYERS: readonly StreetLayer[] = ['first', 'second', 'lanes', 'both']; // of the snow on a street (snow.ts)

export class Side {
  readonly epoch: number; // which picture of the city this is: it's made anew as the city grows
  readonly by: Turn;
  readonly structures: Structures;
  private readonly layer: Phaser.GameObjects.Layer; // everything of this side, to hide in one go
  private readonly painter: Painter | undefined;
  private waiting = 0;
  private readonly scene: Phaser.Scene;
  private readonly world: World;
  private readonly ask: Ask;
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private hills: Phaser.GameObjects.Image[] = [];
  private readonly squares = new Map<string, Square>();
  private readonly asked = new Set<string>();
  private readonly patches = new Map<string, Int32Array>();
  private readonly grown = new Map<string, Phaser.GameObjects.Image[]>();
  private readonly textures: string[] = [];
  private readonly size: { width: number; height: number };

  constructor(scene: Phaser.Scene, world: World, pictures: Pictures, turn: number, ask: Ask, growth: Growth, epoch: number, digs: readonly Dig[] = []) {
    this.scene = scene; this.world = world; this.ask = ask; this.epoch = epoch;
    const { view, scenery } = world;
    this.by = new Turn(turn, view.width, view.height);
    this.size = this.by.size;
    this.layer = scene.add.layer();
    this.painter = paintsFast(this.layer);
    this.mark = scene.add.graphics().setDepth(FLAT + 0.95).setData('light', 1);
    this.objects.push(this.mark);
    this.structures = new Structures(scene, pictures, this.by, FLAT, new Map(view.sites.filter(s => s.use !== 'station').map(s => [s.id, tilesOf(s.rect)])), scenery.track);
    const terrain = turnedOnce(world.terrain, this.by), laying = growth.works.get('streets'), all = standingOf(world);
    const step = (go: () => void) => { this.steps.push(go); }, chunks = <T>(list: T[], n: number, go: (part: T[]) => void) => { for (let i = 0; i < list.length; i += n) step(() => go(list.slice(i, i + n))); };
    chunks(all, 200, part => { for (const s of part) this.structures.add(s); });
    step(() => this.structures.start([...growth.works.values()].filter(w => w.station || w.air || view.sites.some(s => s.id === w.id)).map(w => { const site = view.sites.find(s => s.id === w.id), quick = !w.since && !!site && !!w.was && w.was.design !== site.design && ![site, w.was].some(s => isCarried(s) || s.use === 'parking'), old = w.since ? site?.was : quick ? w.was : undefined; return { id: w.id, fresh: w.kind === 'new', big: w.air ? w.air === 'new' && w.seconds >= LARGE : !!w.since || quick, ...(w.air ? { takes: w.seconds } : {}), ...(quick ? { quick: w.seconds } : {}), was: this.stood(w), ...(old ? { old: { id: w.id, design: old.design, turn: TURN_OF[old.front], rect: tilesOf(old.rect) } } : {}) }; })));
    const worked = new Set([...laying?.cells ?? [], ...digs.flatMap(d => d.cells)]);
    chunks(scenery.streets, 150, part => this.streets(scenery, part, worked.size ? { cells: worked, into: this.laid.now } : undefined));
    for (const { cells, old } of digs) step(() => { const part = new Set(cells); this.streets(old, old.streets.filter(s => part.has(s.cy * view.cols + s.cx)), { cells: part, into: this.laid.before }); });
    if (laying?.old) step(() => this.streets(laying.old!, laying.old!.streets, { cells: new Set(laying.cells), into: this.laid.before }));
    for (const f of scenery.flyovers) step(() => this.flyover(f));
    step(() => this.levelCrossings());
    for (const b of scenery.seaBridges) step(() => this.seaBridge(b));
    for (const b of scenery.roadBridges) step(() => this.roadBridge(b, pictures));
    // While a crew rebuilds one, the old one stands where they haven't got to yet.
    for (const [id, w] of growth.works) if (w.span?.was) step(() => { this.seaBridge(w.span!.was!, this.over.before); this.was.set(id, seaBridgeKey(w.span!.was!)); });
    chunks(view.sites.filter(isCarried), 4, part => this.carried(part));
    step(() => this.landings(pictures));
    if (scenery.airport) step(() => { const lit = airportLamps(scene, scenery.airport!, this.by, FLAT); if (lit) { this.lamps.push(...lit.high); this.field = lit.ground; this.objects.push(lit.ground); this.shineField(); } });
    step(() => this.signals(scenery));
    if (scenery.harbour) step(() => {
      const older = growth.works.get('harbour')?.old?.harbour;
      if (older) { const h = this.harbour(older); this.before = new Set([...pavedOf(h, true), ...h.frontage.map(r => `${r.x},${r.y}:dock`)]); }
      this.port = drawHarbour(scene, this.harbour(scenery.harbour!), terrain, FLAT, true);
      this.objects.push(...this.port.objects);
    });
    for (const b of scenery.bridges) step(() => {
      this.deckSnow(b);
      const span = drawModernBridges(scene, [this.bridge(b)], terrain, this.size, FLAT);
      span.update(0);
      this.spans.set('bridge:' + crossingKey(b), span);
      this.objects.push(...span.objects, ...[...span.tiles.values()].flat() as Phaser.GameObjects.GameObject[]);
    });
    step(() => this.sortPlants());
    // The whole world, coarse, before anything else.
    step(() => this.need(COARSEST, { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity }, true, 0));
  }

  // Draw it, all at once or a bit at a time: true once it's all there.
  private readonly steps: (() => void)[] = [];
  draw(budget = Infinity): boolean {
    const start = performance.now(), done = inkable(this.scene);
    while (this.steps.length && performance.now() - start < budget) this.steps.shift()!();
    done();
    this.adopt();
    if (this.steps.length) return false;
    lightLamps(this.lamps, this.light);
    this.glows(this.light.glow);
    this.soak();
    return true;
  }

  // ---------- what's going up ----------

  private port?: HarbourView;
  private readonly spans = new Map<string, ModernBridgesView>(); // by work id
  private readonly over = { now: new Map<string, Phaser.GameObjects.Image[][]>(), before: new Map<string, Phaser.GameObjects.Image[][]>() }; // the railway's sea bridges, by length
  private readonly crossings = new Map<string, Piece[]>(); // the road bridges over the sea, by work id
  private readonly was = new Map<string, string>(); // by work id: the old one it takes the place of
  private before?: Set<string>; //  what an older, smaller harbour had
  private readonly laid = { now: new Map<number, Phaser.GameObjects.Image[]>(), before: new Map<number, Phaser.GameObjects.Image[]>() };
  private readonly yards = new Map<string, Phaser.GameObjects.GameObject[]>();

  // This piece of the city is this far along, 0 to 1.
  build(w: Work, p: number, time: number): void {
    if (w.id === 'streets') w.cells!.forEach((cell, i) => this.pave([cell], p * w.cells!.length > i + 0.5 || p >= 1));
    // Each stands once the crew has been at it for a while.
    else if (w.id === 'hydrants') w.cells!.forEach((cell, i) => this.hydrants.get(cell)?.setVisible(p >= 1 || p * w.cells!.length > i + 0.7));
    else if (w.id === 'harbour') this.port?.build(p, this.before);
    else if (w.id.startsWith('bridge:')) this.spans.get(w.id)?.build(this.span(w.id), p);
    else if (w.id.startsWith('span:')) {
      // From both shores at once, till they meet.
      const all = this.crossings.get(w.id) ?? [], on = (i: number) => p >= 1 || p > (Math.min(i, all.length - 1 - i) + 0.5) * 2 / (all.length + 1);
      all.forEach((piece, i) => { for (const o of piece.images) o.setVisible(on(i)); for (const o of piece.lamps) { const lit = on(i) ? o.getData('pool') ? 0.42 : 0.95 : 0; if (o.getData('light') !== lit) lightLamps([o.setData('light', lit)], this.light); } });
    }
    else if (w.id.startsWith('sea:')) {
      const put = (lengths: Phaser.GameObjects.Image[][] | undefined, on: (at: number) => boolean) => lengths?.forEach((list, i) => { for (const o of list) o.setVisible(on((i + 0.5) / lengths.length)); });
      put(this.over.now.get(w.id), at => p >= at || p >= 1); put(this.over.before.get(this.was.get(w.id) ?? ''), at => p < at);
    }
    else {
      if (w.air === 'gone') { if (p < 1) this.structures.build(w.id, Math.min(0.999, 1 - p), time, this.light.tint); else this.structures.have(w.id, false); return; } // taken down, from the top
      this.structures.build(w.id, p, time, this.light.tint);
      const parts = this.yards.get(w.id);
      if (parts && w.kind === 'new') parts.forEach((o, i) => (o as Phaser.GameObjects.Image).setVisible(p > 0.15 + 0.7 * i / parts.length));
    }
  }

  // These street cells as they are now, or as they were.
  pave(cells: number[], done: boolean): void {
    for (const cell of cells) {
      for (const o of this.laid.now.get(cell) ?? []) if (!this.puddles.includes(o)) o.setVisible(done);
      for (const o of this.laid.before.get(cell) ?? []) if (!this.puddles.includes(o)) o.setVisible(!done);
    }
  }
  // The new street there, but only what lies inside this outline (tiles, as this side has them): one of its lanes.
  half(cells: number[], outline: { x: number; y: number }[], name: string): Phaser.GameObjects.Image[] {
    return cells.flatMap(cell => {
      const road = this.laid.now.get(cell)?.find(o => this.roads.includes(o));
      if (!road) return [];
      const key = `${name}:${this.epoch}:${this.by.turn}:${cell}`, { frame } = road, { width, height } = frame;
      if (!this.scene.textures.exists(key)) {
        const t = this.scene.textures.createCanvas(key, width, height)!, pen = t.context;
        this.textures.push(key);
        pen.beginPath();
        for (const p of outline) { const q = iso(p.x, p.y); pen.lineTo((q.x - road.x) / road.scaleX + road.originX * width, (q.y - road.y) / road.scaleY + road.originY * height); }
        pen.closePath(); pen.clip();
        pen.drawImage(frame.source.image as CanvasImageSource, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight, frame.x, frame.y, frame.cutWidth, frame.cutHeight);
        t.refresh();
      }
      return [this.scene.add.image(road.x, road.y, key).setOrigin(road.originX, road.originY).setScale(road.scaleX, road.scaleY).setDepth(road.depth + 0.02).setVisible(false)];
    });
  }
  get cols(): number { return this.world.view.cols; }

  private stood(w: Work): Standing | undefined { return stood(w, this.world.view.cols)[0]; }

  // Where its builders are now, and at what.
  job(w: Work, p: number): CrewJob | null {
    const { cols, sites } = this.world.view;
    if (w.id === 'streets') { const i = w.cells![Math.min(w.cells!.length - 1, Math.floor(p * w.cells!.length))]!; return { ...this.by.tile({ x: i % cols * CELL + 1, y: Math.floor(i / cols) * CELL + 1 }), task: 'lay' }; }
    if (w.id === 'hydrants') {
      const post = this.world.scenery.streets.find(s => s.cy * cols + s.cx === w.cells![Math.min(w.cells!.length - 1, Math.floor(p * w.cells!.length))]!)?.props.find(q => q.id === HYDRANT_PICTURES[0]);
      return post ? { ...this.by.tile({ x: Math.floor(post.x), y: Math.floor(post.y) }), task: 'build' } : null;
    }
    if (w.id === 'harbour') return this.port?.crewJob(p, this.before) ?? null;
    if (w.id.startsWith('bridge:')) return this.spans.get(w.id)?.crewAt(this.span(w.id), p) ?? null;
    if (w.id.startsWith('span:')) {
      const b = this.world.scenery.roadBridges.find(b => roadBridgeId(b) === w.id); if (!b) return null;
      const first = Math.max(2, Math.round(b.wet[0] / b.long * (b.line.length - 1)) - 3), q = this.by.point(b.line[Math.min(first, Math.floor(p * b.line.length / 2) + 2)]!); // no further than the shore
      return { x: Math.floor(q.x), y: Math.floor(q.y), task: 'build' };
    }
    if (w.span) { const { line } = w.span.now, q = this.by.point(line[Math.min(line.length - 1, Math.max(0, Math.floor(p * line.length)))]!); return { x: Math.floor(q.x), y: Math.floor(q.y), task: 'lay' }; }
    const at = this.structures.spots(w.id, p);
    if (at) return { ...at.middle, task: 'build', spots: at.spots };
    const site = sites.find(s => s.id === w.id), r = site && this.by.rect(tilesOf(site.rect));
    return r ? { x: r.x + r.w - 1, y: r.y + r.h - 1, task: 'build' } : null;
  }

  private span(id: string): string { const b = this.world.scenery.bridges.find(b => 'bridge:' + crossingKey(b) === id); return b ? crossingKey(this.bridge(b)) : ''; }

  // ---------- people, who stay as the city turns ----------

  // Move them to this side's layer.
  take(objects: Phaser.GameObjects.GameObject[]): void { if (objects.length) this.layer.add(objects); }
  // The same for what never moves again, which is painted with less work (painter.ts).
  private keep(objects: Phaser.GameObjects.GameObject[]): void { if (this.painter) for (const o of objects) this.painter.put(o, true); else this.layer.add(objects); }
  get list(): Phaser.GameObjects.Layer { return this.layer; }
  // Buildings with somebody at work, and where their doors are (tiles as the plan has them).
  busy = new Map<string, { door: { x: number; y: number }; luck: number }>();

  // `up`: pixels above the ground.
  eyes(up: (p: { x: number; y: number }, heading: { x: number; y: number }) => number): Eyes {
    const { by } = this;
    return {
      turn: d => by.step(d),
      at: (p, heading) => { const q = by.point(p), at = iso(q.x, q.y); return { x: at.x, y: at.y - up(p, heading), depth: Math.floor(q.x) + Math.floor(q.y) + 0.5 }; },
    };
  }

  // ---------- day and night ----------

  private glows(glow: number): void { for (const b of this.spans.values()) b.update(glow); this.port?.update(0, glow); }
  private readonly lamps: Phaser.GameObjects.Image[] = [];
  private readonly roads: Phaser.GameObjects.Image[] = []; //   darker when wet
  private readonly puddles: Phaser.GameObjects.Image[] = [];
  private light: Light = { phase: 'day', tint: 0xffffff, glow: 0 };
  setLight(light: Light): void {
    if (light.tint === this.light.tint && light.glow === this.light.glow && light.wet === this.light.wet) return;
    this.light = light;
    for (const o of this.layer.list) shade(o, light.tint);
    this.soak();
    lightLamps(this.lamps, light);
    this.shineField();
    this.glows(light.glow);
  }

  private field?: Phaser.GameObjects.Container; // the airport's lamps on the ground
  private shineField(): void { this.field?.setVisible(this.light.glow > 0.02).setAlpha(this.light.glow); }

  // The streets after rain: darker, and with puddles.
  private soak(): void {
    const { tint, wet = 0 } = this.light, road = through(tint, mixColor(0xffffff, WET, wet));
    if (wet) for (const r of this.roads) r.setTint(road);
    for (const p of this.puddles) p.setVisible(wet > 0.05).setAlpha(wet);
  }

  // Snow along the sides of the streets in view. A street that is still being laid has none till it lies there.
  private readonly drifts = new Map<Phaser.GameObjects.Image, (Phaser.GameObjects.Image | undefined)[]>();
  private snowed = false;
  private snowOn(snow: Snow, view: { left: number; top: number; right: number; bottom: number }): void {
    if (!snow.amount && !this.snowed) return;
    this.snowed = snow.amount > 0;
    const { whole, shows: [first, second] } = snow;
    for (const r of this.roads) {
      const w = r.displayWidth, h = r.displayHeight, seen = this.snowed && r.active && r.visible && r.x + w > view.left && r.x - w < view.right && r.y + h > view.top && r.y - h < view.bottom;
      let lies = this.drifts.get(r);
      if (!seen) { if (lies) for (const i of lies) if (i?.visible) i.setVisible(false); continue; }
      if (!lies) this.drifts.set(r, lies = LAYERS.map(() => undefined));
      const one = whole && r.alpha === 1 && (!!lies[3] || this.room.may()), shows = [one ? 0 : first, one ? 0 : second, snow.lanes(r.getData('cells') as number[]), one ? 1 : 0];
      for (let n = 0; n < 4; n++) {
        const show = shows[n]!;
        if (show > 0 && !lies[n] && this.room.may()) {
          const at = snow.beside(r, LAYERS[n]!);
          if (at) this.objects.push(lies[n] = this.scene.add.image(r.x, r.y, at.key, at.frame).setOrigin(r.originX, r.originY).setScale(r.scaleX, r.scaleY).setDepth(r.depth + 0.03).setData('light', 1));
        }
        const i = lies[n];
        if (i) showing(i, show > 0, show * r.alpha, snow.tint);
      }
    }
  }

  // Everything else snow lies on, each made when it is first seen white. cells: whose lanes the third layer is.
  private readonly lies: { box: { x0: number; y0: number; x1: number; y1: number }; make: (snow: Snow) => Phaser.GameObjects.Image[] | undefined; like?: Phaser.GameObjects.Image; cells?: number[]; made?: Phaser.GameObjects.Image[] | undefined; whole?: boolean }[] = []; // whole: both layers are one picture in it
  private known = false; // which pictures can hold snow
  private coverOn(snow: Snow, view: { left: number; top: number; right: number; bottom: number }): void {
    if (snow.amount && !this.known) for (const list of [this.objects, ...this.yards.values()]) for (const o of list) {
      const i = o as Phaser.GameObjects.Image;
      if (i.type !== 'Image' || !i.texture.key.includes('/')) continue;
      const holds = snow.holds(i);
      if (holds === undefined) return;
      this.known = true;
      if (!holds || this.lies.some(l => l.like === i)) continue;
      const x = i.x - i.displayOriginX * i.scaleX, y = i.y - i.displayOriginY * i.scaleY;
      this.lies.push({ box: { x0: x, y0: y, x1: x + i.displayWidth, y1: y + i.displayHeight }, like: i, make: s => s.onto(i) });
    }
    for (const l of this.lies) {
      const { box, like } = l, seen = snow.amount > 0 && like?.visible !== false && box.x1 > view.left && box.x0 < view.right && box.y1 > view.top && box.y0 < view.bottom;
      const whole = !!like && snow.whole;
      if (seen && l.made && l.whole !== whole && this.room.may()) { for (const i of l.made) i.destroy(); l.made = undefined; }
      if (seen && !l.made && this.room.may()) { l.made = l.make(snow); l.whole = whole; if (l.made) this.objects.push(...l.made); }
      if (!l.made) continue;
      const shows = l.cells ? [...snow.shows, snow.lanes(l.cells)] : snow.shows;
      l.made.forEach((i, n) => showing(i, seen && shows[n]! > 0, shows[n]! * (like?.alpha ?? 1), snow.tint));
    }
  }
  private strip(rows: Row[], bands: Band[], depth: number, lanes?: { across: [number, number]; cells: number[] }, like?: Phaser.GameObjects.Image): void {
    const xs = rows.map(r => r.x), ys = rows.map(r => r.y);
    this.lies.push({ box: { x0: Math.min(...xs) - 60, y0: Math.min(...ys) - 40, x1: Math.max(...xs) + 60, y1: Math.max(...ys) + 40 }, make: () => snowStrip(this.scene, rows, bands, lanes?.across, depth, this.textures), ...(lanes ? { cells: lanes.cells } : {}), ...(like ? { like } : {}) });
  }
  // A line on the plan as rows across a deck, turned to this side. up: pixels above the ground.
  private rows(line: { x: number; y: number }[], up: (i: number) => number): Row[] {
    const turned = line.map(p => this.by.point(p)); let at = 0;
    return turned.map((p, i) => {
      const s = sideways(turned, i), q = iso(p.x, p.y), d = iso(s.x, s.y);
      if (i) at += Math.hypot(p.x - turned[i - 1]!.x, p.y - turned[i - 1]!.y);
      return { x: q.x, y: q.y - up(i), sx: d.x, sy: d.y, at };
    });
  }

  // ---------- pointing at things, and seeing past them ----------

  private readonly mark: Phaser.GameObjects.Graphics;
  // What's at this place on the map: a building by its picture, a yard by its land.
  at(x: number, y: number): string | undefined {
    const hit = this.structures.at(x, y);
    if (hit) return hit;
    const p = this.by.back(tileAt(x, y));
    return this.world.view.sites.find(s => { const r = tilesOf(s.rect); return isCarried(s) && p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h; })?.id;
  }

  // Is somebody who stands there out of sight, behind a building?
  hides(p: { x: number; y: number }): boolean { const q = this.by.point(p); return this.structures.covers(q, 2) || this.structures.covers(q, 14); }

  // Outline these pieces of land, and see through what stands in front of them. `streets`: past every tall building too.
  look(picked: { ids: string[]; rect: Rect } | undefined, streets: boolean): void {
    this.mark.clear();
    if (picked) {
      const r = this.by.rect(picked.rect), x = r.x - RING, y = r.y - RING, w = r.w + 2 * RING, h = r.h + 2 * RING, corners = [iso(x, y), iso(x + w, y), iso(x + w, y + h), iso(x, y + h)];
      this.mark.fillStyle(0xffd36a, 0.28).fillPoints(corners as Phaser.Math.Vector2[], true).lineStyle(3, 0xffd36a, 1).strokePoints(corners as Phaser.Math.Vector2[], true, true);
    }
    this.structures.seeThrough(picked?.ids ?? [], picked && this.by.rect(picked.rect), streets);
  }

  // Put what was just drawn on this side's layer, in the light there is.
  private adopt(): void {
    const { list } = this.scene.children as unknown as { list: Phaser.GameObjects.GameObject[] };
    const loose = list.filter(o => o.type !== 'Layer');
    if (!loose.length) return;
    if (this.light.tint !== 0xffffff) for (const o of loose) shade(o, this.light.tint);
    // Off the scene's own list all at once: Phaser would search and close up that list for every one of them. (Not sprites, which it also keeps elsewhere.)
    const off = new Set(loose.filter(o => o.type !== 'Sprite')), rest = list.filter(o => !off.has(o));
    list.length = 0; list.push(...rest);
    for (const o of off) o.displayList = null as unknown as Phaser.GameObjects.DisplayList;
    this.keep(loose); // none of it moves: what does comes by take()
  }

  show(on: boolean): void { this.layer.setVisible(on); }

  // ---------- streets, and the railway across them ----------

  private picture(id: string, turn: number, x: number, y: number, depth: number): Phaser.GameObjects.Image {
    const key = pictureKey(id, this.by.picture(turn)), o = originOf(this.scene, key), p = this.by.point({ x, y }), at = iso(p.x, p.y);
    const image = this.scene.add.image(at.x, at.y, key).setOrigin(o.originX / o.width, o.originY / o.height).setScale(0.5).setDepth(depth);
    this.objects.push(image);
    return image;
  }

  // `part`: which cells the crew is laying, their pictures kept in `into`. From an older scenery: only those.
  private streets(scenery: Scenery, streets: Street[], part?: { cells: Set<number>; into: Map<number, Phaser.GameObjects.Image[]> }): void {
    const { view } = this.world, only = scenery !== this.world.scenery;
    const over = new Set(scenery.flyovers.flatMap(f => f.cells));
    const depth = (x: number, y: number) => { const p = this.by.point({ x, y }); return Math.floor(p.x) + Math.floor(p.y); };
    for (const s of streets) {
      const cell = s.cy * view.cols + s.cx, from = this.objects.length;
      if (over.has(cell) || (only && !part?.cells.has(cell))) continue;
      const x = s.cx * CELL + 1.5, y = s.cy * CELL + 1.5, kind = s.upgrade?.kind, { id, turn } = s.piece;
      if (kind === 'arm') continue; // part of the roundabout's picture
      if (kind === 'divided') for (const side of [-CELL / 2, CELL / 2]) this.picture(id, turn, x + side * (turn % 2), y + side * (1 - turn % 2), FLAT + 0.3);
      else this.picture(id, turn, x, y, FLAT + (kind === 'ramp' ? 0.5 : 0.3));
      if (kind !== 'flyover') for (const r of this.objects.slice(from) as Phaser.GameObjects.Image[]) {
        this.roads.push(r.setData('cells', id.includes('roundabout') ? [-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => cell + dy * view.cols + dx)).filter(c => c !== cell) : [cell]));
      }
      if (!kind && noise(s.cx, s.cy, 611) < PUDDLES) {
        const p = this.by.point({ x: x + (noise(s.cx, s.cy, 612) - 0.5) * 1.3, y: y + (noise(s.cx, s.cy, 613) - 0.5) * 1.3 }), at = iso(p.x, p.y), size = 16 + 14 * noise(s.cx, s.cy, 614);
        const pool = this.scene.add.image(at.x, at.y, puddle(this.scene)).setDisplaySize(size, size / 2).setFlipX(noise(s.cx, s.cy, 615) < 0.5).setDepth(FLAT + 0.34).setVisible(false).setAlpha(0);
        this.puddles.push(pool); this.objects.push(pool);
      }
      if (kind === 'flyover') this.raised(x, y, 1 - turn % 2);
      for (const p of s.props) {
        const post = this.picture(p.id, p.turn, p.x, p.y, p.id === 'made-stop-line' ? FLAT + 0.35 : depth(p.x, p.y) + 0.2);
        if (p.id === HYDRANT_PICTURES[0] && !only) this.hydrants.set(cell, post);
        if (p.id.startsWith('roads-light') && !only) this.lamps.push(...lampLights(this.scene, post, this.by.picture(p.turn), p.id === 'roads-light-curved', FLAT + 0.9));
      }
      if (part?.cells.has(cell)) part.into.set(cell, this.objects.slice(from) as Phaser.GameObjects.Image[]);
    }
  }

  // The lit lamps of the signals that face you, for the night.
  private signals({ signals }: Scenery): void {
    signals.forEach((s, i) => {
      const p = this.by.point(s), to = this.by.step(s.facing), at = iso(p.x, p.y);
      for (const light of LIGHTS) {
        this.structures.have(`signal-${i}-${light}`, light === s.light);
        if (to.x + to.y > 0.1) { const lamp = signalLight(this.scene, at.x, at.y - LAMP_UP[light] * UP, light, p.x + p.y + 0.3).setData('light', light === s.light ? 1 : 0); this.lamps.push(lamp); this.signalLamps.set(i + light, lamp); }
      }
      this.showing.push(s.light);
    });
  }
  private readonly hydrants = new Map<number, Phaser.GameObjects.Image>(); // by their cell
  private readonly showing: ('red' | 'green')[] = [];
  private readonly signalLamps = new Map<string, Phaser.GameObjects.Image>();

  // What the signals show now.
  signal(lights: readonly ('red' | 'green')[]): void {
    lights.forEach((now, i) => {
      if (this.showing[i] === undefined || this.showing[i] === now) return;
      this.showing[i] = now;
      for (const light of LIGHTS) {
        this.structures.have(`signal-${i}-${light}`, light === now);
        const lamp = this.signalLamps.get(i + light)?.setData('light', light === now ? 1 : 0);
        if (lamp) lightLamps([lamp], this.light);
      }
    });
  }

  private flyover(f: Flyover): void {
    const made = drawFlyover(this.scene, f, this.by, DECK_UP * HIGH, FLAT, this.textures), pieces = made.slice(1), up = DECK_UP * HIGH, all = this.rows(f.line, i => f.line[i]!.z * up), n = all.length - 1;
    this.objects.push(...made);
    const rural = country(f), tall = (i: number) => 5 * Math.min(1, f.line[i]!.z / 0.2);
    pieces.forEach((piece, k) => {
      const from = Math.round(n * k / pieces.length), rows = all.slice(from, Math.round(n * (k + 1) / pieces.length) + 1), mid = rows[rows.length >> 1]!, near = mid.sy > 0 ? 1 : -1;
      this.strip(rows, rural ? [{ from: -1.12, to: -0.5 }, { from: 1.12, to: 0.5 }] : [{ from: -near * 1.14, to: -near * 0.55 }, { from: near * 0.95, to: near * 0.5 }, ...[-1.5, 1.5].map(o => ({ from: o, to: o * 0.86, up: (i: number) => tall(from + i) }))],
        piece.depth + 0.0005, { across: rural ? [-0.9, 0.9] : [-1.1, near > 0 ? 0.95 : 1.1], cells: [f.cells[0]!] });
    });
  }

  // How deep in the picture somebody on a road bridge is, so far along it and so long: on its deck, behind what stands at its near side.
  onSpan(b: RoadBridge, s: number, long: number, deep: number): number {
    const last = b.line.length - 1, at = s / b.long * last, half = long / 2 / b.long * last, on = (this.crossings.get(roadBridgeId(b)) ?? []).filter(p => p.to >= at - half && p.from <= at + half);
    return on.length ? Math.max(Math.max(...on.map(p => p.deck)) + 0.03, Math.min(Math.min(...on.map(p => p.front)) - 0.05, deep)) : deep;
  }

  // How deep in the picture a ship is: before the bridges it is in front of, behind those it is behind or under. Between the
  // two halves of one that is open.
  afloat(at: { x: number; y: number }, way: { x: number; y: number }, long: number): number {
    const { by } = this, m = by.point(at), h = by.step(way), own = Math.floor(m.x) + Math.floor(m.y) + 0.5; let least = -Infinity, most = Infinity;
    for (const b of this.world.scenery.roadBridges) {
      const pieces = this.crossings.get(roadBridgeId(b)); if (!pieces) continue;
      const near = b.line.some((p, i) => i % 8 === 0 && Math.hypot(p.x - at.x, p.y - at.y) < long / 2 + 14); if (!near) continue;
      const opens = liftOf(b), hull = Array.from({ length: 9 }, (_, k) => { const s = (k / 4 - 1) * long / 2; return { x: m.x + h.x * s, y: m.y + h.y * s }; });
      for (const piece of pieces) for (let i = piece.from; i <= piece.to; i += 3) {
        const p = by.point(b.line[i]!);
        for (const q of hull) {
          const under = Math.hypot(p.x - q.x, p.y - q.y) < WIDE + 0.8;
          if (under && opens && piece.middle !== undefined) return piece.middle;
          if (!under && Math.abs(p.x - p.y - q.x + q.y) > 2.6) continue;
          if (under || q.x + q.y < p.x + p.y) most = Math.min(most, piece.deck); else least = Math.max(least, piece.front);
        }
      }
    }
    return Math.min(Math.max(own, least + 0.02), most - 0.02);
  }
  // Where on the picture its road is, so far along it.
  roadAt(b: RoadBridge, s: number): { x: number; y: number } { const p = this.by.point(b.line[Math.round(s / b.long * (b.line.length - 1))]!), q = iso(p.x, p.y); return { x: q.x, y: q.y - deckAt(b, s) * UP / CELL }; }
  piecesOf(b: RoadBridge): Piece[] | undefined { return this.crossings.get(roadBridgeId(b)); }

  private seaBridge(b: SeaBridge, into = this.over.now): void {
    const lengths = drawSeaBridge(this.scene, b, this.by, UP / CELL, FLAT, this.textures);
    into.set(seaBridgeKey(b), lengths);
    this.objects.push(...lengths.flat());
    const edge = b.half + 0.1, beds = b.tracks.flatMap(({ off, double }) => double ? [off - 0.56, off + 0.56] : [off]), most = Math.max(...beds) + 0.34, least = Math.min(...beds) - 0.34, all = this.rows(b.line, () => 0), n = all.length - 1;
    lengths.forEach((list, k) => {
      const decks = list.filter(i => i.depth < 0), deck = decks.sort((p, q) => p.depth - q.depth).at(-1);
      if (deck) this.strip(all.slice(Math.round(n * k / lengths.length), Math.round(n * (k + 1) / lengths.length) + 1), [{ from: -edge, to: least }, { from: edge, to: most }], FLAT + 0.697, undefined, deck);
    });
  }

  // A road bridge from island to island, and the snow that lies on it.
  private roadBridge(b: RoadBridge, pictures: Pictures): void {
    const up = UP / CELL, pieces = pictures.spans.draw(b, this.by, up, FLAT, this.textures), last = b.line.length - 1, all = this.rows(b.line, i => deckAt(b, b.long * i / last) * up);
    this.crossings.set(roadBridgeId(b), pieces);
    for (const p of pieces) {
      this.objects.push(...p.images); this.lamps.push(...p.lamps);
      const like = p.images[0];
      if (like) this.strip(all.slice(Math.max(0, p.from - 1), p.to + 2), [{ from: -WIDE, to: -0.95 }, { from: WIDE, to: 0.95 }], p.deck + 0.005, { across: [-0.95, 0.95], cells: b.stubs }, like);
    }
  }

  // The road's own bridges over water, a few tiles at a time.
  private deckSnow(b: Crossing): void {
    const half = b.wide ? 1.3 : 0.8, walk = b.wide ? 0.28 : 0.18, { view } = this.world, from = Math.floor(b.stretches[0]!.from), to = Math.ceil(b.stretches.at(-1)!.to);
    const line = b.line.map(p => ({ x: p.x + 0.5, y: p.y + 0.5 })).slice(from, to + 1), on = line.filter(p => p.x > 0 && p.y > 0 && p.x < view.width && p.y < view.height), fine = on.slice(1).flatMap((p, i) => [0, 1, 2, 3].map(t => ({ x: on[i]!.x + (p.x - on[i]!.x) * t / 4, y: on[i]!.y + (p.y - on[i]!.y) * t / 4 }))).concat(on.slice(-1));
    if (fine.length < 2) return;
    const all = this.rows(fine, () => 2);
    for (let i = 0; i + 1 < all.length; i += 16) {
      const cells = [...new Set(fine.slice(i, i + 17).map(p => Math.floor(p.y / CELL) * view.cols + Math.floor(p.x / CELL)))];
      this.strip(all.slice(i, i + 17), [{ from: -half, to: -half + walk + 0.3 }, { from: half, to: half - walk - 0.3 }], FLAT + 0.35, { across: [-half + walk, half - walk], cells });
    }
  }

  private raised(x: number, y: number, turn: number): void {
    for (const i of [-0.42, 0.42]) for (const j of [-0.42, 0.42]) this.picture('roads-bridge-pillar-wide', 0, x + i * CELL, y + j * CELL, FLAT + 0.4);
    this.picture('roads-road-straight', turn, x, y, FLAT + 0.6).y -= DECK_UP;
  }

  readonly decks: Decks = { cuts: [] }; // for the live turn
  // The railway runs on over the street: painted on top of the street's picture, one cell each.
  private levelCrossings(): void {
    const { scenery, view, flats } = this.world, { cells: level, stops } = levelCrossings(view, scenery), how = new Map(level.map(l => [l.cell, l]));
    const cells = [...new Set([...how.keys(), ...stops.map(s => s.cell)])];
    if (!cells.length) return;
    const W = CELL * TILE_W * 2, H = W / 2, across = 8, key = `crossings-${this.by.turn}-${Phaser.Utils.String.UUID()}`;
    const texture = this.scene.textures.createCanvas(key, W * across, H * Math.ceil(cells.length / across))!, c = texture.context;
    this.textures.push(key);
    cells.forEach((cell, n) => {
      const rect = tilesOf({ x: cell % view.cols, y: Math.floor(cell / view.cols), w: 1, h: 1 }), r = this.by.rect(rect);
      const left = iso(r.x, r.y + r.h).x, top = iso(r.x, r.y).y, X = n % across * W, Y = Math.floor(n / across) * H;
      const put = (x: number, y: number) => { const p = this.by.point({ x, y }), q = iso(p.x, p.y); return { x: X + (q.x - left) * 2, y: Y + (q.y - top) * 2 }; };
      const o = put(0, 0), i = put(1, 0), j = put(0, 1);
      c.save();
      c.setTransform(i.x - o.x, i.y - o.y, j.x - o.x, j.y - o.y, o.x, o.y);
      c.beginPath(); c.rect(rect.x, rect.y, rect.w, rect.h); c.clip();
      c.strokeStyle = '#f4f4f0'; c.lineWidth = 0.2; c.lineCap = 'butt';
      for (const s of stops) if (s.cell === cell) { c.beginPath(); c.moveTo(s.from.x, s.from.y); c.lineTo(s.to.x, s.to.y); c.stroke(); }
      const crossing = how.get(cell);
      if (crossing) flats.crossing(c, rect, crossing);
      c.restore();
      texture.add(cell, 0, X, Y, W, H);
      this.objects.push(this.scene.add.image(left, top, key, cell).setOrigin(0).setScale(0.5).setDepth(FLAT + 0.45));
      this.decks.cuts.push({ x: left, y: top, w: W / 2, h: H / 2, at: [X, Y, W, H] });
    });
    this.decks.canvas = texture.getSourceImage() as HTMLCanvasElement;
    texture.refresh();
  }

  // ---------- what the older town had: yards, structures, the depot ----------

  private carried(sites: ViewSite[]): void {
    for (const s of sites) {
      const rect = tilesOf(s.rect), turned = this.by.rect(rect), front = this.by.dir(s.front);
      // The gate is where its street cell's middle meets the plot.
      const [dx, dy] = { N: [0, 1], S: [0, -1], W: [1, 0], E: [-1, 0] }[s.front] as [number, number], { cols } = this.world.view;
      const gate = this.by.tile({ x: s.door % cols * CELL + 1 + dx * 2, y: Math.floor(s.door / cols) * CELL + 1 + dy * 2 }), first = this.objects.length;
      if (s.use === 'depot') { this.objects.push(...drawDepot(this.scene, { rect: turned, front, gate }, FLAT, 'made/made-car-van-white', 0.72)); this.yards.set(s.id, this.objects.slice(first)); continue; }
      if (s.use === 'yard') this.objects.push(...drawModernFence(this.scene, turned, gate));
      const look = carriedLook(s);
      if (!look) continue;
      // Laid out as the plan has it, then turned, so nothing changes places as the view turns.
      for (const spot of layOutPlot(look, rect, s.front, key => originOf(this.scene, key).base)) {
        const { x0, y0, x1, y1 } = spot.box, box = this.by.rect({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
        const now: Spot = { ...spot, turn: this.by.picture(spot.turn), at: this.by.point(spot.at) };
        this.objects.push(place(this.scene, now).setDepth(depthOf(box.x + box.w / 2, box.y + box.h / 2)));
      }
      this.yards.set(s.id, this.objects.slice(first));
    }
  }

  private landings(pictures: Pictures): void {
    this.world.scenery.landings.forEach(l => {
      const id = `${l.id}-${this.by.picture(l.turn)}`, info = pictures.art.manifest[id];
      if (!info) return;
      const p = this.by.point(l), at = iso(p.x, p.y), { key, frame } = { key: pictures.full(id, Infinity) ?? pictures.far(id).key, frame: undefined };
      const small = key !== 'city-' + id, image = small ? this.scene.add.image(at.x, at.y, key, id) : this.scene.add.image(at.x, at.y, key, frame);
      this.objects.push(image.setOrigin(info.originX / info.width, info.originY / info.height).setScale(small ? 2 : 0.5).setDepth(depthOf(p.x, p.y)));
    });
  }

  private harbour(h: Harbour): Harbour {
    const { by } = this, dock = h.frontage.map(({ dock, ...r }) => ({ ...by.rect(r), dock }));
    return { ...h, landing: by.tile(h.landing), gate: by.tile(h.gate), out: by.step(h.out), across: by.step(h.across), pier: h.pier.map(p => by.tile(p)), quay: h.quay.map(p => by.tile(p)), frontage: dock, area: by.rect(h.area) };
  }
  private bridge(b: Crossing): Crossing {
    return { ...b, line: b.line.map(p => this.by.tile(p)), alongX: this.by.turn % 2 ? !b.alongX : b.alongX };
  }

  // ---------- hills, trees, the ground ----------

  setHills(pictures: HillPictures | undefined): void {
    this.hills = showHills(this.scene, pictures) as Phaser.GameObjects.Image[];
    this.adopt();
  }
  // The land stays as it is when the city grows: its hills go on to the next picture.
  handHills(to: Side): void { to.hills = this.hills; to.white = this.white; this.hills = []; this.white = []; to.keep([...to.hills, ...to.white]); if (to.light.tint !== this.light.tint) for (const o of to.hills) shade(o, to.light.tint); }

  private sortPlants(): void {
    const { wilds } = this.world.plants, lists = new Map<string, number[]>();
    for (let i = 0; i < wilds.length / 6; i++) {
      const p = this.by.tile({ x: wilds[i * 6]!, y: wilds[i * 6 + 1]! }), key = `${Math.floor(p.x / PATCH)},${Math.floor(p.y / PATCH)}`;
      let list = lists.get(key);
      if (!list) lists.set(key, list = []);
      list.push(i);
    }
    for (const [key, list] of lists) this.patches.set(key, Int32Array.from(list));
  }

  private grow(key: string): void {
    const { plants, names } = this.world, { wilds, frames, small } = plants, images: Phaser.GameObjects.Image[] = [];
    for (const i of this.patches.get(key)!) {
      const k = i * 6, p = this.by.point({ x: wilds[k]! + 0.5, y: wilds[k + 1]! + 0.5 }), at = iso(p.x, p.y), f = wilds[k + 3]!;
      const image = this.scene.add.image(at.x, at.y - wilds[k + 2]!, NATURE_ATLAS, names[f]).setScale(wilds[k + 4]!, wilds[k + 5]!)
        .setOrigin(frames[f * 6 + 4]! / frames[f * 6 + 2]!, frames[f * 6 + 5]! / frames[f * 6 + 3]!).setDepth(Math.floor(p.x) + Math.floor(p.y) + 0.1);
      if (small[f]) image.setData('small', 0.15 + noise(i, 0, 710) * 0.7); // so much snow covers it
      images.push(image);
    }
    this.grown.set(key, images);
  }

  update(camera: { zoom: number; worldView: { x: number; y: number; right: number; bottom: number } }, now: number, windows: Windows, snow: Snow, fairy: FairyLights): Set<string> {
    const v = camera.worldView, zoom = camera.zoom, view = { left: v.x, top: v.y, right: v.right, bottom: v.bottom }, far = zoom < FAR;
    this.room.start(5);
    const { using, waiting } = this.structures.update(view, zoom, now, windows, this.light.glow, snow, fairy, this.room);
    this.snowOn(snow, view);
    this.coverOn(snow, view);
    this.structures.work(new Map([...this.busy].map(([id, b]) => [id, { ...b, door: this.by.point(b.door) }])), now);
    this.waiting = waiting;
    for (const h of this.hills) h.setVisible(!far && h.x < view.right && h.x + h.displayWidth > view.left && h.y < view.bottom && h.y + h.displayHeight > view.top);
    const scale = zoom >= 0.75 ? 1 : zoom >= FAR ? 2 : zoom >= 0.19 ? 4 : zoom >= 0.09 ? 8 : COARSEST;
    this.need(scale, view, far, now, snow);
    this.whiten(snow);
    this.plants(view, zoom, far, snow.amount);
    this.adopt();
    return using;
  }

  // Ask for the squares in view, the middle first; show those that are here.
  private need(scale: number, view: { left: number; top: number; right: number; bottom: number }, far: boolean, now: number, snow?: Snow): void {
    const { width, height } = this.size, side = STEP * scale, half = TILE_W / 2;
    const land = { left: -height * half, right: width * half, top: 0, bottom: (width + height) * half / 2 };
    const x0 = Math.floor(Math.max(view.left, land.left) / side), x1 = Math.floor(Math.min(view.right, land.right) / side);
    const y0 = Math.floor(Math.max(view.top, land.top) / side), y1 = Math.floor(Math.min(view.bottom, land.bottom) / side);
    const wanted: { key: string; cx: number; cy: number; gap: number }[] = [];
    const mx = (view.left + view.right) / 2 / side, my = (view.top + view.bottom) / 2 / side;
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const key = `${this.epoch}/${this.by.turn}:${scale}:${far ? 'far' : 'near'}:${cx}:${cy}`, have = this.squares.get(key);
      if (have) have.used = now;
      else if (!this.asked.has(key)) wanted.push({ key, cx, cy, gap: Number.isFinite(mx) ? Math.hypot(cx + 0.5 - mx, cy + 0.5 - my) : 0 });
    }
    for (const [, s] of this.squares) s.image.setVisible(s.scale === COARSEST || (s.used === now && s.far === far && !(s.snow === undefined && snow && snow.amount > BARE))); // green squares of before it snowed wait for theirs
    const room = scale === COARSEST ? 99 : 4 - this.asked.size; // few at once, so what's wanted now isn't behind what was
    for (const { key, cx, cy } of wanted.sort((a, b) => a.gap - b.gap).slice(0, Math.max(0, room))) {
      this.asked.add(key);
      this.ask({ key, turn: this.by.turn, scale, cx, cy, far, ...(snow?.amount ? { snow: 'too' } : {}) });
    }
    // It began to snow on those that are here already.
    if (snow?.amount) this.askSnow(([, s]) => s.used === now || s.scale === COARSEST);
  }
  // A side that is ready but not shown gets the snow of its coarsest squares, so it is white right after a turn.
  snowAhead(): void { this.askSnow(([, s]) => s.scale === COARSEST); }
  private askSnow(which: (s: [string, Square]) => boolean): void {
    for (const [key, s] of this.squares) if (!s.snow && this.bare.size < 3 && !this.bare.has(key) && which([key, s])) {
      const [, , , cx, cy] = key.split(':');
      this.bare.add(key);
      this.ask({ key, turn: this.by.turn, scale: s.scale, cx: Number(cx), cy: Number(cy), far: s.far, snow: 'only' });
    }
  }

  private readonly bare = new Set<string>(); // squares whose snow is on its way
  private white: Phaser.GameObjects.Image[] = []; // the snow on the hills, one for each of their pictures
  private lay(key: string, square: Square, layers: ImageData[]): void {
    square.snow = layers.map((pixels, n) => {
      const name = 'snow-' + key + n + '-' + Phaser.Utils.String.UUID(), t = this.scene.textures.createCanvas(name, pixels.width, pixels.height)!, { image } = square;
      t.context.putImageData(pixels, 0, 0);
      t.refresh();
      t.setWrap(Phaser.Textures.WrapMode.CLAMP_TO_EDGE);
      return this.scene.add.image(image.x, image.y, name).setOrigin(0).setScale(image.scaleX * SQUARE / pixels.width).setDepth(image.depth + 0.001 * (n + 1)).setCrop(0, 0, pixels.width * STEP / SQUARE, pixels.height * STEP / SQUARE).setVisible(false).setData('light', 1); // cut where the next one begins: two on top of each other would show
    });
  }
  // As white as it is now: the ground, and the hills.
  private whiten(snow: Snow): void {
    for (const s of this.squares.values()) s.snow?.forEach((i, n) => showing(i, s.image.visible && snow.shows[n]! > 0, snow.shows[n]!, snow.tint));
    this.white.forEach((i, n) => showing(i, this.hills[n]!.visible && snow.amount > 0, Math.min(1, snow.amount * 1.3), snow.tint));
  }
  get hillsBare(): boolean { return this.hills.length > 1 && !this.white.length; }
  // One sheet a frame, they are big.
  async setHillSnow(sheets: ImageData[]): Promise<void> {
    const keys: string[] = [];
    for (const pixels of this.hillsBare ? sheets : []) { keys.push(addPixels(this.scene, 'hill-snow-' + Phaser.Utils.String.UUID(), pixels)); await new Promise(done => requestAnimationFrame(done)); }
    if (!this.hillsBare || this.gone) { for (const key of keys) this.scene.textures.remove(key); return; }
    this.white = this.hills.slice(0, -1).map(h => { // the last is their shadow
      const { name, cutX, cutY, cutWidth, cutHeight } = h.frame, key = keys[Number(h.texture.key.split('-').at(-1))]!, t = this.scene.textures.get(key);
      if (!t.has(name)) t.add(name, 0, cutX, cutY, cutWidth, cutHeight);
      return this.scene.add.image(h.x, h.y, key, name).setOrigin(0).setScale(h.scaleX).setDepth(h.depth + 0.0005).setVisible(false).setData('light', 1);
    });
    this.white[0]?.once('destroy', () => { for (const key of keys) this.scene.textures.remove(key); });
    this.adopt();
  }

  private readonly room = new Allowance(); // for new pictures of snow and lights, each frame
  // Every square in view is here, and every full picture.
  settled(): boolean { return !this.room.owing && !this.steps.length && this.asked.size === 0 && this.bare.size === 0 && this.waiting === 0; }

  // The whole land is here, if only coarse: nothing on screen is bare sea that shouldn't be.
  covered(): boolean { return !this.steps.length && ![...this.asked].some(k => k.split(':')[1] === String(COARSEST)); }

  // The land's squares now on screen, for the live turn: tiles as this side sees them.
  ground(): { canvas: HTMLCanvasElement; x: number; y: number; size: number }[] {
    return [...this.squares.values()].filter(s => s.image.visible && !s.far && s.scale !== COARSEST).map(({ image, scale, snow }) => ({ canvas: snowy(image.texture.getSourceImage() as HTMLCanvasElement, snow?.filter(i => i.visible).map(i => ({ from: i.texture.getSourceImage() as HTMLCanvasElement, alpha: i.alpha }))), x: image.x, y: image.y, size: SQUARE * scale }));
  }

  addSquare(key: string, pixels: ImageData | undefined, snow: ImageData[] | undefined): void {
    if (!pixels) { this.bare.delete(key); const s = this.squares.get(key); if (s && snow && !s.snow) { this.lay(key, s, snow); this.adopt(); } return; }
    if (!this.asked.delete(key)) return;
    const [, s, far, cx, cy] = key.split(':'), scale = Number(s), name = 'square-' + key + '-' + Phaser.Utils.String.UUID();
    const texture = this.scene.textures.createCanvas(name, SQUARE, SQUARE)!;
    texture.context.putImageData(pixels, 0, 0);
    free(pixels);
    texture.refresh();
    texture.setWrap(Phaser.Textures.WrapMode.CLAMP_TO_EDGE); // after refresh, which undoes it: or its far edge shows as a thin line
    const image = this.scene.add.image(Number(cx) * STEP * scale, Number(cy) * STEP * scale, name).setOrigin(0).setScale(scale).setDepth(GROUND - scale / 100);
    const square: Square = { image, used: Infinity, far: far === 'far', scale };
    if (snow) this.lay(key, square, snow);
    this.adopt();
    this.squares.set(key, square);
    if (this.squares.size > SQUARES) {
      const old = [...this.squares].filter(([, q]) => q.scale !== COARSEST && !q.image.visible).sort((a, b) => a[1].used - b[1].used)[0];
      if (old) { this.squares.delete(old[0]); this.drop(old[1]); }
    }
  }

  // This side as it was before the city grew: its land is taken over, but for the squares where something changed.
  takeLand(from: Side, changed: Changed[]): void {
    const ground = placesOn(this.by, changed.flatMap(c => c.ground)), wild = placesOn(this.by, changed.flatMap(c => c.wild));
    for (const [key, s] of from.squares) {
      const { x, y } = s.image, size = SQUARE * s.scale;
      if (inSquare(ground, x, y, size) || (s.far && inSquare(wild, x, y, size))) continue;
      const again = (i: Phaser.GameObjects.Image) => { const { key } = i.texture; shared.set(key, (shared.get(key) ?? 0) + 1); return this.scene.add.image(i.x, i.y, key).setOrigin(0).setScale(i.scaleX).setDepth(i.depth); };
      const image = again(s.image), snow = s.snow?.map(i => again(i).setCrop(0, 0, i.width * STEP / SQUARE, i.height * STEP / SQUARE).setVisible(false).setData('light', 1));
      this.squares.set(`${this.epoch}/` + key.slice(key.indexOf('/') + 1), { ...s, image, ...(snow ? { snow } : {}) });
    }
    this.adopt();
  }

  private drop({ image, snow = [] }: Square): void {
    for (const i of [image, ...snow]) {
      const { key } = i.texture, others = shared.get(key);
      i.destroy();
      if (!others) this.scene.textures.remove(key); else if (others > 1) shared.set(key, others - 1); else shared.delete(key);
    }
  }

  private plants(view: { left: number; top: number; right: number; bottom: number }, zoom: number, far: boolean, snow: number): void {
    let fresh = 0;
    const cold = snow && this.scene.textures.exists(WHITE[0]) ? Math.ceil(snow * 50) : 0, colder = cold !== this.cold;
    this.cold = cold;
    const few = zoom < FEW, reach = PATCH * TILE_W / 2;
    for (const key of this.patches.keys()) {
      const [px, py] = key.split(',').map(Number) as [number, number], at = iso(px * PATCH, py * PATCH);
      const seen = !far && at.x - reach < view.right && at.x + reach > view.left && at.y - 60 < view.bottom && at.y + reach + 130 > view.top;
      const have = this.grown.get(key);
      if (!seen) { this.frosted.delete(key); if (have && this.grown.size > 80) { for (const i of have) i.destroy(); this.grown.delete(key); } else if (have?.[0]?.visible) for (const i of have) i.setVisible(false); continue; }
      if (!have) { if (fresh++ < 6) this.grow(key); else continue; }
      if (colder || !have || !this.frosted.has(key)) this.frost(this.grown.get(key)!, cold / 50);
      this.frosted.add(key);
      for (const i of this.grown.get(key)!) { const small = i.getData('small') as number | undefined; i.setVisible(small === undefined || (!few && small > snow)); }
    }
  }

  // The trees one after the other turn white on top, and later whiter.
  private cold = 0;
  private readonly frosted = new Set<string>(); // the patches in view that are as white as they should be
  private frost(trees: Phaser.GameObjects.Image[], snow: number): void {
    for (const i of trees) {
      if (i.getData('small') !== undefined) continue;
      const luck = noise(Math.round(i.x), Math.round(i.y), 712), to = snow > 0.5 + luck * 0.45 ? WHITE[1] : snow > 0.05 + luck * 0.4 ? WHITE[0] : NATURE_ATLAS;
      if (i.texture.key !== to) i.setTexture(to, i.frame.name);
    }
  }

  private gone = false;
  destroy(): void {
    this.gone = true;
    this.structures.destroy();
    for (const o of [...this.objects, ...this.lamps, ...this.hills, ...this.white]) o.destroy();
    for (const s of this.squares.values()) this.drop(s);
    for (const list of this.grown.values()) for (const i of list) i.destroy();
    for (const key of this.textures) this.scene.textures.remove(key);
    this.layer.destroy();
  }
}
