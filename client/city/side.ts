// A new city as seen from one of its four sides: everything the page draws of it. Turning the
// view makes the next side and takes this one away (client/city/scene.ts).
import * as Phaser from 'phaser';
import { CELL } from '../../shared/city/planGrid.ts';
import { carriedLook, type Scenery } from '../../shared/city/scenery.ts';
import { Turn, TurnedTerrain, TURN_OF } from '../../shared/city/turned.ts';
import { HYDRANT_PICTURES } from '../../shared/city/hydrants.ts';
import { LAMP_UP, signalPiece } from '../../shared/city/signals.ts';
import { pieceKey } from '../../shared/city/stations.ts';
import type { CityView, ViewSite } from '../../shared/city/view.ts';
import { pavedOf, type Harbour } from '../../shared/harbour.ts';
import { crossingKey, type Crossing } from '../../shared/modernBridges.ts';
import { pictureKey } from '../../shared/modernLooks.ts';
import { layOutPlot, type Spot } from '../../shared/plotLayout.ts';
import type { Street } from '../../shared/modernRoads.ts';
import type { Light } from '../../shared/daylight.ts';
import type { Terrain } from '../../shared/terrain.ts';
import type { Rect } from '../../shared/town.ts';
import { drawDepot } from '../depot.ts';
import { drawHarbour, type HarbourView } from '../harbour.ts';
import { showHills, type HillPictures } from '../hills.ts';
import { depthOf, iso, tileAt, TILE_W } from '../iso.ts';
import { drawModernBridges, type ModernBridgesView } from '../modernBridges.ts';
import { originOf, place } from '../modernBuildings.ts';
import { drawModernFence } from '../modernStructures.ts';
import { NATURE_ATLAS } from '../nature.ts';
import { levelCrossings } from '../../shared/city/levelCrossings.ts';
import type { Flats } from './flats.ts';
import { HIGH } from '../../shared/city/flyover.ts';
import { drawFlyover } from './flyover.ts';
import { seaBridgeKey, type SeaBridge } from '../../shared/city/seaBridges.ts';
import { drawSeaBridge } from './seaBridge.ts';
import { inkable, lampLights, lightLamps, shade, signalLight, type Windows } from './night.ts';
import type { Pictures } from './pictures.ts';
import { surfaceOf } from '../../shared/city/parking.ts';
import { partsOf, PARTS } from '../../shared/city/parkingParts.ts';
import { Structures, type Standing } from './structures.ts';
import type { Growth, Work } from './growth.ts';
import type { Eyes } from './agent.ts';
import type { CrewJob } from '../crew.ts';
import { SQUARE, STEP, type Plants } from './worker.ts';

const FLAT = -2; //        streets and everything else lying on the ground
const GROUND = -10;
const FAR = 0.4; //        zoomed out past this, trees and hills are part of the ground's picture
export const COARSEST = 16; //    world pixels a pixel: the whole world, always there while the rest arrives
const SQUARES = 90; //     kept, a megabyte each
const PATCH = 24; //       tiles a side: trees come and go in patches
const FEW = 0.75; //       zoomed out past this, no grass or flowers
const RING = 0.6; // tiles the outline of what's picked lies outside its land
export const UP = CELL * TILE_W * Math.sqrt(3 / 8); // pixels a road cell's height comes to
const DECK_UP = 0.5 * UP; // pixels a raised road stands up, as the town's flyovers

export type World = { view: CityView; terrain: Terrain; scenery: Scenery; flats: Flats; plants: Plants; names: string[] };
type Ask = (square: { key: string; turn: number; scale: number; cx: number; cy: number; far: boolean }) => void;
type Square = { image: Phaser.GameObjects.Image; used: number; far: boolean; scale: number };

const LIGHTS = ['red', 'green'] as const;
export const tilesOf = (r: Rect): Rect => ({ x: r.x * CELL, y: r.y * CELL, w: r.w * CELL, h: r.h * CELL });
export const isCarried = (s: ViewSite) => s.use === 'yard' || s.use === 'structure' || s.use === 'depot';
// A car park is dirt or paved like the road in front. Its ground lies flat, and what stands on it comes with it.
const asRoad = (s: Standing, look: ReturnType<typeof surfaceOf>): Standing => ({ ...s, design: look(s.design, s.rect, s.turn) });
const withParts = (s: Standing): Standing[] => s.design in PARTS ? [{ ...s, flat: true }, ...partsOf(s.design, s.rect, s.turn).map((p, n) => ({ id: `${s.id}#${n}`, turn: s.turn, ...p }))] : [s];
const standing = (s: ViewSite): Standing => ({ id: s.id, design: s.design, turn: TURN_OF[s.front], rect: tilesOf(s.rect) });
export const standingOf = ({ view, scenery }: Pick<World, 'view' | 'scenery'>, look = surfaceOf(scenery.streets, view.cols)): Standing[] => [
  ...view.sites.filter(s => !isCarried(s)).flatMap(s => withParts(asRoad(standing(s), look))),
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

export class Side {
  readonly epoch: number; // which picture of the city this is: it's made anew as the city grows
  readonly by: Turn;
  readonly structures: Structures;
  private readonly layer: Phaser.GameObjects.Layer; // everything of this side, to hide in one go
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

  constructor(scene: Phaser.Scene, world: World, pictures: Pictures, turn: number, ask: Ask, growth: Growth, epoch: number) {
    this.scene = scene; this.world = world; this.ask = ask; this.epoch = epoch;
    const { view, scenery } = world;
    this.by = new Turn(turn, view.width, view.height);
    this.size = this.by.size;
    this.layer = scene.add.layer();
    this.mark = scene.add.graphics().setDepth(FLAT + 0.95).setData('light', 1);
    this.objects.push(this.mark);
    this.structures = new Structures(scene, pictures, this.by, FLAT, new Map(view.sites.filter(s => s.use !== 'station').map(s => [s.id, tilesOf(s.rect)])), scenery.track);
    const terrain = turnedOnce(world.terrain, this.by), laying = growth.works.get('streets'), all = standingOf(world);
    const step = (go: () => void) => { this.steps.push(go); }, chunks = <T>(list: T[], n: number, go: (part: T[]) => void) => { for (let i = 0; i < list.length; i += n) step(() => go(list.slice(i, i + n))); };
    chunks(all, 200, part => { for (const s of part) this.structures.add(s); });
    step(() => this.structures.start([...growth.works.values()].filter(w => w.station || view.sites.some(s => s.id === w.id)).map(w => ({ id: w.id, fresh: w.kind === 'new', was: this.stood(w) }))));
    chunks(scenery.streets, 150, part => this.streets(scenery, part, laying && { cells: new Set(laying.cells), into: this.laid.now }));
    if (laying?.old) step(() => this.streets(laying.old!, laying.old!.streets, { cells: new Set(laying.cells), into: this.laid.before }));
    step(() => this.flyovers());
    for (const b of scenery.seaBridges) step(() => this.seaBridge(b));
    // While a crew rebuilds one, the old one stands where they haven't got to yet.
    for (const [id, w] of growth.works) if (w.span?.was) step(() => { this.seaBridge(w.span!.was!, this.over.before); this.was.set(id, seaBridgeKey(w.span!.was!)); });
    chunks(view.sites.filter(isCarried), 4, part => this.carried(part));
    step(() => this.landings(pictures));
    step(() => this.signals(scenery));
    if (scenery.harbour) step(() => {
      const older = growth.works.get('harbour')?.old?.harbour;
      if (older) { const h = this.harbour(older); this.before = new Set([...pavedOf(h, true), ...h.frontage.map(r => `${r.x},${r.y}:dock`)]); }
      this.port = drawHarbour(scene, this.harbour(scenery.harbour!), terrain, FLAT, true);
      this.objects.push(...this.port.objects);
    });
    for (const b of scenery.bridges) step(() => {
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
    return true;
  }

  // ---------- what's going up ----------

  private port?: HarbourView;
  private readonly spans = new Map<string, ModernBridgesView>(); // by work id
  private readonly over = { now: new Map<string, Phaser.GameObjects.Image[][]>(), before: new Map<string, Phaser.GameObjects.Image[][]>() }; // the railway's sea bridges, by length
  private readonly was = new Map<string, string>(); // by work id: the old one it takes the place of
  private before?: Set<string>; //  what an older, smaller harbour had
  private readonly laid = { now: new Map<number, Phaser.GameObjects.Image[]>(), before: new Map<number, Phaser.GameObjects.Image[]>() };
  private readonly yards = new Map<string, Phaser.GameObjects.GameObject[]>();

  // This piece of the city is this far along, 0 to 1.
  build(w: Work, p: number, time: number): void {
    if (w.id === 'streets') w.cells!.forEach((cell, i) => {
      const done = p * w.cells!.length > i + 0.5 || p >= 1;
      for (const o of this.laid.now.get(cell) ?? []) o.setVisible(done);
      for (const o of this.laid.before.get(cell) ?? []) o.setVisible(!done);
    });
    // Each stands once the crew has been at it for a while.
    else if (w.id === 'hydrants') w.cells!.forEach((cell, i) => this.hydrants.get(cell)?.setVisible(p >= 1 || p * w.cells!.length > i + 0.7));
    else if (w.id === 'harbour') this.port?.build(p, this.before);
    else if (w.id.startsWith('bridge:')) this.spans.get(w.id)?.build(this.span(w.id), p);
    else if (w.id.startsWith('sea:')) {
      const put = (lengths: Phaser.GameObjects.Image[][] | undefined, on: (at: number) => boolean) => lengths?.forEach((list, i) => { for (const o of list) o.setVisible(on((i + 0.5) / lengths.length)); });
      put(this.over.now.get(w.id), at => p >= at || p >= 1); put(this.over.before.get(this.was.get(w.id) ?? ''), at => p < at);
    }
    else {
      this.structures.build(w.id, p, time);
      const parts = this.yards.get(w.id);
      if (parts && w.kind === 'new') parts.forEach((o, i) => (o as Phaser.GameObjects.Image).setVisible(p > 0.15 + 0.7 * i / parts.length));
    }
  }

  // What stood where a crew works now; a car park as the road in front was then.
  private stood(w: Work): Standing | undefined {
    const was: Standing | undefined = w.station?.was ? { ...w.station.was, id: w.id, design: w.station.was.id } : w.was && standing(w.was);
    return was && withParts(w.old ? asRoad(was, surfaceOf(w.old.streets, this.world.view.cols)) : was)[0];
  }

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
  private light: Light = { phase: 'day', tint: 0xffffff, glow: 0 };
  setLight(light: Light): void {
    if (light.tint === this.light.tint && light.glow === this.light.glow) return;
    this.light = light;
    for (const o of this.layer.list) shade(o, light.tint);
    lightLamps(this.lamps, light);
    this.glows(light.glow);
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
    this.layer.add(loose);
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

  private flyovers(): void {
    for (const f of this.world.scenery.flyovers) this.objects.push(...drawFlyover(this.scene, f, this.by, DECK_UP * HIGH, FLAT, this.textures));
    this.levelCrossings();
  }

  private seaBridge(b: SeaBridge, into = this.over.now): void {
    const lengths = drawSeaBridge(this.scene, b, this.by, UP / CELL, FLAT, this.textures);
    into.set(seaBridgeKey(b), lengths);
    this.objects.push(...lengths.flat());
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
  handHills(to: Side): void { to.hills = this.hills; this.hills = []; to.take(to.hills); if (to.light.tint !== this.light.tint) for (const o of to.hills) shade(o, to.light.tint); }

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
      if (small[f]) image.setData('small', true);
      images.push(image);
    }
    this.grown.set(key, images);
  }

  update(camera: Phaser.Cameras.Scene2D.Camera, now: number, windows: Windows): Set<string> {
    const v = camera.worldView, zoom = camera.zoom, view = { left: v.x, top: v.y, right: v.right, bottom: v.bottom }, far = zoom < FAR;
    const { using, waiting } = this.structures.update(view, zoom, now, windows, this.light.glow);
    this.structures.work(new Map([...this.busy].map(([id, b]) => [id, { ...b, door: this.by.point(b.door) }])), now);
    this.waiting = waiting;
    for (const h of this.hills) h.setVisible(!far && h.x < view.right && h.x + h.displayWidth > view.left && h.y < view.bottom && h.y + h.displayHeight > view.top);
    const scale = zoom >= 0.75 ? 1 : zoom >= FAR ? 2 : zoom >= 0.19 ? 4 : zoom >= 0.09 ? 8 : COARSEST;
    this.need(scale, view, far, now);
    this.plants(view, zoom, far);
    this.adopt();
    return using;
  }

  // Ask for the squares in view, the middle first; show those that are here.
  private need(scale: number, view: { left: number; top: number; right: number; bottom: number }, far: boolean, now: number): void {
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
    for (const [, s] of this.squares) s.image.setVisible(s.scale === COARSEST || (s.used === now && s.far === far));
    const room = scale === COARSEST ? 99 : 4 - this.asked.size; // few at once, so what's wanted now isn't behind what was
    for (const { key, cx, cy } of wanted.sort((a, b) => a.gap - b.gap).slice(0, Math.max(0, room))) {
      this.asked.add(key);
      this.ask({ key, turn: this.by.turn, scale, cx, cy, far });
    }
  }

  // Every square in view is here, and every full picture.
  settled(): boolean { return !this.steps.length && this.asked.size === 0 && this.waiting === 0; }

  // The whole land is here, if only coarse: nothing on screen is bare sea that shouldn't be.
  covered(): boolean { return !this.steps.length && ![...this.asked].some(k => k.split(':')[1] === String(COARSEST)); }

  // The land's squares now on screen, for the live turn: tiles as this side sees them.
  ground(): { canvas: HTMLCanvasElement; x: number; y: number; size: number }[] {
    return [...this.squares.values()].filter(s => s.image.visible && !s.far && s.scale !== COARSEST).map(({ image, scale }) => ({ canvas: image.texture.getSourceImage() as HTMLCanvasElement, x: image.x, y: image.y, size: SQUARE * scale }));
  }

  addSquare(key: string, pixels: ImageData): void {
    if (!this.asked.delete(key)) return;
    const [, s, far, cx, cy] = key.split(':'), scale = Number(s), name = 'square-' + key + '-' + Phaser.Utils.String.UUID();
    const texture = this.scene.textures.createCanvas(name, SQUARE, SQUARE)!;
    texture.context.putImageData(pixels, 0, 0);
    texture.refresh();
    texture.setWrap(Phaser.Textures.WrapMode.CLAMP_TO_EDGE); // after refresh, which undoes it: or its far edge shows as a thin line
    const image = this.scene.add.image(Number(cx) * STEP * scale, Number(cy) * STEP * scale, name).setOrigin(0).setScale(scale).setDepth(GROUND - scale / 100);
    this.adopt();
    this.squares.set(key, { image, used: Infinity, far: far === 'far', scale });
    if (this.squares.size > SQUARES) {
      const old = [...this.squares].filter(([, q]) => q.scale !== COARSEST && !q.image.visible).sort((a, b) => a[1].used - b[1].used)[0];
      if (old) { this.squares.delete(old[0]); this.drop(old[1].image); }
    }
  }

  private drop(image: Phaser.GameObjects.Image): void {
    const { key } = image.texture;
    image.destroy();
    this.scene.textures.remove(key);
  }

  private plants(view: { left: number; top: number; right: number; bottom: number }, zoom: number, far: boolean): void {
    let fresh = 0;
    const few = zoom < FEW, reach = PATCH * TILE_W / 2;
    for (const key of this.patches.keys()) {
      const [px, py] = key.split(',').map(Number) as [number, number], at = iso(px * PATCH, py * PATCH);
      const seen = !far && at.x - reach < view.right && at.x + reach > view.left && at.y - 60 < view.bottom && at.y + reach + 130 > view.top;
      const have = this.grown.get(key);
      if (!seen) { if (have && this.grown.size > 80) { for (const i of have) i.destroy(); this.grown.delete(key); } else if (have?.[0]?.visible) for (const i of have) i.setVisible(false); continue; }
      if (!have) { if (fresh++ < 6) this.grow(key); else continue; }
      for (const i of this.grown.get(key)!) i.setVisible(!few || !i.getData('small'));
    }
  }

  destroy(): void {
    this.structures.destroy();
    for (const o of [...this.objects, ...this.lamps, ...this.hills]) o.destroy();
    for (const s of this.squares.values()) this.drop(s.image);
    for (const list of this.grown.values()) for (const i of list) i.destroy();
    for (const key of this.textures) this.scene.textures.remove(key);
    this.layer.destroy();
  }
}
