// A large project half built (siteBuild.ts), drawn from the same 3D models as its finished picture, in the same view, size and
// light. In a thread of its own (siteWorker.ts), started only when a city has one. Two sites never draw at once.
import * as THREE from 'three';
import { light } from '../../scripts/render/build.ts';
import { group } from '../../scripts/render/made.ts';
import { MOVING } from '../../scripts/render/siteModels.ts';
import { secondsFor } from '../../shared/city/bigWorks.ts';
import { SWINGS } from '../../shared/city/siteWork.ts';
import { BOWLS } from '../../shared/city/stands.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { TILE_W } from '../iso.ts';
import { load, standing, type Ask, type Jobs, type Model } from './siteBuild.ts';

export type { Ask, Jobs } from './siteBuild.ts';
export type Picture = { picture: ImageBitmap; originX: number; originY: number }; // origin: the middle of its plot, in the picture's pixels
export type Shot = Picture & { over?: Picture; jobs: Jobs }; // over: what stands before the people and machines: the fence towards us, a stadium's near side
// The parts that move, side by side in one picture. A frame is `part:heading`: a quarter turn each, or for what swings, SWINGS to a round.
export type Sheet = { picture: ImageBitmap; frames: Record<string, readonly [x: number, y: number, w: number, h: number, midX: number, midY: number]> };

const SHARP = 2, PX = TILE_W * CELL * SHARP / Math.SQRT2, PAD = 4;
const UP = Math.PI / 6, ROUND = Math.PI / 4, VIEW = new THREE.Vector3(Math.cos(UP) * Math.sin(ROUND), Math.sin(UP), Math.cos(UP) * Math.cos(ROUND));

export class SiteShots {
  private readonly canvas = new OffscreenCanvas(8, 8);
  private readonly renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
  private readonly models = new Map<string, Promise<Model>>();
  private last: Promise<unknown> = Promise.resolve();

  constructor() { this.renderer.setPixelRatio(1); this.renderer.setClearColor(0, 0); this.renderer.localClippingEnabled = true; }

  draw(ask: Ask): Promise<Shot> {
    const shot = this.last.then(async () => this.shoot(ask, await this.model(ask.design), ask.old && await this.model(ask.old.design).catch((err: unknown) => { console.warn('no model of what stood there:', err); return undefined; })));
    this.last = shot.catch(() => {});
    return shot;
  }

  sheet(turn: number): Promise<Sheet> { const sheet = this.last.then(() => this.parts(turn)); this.last = sheet.catch(() => {}); return sheet; }

  private parts(turn: number): Sheet {
    const scene = new THREE.Scene(), frames: Record<string, [number, number, number, number, number, number]> = {}, list: { key: string; o: THREE.Group; way: number }[] = [], WIDE = 2048;
    light(scene);
    for (const [part, [make, size]] of Object.entries(MOVING)) {
      const o = group(make()), swings = part === 'down' || part === 'full' || part === 'empty', n = swings || part === 'arm' ? SWINGS : part === 'cage' ? 1 : 4;
      o.scale.setScalar(size);
      for (let i = 0; i < n; i++) {
        if (swings && (i < SWINGS / 4 - 1 || i > SWINGS / 2 + 7)) continue; // a digger turns between what it digs and the lorry beside it
        if (part === 'arm' && i % 2) continue; // the pump's turns slowly
        list.push({ key: `${part}:${i}`, o, way: part === 'cage' ? 0 : i * Math.PI * 2 / n + turn * Math.PI / 2 });
      }
    }
    // As big as each can get, whichever way it turns.
    const sizes = new Map<THREE.Group, { w: number; h: number; midX: number; midY: number }>(), v = new THREE.Vector3();
    for (const { o } of list) if (!sizes.has(o)) {
      let out = 0, high = 0;
      o.updateMatrixWorld(true);
      o.traverse(q => { const m = q as THREE.Mesh; if (!m.isMesh) return; const at = m.geometry.getAttribute('position'); for (let i = 0; i < at.count; i++) { v.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld); out = Math.max(out, Math.hypot(v.x, v.z)); high = Math.max(high, v.y); } });
      const w = Math.ceil(out * PX) * 2 + PAD, top = Math.ceil((out * Math.sin(UP) + high * Math.cos(UP)) * PX) + PAD / 2;
      sizes.set(o, { w, h: top + Math.ceil(out * Math.sin(UP) * PX) + PAD / 2, midX: w / 2, midY: top });
    }
    let x = 0, y = 0, row = 0;
    for (const { key, o } of list) {
      const { w, h, midX, midY } = sizes.get(o)!;
      if (x + w > WIDE) { x = 0; y += row; row = 0; }
      frames[key] = [x, y, w, h, midX, midY];
      x += w; row = Math.max(row, h);
    }
    const { renderer } = this, high = y + row, camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
    camera.position.copy(VIEW).multiplyScalar(100);
    camera.lookAt(0, 0, 0);
    renderer.setSize(WIDE, high, false);
    renderer.clear();
    renderer.autoClear = false;
    renderer.setScissorTest(true);
    for (const { key, o, way } of list) {
      const [x, y, w, h, midX, midY] = frames[key]!;
      Object.assign(camera, { left: -midX / PX, right: (w - midX) / PX, top: midY / PX, bottom: (midY - h) / PX });
      camera.updateProjectionMatrix();
      renderer.setViewport(x, high - y - h, w, h); renderer.setScissor(x, high - y - h, w, h);
      o.rotation.y = way;
      scene.add(o);
      renderer.render(scene, camera);
      o.removeFromParent();
    }
    renderer.setScissorTest(false);
    renderer.autoClear = true;
    const picture = this.canvas.transferToImageBitmap();
    for (const o of sizes.keys()) tidy(o);
    return { picture, frames };
  }

  private model(design: string): Promise<Model> {
    let got = this.models.get(design);
    if (!got) this.models.set(design, got = load(design));
    return got;
  }

  private shoot(ask: Ask, model: Model, before?: Model): Shot {
    const scene = new THREE.Scene(), { design, turn, w, d } = ask, { site, seen, jobs, high, step } = standing(ask, model, before), temporary = [site, seen], W = w / 2, D = d / 2, [a, b] = turn % 2 ? [D, W] : [W, D], bowl = secondsFor(design) !== undefined && design in BOWLS, { old } = ask;
    light(scene);
    scene.add(site, seen);
    scene.updateMatrixWorld(true);

    // The camera of scripts/render/page.ts, fitted to the plot and what stands on it.
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000), corner = new THREE.Vector3();
    camera.position.copy(VIEW).multiplyScalar(100);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const take = (high: number, passes?: THREE.Plane[]): Picture => {
      const fit = new THREE.Box3(), { renderer } = this;
      for (const x of [-a, a]) for (const z of [-b, b]) for (const y of [-0.02, high]) fit.expandByPoint(corner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse));
      Object.assign(camera, { left: fit.min.x - PAD / PX, right: fit.max.x + PAD / PX, bottom: fit.min.y - PAD / PX, top: fit.max.y + PAD / PX });
      const width = Math.ceil((camera.right - camera.left) * PX), height = Math.ceil((camera.top - camera.bottom) * PX);
      camera.right = camera.left + width / PX; camera.bottom = camera.top - height / PX;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      if (passes) { renderer.clear(); renderer.autoClear = false; for (const q of passes) { renderer.clippingPlanes = [q]; renderer.render(scene, camera); } renderer.clippingPlanes = []; renderer.autoClear = true; }
      else renderer.render(scene, camera);
      corner.set(0, 0, 0).applyMatrix4(camera.matrixWorldInverse);
      return { picture: this.canvas.transferToImageBitmap(), originX: Math.round((corner.x - camera.left) * PX), originY: Math.round((camera.top - corner.y) * PX) };
    };
    const shot = take(high + 0.45), beyond = (x: number, z: number) => [new THREE.Plane(new THREE.Vector3(1, 0, 0), -x), new THREE.Plane(new THREE.Vector3(0, 0, 1), -z)];
    const pitch = BOWLS[design]?.pitch, stands = !old && bowl && step === 'frame' && pitch;
    const over = step === 'clearing' ? undefined : stands ? take(high + 0.45, beyond((turn % 2 ? stands.d : stands.w) / 2 + 0.06, (turn % 2 ? stands.w : stands.d) / 2 + 0.06)) : take(0.26, beyond(a - 0.08, b - 0.08));
    // The building's own model stays for the next time, all else goes.
    model.whole.removeFromParent(); model.low.removeFromParent(); before?.whole.removeFromParent();
    for (const g of temporary) tidy(g);
    return { ...shot, ...(over ? { over } : {}), jobs };
  }
}

const tidy = (g: THREE.Object3D): void => g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); for (const q of [m.material].flat()) q.dispose(); } });
