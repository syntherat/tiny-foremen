// The ground of the 3D city: the whole land, coarse, and sharp squares over it where the camera looks.
import * as THREE from 'three';
import { CELL } from '../../shared/city/planGrid.ts';
import type { Scenery } from '../../shared/city/scenery.ts';
import type { Fleet } from '../../shared/city/shipping.ts';
import type { CityView } from '../../shared/city/view.ts';
import type { Box } from '../city/flats.ts';
import { night } from '../city/lightNow.ts';
import { dim } from '../city/turn.ts';
import { PHONE } from '../device.ts';
import { UP } from '../city/side.ts';
import { DEEP, SIZE, type Answer, type Ask, type Crossings, type Hills, type Plan } from './groundWorker.ts';

const COARSE = 4, LEVELS = [12, 24, 48], KEPT = 72; // pixels a tile; sharp squares kept
const cornerOf = (key: string) => { const [sharp, i, j] = key.split(':').map(Number) as [number, number, number], side = (SIZE - 2) / sharp; return { sharp, side, x: i * side, y: j * side }; };
type Wanted = { key: string; x: number; y: number; sharp: number };
type Square = { mesh: THREE.Mesh; sharp: number; used: number };

const NONE = new THREE.DataTexture(new Uint8Array(4), 1, 1); NONE.needsUpdate = true;
const LAND = new THREE.ShaderMaterial({
  depthWrite: false, depthTest: false, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D map; uniform sampler2D snow; uniform vec2 lies; uniform vec3 tint; varying vec2 v;
void main() { vec3 c = texture2D(map, v).rgb; vec4 s = texture2D(snow, v); vec3 white = vec3(0.871, 0.906, 0.953) + vec3(0.102, 0.078, 0.039) * s.b; c = mix(mix(c, white, s.r * lies.x), white, s.g * lies.y); gl_FragColor = vec4(c * tint, 1.0); }`,
});

export class Ground {
  readonly group = new THREE.Group();
  private readonly squares = new Map<string, Square | undefined>(); // undefined: on its way
  private readonly waiting: Wanted[] = [];
  private readonly idle: Worker[] = [];
  private readonly renderer: THREE.WebGLRenderer;
  private view: CityView;
  private clock = 0;
  private land = false; // the hills are there
  private snow = false;
  private readonly lies = { value: new THREE.Vector2() }; // how much of each layer of it
  private readonly painters: Worker[] = [];
  private readonly again = new Set<string>(); // to be painted once more: something else lies there now
  private laid?: THREE.Mesh; // the railway over the streets
  // One look for all of them: with its last user three.js forgets a drawing program, and making it again takes a slow card a quarter of a second.
  private readonly rails = dim(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 })) as THREE.MeshBasicMaterial;
  changes = 0; //         goes up with whatever is to be seen of it
  painted = 0; //         squares, since the page opened
  onFleet: (fleet: Fleet) => void = () => {};

  // It starts to paint at once, and to plan (plan), while the page fetches what else it needs. Snow comes with lie().
  constructor(renderer: THREE.WebGLRenderer, view: CityView) {
    this.renderer = renderer; this.view = view;
    const many = PHONE ? 2 : Math.max(2, Math.min(3, (navigator.hardwareConcurrency || 4) >> 1));
    for (let i = 0; i < many; i++) {
      const w = new Worker(new URL('./groundWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }: MessageEvent<Answer>) => {
        if (data.kind === 'fleet') this.onFleet(data.fleet);
        else if (data.kind === 'scenery') this.onScenery(data.scenery);
        else if (data.kind === 'plan') { const { scenery, plants, lanes, points, places } = this.known = { ...this.known, ...data.plan }; if (scenery && plants && lanes && points && places) { this.known = {}; this.planned({ scenery, plants, lanes, points, places }); } }
        else if (data.kind === 'land') { this.city = data.city; if (data.hills) this.hills(data.hills); this.crossings(data.crossings); this.repaint(data.changed); this.land = true; this.changes++; }
        else { this.idle.push(w); this.hand(); this.take(data); }
      };
      w.onerror = e => this.failed(new Error(e.message || 'the painter stopped'));
      this.idle.push(w); this.painters.push(w);
    }
    this.plan = this.start();
    this.want(COARSE, 0, 0, view.width, view.height);
  }
  onScenery: (scenery: Scenery) => void = () => {};
  private known: Partial<Plan> = {}; // of the plan, so far
  plan: Promise<Plan>; private planned!: (plan: Plan) => void; private failed!: (err: Error) => void;
  private city = 1; private cities = 0; // the one to paint; how many there were
  private start(): Promise<Plan> {
    this.known = {};
    const plan = new Promise<Plan>((done, fail) => { this.planned = done; this.failed = fail; }), last = this.painters.length - 1, city = ++this.cities;
    const mates: MessagePort[][] = this.painters.map(() => []);
    if (city === 1) for (let i = 0; i < last; i++) for (let j = i + 1; j <= last; j++) { const { port1, port2 } = new MessageChannel(); mates[i]!.push(port1); mates[j]!.push(port2); }
    this.painters.forEach((w, i) => w.postMessage({ kind: 'start', view: this.view, city, part: { plan: i === 0, grid: i === 1, land: i === last }, mates: mates[i]! } satisfies Ask, mates[i]!));
    return plan;
  }

  get of(): CityView { return this.view; } // whose land it is
  get busy(): boolean { return !this.land || this.waiting.length > 0 || this.idle.length < this.painters.length; }

  // So much snow lies now, 0 to 1. The first time, all squares are painted again with where it can.
  lie(amount: number): void {
    this.lies.value.set(Math.min(1, amount * 2), Math.max(0, amount * 2 - 1)); this.all.value = amount;
    if (!amount || this.snow) return;
    this.snow = true;
    for (const w of this.painters) w.postMessage({ kind: 'snow' } satisfies Ask);
    this.repaint([{ x0: -Infinity, y0: -Infinity, x1: Infinity, y1: Infinity }]);
  }
  private readonly all = { value: 0 };

  // The city grew: only the squares where something else lies on the ground are painted again. The rest of its plan is worked
  // out there too, so the page needn't stop for it.
  renew(view: CityView): Promise<Plan> { this.view = view; this.land = false; return this.plan = this.start(); }
  fleet(): void { this.painters.at(-1)!.postMessage({ kind: 'fleet' } satisfies Ask); } // its ships, worked out while nobody waits
  private repaint(boxes: Box[]): void {
    for (const key of this.squares.keys()) {
      const { x, y, sharp, side } = cornerOf(key);
      if (this.waiting.some(a => a.key === key) || !boxes.some(b => b.x0 < x + side + 1 && b.x1 > x - 1 && b.y0 < y + side + 1 && b.y1 > y - 1)) continue;
      this.again.add(key); this.waiting.push({ key, x, y, sharp });
    }
    this.hand();
  }

  // What the camera sees, a box in tiles; zoom: the screen's pixels for each of the city's.
  look(x0: number, y0: number, x1: number, y1: number, zoom: number): void {
    const need = 22.6 * zoom, sharp = LEVELS.find(l => l >= need * 0.8) ?? LEVELS.at(-1)!;
    this.clock++;
    this.waiting.splice(0).forEach(a => { if (a.sharp === COARSE || this.again.has(a.key)) this.waiting.push(a); else this.squares.delete(a.key); }); // not wanted any more
    if (need > COARSE * 1.5) this.want(sharp, x0, y0, x1, y1);
    const sharpest = need > COARSE * 1.5 ? sharp : COARSE;
    for (const s of this.squares.values()) if (s) { const on = s.sharp <= sharpest || s.sharp === COARSE; if (on !== s.mesh.visible) { s.mesh.visible = on; this.changes++; } }
    const old = [...this.squares].filter((e): e is [string, Square] => !!e[1] && e[1].sharp !== COARSE).sort((a, b) => a[1].used - b[1].used);
    for (const [key, s] of old.slice(0, Math.max(0, old.length - KEPT))) if (s.used !== this.clock) { this.drop(s.mesh); this.squares.delete(key); this.again.delete(key); }
  }

  private want(sharp: number, x0: number, y0: number, x1: number, y1: number): void {
    const side = (SIZE - 2) / sharp, { width, height } = this.view, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, asks: Wanted[] = [];
    for (let j = Math.floor(Math.max(0, y0) / side); j * side < Math.min(height, y1); j++) for (let i = Math.floor(Math.max(0, x0) / side); i * side < Math.min(width, x1); i++) {
      const key = `${sharp}:${i}:${j}`, had = this.squares.get(key);
      if (had) { had.used = this.clock; continue; }
      if (this.squares.has(key)) continue;
      this.squares.set(key, undefined);
      asks.push({ key, x: i * side, y: j * side, sharp });
    }
    const far = (a: { x: number; y: number }) => Math.hypot(a.x + side / 2 - mx, a.y + side / 2 - my);
    this.waiting.push(...asks.sort((a, b) => far(a) - far(b)));
    this.hand();
  }
  private hand(): void { while (this.idle.length && this.waiting.length) { const ask = this.waiting.shift()!; this.again.delete(ask.key); this.idle.pop()!.postMessage({ kind: 'square', ...ask, city: this.city } satisfies Ask); } }
  private drop(mesh: THREE.Mesh): void { this.group.remove(mesh); mesh.geometry.dispose(); const m = mesh.material as THREE.MeshBasicMaterial & Partial<THREE.ShaderMaterial>; m.map?.dispose(); (m.uniforms?.map?.value as THREE.Texture | undefined)?.dispose(); if (m.uniforms?.snow && m.uniforms.snow.value !== NONE) (m.uniforms.snow.value as THREE.Texture).dispose(); m.dispose(); }

  private take({ key, picture, snow }: Answer & { kind: 'square' }): void {
    if (!this.squares.has(key)) { picture.close(); return; }
    const { sharp, ...corner } = cornerOf(key), whole = SIZE / sharp / CELL, x = corner.x / CELL, z = corner.y / CELL, had = this.squares.get(key);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([x, -0.02, z, x + whole, -0.02, z, x + whole, -0.02, z + whole, x, -0.02, z + whole], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 2, 1, 0, 3, 2]);
    const map = new THREE.Texture(picture);
    map.flipY = false; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.anisotropy = 8; map.needsUpdate = true;
    const white = snow ? new THREE.DataTexture(snow, SIZE / 2, SIZE / 2, THREE.RGBAFormat) : NONE;
    if (snow) { white.minFilter = white.magFilter = THREE.LinearFilter; white.needsUpdate = true; this.renderer.initTexture(white); }
    const look = LAND.clone(); look.uniforms = { map: { value: map }, snow: { value: white }, lies: this.lies, tint: night.tint };
    const mesh = new THREE.Mesh(g, look);
    mesh.renderOrder = -2000 + sharp;
    this.renderer.initTexture(map);
    picture.close(); // it is on the graphics card now
    this.group.add(mesh);
    if (had) { mesh.visible = had.mesh.visible; this.drop(had.mesh); }
    this.squares.set(key, { mesh, sharp, used: this.clock });
    this.changes++; this.painted++;
  }

  // The hills as their pictures have them: lit already, see-through at the foot, so they run into the land.
  private hills({ at, colours, order, snow }: Hills): void {
    const g = new THREE.BufferGeometry();
    for (let i = 0; i < at.length; i += 3) { at[i]! /= CELL; at[i + 1]! /= UP; at[i + 2]! /= CELL; }
    g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('paint', new THREE.BufferAttribute(colours, 4, true)); g.setAttribute('snow', new THREE.BufferAttribute(snow, 1, true));
    g.setIndex(new THREE.BufferAttribute(order, 1));
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { tint: night.tint, lies: this.all }, transparent: true,
      vertexShader: 'attribute vec4 paint; attribute float snow; varying vec4 c; varying float s; void main() { c = paint; s = snow; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 tint; uniform float lies; varying vec4 c; varying float s; void main() { gl_FragColor = vec4(mix(c.rgb, vec3(0.93, 0.96, 0.98), s * 0.94 * lies) * tint, c.a); }',
    }));
    mesh.renderOrder = -1500; // on the ground, before what stands there
    this.group.add(mesh);
  }

  // The railway over the streets, just above them.
  private crossings(all?: Crossings): void {
    if (this.laid) { this.group.remove(this.laid); this.laid.geometry.dispose(); this.rails.map?.dispose(); delete this.laid; }
    if (!all) return;
    const { picture, cells, across } = all;
    const at: number[] = [], uv: number[] = [], order: number[] = [], size = CELL * DEEP, { width, height } = picture;
    cells.forEach(({ x, y }, n) => {
      const u = n % across * size / width, v = Math.floor(n / across) * size / height, a = x / CELL, b = y / CELL;
      at.push(a, 0.022, b, a + 1, 0.022, b, a + 1, 0.022, b + 1, a, 0.022, b + 1); uv.push(u, v, u + size / width, v, u + size / width, v + size / height, u, v + size / height);
      order.push(...[0, 2, 1, 0, 3, 2].map(i => n * 4 + i));
    });
    const g = new THREE.BufferGeometry(), map = new THREE.Texture(picture);
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(order);
    map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.needsUpdate = true;
    this.rails.map = map;
    this.group.add(this.laid = new THREE.Mesh(g, this.rails));
  }
}
