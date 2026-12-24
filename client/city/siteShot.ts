// A large project half built (docs/building-works.md), drawn from the same 3D models as its finished picture, in the
// same view, size and light: the walls that stand, the bare frame above them, and what is about on the site.
// In a thread of its own (siteWorker.ts), started only when a city has one. Two sites never draw at once.
import * as THREE from 'three';
import '../../scripts/render/scale.ts';
import '../../scripts/render/districts.ts';
import '../../scripts/render/cityBuildings.ts';
import '../../scripts/render/towerModels.ts';
import { light, place } from '../../scripts/render/build.ts';
import { cityModels } from '../../scripts/render/cityModels.ts';
import { box, group, MADE } from '../../scripts/render/made.ts';
import { columns, footing, hoarding, hoist, pit, scaffolding, slabOf } from '../../scripts/render/siteModels.ts';
import { risen, secondsFor, stepAt, within } from '../../shared/city/bigWorks.ts';
import { BOWLS } from '../../shared/city/stands.ts';
import { noise } from '../../shared/noise.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { TILE_W } from '../iso.ts';

export type Shot = { picture: ImageBitmap; originX: number; originY: number }; // origin: the middle of its plot, in the picture's pixels
export type Ask = { design: string; turn: number; w: number; d: number; p: number; luck: number }; // turn: the picture's; w, d: its plot in cells, as the model has it

const SHARP = 2, PX = TILE_W * CELL * SHARP / Math.SQRT2, PAD = 4, FLOOR = 0.37;
const UP = Math.PI / 6, ROUND = Math.PI / 4, VIEW = new THREE.Vector3(Math.cos(UP) * Math.sin(ROUND), Math.sin(UP), Math.cos(UP) * Math.cos(ROUND));

// A solid part of the building: a storey, a hall. Its shape seen from above is what a floor of the frame is made of.
type Body = { mesh: THREE.Mesh; box: THREE.Box3; area: number };
type Model = { whole: THREE.Group; low: THREE.Group; planes: { walls: THREE.Plane; front: THREE.Plane; back: THREE.Plane; ring: THREE.Plane }; bodies: Body[]; high: number; grass: THREE.Object3D[] };

export class SiteShots {
  private readonly canvas = new OffscreenCanvas(8, 8);
  private readonly renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
  private readonly models = new Map<string, Promise<Model>>();
  private last: Promise<unknown> = Promise.resolve();

  constructor() { this.renderer.setPixelRatio(1); this.renderer.setClearColor(0, 0); this.renderer.localClippingEnabled = true; }

  draw(ask: Ask): Promise<Shot> {
    const shot = this.last.then(async () => this.shoot(ask, await this.model(ask.design)));
    this.last = shot.catch(() => {});
    return shot;
  }

  private model(design: string): Promise<Model> {
    let got = this.models.get(design);
    if (!got) this.models.set(design, got = load(design));
    return got;
  }

  private shoot({ design, turn, w, d, p, luck }: Ask, model: Model): Shot {
    const scene = new THREE.Scene(), site = new THREE.Group(), seen = new THREE.Group(), temporary: THREE.Object3D[] = [site, seen];
    light(scene);
    site.rotation.y = turn * Math.PI / 2;
    const step = stepAt(p), bowl = secondsFor(design) !== undefined && design in BOWLS;
    const put = (name: string, x: number, z: number, way = 0, y = 0) => { const o = MADE[name]!(); o.position.set(x, y, z); o.rotation.y = way; site.add(o); };
    const some = (n: number, salt: number) => noise(n, salt, Math.floor(luck * 1e6)), W = w / 2, D = d / 2;
    const stuff = () => { put('site-hut', W - 0.4, -D + 0.22); if (w * d >= 20) put('site-hut', W - 0.9, -D + 0.22); };
    let high = 0.3;
    if (step === 'digging' || step === 'footing') {
      site.add(pit(w - 0.1, d - 0.1), hoarding(w - 0.08, d - 0.08));
      stuff();
      const k = within(p, step), n = Math.max(1, Math.min(4, Math.round(w * d / 14)));
      if (step === 'digging') {
        // Each machine works its way over its own part of the pit.
        for (let i = 0; i < n; i++) {
          const x = ((i + 0.5) / n - 0.5) * (w - 1), move = (k * 3 + i * 0.37) % 1 - 0.5;
          put('site-excavator', x - 0.1, move * (d - 1.6) * 0.5 - 0.2, some(i, 1) * 6.28);
          if (i % 2 === 0) put('site-bulldozer', x + Math.min(0.5, w / 5), -move * (d - 1.4) * 0.6 + 0.2, move * Math.PI);
          else put('site-tipper', x + 0.5, 0.3 * D, Math.PI);
        }
        put('site-soil', -W + 0.4, -D + 0.4);
        if (w * d > 4) put('site-tipper', W * 0.3, D - 0.5, Math.PI / 2);
      } else if (!bowl) {
        const base = around(model, 0.1);
        if (base) { const f = footing(base.max.x - base.min.x, base.max.z - base.min.z); f.position.set((base.max.x + base.min.x) / 2, 0, (base.max.z + base.min.z) / 2); f.scale.y = 0.2 + 0.8 * k; site.add(f); }
      }
      if (bowl && step === 'footing') for (let i = 0; i < 3; i++) { put('site-rods', (i - 1) * 1.4, D - 0.5); put('site-excavator', (i - 1) * 2, 0.6 - i * 0.5, i * 2); }
    } else if (step === 'frame') {
      const up = risen(p), walls = up.walls * model.high, frame = up.frame * model.high;
      site.add(hoarding(w - 0.02, d - 0.02));
      site.add(model.whole);
      for (const o of model.grass) o.visible = false;
      const { planes } = model;
      if (bowl) {
        // First all of it low, in bare concrete; then stand after stand, from one end to the other.
        const k = within(p, 'frame'), low = Math.min(1, k / 0.25), across = Math.max(0, (k - 0.25) / 0.75), at = -W - D * 0.35 + across * (w + d * 0.35);
        site.updateMatrixWorld(true);
        planes.walls.set(new THREE.Vector3(0, -1, 0), 99);
        planes.front.set(new THREE.Vector3(-1, 0, -0.35), at).applyMatrix4(site.matrixWorld);
        planes.back.set(new THREE.Vector3(1, 0, 0.35), -at).applyMatrix4(site.matrixWorld);
        planes.ring.set(new THREE.Vector3(0, -1, 0), 0.02 + low * 0.55);
        site.add(model.low);
        const { pitch } = BOWLS[design]!, y = pitch.up + 0.025, earth = box(pitch.w, 0.01, pitch.d, 0x9a7350, 0, y, 0, 0.6);
        site.add(earth, box(pitch.w * 0.8, 0.004, pitch.d * 0.8, 0x86623f, 0, y + 0.01, 0, 0.5));
        put('site-excavator', pitch.w * 0.2, 0.2, 1 + across * 5, y); put('site-tipper', pitch.w * 0.3, 0.7, Math.PI, y); put('site-bulldozer', pitch.w * (0.3 - across * 0.6), -0.5, Math.PI / 2, y); put('site-soil', -pitch.w * 0.2, -0.3, 0, y);
        stuff();
        high = across > 0 ? model.high : 0.02 + low * 0.55;
      } else {
        for (const q of [planes.front, planes.back]) q.set(new THREE.Vector3(0, -1, 0), 99);
        planes.walls.set(new THREE.Vector3(0, -1, 0), Math.max(0.012, walls));
        let under: Body[] | undefined; // a floor needs one below it: no frame round the top of a chimney
        for (let n = Math.floor(walls / FLOOR); n * FLOOR <= frame; n++) for (const b of (under = standing(model, n * FLOOR + 0.1).filter(on(under)))) {
          const y = n * FLOOR, last = (n + 1) * FLOOR > frame || b.box.max.y < y + FLOOR * 0.6 && !standing(model, y + FLOOR + 0.1).length;
          if (y < walls - FLOOR) continue;
          site.add(slabOf(b.mesh, y), columns(b.mesh, y, last ? 0.17 : FLOOR, last));
        }
        const net = around(model, Math.max(0.1, walls - 0.05)) ?? around(model, Math.max(0.1, walls - 0.15));
        if (net && walls > FLOOR && up.walls < 1) {
          // Poles and nets on the two sides we see, whichever way the building is turned.
          site.updateMatrixWorld(true);
          net.applyMatrix4(site.matrixWorld);
          const s = scaffolding(net.max.x - net.min.x, net.max.z - net.min.z, Math.max(0, walls - FLOOR * 4), walls + FLOOR * 0.8), x = (net.max.x + net.min.x) / 2, z = (net.max.z + net.min.z) / 2;
          s.position.set(x, 0, z); seen.add(s);
          if (model.high > 2) { const h = hoist(Math.max(FLOOR, walls + 0.2), walls * (0.5 + 0.5 * Math.sin(p * 900))); h.position.set(x - (net.max.x - net.min.x) * 0.22, 0, net.max.z + 0.12); seen.add(h); }
        }
        high = Math.max(walls, frame) + 0.3;
      }
    } else {
      for (const o of model.grass) o.visible = true;
      for (const q of Object.values(model.planes)) q.set(new THREE.Vector3(0, -1, 0), 99);
      site.add(model.whole);
      high = model.high;
      if (within(p, 'clearing') < 0.5) { put('site-planks', W - 0.25, D - 0.14); put('site-pipes', -W + 0.3, D - 0.14, Math.PI / 2); }
    }
    scene.add(site, seen);
    scene.updateMatrixWorld(true);

    // The camera of scripts/render/page.ts, fitted to the plot and what stands on it.
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000), corner = new THREE.Vector3(), fit = new THREE.Box3(), [a, b] = turn % 2 ? [D, W] : [W, D];
    camera.position.copy(VIEW).multiplyScalar(100);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    for (const x of [-a, a]) for (const z of [-b, b]) for (const y of [-0.02, high + 0.45]) fit.expandByPoint(corner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse));
    Object.assign(camera, { left: fit.min.x - PAD / PX, right: fit.max.x + PAD / PX, bottom: fit.min.y - PAD / PX, top: fit.max.y + PAD / PX });
    const width = Math.ceil((camera.right - camera.left) * PX), height = Math.ceil((camera.top - camera.bottom) * PX);
    camera.right = camera.left + width / PX; camera.bottom = camera.top - height / PX;
    camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.renderer.render(scene, camera);
    const picture = this.canvas.transferToImageBitmap();
    // The building's own model stays for the next time, all else goes.
    model.whole.removeFromParent(); model.low.removeFromParent();
    for (const g of temporary) g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); for (const q of [m.material].flat()) q.dispose(); } });
    corner.set(0, 0, 0).applyMatrix4(camera.matrixWorldInverse);
    return { picture, originX: Math.round((corner.x - camera.left) * PX), originY: Math.round((camera.top - corner.y) * PX) };
  }
}

async function load(design: string): Promise<Model> {
  const pieces = cityModels[design]!, holder = new THREE.Scene(), low = new THREE.Scene();
  for (const piece of pieces) { await place(piece, holder); await place(piece, low); }
  const down = () => new THREE.Plane(new THREE.Vector3(0, -1, 0), 99), planes = { walls: down(), front: down(), back: down(), ring: down() };
  const cut = (g: THREE.Object3D, by: THREE.Plane[], bare: boolean) => g.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const as = (q: THREE.Material) => { const c = Object.assign(q.clone(), { clippingPlanes: by, side: THREE.DoubleSide }); if (bare && 'color' in c) (c as THREE.MeshStandardMaterial).color.lerp(new THREE.Color(0xc3c0b6), 0.7); return c; };
    m.material = Array.isArray(m.material) ? m.material.map(as) : as(m.material);
  });
  cut(holder, [planes.walls, planes.front], false); cut(low, [planes.back, planes.ring], true);
  holder.updateMatrixWorld(true);
  const all = new THREE.Box3().setFromObject(holder), list: Body[] = [], grass: THREE.Object3D[] = [], bowl = BOWLS[design];
  holder.traverse(o => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
    const b = new THREE.Box3().setFromObject(mesh), area = (b.max.x - b.min.x) * (b.max.z - b.min.z);
    if (b.max.y > 0.12 && b.max.y - b.min.y > 0.15 && area > 0.12 && upright(mesh, b)) list.push({ mesh: new THREE.Mesh(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)), box: b, area }); // as it stands in the model, whichever way that is turned later
    if (bowl && Math.max(-b.min.x, b.max.x) <= bowl.pitch.w / 2 && Math.max(-b.min.z, b.max.z) <= bowl.pitch.d / 2 && b.max.y < bowl.pitch.up + 0.4) grass.push(mesh);
  });
  if (bowl) low.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const b = new THREE.Box3().setFromObject(m); if (Math.max(-b.min.x, b.max.x) <= bowl.pitch.w / 2 && Math.max(-b.min.z, b.max.z) <= bowl.pitch.d / 2 && b.max.y < bowl.pitch.up + 0.4) m.visible = false; });
  const whole = group(...holder.children), under = group(...low.children);
  return { whole, low: under, planes, bodies: list, high: all.max.y, grass };
}

// As wide at the top as at the foot: a roof or a cooling tower has no floors.
function upright(mesh: THREE.Mesh, { min, max }: THREE.Box3): boolean {
  const at = mesh.geometry.getAttribute('position'), v = new THREE.Vector3(), top = new THREE.Box3();
  for (let i = 0; i < at.count; i++) if (v.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld).y > max.y - (max.y - min.y) * 0.1) top.expandByPoint(v);
  return (top.max.x - top.min.x) * (top.max.z - top.min.z) > (max.x - min.x) * (max.z - min.z) * 0.75;
}

// The parts that are there at this height, without thin things beside a big one.
function standing({ bodies }: Model, y: number): Body[] {
  const at = bodies.filter(b => b.box.min.y <= y && b.box.max.y > y), most = Math.max(0, ...at.map(b => b.area)), big = at.filter(b => b.area > most * 0.12);
  return big.filter((b, i) => !big.some((q, j) => j !== i && (q.area > b.area || q.area === b.area && j < i) && q.box.min.x <= b.box.min.x + 0.03 && q.box.max.x >= b.box.max.x - 0.03 && q.box.min.z <= b.box.min.z + 0.03 && q.box.max.z >= b.box.max.z - 0.03)); // not one inside another
}
const on = (under: Body[] | undefined) => ({ box: b }: Body): boolean => !under || under.some(({ box: u }) => { const x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2; return x > u.min.x && x < u.max.x && z > u.min.z && z < u.max.z; });
function around(model: Model, y: number): THREE.Box3 | undefined {
  const list = standing(model, y);
  return list.length ? list.reduce((b, q) => b.union(q.box), new THREE.Box3()) : undefined;
}
