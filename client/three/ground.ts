// The ground of the 3D city: the whole land, coarse, and sharp squares over it where the camera looks.
import * as THREE from 'three';
import { CELL } from '../../shared/city/planGrid.ts';
import type { Fleet } from '../../shared/city/shipping.ts';
import type { CityView } from '../../shared/city/view.ts';
import type { Box } from '../city/flats.ts';
import { dim, night } from '../city/turn.ts';
import { UP } from '../city/side.ts';
import { DEEP, SIZE, type Answer, type Ask, type Crossings, type Hills, type Plan } from './groundWorker.ts';

const COARSE = 4, LEVELS = [12, 24, 48], KEPT = 72; // pixels a tile; sharp squares kept
const cornerOf = (key: string) => { const [sharp, i, j] = key.split(':').map(Number) as [number, number, number], side = (SIZE - 2) / sharp; return { sharp, side, x: i * side, y: j * side }; };
type Square = { mesh: THREE.Mesh; sharp: number; used: number };

export class Ground {
  readonly group = new THREE.Group();
  private readonly squares = new Map<string, Square | undefined>(); // undefined: on its way
  private readonly waiting: (Ask & { kind: 'square' })[] = [];
  private readonly idle: Worker[] = [];
  private readonly renderer: THREE.WebGLRenderer;
  private view: CityView;
  private clock = 0;
  private land = false; // the hills are there
  private readonly snow: number;
  private readonly painters: Worker[] = [];
  private readonly again = new Set<string>(); // to be painted once more: something else lies there now
  private laid?: THREE.Mesh; // the railway over the streets
  changes = 0; //         goes up with whatever is to be seen of it
  painted = 0; //         squares, since the page opened
  onFleet: (fleet: Fleet) => void = () => {};

  constructor(renderer: THREE.WebGLRenderer, view: CityView, snow: number, painters: number) {
    this.renderer = renderer; this.view = view; this.snow = snow;
    for (let i = 0; i < painters; i++) {
      const w = new Worker(new URL('./groundWorker.ts', import.meta.url), { type: 'module' });
      w.postMessage({ kind: 'start', view, snow, first: i === 0 } satisfies Ask);
      w.onmessage = ({ data }: MessageEvent<Answer>) => {
        if (data.kind === 'fleet') { this.onFleet(data.fleet); return; }
        if (data.kind === 'land') { if (data.hills) this.hills(data.hills); this.crossings(data.crossings); this.repaint(data.changed); this.land = true; this.changes++; if (data.plan) this.planned?.(data.plan); return; }
        this.idle.push(w); this.hand(); this.take(data);
      };
      this.idle.push(w); this.painters.push(w);
    }
    this.want(COARSE, 0, 0, view.width, view.height);
  }

  get busy(): boolean { return !this.land || this.waiting.length > 0 || this.idle.length < this.painters.length; }

  private planned?: (plan: Plan) => void;
  // The city grew: only the squares where something else lies on the ground are painted again. The rest of its plan is worked
  // out there too, so the page needn't stop for it.
  renew(view: CityView): Promise<Plan> { this.view = view; this.land = false; const plan = new Promise<Plan>(done => { this.planned = done; }); this.painters.forEach((w, i) => w.postMessage({ kind: 'start', view, snow: this.snow, first: i === 0 } satisfies Ask)); return plan; }
  fleet(): void { this.painters.at(-1)!.postMessage({ kind: 'fleet' } satisfies Ask); } // its ships, worked out while nobody waits
  private repaint(boxes: Box[]): void {
    for (const key of this.squares.keys()) {
      const { x, y, sharp, side } = cornerOf(key);
      if (this.waiting.some(a => a.key === key) || !boxes.some(b => b.x0 < x + side + 1 && b.x1 > x - 1 && b.y0 < y + side + 1 && b.y1 > y - 1)) continue;
      this.again.add(key); this.waiting.push({ kind: 'square', key, x, y, sharp });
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
    const side = (SIZE - 2) / sharp, { width, height } = this.view, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, asks: (Ask & { kind: 'square' })[] = [];
    for (let j = Math.floor(Math.max(0, y0) / side); j * side < Math.min(height, y1); j++) for (let i = Math.floor(Math.max(0, x0) / side); i * side < Math.min(width, x1); i++) {
      const key = `${sharp}:${i}:${j}`, had = this.squares.get(key);
      if (had) { had.used = this.clock; continue; }
      if (this.squares.has(key)) continue;
      this.squares.set(key, undefined);
      asks.push({ kind: 'square', key, x: i * side, y: j * side, sharp });
    }
    const far = (a: { x: number; y: number }) => Math.hypot(a.x + side / 2 - mx, a.y + side / 2 - my);
    this.waiting.push(...asks.sort((a, b) => far(a) - far(b)));
    this.hand();
  }
  private hand(): void { while (this.idle.length && this.waiting.length) { const ask = this.waiting.shift()!; this.again.delete(ask.key); this.idle.pop()!.postMessage(ask); } }
  private drop(mesh: THREE.Mesh): void { this.group.remove(mesh); mesh.geometry.dispose(); const m = mesh.material as THREE.MeshBasicMaterial; m.map?.dispose(); m.dispose(); }

  private take({ key, picture }: Answer & { kind: 'square' }): void {
    if (!this.squares.has(key)) { picture.close(); return; }
    const { sharp, ...corner } = cornerOf(key), whole = SIZE / sharp / CELL, x = corner.x / CELL, z = corner.y / CELL, had = this.squares.get(key);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([x, -0.02, z, x + whole, -0.02, z, x + whole, -0.02, z + whole, x, -0.02, z + whole], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 2, 1, 0, 3, 2]);
    const map = new THREE.Texture(picture);
    map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.needsUpdate = true;
    const mesh = new THREE.Mesh(g, dim(new THREE.MeshBasicMaterial({ map, depthWrite: false, depthTest: false })));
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
      uniforms: { tint: night.tint, lies: { value: this.snow } }, transparent: true,
      vertexShader: 'attribute vec4 paint; attribute float snow; varying vec4 c; varying float s; void main() { c = paint; s = snow; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 tint; uniform float lies; varying vec4 c; varying float s; void main() { gl_FragColor = vec4(mix(c.rgb, vec3(0.93, 0.96, 0.98), s * 0.94 * lies) * tint, c.a); }',
    }));
    mesh.renderOrder = -1500; // on the ground, before what stands there
    this.group.add(mesh);
  }

  // The railway over the streets, just above them.
  private crossings(all?: Crossings): void {
    if (this.laid) { this.drop(this.laid); delete this.laid; }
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
    this.group.add(this.laid = new THREE.Mesh(g, dim(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }))));
  }
}
