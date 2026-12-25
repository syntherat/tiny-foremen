// Prototype (2026-12-21): a real quarter turn. The city is normally drawn from pictures made
// in four directions. While Q or E turns it, the part in view is drawn live from the same 3D
// models, with the same camera angle and lights, so the city visibly turns; then the pictures
// for the new direction take over again.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import '../render/scale.ts'; // registers the made models, as the picture renderer loads them
import '../render/districts.ts';
import { light, place } from '../render/build.ts';
import { SHARP, TILE_W, TILES_PER_UNIT } from '../render/scene.ts';
import { models } from './models.ts';
import type { Site } from './layout.ts';
import '../render/crewModel.ts';

// Picture pixels per road unit (page.ts). The viewer draws pictures at half size.
const PX = (TILE_W * TILES_PER_UNIT * SHARP) / Math.SQRT2;
const UP = Math.PI / 6, ROUND = Math.PI / 4;
const VIEW = new THREE.Vector3(Math.cos(UP) * Math.sin(ROUND), Math.sin(UP), Math.cos(UP) * Math.cos(ROUND));
// ?slow=10 plays the turn ten times slower, for review.
export const TURN_MS = 200 * (Number(new URLSearchParams(location.search).get('slow')) || 1);

export type Ground = { x: number; z: number; w: number; d: number; colour: string }[];
export type Turn = {
  sites: Site[]; ground: Ground; water: string; night: boolean; zoom: number;
  from: number; to: number; dir: 1 | -1; // quarter turns, and which way (E is 1)
  start: { x: number; z: number }; end: { x: number; z: number }; // the point at the centre of the screen, city units
};

const prototypes = new Map<string, Promise<THREE.Object3D>>();
function prototype(name: string) {
  let got = prototypes.get(name);
  if (!got) {
    got = (async () => {
      const group = new THREE.Group();
      for (const piece of models[name] ?? []) await place(piece, group as unknown as THREE.Scene);
      return group;
    })();
    prototypes.set(name, got);
  }
  return got;
}

// Build every model ahead of time, a few at a time, so the first turn starts at once.
export async function warm() {
  for (const name of Object.keys(models)) {
    await prototype(name);
    await new Promise(r => setTimeout(r, 0));
  }
}

const turnPoint = (p: { x: number; z: number }, angle: number) => ({
  x: p.x * Math.cos(angle) + p.z * Math.sin(angle), z: -p.x * Math.sin(angle) + p.z * Math.cos(angle),
});

export class LiveTurn {
  private renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.canvas = this.renderer.domElement;
    Object.assign(this.canvas.style, { position: 'fixed', left: '0', top: '0', zIndex: '0', pointerEvents: 'none', display: 'none' });
    document.body.appendChild(this.canvas);
  }

  async run(t: Turn, ready: Promise<unknown>) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(t.water);
    light(scene);
    if (t.night) {
      for (const o of scene.children) {
        const l = o as THREE.Light;
        if (l.isLight) { l.intensity *= 0.46; l.color.lerp(new THREE.Color(0x8fa8d8), 0.25); }
      }
    }
    const city = new THREE.Group();
    for (const [i, g] of t.ground.entries()) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(g.w, g.d),
        new THREE.MeshBasicMaterial({ color: g.colour, depthWrite: false }));
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(g.x, -0.02, g.z);
      plane.renderOrder = -100 + i;
      city.add(plane);
    }
    const built = await Promise.all(t.sites.map(async s => ({ s, model: SkeletonUtils.clone(await prototype(s.name)) })));
    for (const { s, model } of built) {
      model.position.set(s.x, 0, s.z);
      model.rotation.y = (s.turn * Math.PI) / 2;
      city.add(model);
    }
    scene.add(city);

    const w = innerWidth, h = innerHeight, unit = (PX / 2) * t.zoom;
    const camera = new THREE.OrthographicCamera(-w / 2 / unit, w / 2 / unit, h / 2 / unit, -h / 2 / unit, 1, 2000);
    this.renderer.setSize(w, h);
    const from = (t.from * Math.PI) / 2, sweep = (t.dir * Math.PI) / 2;
    const frame = (k: number) => {
      // Soft at both ends but already moving: 40% steady speed, 60% a sine ease (chosen 2026-12-21).
      const e = 0.4 * k + 0.6 * (1 - Math.cos(Math.PI * k)) / 2;
      const angle = from + sweep * e;
      city.rotation.y = angle;
      const centre = turnPoint({ x: t.start.x + (t.end.x - t.start.x) * e, z: t.start.z + (t.end.z - t.start.z) * e }, angle);
      const target = new THREE.Vector3(centre.x, 0, centre.z);
      camera.position.copy(VIEW).multiplyScalar(500).add(target);
      camera.lookAt(target);
      this.renderer.render(scene, camera);
    };
    frame(0);
    this.canvas.style.display = 'block';
    const start = performance.now();
    await new Promise<void>(done => {
      const tick = () => {
        const k = Math.min(1, (performance.now() - start) / TURN_MS);
        frame(k);
        if (k < 1) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
    await ready; // the pictures for the new direction are drawn underneath
    this.canvas.style.display = 'none';
    scene.traverse(o => { if ((o as THREE.Mesh).isMesh && o.parent === city) (o as THREE.Mesh).geometry.dispose(); });
  }
}
