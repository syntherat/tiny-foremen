// The city in 3D (docs/city-3d.md): all that stands in it and moves, and how a picture of it is drawn. What you do with it
// is in scene.ts.
import * as THREE from 'three';
import { Lanes } from '../../shared/city/lanes.ts';
import { placesAre } from '../../shared/city/parking.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import type { Wild } from '../../shared/city/plants.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import { airOf, whenOf, type When } from '../../shared/city/day.ts';
import { lying, naturalSky, type Sky } from '../../shared/city/sky.ts';
import type { CityView } from '../../shared/city/view.ts';
import { noise } from '../../shared/noise.ts';
import { lightAt, mixColor, type Light, type LightMode } from '../../shared/daylight.ts';
import type { VehicleSheet } from '../../shared/vehicles.ts';
import type { TrainSheets } from '../../shared/trains.ts';
import { light } from '../../scripts/render/build.ts';
import { iso, TILE_W } from '../iso.ts';
import { PALETTES } from '../palette.ts';
import type { Work } from '../city/growth.ts';
import type { World } from '../city/side.ts';
import { snowOfPlants } from '../city/treeSnow.ts';
import { night, treeSnow, white } from '../city/lightNow.ts';
import { breathe } from '../city/merged.ts';
import { LiveTurn, modelsOf, type Placed, type Slot } from '../city/turn.ts';
import { Cars } from './cars.ts';
import { drawnOf, type Drawn } from './drawn.ts';
import { Ground } from './ground.ts';
import type { Plan } from './groundWorker.ts';
import { Kept } from './kept.ts';
import { fills, OLDEST, Pace, QUIET } from './pace.ts';
import { PX } from './lights.ts';
import { Moving } from './moving.ts';
import { People } from './people.ts';
import { puddlesOf } from './puddles.ts';
import { Stands } from './stands.ts';
import { shadeFor } from './stock.ts';
import { standsOf, wake } from './shapes.ts';
import { CELLS, CLEAR, cleared, HALOS, plan, SOLID, STREET, wet, type Solid } from './solids.ts';
import { Weather } from './weather.ts';

const MARGIN = 256; // the screen's points kept round the view: so far it can slide before the city is drawn again
const RESTS = 8; //   pictures after a turn or a zoom till that margin is drawn too
const UNLIT = /^(lot|parking)|-taxis-|bus-shelter/; // parked cars, with nobody in them, and glass with no room behind it
const LEAST = 2.5; // pixels: what is smaller than this from its middle to its edge isn't drawn

type Sheets = { cars: VehicleSheet; trains: TrainSheets };
type Shown = { x: number; y: number; zoom: number; angle: number; w: number; h: number; changes: number; whole: boolean }; // whole: with its margin

// fixed: the snow and the puddles stay as they are, for the checks.
export type Starts = { world: World; lanes: Lanes; atlas: HTMLCanvasElement; sheets: Sheets; snow: number; wet: number; fixed?: boolean; sharp: number; traffic: number; people: number; now: () => Date; sky?: Sky; worldOf: (view: CityView, scenery: Scenery, plants: Wild[]) => World };

export class City3 extends LiveTurn {
  centre = { x: 0, y: 0 }; // the tile in the middle
  zoom = 1;
  angle = 0; // radians; a quarter for each side
  private seen = { x: NaN, y: NaN, reach: 0, zoom: 0 };
  protected world!: World; private atlas!: HTMLCanvasElement;
  protected ground!: Ground; protected cars?: Cars; protected moving!: Moving; folk!: People;
  protected readonly stands = new Stands();
  protected readonly shapes = new Map<string, Solid>(); // of every model
  // What moves is drawn over the rest, which is kept as it was last drawn.
  private readonly kept = new Kept();
  private was?: Shown;
  protected stale = true; private rest = 0;
  private readonly pace = new Pace(); private anew = false; // the last picture had all of it drawn anew
  private zoomed = { to: 1, at: -Infinity, out: false }; private anewAt = 0; // the last step of a zoom, when, and whether it went farther off; when the kept picture was last as sharp as can be
  private readonly live = new THREE.Scene();
  protected readonly moves = new THREE.Group();
  private readonly eye = new THREE.OrthographicCamera();
  protected level = 0; // how simple the models are now (solids.ts)
  private sun?: THREE.DirectionalLight;
  private last = 0;
  private lookedAt = -1; protected when!: When; protected starts!: Starts;
  readonly costs: number[] = []; readonly gaps: number[] = []; redrawn = 0; calls = 0; triangles = 0;
  width = innerWidth; height = innerHeight;
  readonly times: Record<string, number> = {}; private readonly began = performance.now();
  protected mark(name: string): void { this.times[name] = Math.round(performance.now() - this.began); }

  // Before all else: its land is planned and painted while the page fetches the rest.
  paint(view: CityView): Promise<Plan> {
    wake(); this.ground = new Ground(this.renderer, view);
    // What stands there is made as soon as it is known, while the rest is planned.
    this.ground.onScenery = scenery => { for (const { model } of modelsOf({ view: this.ground.of, scenery }, this.baseOf)) if (!model.startsWith('signal-')) void this.solid(model).catch(() => {}); }; // models() asks for it too, and tells
    return this.ground.plan;
  }

  async begin(starts: Starts): Promise<void> {
    const { world, atlas, sheets, snow, traffic, lanes } = this.starts = starts, { view, scenery } = world;
    this.world = world; this.atlas = atlas; this.fallen = snow; cleared.value ??= new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat); cleared.value.needsUpdate = true;
    this.renderer.setPixelRatio(starts.sharp);
    this.whiten(snow); wet.value = starts.wet;
    light(this.live); this.live.add(this.moves);
    this.sun = this.scene.children.find(o => o instanceof THREE.DirectionalLight) as THREE.DirectionalLight;
    this.sea = new THREE.Color(PALETTES[world.terrain.biome].sea); this.scene.background = this.sea.clone();
    this.looks(); this.shines(true);
    this.ground.lie(snow); this.town.add(this.ground.group);
    await breathe();
    if (traffic) { this.cars = new Cars(view, scenery, sheets.cars, this.when, traffic, lanes); this.moves.add(this.cars.group); await breathe(); }
    this.moving = new Moving(view, scenery, sheets.trains, this.when, this.cars?.traffic);
    this.moving.leaf = (key, state) => this.open(key, state);
    await breathe();
    this.folk = new People(view, scenery, this.moving, this.cars, this.when, starts.people);
    if (this.cars) this.cars.more = (...a) => this.folk.drive(...a);
    this.moves.add(this.moving.group, this.folk.group, this.stands.soft.group); this.live.add(this.weather.group);
    this.starting(view);
    await breathe();
    this.drawn = drawnOf(world, this.baseOf, this.works());
    await this.prepare(world, atlas);
    this.shines(true); // preparing sets the background to its own
    await this.moving.set(view, scenery, this.drawn, id => this.solid(id));
    this.mark('models');
    const moves = Promise.all([this.cars?.warm(), this.moving.first()]); // those in the streets and on the rails are there in the first picture
    this.renderer.autoClear = false; // it is drawn in two parts, one over the other
    Object.assign(this.canvas.style, { display: 'block' });
    this.canvas.addEventListener('webglcontextrestored', () => location.reload()); // the graphics card lost its pictures and is back: start again, as client/city/flat.ts
    this.resize();
    addEventListener('resize', () => this.resize());
    this.set();
    while (this.ground.busy) await new Promise(r => setTimeout(r, 20));
    this.mark('ground');
    await moves;
    this.mark('moves');
    requestAnimationFrame(t => this.frame(t));
    this.ground.onFleet = fleet => { this.moving.sail(fleet, this.when.hour); };
    this.ground.fleet();
    void this.ahead();
  }
  // What the city as you use it (scene.ts) does: before it is shown first, with each picture, and once it is drawn.
  protected set(): void {}
  protected before(_dt: number, _now: number): void {}
  protected alive(_dt: number, _now: number): void {}
  protected after(_dt: number, _now: number): void {}
  protected starting(_view: CityView): void {}
  protected grew(_was: World, _now: World, _lanes: Lanes): void {}
  protected digsOn(_cells: number[]): boolean { return false; } // these road works go on in the new city
  protected grown(): void {}

  // The city grew: what is new stands up while the old one is still shown. The land is painted again only where it changed.
  // Its plan comes from the painter's thread, and the page's own work is spread over some pictures.
  // If it grows again meanwhile, that comes next, and only the latest.
  private later?: CityView | undefined; private growing?: Promise<void> | undefined;
  grow(view: CityView): Promise<void> {
    this.later = view;
    return this.growing ??= (async () => { try { while (this.later) { const next = this.later; this.later = undefined; await this.become(next); } } finally { this.growing = undefined; } })();
  }
  private async become(view: CityView): Promise<void> {
    const { scenery, plants, lanes, points, places } = await this.ground.renew(view), pause = () => new Promise<void>(done => requestAnimationFrame(() => setTimeout(done)));
    const ways = Lanes.back(lanes, points); placesAre(places, view, scenery, ways);
    await pause();
    const was = this.world, world = this.world = this.starts.worldOf(view, scenery, plants);
    this.grew(was, world, ways);
    await pause();
    const old = [this.flats, this.woods], drawn = drawnOf(world, this.baseOf, this.works());
    await pause();
    this.drawn = drawn;
    const land = this.flat(world);
    await pause();
    const woods = this.trees(world, this.atlas);
    await this.renew(world);
    this.town.add(land, woods);
    for (const o of old) { this.town.remove(o); o.traverse(m => (m as THREE.Mesh).geometry?.dispose()); }
    this.seen.x = NaN; this.stale = true;
    await pause();
    await this.moving.set(view, scenery, this.drawn, id => this.solid(id));
    await pause();
    this.cars?.setCity(view, scenery, lanes, cells => this.digsOn(cells));
    this.folk.setCity(view, scenery); // last: their buses and trains are there again
    this.grown();
    if (this.sun?.castShadow) this.shade(true);
    this.ground.fleet(); // its ships: a new bridge may stand where one lay at anchor
  }

  // ---------- what stands there ----------

  private readonly making = new Map<string, Promise<Solid>>();
  protected solid(model: string): Promise<Solid> {
    let got = this.making.get(model);
    if (!got) this.making.set(model, got = standsOf(model, !UNLIT.test(model)).then(s => { this.shapes.set(model, s); return s; }, (err: unknown) => { this.making.delete(model); throw err; }));
    return got;
  }
  protected shapeOf(model: string): Solid | undefined { return this.shapes.get(model); }
  protected works(): ReadonlyMap<string, Work> { return new Map(); } // that go on
  protected more(_world: World): Placed[] { return []; } // what else stands there: what was there before, while a crew works
  protected override async models(world: World): Promise<Slot[]> {
    const slots: Slot[] = [],  groups = new Map<string, Placed[]>(), m = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3();
    const all = [...modelsOf(world, this.baseOf).filter(p => !p.model.startsWith('signal-')), ...this.more(world)]; // the signals change (moving.ts)
    const streets = new Set(all.filter(p => p.id && /^(was-)?street:/.test(p.id)).map(p => p.model));
    for (const { model, x, y, turn, id } of this.drawn.more) all.push({ model, x: x / CELL, z: y / CELL, turn, ...(id ? { id } : {}) });
    for (const p of all) { const list = groups.get(p.model); if (list) list.push(p); else groups.set(p.model, [p]); }
    await Promise.all([...groups.keys()].map(m => this.solid(m)));
    for (const [model, list] of groups) {
      const { levels, clear, halo } = this.shapes.get(model)!, mesh = new THREE.InstancedMesh(levels[this.level], streets.has(model) ? STREET : SOLID, list.length);
      list.forEach((p, i) => mesh.setMatrixAt(i, m.compose(at.set(p.x, p.y ?? 0, p.z), turn.setFromAxisAngle(up, p.turn * Math.PI / 2), size.setScalar(p.size ?? 1))));
      mesh.frustumCulled = false;
      for (const [shape, look] of [[clear, CLEAR], [halo, HALOS]] as const) if (shape) { const more = new THREE.InstancedMesh(shape, look, 0); more.instanceMatrix = mesh.instanceMatrix; more.frustumCulled = false; mesh.add(more); }
      slots.push({ model, mesh, at: Float32Array.from(list.flatMap(p => [p.x, p.z])), matrices: Float32Array.from(mesh.instanceMatrix.array), ids: list.map(p => p.id) });
      await breathe();
    }
    this.coming = all.map(p => ({ p, solid: this.shapes.get(p.model)! }));
    return slots;
  }
  private coming: { p: Placed; solid: Solid }[] = [];
  protected override async stand(world: World): Promise<void> {
    const old = (this.spans ?? []).filter(m => m.name === 'moves');
    await super.stand(world);
    this.stands.set(this.coming); this.coming = [];
    for (const m of old) this.moves.remove(m);
    for (const m of this.spans ?? []) { if (m.name === 'moves') this.moves.add(m); if (m.name === 'snow') this.onBridge(m); }
  }
  private onBridge(m: THREE.Mesh): void { m.visible = white.value > 0; (m.material as THREE.Material).opacity = 0.75 * white.value; }

  // The finer hills come from the painter (ground.ts), and the lamps are with what moves (moving.ts).
  protected override hills(): THREE.Object3D { return new THREE.Group(); }
  protected override lamps(): THREE.Object3D { return new THREE.Group(); }
  // And the raised roads and the railway's bridges with what is drawn by hand (raised.ts).
  protected override flyovers(): THREE.Mesh { return new THREE.Mesh(); }
  protected override rails(): THREE.Mesh[] { return []; }
  protected drawn!: Drawn;
  private flats!: THREE.Object3D; private woods!: THREE.Object3D;
  // The bridges over rivers, the harbour, yards and fences (drawn.ts), and the puddles.
  protected override flat({ scenery }: World): THREE.Object3D {
    const all = this.flats = new THREE.Group(), solid = new THREE.Mesh(this.drawn.solid.geometry(), SOLID), clear = new THREE.Mesh(this.drawn.clear.geometry(), CLEAR);
    solid.frustumCulled = clear.frustumCulled = false; clear.renderOrder = 1;
    all.add(solid, clear);
    this.puddles = puddlesOf(scenery); this.puddles.visible = wet.value > 0; all.add(this.puddles);
    return all;
  }
  private puddles?: THREE.Mesh;
  protected override trees(world: World, atlas: HTMLCanvasElement): THREE.Object3D {
    const woods = this.woods = super.trees(world, atlas), { wilds, small } = world.plants, n = wilds.length / 6, own = new Float32Array(n * 2);
    // With how much snow each is covered, if it is small; and its luck: they turn white one after the other.
    for (let i = 0; i < n; i++) { const x = Math.round(wilds[i * 6]! * 23), y = Math.round(wilds[i * 6 + 1]! * 23); own[i * 2] = small[wilds[i * 6 + 3]!] ? 0.15 + noise(x, y, 710) * 0.7 : 9; own[i * 2 + 1] = noise(x, y, 712); }
    (woods as THREE.Mesh).geometry.setAttribute('own', new THREE.InstancedBufferAttribute(own, 2));
    return woods;
  }
  // Trees with soft edges, and no dark ones from the sheet's empty parts.
  protected override upright(...a: Parameters<LiveTurn['upright']>): THREE.Mesh {
    const mesh = super.upright(...a), m = mesh.material as THREE.ShaderMaterial, map = m.uniforms.map!.value as THREE.Texture;
    map.premultiplyAlpha = true; map.anisotropy = 4; m.alphaToCoverage = true;
m.vertexShader = m.vertexShader.replace('varying vec2 v; void main() {', 'uniform float white; attribute vec2 own; varying vec2 v; varying float luck; void main() { luck = own.y;').replace(/}$/, ' if (white > 0.0 && white >= own.x) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }');
    m.fragmentShader = `uniform sampler2D map; uniform sampler2D snow; uniform float white; uniform vec3 tint; varying vec2 v; varying float luck;
void main() {
  vec4 c = texture2D(map, v); if (c.a < 0.08) discard; c.rgb /= c.a;
  if (white > 0.0) { vec2 s = texture2D(snow, v).rg * smoothstep(vec2(0.0), vec2(0.05), vec2(white) - vec2(0.05 + luck * 0.4, 0.5 + luck * 0.45)); c.rgb = mix(c.rgb, vec3(0.933, 0.957, 0.976), max(s.r, s.g)); }
  gl_FragColor = vec4(c.rgb * tint, c.a);
}`;
    return mesh;
  }
  // The simpler models to the graphics card too, a few at a time, so the first zoom needn't wait for them.
  private async ahead(): Promise<void> {
    const spot = new THREE.WebGLRenderTarget(4, 4), scene = new THREE.Scene(), one = new THREE.InstancedMesh(new THREE.BufferGeometry(), SOLID, 1); light(scene); scene.add(one); one.frustumCulled = false;
    for (const s of [...this.shapes.values()]) {
      for (const g of s.levels) { one.geometry = g; this.renderer.setRenderTarget(spot); this.renderer.render(scene, this.view); }
      this.renderer.setRenderTarget(null);
      await new Promise(r => setTimeout(r, 4));
    }
    spot.dispose();
    await this.moving.warm();
  }

  // ---------- day and night ----------

  protected now(): Date { return this.starts.now(); }
  protected skyNow(): Sky { return this.starts.sky ?? naturalSky(this.world.terrain.biome, this.world.view.world.seed, this.now()); }
  private daylight: Light = { phase: 'day', tint: 0xffffff, glow: 0 }; private lit = false; private shone = -Infinity;
  protected light: Light = this.daylight;
  private mode: LightMode = 'auto';
  setMode(mode: LightMode): void { this.mode = mode; this.lit = false; }
  // The light follows the clock; a change of mode takes about half a second.
  private shines(again = false): void {
    const now = performance.now();
    if (!again && this.lit && now - this.shone < 5000) return;
    const to = lightAt(this.now(), this.mode), { tint, glow } = this.daylight, k = this.shone < 0 || Math.abs(to.glow - glow) < 0.02 ? 1 : 0.16;
    this.lit = k === 1; this.shone = now;
    this.daylight = { phase: to.phase, tint: mixColor(tint, to.tint, k), glow: glow + (to.glow - glow) * k };
    if (again) { this.light = this.weather.over(this.daylight); this.tints(true); }
  }
  private tints(again: boolean): void {
    const { tint, glow } = this.light, t = night.tint.value, c = new THREE.Color().setRGB((tint >> 16) / 255, (tint >> 8 & 255) / 255, (tint & 255) / 255, THREE.LinearSRGBColorSpace);
    if (!again && t.equals(c) && night.glow.value === glow) return;
    t.copy(c); night.glow.value = glow; this.stale = true;
    const sea = this.sea.clone().convertLinearToSRGB(); // `sea` as it is by day
    (this.scene.background as THREE.Color).setRGB(sea.r * t.r, sea.g * t.g, sea.b * t.b, THREE.SRGBColorSpace);
  }
  protected looks(): void { this.sky = this.skyNow(); this.when = { ...whenOf(this.now()), air: airOf(this.sky) }; }
  protected sky!: Sky;

  // ---------- the weather and the snow ----------

  protected readonly weather = new Weather();
  protected snow = 0; private treesKnow = 0; private swept = 0;
  // So much of it lies, on everything.
  private whiten(amount: number): void {
    const { world: { plants }, atlas } = this; this.snow = amount; white.value = amount; this.stale = true;
    // Where it lies on the trees: a little, and a lot.
    if (amount && this.treesKnow !== plants.small.length) {
      this.treesKnow = plants.small.length;
      const [some, much] = snowOfPlants(atlas.getContext('2d')!.getImageData(0, 0, atlas.width, atlas.height), plants) as [ImageData, ImageData], both = new Uint8Array(atlas.width * atlas.height * 2);
      for (let i = 0; i < both.length / 2; i++) { both[i * 2] = some.data[i * 4 + 3]!; both[i * 2 + 1] = much.data[i * 4 + 3]!; }
      const t = new THREE.DataTexture(both, atlas.width, atlas.height, THREE.RGFormat); t.unpackAlignment = 1; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
      treeSnow.value.dispose(); treeSnow.value = t;
    }
    this.ground?.lie(amount);
    for (const m of this.spans ?? []) if (m.name === 'snow') this.onBridge(m);
  }
  private fallen = 0; // how much lies, more finely than it is drawn
  private falls(dt: number, now: number): void {
    const { weather, sky, starts } = this; weather.turn(sky, dt);
    if (!starts.fixed) {
      this.fallen = lying(this.fallen, sky, dt); const step = Math.round(this.fallen * 100) / 100;
      if (step !== this.snow) this.whiten(step);
      const { wet: soaked = 0 } = weather.over(this.daylight);
      if (soaked !== wet.value) { wet.value = soaked; if (this.puddles) this.puddles.visible = soaked > 0; this.stale = true; }
    }
    this.light = weather.over(this.daylight); this.tints(false);
    const ploughs = this.cars?.traffic.ploughs; ploughs?.weather(starts.fixed ? this.snow : this.fallen, sky, dt);
    if (!this.snow || !ploughs || now - this.swept < 400) return;
    // Where the ploughs have been.
    this.swept = now;
    const { cols, rows } = this.world.view, had = cleared.value as THREE.DataTexture | null, all = new Uint8Array(cols * rows).fill(255); for (const [cell, n] of ploughs.marks) all[cell] = n * 255;
    const old = had?.image.data as Uint8Array | undefined;
    if (old?.length === all.length && all.every((n, i) => Math.abs(n - old[i]!) < 6)) return;
    had?.dispose(); const t = cleared.value = new THREE.DataTexture(all, cols, rows, THREE.RedFormat); t.unpackAlignment = 1; t.needsUpdate = true; plan.value.set(cols, rows); this.stale = true;
  }

  // ---------- looking round ----------

  protected resize(): void { this.width = innerWidth; this.height = innerHeight; this.renderer.setSize(this.width, this.height); this.seen.x = NaN; }

  // A step on the screen, in tiles, as the city stands now; and back.
  protected step(dx: number, dy: number): { x: number; y: number } {
    const a = dx / this.zoom / (TILE_W / 2), b = dy / this.zoom / (TILE_W / 4), x = (a + b) / 2, y = (b - a) / 2, cos = Math.cos(this.angle), sin = Math.sin(this.angle);
    return { x: x * cos - y * sin, y: x * sin + y * cos };
  }
  protected along(dx: number, dy: number): { x: number; y: number } {
    const cos = Math.cos(this.angle), sin = Math.sin(this.angle), p = iso(dx * cos + dy * sin, dy * cos - dx * sin);
    return { x: p.x * this.zoom, y: p.y * this.zoom };
  }
  shade(on = !this.renderer.shadowMap.enabled): void {
    const sun = this.sun!;
    this.renderer.shadowMap.enabled = sun.castShadow = on;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    if (!this.cover) {
      this.cover = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.28, depthWrite: false }));
      this.cover.receiveShadow = true; this.cover.renderOrder = -1000; this.scene.add(this.cover, sun.target);
    }
    this.cover.visible = on;
    for (const { mesh } of this.slots) mesh.castShadow = mesh.receiveShadow = on;
    SOLID.needsUpdate = STREET.needsUpdate = CLEAR.needsUpdate = true; this.stale = true;
  }
  private cover?: THREE.Mesh;

  // ---------- drawing ----------

  // Tiles from the middle of the view to its corners, seen from any side.
  protected reach(more = 0): number { return Math.hypot(this.width + more * 2, (this.height + more * 2) * 2) / this.zoom / (TILE_W * Math.SQRT1_2) / 2; }

  // Of everything that stands, only what can come into view from any side: looked up again when the camera has gone some way.
  private gather(): void {
    if (this.stands.changed) { this.stands.changed = false; this.seen.x = NaN; }
    const { x, y } = this.centre, reach = this.reach(MARGIN) + 12, s = this.seen;
    if (!(Math.hypot(s.x - x, s.y - y) + reach < s.reach && this.zoom < s.zoom * 1.6)) {
      this.seen = { x, y, reach: reach + 14 / Math.min(1, this.zoom), zoom: this.zoom };
      const cx = x / CELL, cz = y / CELL, far = this.seen.reach / CELL;
      for (const { mesh, at, matrices, ids } of this.slots) {
        const to = mesh.instanceMatrix.array as Float32Array;
        let n = 0;
        for (let i = 0; i < at.length / 2; i++) if (Math.hypot(at[i * 2]! - cx, at[i * 2 + 1]! - cz) < far && this.stands.kept(ids![i])) { for (let k = 0; k < 16; k++) to[n * 16 + k] = matrices[i * 16 + k]!; n++; }
        mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
      }
    }
    const halos = night.glow.value > 0 && this.zoom > 0.25; // smaller than a pixel from further off
    for (const { model, mesh } of this.slots) {
      const { levels, reach } = this.shapes.get(model)!;
      mesh.visible = mesh.count > 0 && reach * PX * this.zoom > LEAST; mesh.geometry = levels[this.level]!;
      for (const c of mesh.children as THREE.InstancedMesh[]) { c.count = mesh.count; c.visible = c.material !== HALOS || halos; }
    }
  }

  // All that stands still: drawn anew only when it has to be. Returns how far the view has slid since, in the screen's points,
  // and how much larger it is now: a slow card doesn't draw it for every step of a zoom (pace.ts).
  private still(ratio: number, now: number): { x: number; y: number; by: number } {
    const { zoom, angle, centre, was, ground } = this, w = Math.floor(this.width * ratio), h = Math.floor(this.height * ratio), room = was?.whole ? MARGIN : 0;
    if (zoom !== this.zoomed.to) this.zoomed = { to: zoom, at: now, out: zoom < this.zoomed.to };
    const alike = !!was && was.angle === angle && was.w === w && was.h === h, by = alike ? zoom / was.zoom : 1, same = alike && by === 1, d = alike ? this.along(centre.x - was.x, centre.y - was.y) : { x: 0, y: 0 }, slid = same ? { x: Math.round(d.x * ratio), y: Math.round(d.y * ratio) } : { x: d.x * ratio, y: d.y * ratio };
    this.rest = same ? this.rest + 1 : 0;
    const zooms = alike && now - this.zoomed.at < QUIET && this.pace.slow(now);
    // On a slow card sharper land and the margin wait till the zoom is over: each would draw all of it once more between two steps.
    if (same && !this.stale && !this.stands.changed && Math.abs(slid.x) <= room && Math.abs(slid.y) <= room && (zooms || was.changes === ground.changes && (was.whole || this.rest < RESTS))) { this.anewAt = now; return { ...slid, by }; }
    if (zooms && !same && !this.stale && !this.stands.changed && now - this.anewAt < OLDEST && fills(w, h, by, slid, room)) return { ...slid, by };
    const more = same || zooms && this.zoomed.out ? MARGIN : 0; // while it turns or zooms, only what is seen, or soon will be
    this.gather();
    this.camera(zoom, (w + more * 2) / ratio, (h + more * 2) / ratio, centre, angle, 0);
    if (this.sun?.castShadow) {
      const c = this.sun.shadow.camera, half = this.reach(more) / CELL + 4, m = new THREE.Vector3(centre.x / CELL, 0, centre.y / CELL).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
      this.sun.target.position.copy(m); this.sun.position.copy(m).add(new THREE.Vector3(-3, 8, 5).multiplyScalar(12));
      c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = 400; c.updateProjectionMatrix();
    }
    this.kept.size(w + MARGIN * 2, h + MARGIN * 2);
    this.kept.draw(this.renderer, this.scene, this.view, MARGIN - more, MARGIN - more, w + more * 2, h + more * 2);
    this.redrawn++; this.calls = this.renderer.info.render.calls; this.triangles = this.renderer.info.render.triangles;
    this.was = { x: centre.x, y: centre.y, zoom, angle, w, h, changes: ground.changes, whole: more > 0 }; this.stale = false; this.anew = true; this.anewAt = now;
    return { x: 0, y: 0, by: 1 };
  }

  private frame(now: number): void {
    requestAnimationFrame(t => this.frame(t));
    const start = performance.now(), dt = Math.min(0.25, (now - this.last) / 1000);
    if (this.last) { this.gaps.push(now - this.last); this.pace.add(now - this.last, this.anew, start); } this.anew = false;
    this.last = now;
    this.before(dt, start);
    if (Math.floor(now / 1000) !== this.lookedAt) { this.lookedAt = Math.floor(now / 1000); this.looks(); }
    this.shines(); this.falls(dt, start);
    const { x, y } = this.centre, span = this.reach(), reach = span + 8, ratio = this.renderer.getPixelRatio();
    this.level = CELLS.findLastIndex(c => c * PX * this.zoom * ratio <= 1);
    this.ground.look(x - span, y - span, x + span, y + span, this.zoom);
    this.folk.live(dt, this.when, this.angle);
    this.alive(dt, start);
    this.moving.update(dt, this.when, p => Math.hypot(p.x - x, p.y - y) > reach + 12, x, y, reach, this.zoom, this.level);
    this.cars?.update(dt, this.when, x, y, reach, this.level);
    this.folk.draw(this.angle, x, y, reach, this.zoom);
    this.stands.update(dt, start, this.level);
    this.after(dt, start);
    night.zoom.value = this.zoom * ratio;
    this.weather.update(dt, this.width, this.height, this.zoom, this.centre, (x, y) => this.step(x, y), this.light);
    this.draw(ratio, start);
    this.costs.push(performance.now() - start);
    if (this.costs.length > 600) this.costs.shift(); if (this.gaps.length > 600) this.gaps.shift();
  }
  draw(ratio = this.renderer.getPixelRatio(), now = performance.now()): void {
    const slid = this.still(ratio, now), { view, eye } = this, by = PX * this.zoom * ratio, w = Math.floor(this.width * ratio), h = Math.floor(this.height * ratio);
    eye.position.copy(view.position); eye.quaternion.copy(view.quaternion); eye.near = view.near; eye.far = view.far;
    eye.left = (slid.x - w / 2) / by; eye.right = (slid.x + w / 2) / by; eye.top = (h / 2 - slid.y) / by; eye.bottom = (-h / 2 - slid.y) / by; eye.updateProjectionMatrix();
    this.moves.rotation.y = this.angle; shadeFor(eye, h);
    this.kept.show(this.renderer, MARGIN + slid.x, MARGIN - slid.y, slid.by, w, h);
    this.renderer.render(this.live, eye);
  }
  touch(): void { this.stale = true; } // for measuring: all of it is drawn anew

  stats() {
    const mid = (l: number[], k: number) => +([...l].sort((a, b) => a - b)[Math.floor((l.length - 1) * k)] ?? 0).toFixed(1), { memory } = this.renderer.info;
    return { fps: Math.round(1000 / (mid(this.gaps, 0.5) || 1)), worstGap: mid(this.gaps, 0.99), cost: mid(this.costs, 0.5), worstCost: mid(this.costs, 0.99), calls: this.calls, triangles: this.triangles, redrawn: this.redrawn, textures: memory.textures, geometries: memory.geometries, cars: this.cars?.traffic.cars.length ?? 0, times: this.times };
  }
  get context(): WebGLRenderingContext | WebGL2RenderingContext { return this.renderer.getContext(); }
}
