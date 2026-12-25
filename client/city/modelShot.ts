// Pictures made in the page itself, from the 3D models, of what only one city has: its own airport's buildings, its
// planes from every heading (docs/airport.md), and Christmas (docs/christmas.md). The same view, light and size as the pictures made beforehand
// (scripts/render/page.ts). Runs in a worker of its own (modelWorker.ts).
import * as THREE from 'three';
import '../../scripts/render/airportModels.ts';
import '../../scripts/render/christmasModels.ts';
import '../../scripts/render/newYearModels.ts';
import { light } from '../../scripts/render/build.ts';
import { MADE } from '../../scripts/render/made.ts';
import { GLASS } from '../../scripts/render/carModels.ts';
import { plane, type PlaneKind } from '../../scripts/render/planeModels.ts';
import { ship } from '../../scripts/render/shipModels.ts';
import { triangles, type RoadBridge, type Triangles } from '../../scripts/render/roadBridgeModels.ts';
import { findWindows, isPane } from '../../scripts/render/windows.ts';
import { packRoof, roofOf } from '../../shared/city/roofs.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { LEAF } from '../../shared/city/roadBridges.ts';
import type { ShipKind } from '../../shared/city/ships.ts';
import { TILE_W } from '../iso.ts';

export type Built = { picture: ImageBitmap; width: number; height: number; originX: number; originY: number; windows: number[][]; roof?: string };
// A plane, a ship or a vehicle, its nose at this angle (0 towards +y of the land, as the models face), and up by so much.
export type FrameAsk = { model: string; heading: number; up?: number; shade?: boolean; glow?: boolean; big?: number }; // glow: only what shines (a ship's windows too), with light round it, to lay over the picture at night. big: so many times bigger
// A road bridge from one side: its line in tiles as this side has them. near: which side of it faces you.
export type SpanAsk = { of: RoadBridge; line: { x: number; y: number }[]; near: number; pieces: number };
// One of its pieces: all of it, but what stands on the deck at your side is a picture of its own (front). left, top: on the map.
export type SpanPic = { piece: number; front: boolean; left: number; top: number; picture: ImageBitmap };
// The stretch of an opening bridge round its leaves as it is now, in four pictures: both halves, each as SpanPic has a piece.
export type LiftAsk = { of: RoadBridge; line: { x: number; y: number }[]; near: number; from: number; to: number; middle: number; open: number; bars: number; red: boolean };
export type LiftPic = Omit<SpanPic, 'piece'> & { half: 0 | 1 };
export type Frame = { picture: ImageBitmap; originX: number; originY: number };

const SHARP = 2, PX = TILE_W * CELL * SHARP / Math.SQRT2, PAD = 4, HALO = 16;
const SHIP = 'ship-', WATER = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)], LAMP = 0xf2c274, FINE = 4.5; // a ship's windows at night; metres: smaller parts throw no shadow
const LAP = 0.5; // tiles a bridge's piece lies over the next: the snow on it does the same (side.ts)
const SPAN_LIT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.12, side: THREE.DoubleSide }), SPAN_FLAT = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const UP = Math.PI / 6, ROUND = Math.PI / 4, VIEW = new THREE.Vector3(Math.cos(UP) * Math.sin(ROUND), Math.sin(UP), Math.cos(UP) * Math.cos(ROUND));

const skyward = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: 'varying vec3 at; void main() { at = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec3 at; void main() { float up = abs(normalize(cross(dFdx(at), dFdy(at))).y); gl_FragColor = vec4(vec3(up > 0.5 && at.y > 0.25 ? 1.0 : 0.0), 1.0); }',
});
const upright = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: 'varying vec3 n; void main() { n = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec3 n; void main() { gl_FragColor = abs(normalize(n).y) < 0.5 ? vec4(abs(n.x) > abs(n.z) ? 0.0 : 0.3, 0.6, 0.9, 1.0) : vec4(0.0, 0.0, 0.0, 1.0); }',
});
const black = new THREE.MeshBasicMaterial({ color: 0, side: THREE.DoubleSide });
const pane = (m: THREE.Material): THREE.Material => {
  const { transparent, opacity, color } = m as THREE.MeshStandardMaterial;
  if (transparent && opacity < 0.9) return new THREE.MeshBasicMaterial({ color: 0x4d99e6, side: m.side });
  return color && isPane(color.getHex()) ? upright : new THREE.MeshBasicMaterial({ color: 0, side: m.side });
};

// Small parts shown or not: in a ship's shadow, masts and rails would be specks on the water.
function fine(g: THREE.Object3D, shown: boolean): void {
  g.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); if (m.geometry.boundingSphere!.radius < FINE) m.visible = shown; });
}

// Does it stand on the deck at your side, before the cars?
const before = (t: Triangles, i: number, near: number) => t.beside[i]! * near > 0.3 ? t.up[i]! > 0.12 : Math.abs(t.beside[i]!) <= 0.3 && t.up[i]! > 1.2;

export class ModelShots {
  private readonly canvas = new OffscreenCanvas(8, 8);
  private readonly renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
  private readonly planes = new Map<string, THREE.Group>();
  constructor() {
    this.renderer.setPixelRatio(1); this.renderer.setClearColor(0, 0);
    this.camera.position.copy(VIEW).multiplyScalar(100); this.camera.lookAt(0, 0, 0); this.camera.updateMatrixWorld(true);
  }

  // One of its buildings, by its picture's name: airport-vault-a-garden-2, or with the angle it goes off at: ...-bridge~30-2.
  building(id: string): Built {
    this.renderer.clippingPlanes = [];
    const [, name, tilt = '0', turn] = /^(.+?)(?:~(-?\d+))?-(\d)$/.exec(id)!, scene = new THREE.Scene(), group = new THREE.Group(), model = MADE[name!]!();
    model.rotation.y = Number(tilt) * Math.PI / 180; group.add(model); group.rotation.y = Number(turn) * Math.PI / 2;
    light(scene); scene.add(group);
    const { originX, originY, width, height } = this.fit(group), picture = this.shoot(scene);
    scene.overrideMaterial = skyward; this.renderer.render(scene, this.camera); scene.overrideMaterial = null;
    const roof = roofOf(...this.pixels());
    group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map(pane) : pane(m.material); });
    this.renderer.render(scene, this.camera);
    const [data] = this.pixels(), windows = findWindows({ data, width, height }, 0.5);
    this.tidy(group);
    return { picture, width, height, originX, originY, windows, ...(roof ? { roof: packRoof(roof) } : {}) };
  }

  // model: a plane as kind:colour:gear, a ship as ship-kind:colour (cut off at the water), or the name of something on the apron.
  // shade: only its shadow on the ground.
  frame({ model, heading, up = 0, shade, glow, big = 1 }: FrameAsk): Frame {
    const [kind, color, gear] = model.split(':'), scene = new THREE.Scene(), turned = new THREE.Group(), afloat = kind!.startsWith(SHIP);
    let g = this.planes.get(model);
    if (!g) {
      if (this.planes.size > 24) for (const [key, old] of [...this.planes].slice(0, 12)) { this.tidy(old); this.planes.delete(key); }
      this.planes.set(model, g = color === undefined ? MADE[kind!]!() : afloat ? ship(kind!.slice(SHIP.length) as ShipKind, Number(color)) : plane(kind as PlaneKind, Number(color), gear === 'still' ? { still: true } : { gear: gear as 'up' | 'down' }));
    }
    const tipped = new THREE.Group(); tipped.add(g); tipped.rotation.x = -up;
    turned.add(tipped); turned.rotation.y = heading; turned.scale.setScalar(big);
    if (shade) { turned.scale.y = 0.0001; scene.overrideMaterial = black; if (afloat) fine(turned, false); } else light(scene);
    scene.add(turned);
    this.renderer.clippingPlanes = afloat && !shade ? WATER : [];
    if (glow) return this.shining(scene, turned, g, afloat);
    const { originX, originY } = this.fit(turned), picture = this.shoot(scene);
    if (shade && afloat) fine(turned, true);
    g.removeFromParent();
    return { picture, originX, originY };
  }

  // What shines of a model and nothing else: the rest only hides what is behind it.
  private shining(scene: THREE.Scene, turned: THREE.Group, g: THREE.Group, windows: boolean): Frame {
    const was = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    turned.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; was.set(m, m.material); const { emissive: e, color: c } = m.material as THREE.MeshStandardMaterial; m.material = e?.getHex() ? new THREE.MeshBasicMaterial({ color: e }) : windows && c?.getHex() === GLASS ? new THREE.MeshBasicMaterial({ color: LAMP, side: (m.material as THREE.Material).side }) : black; });
    const { width: w, height: h, originX, originY } = this.fit(turned);
    this.renderer.render(scene, this.camera);
    const [data] = this.pixels(), sharp = new OffscreenCanvas(w, h), pen = sharp.getContext('2d')!, image = pen.createImageData(w, h);
    // As bright as it is, so solid: laid over the picture it adds its light and no black.
    for (let i = 0; i < data.length; i += 4) { const most = Math.max(data[i]!, data[i + 1]!, data[i + 2]!); if (most > 8) for (let k = 0; k < 4; k++) image.data[i + k] = k < 3 ? data[i + k]! * 255 / most : most; }
    pen.putImageData(image, 0, 0);
    for (const [m, old] of was) { if (m.material !== black) (m.material as THREE.Material).dispose(); m.material = old; }
    g.removeFromParent();
    if (windows) return { picture: sharp.transferToImageBitmap(), originX, originY }; // no light round them: the buildings' have none
    const c = new OffscreenCanvas(w + HALO * 2, h + HALO * 2), out = c.getContext('2d')!;
    for (const [less, alpha] of [[8, 1], [4, 0.9]] as const) { // much smaller and back again is soft
      const small = new OffscreenCanvas(Math.ceil(c.width / less), Math.ceil(c.height / less)), s = small.getContext('2d')!;
      s.imageSmoothingQuality = 'high'; s.drawImage(sharp, HALO / less, HALO / less, w / less, h / less);
      out.imageSmoothingQuality = 'high'; out.globalAlpha = alpha;
      for (let n = 0; n < 2; n++) out.drawImage(small, 0, 0, small.width * less, small.height * less);
    }
    out.globalAlpha = 1; out.drawImage(sharp, HALO, HALO);
    return { picture: c.transferToImageBitmap(), originX: originX + HALO, originY: originY + HALO };
  }

  // A road bridge in pieces. All on one grid of pixels, and each deck a little over the next, so no seam shows.
  span({ of, line, near, pieces }: SpanAsk): SpanPic[] {
    this.renderer.clippingPlanes = [];
    const t = triangles(of, line), out: SpanPic[] = [], n = t.along.length, long = of.long / pieces, front = (i: number) => before(t, i, near);
    const pieceOf = (i: number) => Math.min(pieces - 1, Math.max(0, Math.floor(t.along[i]! / long)));
    for (let piece = 0; piece < pieces; piece++) for (const side of [false, true]) {
      const own: number[] = [];
      for (let i = 0; i < n; i++) if (front(i) === side && (pieceOf(i) === piece || !side && t.along[i]! > piece * long - LAP && t.along[i]! < (piece + 1) * long + LAP)) own.push(i);
      if (own.length) out.push({ piece, front: side, ...this.part([[t, own]]) });
    }
    return out;
  }
  // What stands still there is worked out once, what moves each time.
  private readonly still = new Map<string, Triangles>();
  lift({ of, line, near, from, to, middle, open, bars, red }: LiftAsk): LiftPic[] {
    this.renderer.clippingPlanes = [];
    const id = JSON.stringify([of, line[0], line.at(-1), from, to]), had = this.still.get(id) ?? triangles({ ...of, part: { from, to, moves: false } }, line), out: LiftPic[] = [];
    if (!this.still.has(id)) { if (this.still.size > 7) this.still.clear(); this.still.set(id, had); }
    const sets = [had, triangles({ ...of, open, bars, red, part: { from, to, moves: true } }, line)], lap = open ? 0 : LAP;
    for (const half of [0, 1] as const) for (const front of [false, true]) {
      const [a, b] = half ? [middle, to] : [from, middle], [la, lb] = front ? [0, 0] : half ? [lap, LAP] : [LAP, lap];
      // Nobody is on a leaf that is up, so all of it is one picture: what is under it stays hidden behind its road.
      const parts = sets.map((t, set): [Triangles, number[]] => { const own: number[] = []; for (let i = 0; i < t.along.length; i++) if (t.along[i]! >= a - la && t.along[i]! < b + lb && (!(open && set && Math.abs(t.along[i]! - middle) < LEAF) && before(t, i, near)) === front) own.push(i); return [t, own]; }).filter(p => p[1].length);
      if (parts.length) out.push({ half, front, ...this.part(parts) });
    }
    return out;
  }
  private part(sets: [Triangles, number[]][]): { left: number; top: number; picture: ImageBitmap } {
    const [t0, own0] = sets[0]!, tile = TILE_W * SHARP, up = tile * Math.sqrt(3 / 8), a = own0[0]! * 9, ox = Math.round(t0.at[a]!), oz = Math.round(t0.at[a + 2]!), scene = new THREE.Scene(), made: THREE.BufferGeometry[] = [];
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    light(scene);
    for (const [t, own] of sets) for (const plain of [0, 1]) {
      const list = own.filter(i => t.flat[i] === plain), at = new Float32Array(list.length * 9), normal = new Float32Array(list.length * 9), hue = new Float32Array(list.length * 9);
      if (!list.length) continue;
      list.forEach((i, k) => {
        normal.set(t.normal.subarray(i * 9, i * 9 + 9), k * 9);
        for (let j = 0; j < 9; j += 3) {
          const x = t.at[i * 9 + j]! - ox, y = t.at[i * 9 + j + 1]!, z = t.at[i * 9 + j + 2]! - oz, sx = (x - z) * tile / 2, sy = (x + z) * tile / 4 - y * up;
          at.set([x, y, z], k * 9 + j); hue.set(t.hue.subarray(i * 3, i * 3 + 3), k * 9 + j);
          left = Math.min(left, sx); right = Math.max(right, sx); top = Math.min(top, sy); bottom = Math.max(bottom, sy);
        }
      });
      const g = new THREE.BufferGeometry(); made.push(g);
      g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 3)); g.setAttribute('color', new THREE.BufferAttribute(hue, 3));
      scene.add(new THREE.Mesh(g, plain ? SPAN_FLAT : SPAN_LIT));
    }
    left = Math.floor(left / SHARP) * SHARP - PAD; top = Math.floor(top / SHARP) * SHARP - PAD;
    const width = Math.ceil(right) + PAD - left, height = Math.ceil(bottom) + PAD - top, px = tile / Math.SQRT2;
    Object.assign(this.camera, { left: left / px, right: (left + width) / px, top: -top / px, bottom: -(top + height) / px }); this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    const picture = this.shoot(scene);
    for (const g of made) g.dispose();
    return { picture, left: left / SHARP + (ox - oz) * TILE_W / 2, top: top / SHARP + (ox + oz) * TILE_W / 4 };
  }

  // The camera just round it, and where the middle of its plot is in the picture.
  private fit(group: THREE.Object3D): { width: number; height: number; originX: number; originY: number } {
    const { camera } = this, box = new THREE.Box3(), p = new THREE.Vector3(), pad = PAD / PX, to = camera.matrixWorldInverse, all = new THREE.Matrix4();
    group.updateMatrixWorld(true);
    group.traverse(o => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const at = m.geometry.attributes.position!; all.multiplyMatrices(to, m.matrixWorld);
      for (let i = 0; i < at.count; i++) box.expandByPoint(p.fromBufferAttribute(at, i).applyMatrix4(all));
    });
    const width = Math.ceil((box.max.x - box.min.x + 2 * pad) * PX), height = Math.ceil((box.max.y - box.min.y + 2 * pad) * PX), left = box.min.x - pad, top = box.max.y + pad;
    Object.assign(camera, { left, right: left + width / PX, top, bottom: top - height / PX }); camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    const o = p.set(0, 0, 0).applyMatrix4(to);
    return { width, height, originX: Math.round((o.x - left) * PX), originY: Math.round((top - o.y) * PX) };
  }
  private shoot(scene: THREE.Scene): ImageBitmap {
    this.renderer.render(scene, this.camera);
    const { width, height } = this.canvas, c = new OffscreenCanvas(width, height);
    c.getContext('2d')!.drawImage(this.canvas, 0, 0);
    return c.transferToImageBitmap();
  }
  private pixels(): [Uint8ClampedArray, number, number] {
    const { width, height } = this.canvas, pen = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    pen.drawImage(this.canvas, 0, 0);
    return [pen.getImageData(0, 0, width, height).data, width, height];
  }
  private tidy(g: THREE.Object3D): void { g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); for (const q of [m.material].flat()) if (q !== upright) q.dispose(); } }); }
}
