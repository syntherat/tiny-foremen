// Pictures made in the page itself, from the 3D models, of what only one city has: its own airport's buildings, its
// planes from every heading (docs/airport.md), and Christmas (docs/christmas.md). The same view, light and size as the pictures made beforehand
// (scripts/render/page.ts). Runs in a worker of its own (modelWorker.ts).
import * as THREE from 'three';
import '../../scripts/render/airportModels.ts';
import '../../scripts/render/christmasModels.ts';
import '../../scripts/render/newYearModels.ts';
import { light } from '../../scripts/render/build.ts';
import { MADE } from '../../scripts/render/made.ts';
import { plane, type PlaneKind } from '../../scripts/render/planeModels.ts';
import { findWindows, isPane } from '../../scripts/render/windows.ts';
import { packRoof, roofOf } from '../../shared/city/roofs.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { TILE_W } from '../iso.ts';

export type Built = { picture: ImageBitmap; width: number; height: number; originX: number; originY: number; windows: number[][]; roof?: string };
// A plane or a vehicle, its nose at this angle (0 towards +y of the land, as the models face), and up by so much.
export type FrameAsk = { model: string; heading: number; up?: number; shade?: boolean; glow?: boolean; big?: number }; // glow: only what shines, with light round it, to lay over the picture at night. big: so many times bigger
export type Frame = { picture: ImageBitmap; originX: number; originY: number };

const SHARP = 2, PX = TILE_W * CELL * SHARP / Math.SQRT2, PAD = 4, HALO = 16;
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
const black = new THREE.MeshBasicMaterial({ color: 0 });
const pane = (m: THREE.Material): THREE.Material => {
  const { transparent, opacity, color } = m as THREE.MeshStandardMaterial;
  if (transparent && opacity < 0.9) return new THREE.MeshBasicMaterial({ color: 0x4d99e6, side: m.side });
  return color && isPane(color.getHex()) ? upright : new THREE.MeshBasicMaterial({ color: 0, side: m.side });
};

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

  // model: a plane as kind:colour:gear, or the name of something on the apron. shade: only its shadow on the ground.
  frame({ model, heading, up = 0, shade, glow, big = 1 }: FrameAsk): Frame {
    const [kind, color, gear] = model.split(':'), scene = new THREE.Scene(), turned = new THREE.Group();
    let g = this.planes.get(model);
    if (!g) {
      if (this.planes.size > 24) for (const [key, old] of [...this.planes].slice(0, 12)) { this.tidy(old); this.planes.delete(key); }
      this.planes.set(model, g = color === undefined ? MADE[kind!]!() : plane(kind as PlaneKind, Number(color), gear === 'still' ? { still: true } : { gear: gear as 'up' | 'down' }));
    }
    const tipped = new THREE.Group(); tipped.add(g); tipped.rotation.x = -up;
    turned.add(tipped); turned.rotation.y = heading; turned.scale.setScalar(big);
    if (shade) { turned.scale.y = 0.0001; scene.overrideMaterial = black; } else light(scene);
    scene.add(turned);
    if (glow) return this.shining(scene, turned, g);
    const { originX, originY } = this.fit(turned), picture = this.shoot(scene);
    g.removeFromParent();
    return { picture, originX, originY };
  }

  // What shines of a model and nothing else: the rest only hides what is behind it.
  private shining(scene: THREE.Scene, turned: THREE.Group, g: THREE.Group): Frame {
    const was = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    turned.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; was.set(m, m.material); const e = (m.material as THREE.MeshStandardMaterial).emissive; m.material = e?.getHex() ? new THREE.MeshBasicMaterial({ color: e }) : black; });
    const { width: w, height: h, originX, originY } = this.fit(turned);
    this.renderer.render(scene, this.camera);
    const [data] = this.pixels(), sharp = new OffscreenCanvas(w, h), pen = sharp.getContext('2d')!, image = pen.createImageData(w, h);
    // As bright as it is, so solid: laid over the picture it adds its light and no black.
    for (let i = 0; i < data.length; i += 4) { const most = Math.max(data[i]!, data[i + 1]!, data[i + 2]!); if (most > 8) for (let k = 0; k < 4; k++) image.data[i + k] = k < 3 ? data[i + k]! * 255 / most : most; }
    pen.putImageData(image, 0, 0);
    const c = new OffscreenCanvas(w + HALO * 2, h + HALO * 2), out = c.getContext('2d')!;
    for (const [less, alpha] of [[8, 1], [4, 0.9]] as const) { // much smaller and back again is soft
      const small = new OffscreenCanvas(Math.ceil(c.width / less), Math.ceil(c.height / less)), s = small.getContext('2d')!;
      s.imageSmoothingQuality = 'high'; s.drawImage(sharp, HALO / less, HALO / less, w / less, h / less);
      out.imageSmoothingQuality = 'high'; out.globalAlpha = alpha;
      for (let n = 0; n < 2; n++) out.drawImage(small, 0, 0, small.width * less, small.height * less);
    }
    out.globalAlpha = 1; out.drawImage(sharp, HALO, HALO);
    for (const [m, old] of was) { if (m.material !== black) (m.material as THREE.Material).dispose(); m.material = old; }
    g.removeFromParent();
    return { picture: c.transferToImageBitmap(), originX: originX + HALO, originY: originY + HALO };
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
