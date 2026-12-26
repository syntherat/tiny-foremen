// The city in 3D (docs/city-3d.md), beside the page's own until it can do all that one does. It only looks: nothing here
// changes the city, and the page itself doesn't use it yet.
//   /three/?project=<folder>   drag, wheel, Q and E, S for shadows; &hour=22, &snow=0.5, &wet=1, &traffic=0, &x=&y=&zoom= for a place (tiles)
import type * as Phaser from 'phaser';
import '../city/scene.ts'; // first, as in the city: its parts need each other in this order
import * as THREE from 'three';
import { airportStaged } from '../../shared/city/airportWorks.ts';
import { cuttings } from '../../shared/city/cuttings.ts';
import { Lanes } from '../../shared/city/lanes.ts';
import { placesAre } from '../../shared/city/parking.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { plantsOf, type Wild } from '../../shared/city/plants.ts';
import { sceneryOf, type Scenery } from '../../shared/city/scenery.ts';
import { airOf, whenOf, type When } from '../../shared/city/day.ts';
import { lyingNow, naturalSky } from '../../shared/city/sky.ts';
import type { CityView } from '../../shared/city/view.ts';
import { lightAt } from '../../shared/daylight.ts';
import { Terrain } from '../../shared/terrain.ts';
import type { VehicleSheet } from '../../shared/vehicles.ts';
import type { TrainSheets } from '../../shared/trains.ts';
import { files, light } from '../../scripts/render/build.ts';
import { ART_AT } from '../artAt.ts';
import { iso, TILE_W } from '../iso.ts';
import { originOf } from '../modernBuildings.ts';
import { NATURE, NATURE_ATLAS, prepareNature, wildLook } from '../nature.ts';
import { PALETTES } from '../palette.ts';
import { projectInUrl } from '../projects.ts';
import type { World } from '../city/side.ts';
import { snowOfPlants } from '../city/treeSnow.ts';
import { breathe, forget, LiveTurn, merged, modelsOf, night, treeSnow, white, type Placed } from '../city/turn.ts';
import { fetchCity } from '../city/view.ts';
import type { Plants } from '../city/worker.ts';
import { Cars } from './cars.ts';
import { drawnOf, type Drawn } from './drawn.ts';
import { Ground } from './ground.ts';
import { Kept } from './kept.ts';
import { PX } from './lights.ts';
import { Moving } from './moving.ts';
import { puddlesOf } from './puddles.ts';
import { CELLS, CLEAR, HALOS, SOLID, solidOf, STREET, wet, type Solid } from './solids.ts';

const q = new URLSearchParams(location.search), says = document.getElementById('says')!, page = document.getElementById('game')!;
const MAX_ZOOM = 2.5, TURN_MS = 350;
const MARGIN = 256; // the screen's points kept round the view: so far it can slide before the city is drawn again
const RESTS = 8; //   pictures after a turn or a zoom till that margin is drawn too
const UNLIT = /^(lot|parking)|-taxis-|bus-shelter/; // parked cars, with nobody in them, and glass with no room behind it
const LEAST = 2.5; // pixels: what is smaller than this from its middle to its edge isn't drawn
const SMALL = new Set(['bush', 'flower', 'grass', 'mushroom', 'reeds', 'lily']);
const began = performance.now(), times: Record<string, number> = {}, mark = (name: string) => { times[name] = Math.round(performance.now() - began); };

// The few things the trees' sheet and the kits' sizes ask of the 2D engine, which isn't started here.
type Frame = { cutX: number; cutY: number; cutWidth: number; cutHeight: number; pivotX: number; pivotY: number };
async function pretend(kits: string[]): Promise<{ scene: Phaser.Scene; atlas: () => { canvas: HTMLCanvasElement; frames: Map<string, Frame> } }> {
  const images = new Map<string, HTMLImageElement>(), json = new Map<string, unknown>(), frames = new Map<string, Frame>();
  let canvas!: HTMLCanvasElement;
  await Promise.all([
    ...NATURE.map(async f => { const i = new Image(); i.src = `${ART_AT}kenney/nature/${f}.png`; await i.decode(); images.set(`kenney/nature/${f}`, i); }),
    ...kits.map(async k => json.set(`kenney/${k}/origins`, await (await fetch(`${ART_AT}kenney/${k}/origins.json`)).json())),
  ]);
  const textures = {
    get: (key: string) => ({ getSourceImage: () => images.get(key) }), remove: () => {}, exists: () => false,
    createCanvas: (_: string, width: number, height: number) => {
      canvas = Object.assign(document.createElement('canvas'), { width, height });
      return { context: canvas.getContext('2d', { willReadFrequently: true }), refresh: () => {}, add: (name: string, _n: number, cutX: number, cutY: number, cutWidth: number, cutHeight: number) => { const f = { cutX, cutY, cutWidth, cutHeight, pivotX: 0, pivotY: 0 }; frames.set(name, f); return f; } };
    },
  };
  return { scene: { textures, cache: { json } } as unknown as Phaser.Scene, atlas: () => ({ canvas, frames }) };
}

type Sheets = { cars: VehicleSheet; trains: TrainSheets };
type Slot = LiveTurn['slots'][number];
type Shown = { x: number; y: number; zoom: number; angle: number; w: number; h: number; changes: number; whole: boolean }; // whole: with its margin

class City3 extends LiveTurn {
  centre = { x: 0, y: 0 }; // the tile in the middle
  zoom = 1;
  angle = 0; // radians; a quarter for each side
  least = 0.05;
  private goal = 0; // the side it turns to
  private turnFrom = 0;
  private turnAt = -1;
  private seen = { x: NaN, y: NaN, reach: 0, zoom: 0 };
  private world!: World; private atlas!: HTMLCanvasElement; private snow = 0;
  private ground!: Ground; private cars?: Cars; private moving!: Moving;
  private readonly shapes = new Map<string, Solid>(); // of every model
  // What moves is drawn over the rest, which is kept as it was last drawn.
  private readonly kept = new Kept();
  private was?: Shown;
  private stale = true; private rest = 0;
  private readonly live = new THREE.Scene();
  private readonly moves = new THREE.Group();
  private readonly eye = new THREE.OrthographicCamera();
  private level = 0; // how simple the models are now (solids.ts)
  private sun?: THREE.DirectionalLight;
  private last = 0;
  private from = Date.now(); private begun = 0; private lookedAt = -1; private when!: When;
  readonly costs: number[] = []; readonly gaps: number[] = []; redrawn = 0; calls = 0; triangles = 0;
  width = innerWidth; height = innerHeight;

  worldOf!: (view: CityView, scenery: Scenery, plants: Wild[]) => World;
  async begin(world: World, atlas: HTMLCanvasElement, snow: number, date: Date, sheets: Sheets, share: number): Promise<void> {
    const { view, scenery } = world;
    this.world = world; this.atlas = atlas; this.snow = snow; this.from = date.getTime(); this.begun = performance.now();
    this.renderer.setPixelRatio(Number(q.get('sharp') ?? 1)); // 1, as the page has it; 2: four times the pixels
    white.value = snow; wet.value = Number(q.get('wet') ?? 0);
    if (snow) {
      // What lies on the trees: a little and a lot, as one picture for how much there is.
      const image = atlas.getContext('2d')!.getImageData(0, 0, atlas.width, atlas.height), c = Object.assign(document.createElement('canvas'), { width: atlas.width, height: atlas.height }), pen = c.getContext('2d')!;
      snowOfPlants(image, world.plants).forEach((p, n) => { const one = Object.assign(document.createElement('canvas'), { width: p.width, height: p.height }); one.getContext('2d')!.putImageData(p, 0, 0); pen.globalAlpha = n ? Math.max(0, snow * 2 - 1) : Math.min(1, snow * 2); pen.drawImage(one, 0, 0); });
      treeSnow.value = new THREE.CanvasTexture(c); treeSnow.value.flipY = false; treeSnow.value.colorSpace = THREE.SRGBColorSpace;
    }
    light(this.live); this.live.add(this.moves);
    this.sun = this.scene.children.find(o => o instanceof THREE.DirectionalLight) as THREE.DirectionalLight;
    this.sea = new THREE.Color(PALETTES[world.terrain.biome].sea); this.scene.background = this.sea.clone();
    this.shines();
    this.ground = new Ground(this.renderer, view, snow, Math.max(2, Math.min(3, (navigator.hardwareConcurrency || 4) >> 1)));
    this.city.add(this.ground.group);
    if (share) { this.cars = new Cars(view, scenery, sheets.cars, this.when, share); this.moves.add(this.cars.group); }
    this.moving = new Moving(view, scenery, sheets.trains, this.when, this.cars?.traffic);
    this.moving.leaf = (key, state) => this.open(key, state);
    this.moves.add(this.moving.group);
    this.drawn = drawnOf(world, this.baseOf);
    await this.prepare(world, atlas);
    this.shines(true); // preparing sets the background to its own
    await this.moving.set(view, scenery, this.drawn, id => this.solid(id));
    mark('models');
    this.renderer.autoClear = false; // it is drawn in two parts, one over the other
    Object.assign(this.canvas.style, { display: 'block' });
    this.fit(view);
    this.resize();
    addEventListener('resize', () => this.resize());
    this.hold();
    while (this.ground.busy) await new Promise(r => setTimeout(r, 20));
    mark('ground');
    requestAnimationFrame(t => this.frame(t));
    this.ground.onFleet = fleet => this.moving.sail(fleet, this.when.hour);
    this.ground.fleet();
    void this.ahead();
  }

  // The city grew: what is new stands up while the old one is still shown. The land is painted again only where it changed.
  // Its plan comes from the painter's thread, and the page's own work is spread over some pictures.
  // If it grows again meanwhile, that comes next, and only the latest.
  private later?: CityView | undefined; private growing?: Promise<void> | undefined;
  grow(view: CityView): Promise<void> {
    this.later = view;
    return this.growing ??= (async () => { try { while (this.later) { const next = this.later; this.later = undefined; await this.become(next); } } finally { this.growing = undefined; } })();
  }
  private async become(view: CityView): Promise<void> {
    const { scenery, plants, lanes, places } = await this.ground.renew(view), pause = () => new Promise<void>(done => requestAnimationFrame(() => setTimeout(done)));
    placesAre(places, view, scenery, Lanes.back(lanes));
    await pause();
    const world = this.world = this.worldOf(view, scenery, plants);
    await pause();
    const old = [this.flats, this.woods], drawn = drawnOf(world, this.baseOf);
    await pause();
    this.drawn = drawn;
    const land = this.flat(world);
    await pause();
    const woods = this.trees(world, this.atlas);
    await this.renew(world);
    this.city.add(land, woods);
    for (const o of old) { this.city.remove(o); o.traverse(m => (m as THREE.Mesh).geometry?.dispose()); }
    this.seen.x = NaN; this.stale = true;
    await pause();
    await this.moving.set(view, scenery, this.drawn, id => this.solid(id));
    await pause();
    this.cars?.setCity(view, scenery, lanes);
    if (this.sun?.castShadow) this.shade(true);
  }

  // ---------- what stands there ----------

  private async solid(model: string): Promise<Solid> {
    let s = this.shapes.get(model);
    if (!s) { const parts = await merged(model); forget(model); this.shapes.set(model, s = solidOf(parts, !UNLIT.test(model))); for (const p of parts) p.geometry.dispose(); }
    return s;
  }
  protected override async models(world: World): Promise<Slot[]> {
    const slots: Slot[] = [], streets = new Set(world.scenery.streets.map(s => s.piece.id)), groups = new Map<string, Placed[]>(), m = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3();
    const all = modelsOf(world, this.baseOf).filter(p => !p.model.startsWith('signal-')); // the signals change (moving.ts)
    for (const { model, x, y, turn } of this.drawn.more) all.push({ model, x: x / CELL, z: y / CELL, turn });
    for (const p of all) { const list = groups.get(p.model); if (list) list.push(p); else groups.set(p.model, [p]); }
    // Several at a time: most of it is waiting for their files.
    const names = [...groups.keys()], next = async (): Promise<void> => { for (let m = names.shift(); m; m = names.shift()) await this.solid(m); };
    await Promise.all(Array.from({ length: 12 }, next));
    for (const [model, list] of groups) {
      const { levels, clear, halo } = this.shapes.get(model)!, mesh = new THREE.InstancedMesh(levels[this.level], streets.has(model) ? STREET : SOLID, list.length);
      list.forEach((p, i) => mesh.setMatrixAt(i, m.compose(at.set(p.x, p.y ?? 0, p.z), turn.setFromAxisAngle(up, p.turn * Math.PI / 2), size.setScalar(p.size ?? 1))));
      mesh.frustumCulled = false;
      for (const [shape, look] of [[clear, CLEAR], [halo, HALOS]] as const) if (shape) { const more = new THREE.InstancedMesh(shape, look, 0); more.instanceMatrix = mesh.instanceMatrix; more.frustumCulled = false; mesh.add(more); }
      slots.push({ model, mesh, at: Float32Array.from(list.flatMap(p => [p.x, p.z])), matrices: Float32Array.from(mesh.instanceMatrix.array) });
      await breathe();
    }
    return slots;
  }
  protected override async stand(world: World): Promise<void> {
    const old = (this.spans ?? []).filter(m => m.name === 'moves');
    await super.stand(world);
    for (const m of old) this.moves.remove(m);
    for (const m of this.spans ?? []) { if (m.name === 'moves') this.moves.add(m); if (m.name === 'snow') { m.visible = this.snow > 0; (m.material as THREE.Material).opacity = 0.75 * this.snow; } }
  }

  // The finer hills come from the painter (ground.ts), and the lamps are with what moves (moving.ts).
  protected override hills(): THREE.Object3D { return new THREE.Group(); }
  protected override lamps(): THREE.Object3D { return new THREE.Group(); }
  // And the raised roads and the railway's bridges with what is drawn by hand (raised.ts).
  protected override flyovers(): THREE.Mesh { return new THREE.Mesh(); }
  protected override rails(): THREE.Mesh[] { return []; }
  private drawn!: Drawn;
  private flats!: THREE.Object3D; private woods!: THREE.Object3D;
  // The bridges over rivers, the harbour, yards and fences (drawn.ts), and the puddles.
  protected override flat({ scenery }: World): THREE.Object3D {
    const all = this.flats = new THREE.Group(), solid = new THREE.Mesh(this.drawn.solid.geometry(), SOLID), clear = new THREE.Mesh(this.drawn.clear.geometry(), CLEAR);
    solid.frustumCulled = clear.frustumCulled = false; clear.renderOrder = 1;
    all.add(solid, clear);
    if (wet.value) all.add(puddlesOf(scenery));
    return all;
  }
  protected override trees(...a: Parameters<LiveTurn['trees']>): THREE.Object3D { return this.woods = super.trees(...a); }
  // Trees with soft edges, and no dark ones from the sheet's empty parts.
  protected override upright(...a: Parameters<LiveTurn['upright']>): THREE.Mesh {
    const mesh = super.upright(...a), m = mesh.material as THREE.ShaderMaterial, map = m.uniforms.map!.value as THREE.Texture;
    map.premultiplyAlpha = true; map.anisotropy = 4; m.alphaToCoverage = true;
    m.fragmentShader = 'uniform sampler2D map; uniform sampler2D snow; uniform float white; uniform vec3 tint; varying vec2 v; void main() { vec4 c = texture2D(map, v); if (c.a < 0.08) discard; c.rgb /= c.a; if (white > 0.0) c.rgb = mix(c.rgb, vec3(0.933, 0.957, 0.976), texture2D(snow, v).a); gl_FragColor = vec4(c.rgb * tint, c.a); }';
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
    await this.cars?.warm();
  }

  // ---------- day and night ----------

  private now(): Date { return new Date(this.from + performance.now() - this.begun); }
  private shines(again = false): void {
    const now = this.now(), { biome } = this.world.terrain, sky = naturalSky(biome, this.world.view.world.seed, now), { tint, glow } = lightAt(now), t = night.tint.value, c = new THREE.Color().setRGB((tint >> 16) / 255, (tint >> 8 & 255) / 255, (tint & 255) / 255, THREE.LinearSRGBColorSpace);
    this.when = { ...whenOf(now), air: airOf(sky) }; this.sky = sky;
    if (!again && t.equals(c) && night.glow.value === glow) return;
    t.copy(c); night.glow.value = glow; this.stale = true;
    const sea = this.sea.clone().convertLinearToSRGB(); // `sea` as it is by day
    (this.scene.background as THREE.Color).setRGB(sea.r * t.r, sea.g * t.g, sea.b * t.b, THREE.SRGBColorSpace);
  }
  private sky!: ReturnType<typeof naturalSky>;

  // ---------- looking round ----------

  private resize(): void { this.width = innerWidth; this.height = innerHeight; this.renderer.setSize(this.width, this.height); this.seen.x = NaN; }

  private fit(view: CityView): void {
    this.centre = { x: Number(q.get('x') ?? view.width / 2), y: Number(q.get('y') ?? view.height / 2) };
    this.least = Math.min(this.width / ((view.width + view.height) * TILE_W / 2), this.height / ((view.width + view.height) * TILE_W / 4)) * 0.9;
    this.zoom = Number(q.get('zoom') ?? this.least * 1.1);
    this.angle = this.goal = this.turnFrom = Number(q.get('turn') ?? 0) * Math.PI / 2;
  }

  // A step on the screen, in tiles, as the city stands now; and back.
  private step(dx: number, dy: number): { x: number; y: number } {
    const a = dx / this.zoom / (TILE_W / 2), b = dy / this.zoom / (TILE_W / 4), x = (a + b) / 2, y = (b - a) / 2, cos = Math.cos(this.angle), sin = Math.sin(this.angle);
    return { x: x * cos - y * sin, y: x * sin + y * cos };
  }
  private along(dx: number, dy: number): { x: number; y: number } {
    const cos = Math.cos(this.angle), sin = Math.sin(this.angle), p = iso(dx * cos + dy * sin, dy * cos - dx * sin);
    return { x: p.x * this.zoom, y: p.y * this.zoom };
  }
  zoomAt(sx: number, sy: number, wish: number): void {
    const from = this.step(sx - this.width / 2, sy - this.height / 2);
    this.zoom = Math.max(this.least, Math.min(MAX_ZOOM, wish));
    const to = this.step(sx - this.width / 2, sy - this.height / 2);
    this.centre = { x: this.centre.x + from.x - to.x, y: this.centre.y + from.y - to.y };
  }
  // It may be asked again on the way: it goes on from where it is.
  rotate(way: 1 | -1): void { this.goal += way * Math.PI / 2; this.turnFrom = this.angle; this.turnAt = performance.now(); }
  get isTurning(): boolean { return this.turnAt >= 0; }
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

  private hold(): void {
    let from: { x: number; y: number } | undefined;
    page.addEventListener('pointerdown', e => { from = { x: e.clientX, y: e.clientY }; page.setPointerCapture(e.pointerId); page.style.cursor = 'grabbing'; });
    page.addEventListener('pointerup', () => { from = undefined; page.style.cursor = ''; });
    page.addEventListener('pointermove', e => {
      if (!from) return;
      const d = this.step(from.x - e.clientX, from.y - e.clientY);
      this.centre = { x: this.centre.x + d.x, y: this.centre.y + d.y };
      from = { x: e.clientX, y: e.clientY };
    });
    page.addEventListener('wheel', e => { e.preventDefault(); this.zoomAt(e.clientX, e.clientY, this.zoom * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    addEventListener('keydown', e => { if (e.key === 'q') this.rotate(-1); if (e.key === 'e') this.rotate(1); if (e.key === 's') this.shade(); });
  }

  // ---------- drawing ----------

  // Tiles from the middle of the view to its corners, seen from any side.
  private reach(more = 0): number { return Math.hypot(this.width + more * 2, (this.height + more * 2) * 2) / this.zoom / (TILE_W * Math.SQRT1_2) / 2; }

  // Of everything that stands, only what can come into view from any side: looked up again when the camera has gone some way.
  private pick(): void {
    const { x, y } = this.centre, reach = this.reach(MARGIN) + 12, s = this.seen;
    if (!(Math.hypot(s.x - x, s.y - y) + reach < s.reach && this.zoom < s.zoom * 1.6)) {
      this.seen = { x, y, reach: reach + 14 / Math.min(1, this.zoom), zoom: this.zoom };
      const cx = x / CELL, cz = y / CELL, far = this.seen.reach / CELL;
      for (const { mesh, at, matrices } of this.slots) {
        const to = mesh.instanceMatrix.array as Float32Array;
        let n = 0;
        for (let i = 0; i < at.length / 2; i++) if (Math.hypot(at[i * 2]! - cx, at[i * 2 + 1]! - cz) < far) { for (let k = 0; k < 16; k++) to[n * 16 + k] = matrices[i * 16 + k]!; n++; }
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

  // All that stands still: drawn anew only when it has to be. Returns how far the view has slid since, in the screen's points.
  private still(ratio: number): { x: number; y: number } {
    const { zoom, angle, centre, was, ground } = this, w = Math.floor(this.width * ratio), h = Math.floor(this.height * ratio), room = was?.whole ? MARGIN : 0;
    const same = !!was && was.zoom === zoom && was.angle === angle && was.w === w && was.h === h, d = same ? this.along(centre.x - was.x, centre.y - was.y) : { x: 0, y: 0 }, slid = { x: Math.round(d.x * ratio), y: Math.round(d.y * ratio) };
    this.rest = same ? this.rest + 1 : 0;
    if (same && !this.stale && was.changes === ground.changes && Math.abs(slid.x) <= room && Math.abs(slid.y) <= room && (was.whole || this.rest < RESTS)) return slid;
    const more = same ? MARGIN : 0; // while it turns or zooms, only what is seen
    this.pick();
    this.camera(zoom, (w + more * 2) / ratio, (h + more * 2) / ratio, centre, angle, 0);
    if (this.sun?.castShadow) {
      const c = this.sun.shadow.camera, half = this.reach(more) / CELL + 4, m = new THREE.Vector3(centre.x / CELL, 0, centre.y / CELL).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
      this.sun.target.position.copy(m); this.sun.position.copy(m).add(new THREE.Vector3(-3, 8, 5).multiplyScalar(12));
      c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = 400; c.updateProjectionMatrix();
    }
    this.kept.size(w + MARGIN * 2, h + MARGIN * 2);
    this.kept.draw(this.renderer, this.scene, this.view, MARGIN - more, MARGIN - more, w + more * 2, h + more * 2);
    this.redrawn++; this.calls = this.renderer.info.render.calls; this.triangles = this.renderer.info.render.triangles;
    this.was = { x: centre.x, y: centre.y, zoom, angle, w, h, changes: ground.changes, whole: more > 0 }; this.stale = false;
    return { x: 0, y: 0 };
  }

  private frame(now: number): void {
    requestAnimationFrame(t => this.frame(t));
    const start = performance.now(), dt = Math.min(0.25, (now - this.last) / 1000);
    if (this.last) this.gaps.push(now - this.last);
    this.last = now;
    if (this.turnAt >= 0) {
      const k = Math.min(1, (start - this.turnAt) / TURN_MS), e = 1 - (1 - k) ** 3;
      this.angle = this.turnFrom + (this.goal - this.turnFrom) * e;
      if (k === 1) this.turnAt = -1;
    }
    if (Math.floor(now / 1000) !== this.lookedAt) { this.lookedAt = Math.floor(now / 1000); this.shines(); }
    const { x, y } = this.centre, span = this.reach(), reach = span + 8, ratio = this.renderer.getPixelRatio();
    this.level = CELLS.findLastIndex(c => c * PX * this.zoom * ratio <= 1);
    this.ground.look(x - span, y - span, x + span, y + span, this.zoom);
    this.cars?.traffic.ploughs.weather(this.snow, this.sky, dt);
    this.moving.update(dt, this.when, p => Math.hypot(p.x - x, p.y - y) > reach + 12, x, y, reach, this.zoom);
    this.cars?.update(dt, this.when, x, y, reach, this.level);
    night.zoom.value = this.zoom * ratio;
    this.draw(ratio);
    this.costs.push(performance.now() - start);
    if (this.costs.length > 600) this.costs.shift(); if (this.gaps.length > 600) this.gaps.shift();
  }
  draw(ratio = this.renderer.getPixelRatio()): void {
    const slid = this.still(ratio), { view, eye } = this, by = PX * this.zoom * ratio, w = Math.floor(this.width * ratio), h = Math.floor(this.height * ratio);
    eye.position.copy(view.position); eye.quaternion.copy(view.quaternion); eye.near = view.near; eye.far = view.far;
    eye.left = (slid.x - w / 2) / by; eye.right = (slid.x + w / 2) / by; eye.top = (h / 2 - slid.y) / by; eye.bottom = (-h / 2 - slid.y) / by; eye.updateProjectionMatrix();
    this.moves.rotation.y = this.angle;
    this.kept.show(this.renderer, MARGIN + slid.x, MARGIN - slid.y);
    this.renderer.render(this.live, eye);
  }
  touch(): void { this.stale = true; } // for measuring: all of it is drawn anew

  stats() {
    const mid = (l: number[], k: number) => +([...l].sort((a, b) => a - b)[Math.floor((l.length - 1) * k)] ?? 0).toFixed(1), { memory } = this.renderer.info;
    return { fps: Math.round(1000 / (mid(this.gaps, 0.5) || 1)), worstGap: mid(this.gaps, 0.99), cost: mid(this.costs, 0.5), worstCost: mid(this.costs, 0.99), calls: this.calls, triangles: this.triangles, redrawn: this.redrawn, textures: memory.textures, geometries: memory.geometries, cars: this.cars?.traffic.cars.length ?? 0, times };
  }
  get context(): WebGLRenderingContext | WebGL2RenderingContext { return this.renderer.getContext(); }
}

async function start(): Promise<void> {
  const got = await fetchCity(projectInUrl() || undefined, true);
  if (!got || got === 'planning') { says.textContent = 'This project has no city yet.'; return; }
  mark('city');
  const date = new Date(); if (q.has('hour')) date.setHours(0, Number(q.get('hour')) * 60, 0, 0);
  const json = async <T>(path: string) => await (await fetch(ART_AT + path)).json() as T;
  const [{ scene, atlas }, cars, trains] = await Promise.all([pretend(['roads', 'suburban', 'commercial', 'industrial', 'cars', 'made']), json<VehicleSheet>('kenney/vehicles/vehicles.json'), json<TrainSheets>('trains/trains.json')]);
  const { world: { seed } } = got.view, land = airportStaged(got.view, Date.now()), raw = new Terrain(land.world, land.width, land.height), terrain = cuttings(raw, land);
  const snow = Number(q.get('snow') ?? lyingNow(terrain.biome, seed, date));
  prepareNature(scene, terrain.biome);
  const { canvas, frames } = atlas(), names = new Map<string, number>(), cuts: number[] = [], small: number[] = [], city = new City3(page, key => originOf(scene, key).base);
  // The city as this plan has it, on the same land.
  const worldOf = city.worldOf = (view, scenery, all) => {
    const wilds = all.filter(w => !(snow > 0.5 && SMALL.has(w.kind))), list = new Float32Array(wilds.length * 6);
    wilds.forEach((w, i) => {
      const look = wildLook(w, terrain.biome), f = frames.get(look.frame)!;
      let n = names.get(look.frame);
      if (n === undefined) { names.set(look.frame, n = names.size); cuts.push(f.cutX, f.cutY, f.cutWidth, f.cutHeight, f.pivotX * f.cutWidth, f.pivotY * f.cutHeight); small.push(SMALL.has(w.kind) ? 1 : 0); }
      list.set([w.x, w.y, w.up, n, look.scale * look.tall / f.cutHeight, Math.abs(look.scale) * look.tall / f.cutHeight], i * 6);
    });
    const plants: Plants = { image: undefined as unknown as ImageBitmap, wilds: list, frames: Float32Array.from(cuts), small: Uint8Array.from(small) };
    return { view, terrain, scenery, plants, names: [...names.keys()], flats: undefined as unknown as World['flats'] };
  };
  const scenery = sceneryOf(land, raw), world = worldOf(land, scenery, plantsOf(terrain, scenery));
  mark('land');
  files.url = path => path.replace(/^\/assets\//, ART_AT + 'models/');
  await city.begin(world, canvas, snow, date, { cars, trains }, Number(q.get('traffic') ?? 1));
  if (q.has('shadows')) city.shade(true);
  mark('ready');
  Object.assign(window, { three: city, iso, setView: (view: CityView) => city.grow(view), view: land });
  if (q.has('quiet')) { says.hidden = true; return; }
  setInterval(() => { const s = city.stats(); says.textContent = `The city in 3D: ${got.view.called ?? got.view.name}\n${s.fps} pictures a second, ${s.cost} ms each\nzoom ${city.zoom.toFixed(2)}, ${s.calls} parts, ${(s.triangles / 1e6).toFixed(1)} million triangles\nready after ${(times.ready! / 1000).toFixed(1)} s\ndrag, wheel, Q and E, S: shadows`; }, 500);
}
start().catch((e: unknown) => { says.textContent = 'It could not start: ' + (e as Error).message; throw e; });
