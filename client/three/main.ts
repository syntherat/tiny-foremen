// The small 3D test (docs/three-test.md): the same city as the page's, but always in 3D, to compare looks, speed and memory.
// It only looks: nothing here changes the city, and the page itself doesn't use it.
//   /three/?project=<folder>   drag, wheel, Q and E, S for shadows; &hour=22, &snow=0.5, &traffic=0, &x=&y=&zoom= for a place (tiles)
import type * as Phaser from 'phaser';
import '../city/scene.ts'; // first, as in the city: its parts need each other in this order
import * as THREE from 'three';
import { airportStaged } from '../../shared/city/airportWorks.ts';
import { cuttings } from '../../shared/city/cuttings.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { sceneryOf } from '../../shared/city/scenery.ts';
import { lyingNow } from '../../shared/city/sky.ts';
import type { CityView } from '../../shared/city/view.ts';
import { lightAt } from '../../shared/daylight.ts';
import { Terrain } from '../../shared/terrain.ts';
import { wildsOf } from '../../shared/wilds.ts';
import type { VehicleSheet } from '../../shared/vehicles.ts';
import { files } from '../../scripts/render/build.ts';
import { ART_AT } from '../artAt.ts';
import { iso, TILE_W } from '../iso.ts';
import { originOf } from '../modernBuildings.ts';
import { NATURE, NATURE_ATLAS, prepareNature, wildLook } from '../nature.ts';
import { PALETTES } from '../palette.ts';
import { projectInUrl } from '../projects.ts';
import type { World } from '../city/side.ts';
import { snowOfPlants } from '../city/treeSnow.ts';
import { LiveTurn, night, treeSnow, white } from '../city/turn.ts';
import { fetchCity } from '../city/view.ts';
import type { Plants } from '../city/worker.ts';
import { Cars } from './cars.ts';
import { Ground } from './ground.ts';

const q = new URLSearchParams(location.search), says = document.getElementById('says')!, page = document.getElementById('game')!;
const MAX_ZOOM = 2.5, TURN_MS = 350, SPARE = 14; // SPARE: tiles round the view that are drawn too, so not every step has to look again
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

class City3 extends LiveTurn {
  centre = { x: 0, y: 0 }; // the tile in the middle
  zoom = 1;
  angle = 0; // radians; a quarter for each side
  least = 0.05;
  private goal = 0; // the side it turns to
  private turnFrom = 0;
  private turnAt = -1;
  private seen = { x: NaN, y: NaN, reach: 0, zoom: 0 };
  private ground!: Ground;
  private cars?: Cars;
  private sun?: THREE.DirectionalLight;
  private last = 0;
  readonly costs: number[] = []; readonly gaps: number[] = [];
  width = innerWidth; height = innerHeight;

  async begin(world: World, atlas: HTMLCanvasElement, snow: number, date: Date, sheet: VehicleSheet, share: number): Promise<void> {
    const { view } = world, { tint, glow } = lightAt(date);
    this.renderer.setPixelRatio(Number(q.get('sharp') ?? 1)); // 1, as the page has it; 2: four times the pixels
    night.tint.value.setRGB((tint >> 16) / 255, (tint >> 8 & 255) / 255, (tint & 255) / 255, THREE.LinearSRGBColorSpace);
    night.glow.value = glow; white.value = snow;
    if (snow) {
      // What lies on the trees: a little and a lot, as one picture for how much there is.
      const image = atlas.getContext('2d')!.getImageData(0, 0, atlas.width, atlas.height), c = Object.assign(document.createElement('canvas'), { width: atlas.width, height: atlas.height }), pen = c.getContext('2d')!;
      snowOfPlants(image, world.plants).forEach((p, n) => { const one = Object.assign(document.createElement('canvas'), { width: p.width, height: p.height }); one.getContext('2d')!.putImageData(p, 0, 0); pen.globalAlpha = n ? Math.max(0, snow * 2 - 1) : Math.min(1, snow * 2); pen.drawImage(one, 0, 0); });
      treeSnow.value = new THREE.CanvasTexture(c); treeSnow.value.flipY = false; treeSnow.value.colorSpace = THREE.SRGBColorSpace;
    }
    this.ground = new Ground(this.renderer, view, snow, Math.max(2, Math.min(3, (navigator.hardwareConcurrency || 4) >> 1)));
    this.city.add(this.ground.group);
    await this.prepare(world, atlas);
    mark('models');
    const { r, g, b } = night.tint.value, sea = new THREE.Color(PALETTES[world.terrain.biome].sea).convertLinearToSRGB();
    (this.scene.background as THREE.Color).setRGB(sea.r * r, sea.g * g, sea.b * b, THREE.SRGBColorSpace);
    if (share) { this.cars = new Cars(view, world.scenery, sheet, date, share); this.city.add(this.cars.group); }
    Object.assign(this.canvas.style, { display: 'block' });
    this.fit(view);
    this.resize();
    addEventListener('resize', () => this.resize());
    this.hold();
    while (this.ground.busy) await new Promise(r => setTimeout(r, 20));
    mark('ground');
    requestAnimationFrame(t => this.frame(t));
  }

  // Their own: finer, from the painter (ground.ts).
  protected override hills(): THREE.Object3D { return new THREE.Group(); }
  // Trees with soft edges, and no dark ones from the sheet's empty parts.
  protected override upright(...a: Parameters<LiveTurn['upright']>): THREE.Mesh {
    const mesh = super.upright(...a), m = mesh.material as THREE.ShaderMaterial, map = m.uniforms.map!.value as THREE.Texture;
    map.premultiplyAlpha = true; map.anisotropy = 4; m.alphaToCoverage = true;
    m.fragmentShader = 'uniform sampler2D map; uniform sampler2D snow; uniform float white; uniform vec3 tint; varying vec2 v; void main() { vec4 c = texture2D(map, v); if (c.a < 0.08) discard; c.rgb /= c.a; if (white > 0.0) c.rgb = mix(c.rgb, vec3(0.933, 0.957, 0.976), texture2D(snow, v).a); gl_FragColor = vec4(c.rgb * tint, c.a); }';
    return mesh;
  }

  private resize(): void { this.width = innerWidth; this.height = innerHeight; this.renderer.setSize(this.width, this.height); this.seen.x = NaN; }

  private fit(view: CityView): void {
    this.centre = { x: Number(q.get('x') ?? view.width / 2), y: Number(q.get('y') ?? view.height / 2) };
    this.least = Math.min(this.width / ((view.width + view.height) * TILE_W / 2), this.height / ((view.width + view.height) * TILE_W / 4)) * 0.9;
    this.zoom = Number(q.get('zoom') ?? this.least * 1.1);
    this.angle = this.goal = this.turnFrom = Number(q.get('turn') ?? 0) * Math.PI / 2;
  }

  // A step on the screen, in tiles, as the city stands now.
  private step(dx: number, dy: number): { x: number; y: number } {
    const a = dx / this.zoom / (TILE_W / 2), b = dy / this.zoom / (TILE_W / 4), x = (a + b) / 2, y = (b - a) / 2, cos = Math.cos(this.angle), sin = Math.sin(this.angle);
    return { x: x * cos - y * sin, y: x * sin + y * cos };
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
    this.sun ??= this.scene.children.find(o => o instanceof THREE.DirectionalLight) as THREE.DirectionalLight;
    this.renderer.shadowMap.enabled = this.sun.castShadow = on;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.sun.shadow.mapSize.set(4096, 4096); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.02;
    if (!this.cover) {
      this.cover = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.28, depthWrite: false }));
      this.cover.receiveShadow = true; this.cover.renderOrder = -1000; this.scene.add(this.cover, this.sun.target);
    }
    this.cover.visible = on;
    for (const { mesh } of this.slots) { mesh.castShadow = mesh.receiveShadow = on; for (const m of [mesh.material].flat()) m.needsUpdate = true; }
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

  // Only what can come into view from any side is drawn: looked up again when the camera has gone some way.
  private pick(): void {
    const { x, y } = this.centre, reach = Math.hypot(this.width, this.height * 2) / this.zoom / (TILE_W * Math.SQRT1_2) / 2 + 12, s = this.seen;
    if (Math.hypot(s.x - x, s.y - y) + reach < s.reach && this.zoom < s.zoom * 1.6) return;
    this.seen = { x, y, reach: reach + SPARE / Math.min(1, this.zoom), zoom: this.zoom };
    const cx = x / CELL, cz = y / CELL, far = this.seen.reach / CELL;
    for (const { mesh, at, matrices } of this.slots) {
      const to = mesh.instanceMatrix.array as Float32Array;
      let n = 0;
      for (let i = 0; i < at.length / 2; i++) if (Math.hypot(at[i * 2]! - cx, at[i * 2 + 1]! - cz) < far) { for (let k = 0; k < 16; k++) to[n * 16 + k] = matrices[i * 16 + k]!; n++; }
      mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
    }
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
    this.pick();
    for (const { mesh } of this.slots) { const g = mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); mesh.visible = mesh.count > 0 && g.boundingSphere!.radius * CELL * TILE_W * Math.SQRT1_2 * this.zoom > LEAST; }
    const { x, y } = this.centre, reach = this.seen.reach, span = Math.hypot(this.width, this.height * 2) / this.zoom / (TILE_W * Math.SQRT1_2) / 2;
    this.ground.look(x - span, y - span, x + span, y + span, this.zoom);
    this.cars?.update(dt, x, y, reach);
    night.zoom.value = this.zoom * this.renderer.getPixelRatio();
    this.camera(this.zoom, this.width, this.height, this.centre, this.angle, 0);
    if (this.sun?.castShadow) {
      const c = this.sun.shadow.camera, half = span / CELL + 4, m = new THREE.Vector3(x / CELL, 0, y / CELL).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.angle);
      this.sun.target.position.copy(m); this.sun.position.copy(m).add(new THREE.Vector3(-3, 8, 5).multiplyScalar(12));
      c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = 400; c.updateProjectionMatrix();
    }
    this.renderer.render(this.scene, this.view);
    this.costs.push(performance.now() - start);
    if (this.costs.length > 600) this.costs.shift(); if (this.gaps.length > 600) this.gaps.shift();
  }

  stats() {
    const mid = (l: number[], k: number) => +([...l].sort((a, b) => a - b)[Math.floor((l.length - 1) * k)] ?? 0).toFixed(1), { render, memory } = this.renderer.info;
    return { fps: Math.round(1000 / (mid(this.gaps, 0.5) || 1)), worstGap: mid(this.gaps, 0.99), cost: mid(this.costs, 0.5), worstCost: mid(this.costs, 0.99), calls: render.calls, triangles: render.triangles, textures: memory.textures, geometries: memory.geometries, cars: this.cars?.traffic.cars.length ?? 0, times };
  }
  get context(): WebGLRenderingContext | WebGL2RenderingContext { return this.renderer.getContext(); }
}

async function start(): Promise<void> {
  const got = await fetchCity(projectInUrl() || undefined, true);
  if (!got || got === 'planning') { says.textContent = 'This project has no city yet.'; return; }
  mark('city');
  const view = airportStaged(got.view, Date.now()), raw = new Terrain(view.world, view.width, view.height), terrain = cuttings(raw, view), scenery = sceneryOf(view, raw);
  const date = new Date(); if (q.has('hour')) date.setHours(0, Number(q.get('hour')) * 60, 0, 0);
  const [{ scene, atlas }, sheet] = await Promise.all([pretend(['roads', 'suburban', 'commercial', 'industrial', 'cars', 'made']), fetch(ART_AT + 'kenney/vehicles/vehicles.json').then(r => r.json()) as Promise<VehicleSheet>]);
  const snow = Number(q.get('snow') ?? lyingNow(terrain.biome, view.world.seed, date));
  prepareNature(scene, terrain.biome);
  const { canvas, frames } = atlas(), names = new Map<string, number>(), cuts: number[] = [], small: number[] = [];
  const wilds = wildsOf(terrain).filter(w => !scenery.bare[w.y * view.width + w.x] && !(snow > 0.5 && SMALL.has(w.kind))), list = new Float32Array(wilds.length * 6);
  wilds.forEach((w, i) => {
    const look = wildLook(w, terrain.biome), f = frames.get(look.frame)!;
    let n = names.get(look.frame);
    if (n === undefined) { names.set(look.frame, n = names.size); cuts.push(f.cutX, f.cutY, f.cutWidth, f.cutHeight, f.pivotX * f.cutWidth, f.pivotY * f.cutHeight); small.push(SMALL.has(w.kind) ? 1 : 0); }
    list.set([w.x, w.y, terrain.heightAt(w.x + 0.5, w.y + 0.5), n, look.scale * look.tall / f.cutHeight, Math.abs(look.scale) * look.tall / f.cutHeight], i * 6);
  });
  const plants: Plants = { image: undefined as unknown as ImageBitmap, wilds: list, frames: Float32Array.from(cuts), small: Uint8Array.from(small) };
  mark('land');
  files.url = path => path.replace(/^\/assets\//, ART_AT + 'models/');
  const city = new City3(page, key => originOf(scene, key).base);
  await city.begin({ view, terrain, scenery, plants, names: [...names.keys()], flats: undefined as unknown as World['flats'] }, canvas, snow, date, sheet, Number(q.get('traffic') ?? 1));
  if (q.has('shadows')) city.shade(true);
  mark('ready');
  Object.assign(window, { three: city, iso });
  if (q.has('quiet')) { says.hidden = true; return; }
  setInterval(() => { const s = city.stats(); says.textContent = `3D test: ${got.view.called ?? got.view.name}\n${s.fps} pictures a second, ${s.cost} ms each\nzoom ${city.zoom.toFixed(2)}, ${s.calls} parts, ${(s.triangles / 1e6).toFixed(1)} million triangles\nready after ${(times.ready! / 1000).toFixed(1)} s\ndrag, wheel, Q and E, S: shadows`; }, 500);
}
start().catch((e: unknown) => { says.textContent = 'It could not start: ' + (e as Error).message; throw e; });
