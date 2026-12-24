// A large project half built (docs/building-works.md), drawn from the same 3D models as its finished picture, in the
// same view, size and light: the walls that stand, the bare frame above them, and what is about on the site.
// In a thread of its own (siteWorker.ts), started only when a city has one. Two sites never draw at once.
import * as THREE from 'three';
import '../../scripts/render/scale.ts';
import '../../scripts/render/districts.ts';
import '../../scripts/render/cityBuildings.ts';
import '../../scripts/render/towerModels.ts';
import '../../scripts/render/airportModels.ts';
import '../../scripts/render/christmasModels.ts';
import '../../scripts/render/newYearModels.ts';
import { light, place } from '../../scripts/render/build.ts';
import { cityModels } from '../../scripts/render/cityModels.ts';
import { box, group, MADE } from '../../scripts/render/made.ts';
import { columns, footing, hoarding, hoist, MOVING, pit, scaffolding, slabOf } from '../../scripts/render/siteModels.ts';
import { fallen, risen, secondsFor, stepAt, within } from '../../shared/city/bigWorks.ts';
import { allOver, heapsOf, SWINGS, type Box, type Place } from '../../shared/city/siteWork.ts';
import { BOWLS } from '../../shared/city/stands.ts';
import { noise } from '../../shared/noise.ts';
import { CELL } from '../../shared/city/planGrid.ts';
import { TILE_W } from '../iso.ts';

// Where there is something to do, in cells from the middle of the plot as the model has it: the footing, the top floor of the frame.
// hoist: as it is seen.
export type Jobs = { base?: Box; deck?: { up: number; spots: Place[] }; hoist?: { x: number; z: number; high: number } };
export type Picture = { picture: ImageBitmap; originX: number; originY: number }; // origin: the middle of its plot, in the picture's pixels
export type Shot = Picture & { over?: Picture; jobs: Jobs }; // over: what stands before the people and machines: the fence towards us, a stadium's near side
// The parts that move, side by side in one picture. A frame is `part:heading`: a quarter turn each, or for what swings, SWINGS to a round.
export type Sheet = { picture: ImageBitmap; frames: Record<string, readonly [x: number, y: number, w: number, h: number, midX: number, midY: number]> };
export type Ask = { design: string; turn: number; w: number; d: number; p: number; luck: number; old?: { design: string; turn: number; x: number; z: number; down: number } };
// turn: the picture's; w, d: its plot in cells, as the model has it; old: what is taken down first, where its middle is from the plot's, as it is seen, and how far that is

const SHARP = 2, PX = TILE_W * CELL * SHARP / Math.SQRT2, PAD = 4, FLOOR = 0.37;
const UP = Math.PI / 6, ROUND = Math.PI / 4, VIEW = new THREE.Vector3(Math.cos(UP) * Math.sin(ROUND), Math.sin(UP), Math.cos(UP) * Math.cos(ROUND));

// A solid part of the building: a storey, a hall. Its shape seen from above is what a floor of the frame is made of.
type Body = { mesh: THREE.Mesh; box: THREE.Box3; area: number };
type Model = { whole: THREE.Group; low: THREE.Group; planes: { walls: THREE.Plane; front: THREE.Plane; back: THREE.Plane; ring: THREE.Plane }; bodies: Body[]; high: number; grass: THREE.Object3D[]; parts?: Part[]; box: THREE.Box3 };
// Something of Christmas or New Year is no house: it goes up part by part, from the foot. until: how far along that part is there, 0 to 1.
type Part = { o: THREE.Object3D; until: number; top: number };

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

  // So much of it stands, 0 to 1, with scaffolding as high as they are. Returns how high that is.
  private partly({ whole, parts, box: all }: Model, up: number, seen: THREE.Group, jobs: Jobs): number {
    let top = 0.1;
    for (const q of parts!) { q.o.visible = q.until <= up; if (q.o.visible) top = Math.max(top, q.top); }
    seen.add(whole);
    if (up > 0.02 && up < 1) {
      const flat = whole.getObjectByName('flat'), to = Math.min(all.max.y * (flat ? 0.25 + up : 1), top + FLOOR * 0.7), wide = all.max.x - all.min.x;
      // Round a tree; behind what stands across, as the year does, so that it can be seen.
      const s = flat ? scaffolding(2.1, 0.3, 0, to) : scaffolding(wide, all.max.z - all.min.z, 0, to);
      if (flat) { s.rotation.y = flat.rotation.y; s.position.set(-0.3, 0, -0.3); } else s.position.set((all.max.x + all.min.x) / 2, 0, (all.max.z + all.min.z) / 2);
      seen.add(s);
    }
    jobs.deck = { up: top, spots: [] };
    return top;
  }

  private shoot({ design, turn, w, d, p, luck, old }: Ask, model: Model, before?: Model): Shot {
    const scene = new THREE.Scene(), site = new THREE.Group(), seen = new THREE.Group(), temporary: THREE.Object3D[] = [site, seen];
    light(scene);
    site.rotation.y = turn * Math.PI / 2;
    const step = stepAt(p), bowl = secondsFor(design) !== undefined && design in BOWLS;
    const put = (name: string, x: number, z: number, way = 0, y = 0) => { const o = MADE[name]!(); o.position.set(x, y, z); o.rotation.y = way; site.add(o); };
    const some = (n: number, salt: number) => noise(n, salt, Math.floor(luck * 1e6)), W = w / 2, D = d / 2;
    const stuff = () => { put('site-hut', W - 0.4, -D + 0.22); if (w * d >= 20) put('site-hut', W - 0.9, -D + 0.22); };
    const [a, b] = turn % 2 ? [D, W] : [W, D], jobs: Jobs = {}; // a, b: as W and D, the way it is seen
    const pile = () => { for (const [name, x] of [['site-rods', 0.32], ['site-planks', 0.75]] as const) { const o = MADE[name]!(); o.position.set(-a + x, 0.012, b - 0.24); seen.add(o); } }; // what the crane fetches
    let high = 0.3;
    if (old) { // the walls go first, from the top, then the frame they hung on
      const { down } = old, up = fallen(down);
      site.add(hoarding(w - 0.02, d - 0.02));
      if (before?.parts ? up.walls < 0.02 : !before || up.frame * before.high < FLOOR) site.add(pit(w - 0.1, d - 0.1));
      if (before?.parts) { if (up.walls >= 0.02) { site.add(paving(w, d)); high = this.partly(before, up.walls, seen, jobs) + 0.3; } }
      else if (before && up.frame * before.high >= FLOOR) {
        const walls = up.walls * before.high, frame = up.frame * before.high, there = new THREE.Group(), { planes } = before;
        there.position.set(old.x, 0, old.z); there.rotation.y = old.turn * Math.PI / 2;
        for (const q of Object.values(planes)) q.set(new THREE.Vector3(0, -1, 0), 99);
        planes.walls.set(new THREE.Vector3(0, -1, 0), Math.max(0.012, walls));
        for (const o of before.grass) o.visible = true;
        there.add(before.whole);
        seen.add(there);
        const floors = floorsOf(before, Math.max(0, walls - FLOOR), frame).filter(f => f.y > 0);
        for (const [i, { y, bodies }] of floors.entries()) for (const b of bodies) {
          const next = floors[i + 1];
          there.add(slabOf(b.mesh, y), columns(b.mesh, y, next ? next.y - y : 0.17, !next));
          if (!next && y + 0.1 > walls && !jobs.deck) { there.updateMatrixWorld(true); jobs.deck = { up: y + 0.045, spots: spotsOn(b).map(s => { const v = new THREE.Vector3(s.x, 0, s.z).applyMatrix4(there.matrixWorld); return { x: v.x, z: v.z }; }) }; }
        }
        const net = around(before, Math.max(0.1, walls - 0.05)) ?? around(before, Math.max(0.1, walls - 0.15));
        if (net && walls > FLOOR * 0.5) {
          there.updateMatrixWorld(true);
          net.applyMatrix4(there.matrixWorld);
          const s = scaffolding(net.max.x - net.min.x, net.max.z - net.min.z, Math.max(0, walls - FLOOR * 4), walls + FLOOR * 0.8);
          s.position.set((net.max.x + net.min.x) / 2, 0, (net.max.z + net.min.z) / 2); seen.add(s);
        }
        high = Math.max(walls, frame) + 0.3;
      }
      // What came down, along the fence towards us: more and more, till the tippers have it.
      const n = Math.max(1, Math.min(4, Math.round(a))), k = Math.min(1, down * 3) * Math.min(1, (1 - down) * 6);
      if (k > 0) for (let i = 0; i < n; i++) { const o = MADE['site-rubble']!(); o.position.set(-a + 0.45 + (2 * a - 0.9) * (n > 1 ? i / (n - 1) : 0.3), 0.012, b - 0.3); o.rotation.y = some(i, 3) * 6.28; o.scale.setScalar((0.5 + 0.35 * some(i, 4)) * (0.4 + 0.6 * k)); seen.add(o); }
    } else if (step === 'digging' || step === 'footing') {
      site.add(pit(w - 0.1, d - 0.1), hoarding(w - 0.08, d - 0.08));
      if (step === 'footing' || d >= 4) stuff();
      const k = within(p, step);
      if (step === 'digging') {
        for (const [i, { x, z }] of heapsOf(w, d).entries()) { const o = MADE['site-soil']!(); o.position.set(x, 0, z); o.rotation.y = some(i, 1) * 6.28; o.scale.setScalar(0.45 + 0.45 * k); site.add(o); }
      } else if (!bowl) {
        const base = model.parts ? new THREE.Box3(new THREE.Vector3(-0.62, 0, -0.62), new THREE.Vector3(0.62, 0, 0.62)) : around(model, 0.1);
        if (base) { const f = footing(base.max.x - base.min.x, base.max.z - base.min.z); f.position.set((base.max.x + base.min.x) / 2, 0, (base.max.z + base.min.z) / 2); f.scale.y = 0.2 + 0.8 * k; site.add(f); jobs.base = { x0: base.min.x, z0: base.min.z, x1: base.max.x, z1: base.max.z }; }
        pile();
      }
      if (bowl && step === 'footing') for (let i = 0; i < 3; i++) put('site-rods', (i - 1) * 1.4, D - 0.5);
    } else if (step === 'frame') {
      const up = risen(p), walls = up.walls * model.high, frame = up.frame * model.high;
      site.add(hoarding(w - 0.02, d - 0.02));
      if (model.parts) site.add(paving(w, d)); else site.add(model.whole);
      for (const o of model.grass) o.visible = false;
      const { planes } = model;
      if (model.parts) { pile(); high = this.partly(model, up.walls, seen, jobs) + 0.3; }
      else if (bowl) {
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
        stuff();
        high = across > 0 ? model.high : 0.02 + low * 0.55;
      } else {
        for (const q of [planes.front, planes.back]) q.set(new THREE.Vector3(0, -1, 0), 99);
        planes.walls.set(new THREE.Vector3(0, -1, 0), Math.max(0.012, walls));
        pile();
        let top: Body | undefined;
        // Its floors: each needs one below it, so no frame round the top of a chimney; where two of its blocks meet there may be none.
        const floors = floorsOf(model, walls, frame);
        for (const [i, { y, bodies }] of floors.entries()) for (const b of bodies) {
          const next = floors[i + 1], last = !next;
          if (y < walls - FLOOR) continue;
          site.add(slabOf(b.mesh, y), columns(b.mesh, y, last ? 0.17 : next.y - y, last));
          if (last && (!top || b.area > top.area)) { top = b; jobs.deck = { up: y + 0.045, spots: [] }; }
        }
        if (top && walls < jobs.deck!.up + 0.1) jobs.deck!.spots = spotsOn(top); else delete jobs.deck;
        const net = around(model, Math.max(0.1, walls - 0.05)) ?? around(model, Math.max(0.1, walls - 0.15));
        if (net && walls > FLOOR && up.walls < 1) {
          // Poles and nets on the two sides we see, whichever way the building is turned.
          site.updateMatrixWorld(true);
          net.applyMatrix4(site.matrixWorld);
          const s = scaffolding(net.max.x - net.min.x, net.max.z - net.min.z, Math.max(0, walls - FLOOR * 4), walls + FLOOR * 0.8), x = (net.max.x + net.min.x) / 2, z = (net.max.z + net.min.z) / 2;
          s.position.set(x, 0, z); seen.add(s);
          if (model.high > 2) { const foot = around(model, 0.15)?.applyMatrix4(site.matrixWorld) ?? net, at = { x: x - (net.max.x - net.min.x) * 0.22, z: Math.min(b - 0.12, Math.max(foot.max.z, net.max.z) + 0.12), high: Math.max(FLOOR, walls + 0.2) }, h = hoist(at.high); h.position.set(at.x, 0, at.z); seen.add(h); jobs.hoist = at; }
        }
        high = Math.max(walls, frame) + 0.3;
      }
    } else {
      for (const o of model.grass) o.visible = true;
      for (const q of Object.values(model.planes)) q.set(new THREE.Vector3(0, -1, 0), 99);
      if (model.parts) { site.add(paving(w, d)); for (const q of model.parts) q.o.visible = true; seen.add(model.whole); } else site.add(model.whole);
      high = model.high;
      if (within(p, 'clearing') < 0.5) { put('site-planks', W - 0.25, D - 0.14); put('site-pipes', -W + 0.3, D - 0.14, Math.PI / 2); }
    }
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
const paving = (w: number, d: number): THREE.Group => group(box(w - 0.1, 0.014, d - 0.1, 0xb9b7ae, 0, 0, 0, 0)); // the new ground it stands on
const tidy = (g: THREE.Object3D): void => g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); for (const q of [m.material].flat()) q.dispose(); } });

// Where somebody can stand on top of this part, each a clear walk from the one before.
function spotsOn({ mesh, box: { min, max } }: Body): Place[] {
  mesh.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), over = (x: number, z: number) => { ray.set(new THREE.Vector3(x, max.y + 1, z), down); return ray.intersectObject(mesh, false).length > 0; };
  let best: Place[] = [], run: Place[] = [];
  for (const q of allOver({ x0: min.x + 0.06, z0: min.z + 0.06, x1: max.x - 0.06, z1: max.z - 0.06 })) {
    const was = run.at(-1);
    if (!over(q.x, q.z)) { run = []; continue; }
    run = was && over((was.x + q.x) / 2, (was.z + q.z) / 2) ? [...run, q] : [q];
    if (run.length > best.length) best = run;
  }
  return best;
}

async function load(design: string): Promise<Model> {
  const pieces = cityModels[design] ?? [{ kit: 'made' as const, model: design }], holder = new THREE.Scene(), low = new THREE.Scene();
  for (const piece of pieces) { await place(piece, holder); await place(piece, low); }
  const down = () => new THREE.Plane(new THREE.Vector3(0, -1, 0), 99), planes = { walls: down(), front: down(), back: down(), ring: down() };
  const cut = (g: THREE.Object3D, by: THREE.Plane[], bare: boolean) => g.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const as = (q: THREE.Material) => { const c = Object.assign(q.clone(), { clippingPlanes: by, side: THREE.DoubleSide }); if (bare && 'color' in c) (c as THREE.MeshStandardMaterial).color.lerp(new THREE.Color(0xc3c0b6), 0.7); return c; };
    m.material = Array.isArray(m.material) ? m.material.map(as) : as(m.material);
  });
  cut(holder, [planes.walls, planes.front], false); cut(low, [planes.back, planes.ring], true);
  holder.updateMatrixWorld(true);
  const parts = /^(xmas|newyear)-/.test(design) ? partsOf(holder) : undefined;
  const all = new THREE.Box3().setFromObject(holder), list: Body[] = [], grass: THREE.Object3D[] = [], bowl = BOWLS[design];
  holder.traverse(o => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
    const b = new THREE.Box3().setFromObject(mesh), area = (b.max.x - b.min.x) * (b.max.z - b.min.z);
    if (b.max.y > 0.12 && b.max.y - b.min.y > 0.15 && area > 0.12 && upright(mesh, b)) list.push({ mesh: new THREE.Mesh(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)), box: b, area }); // as it stands in the model, whichever way that is turned later
    if (bowl && Math.max(-b.min.x, b.max.x) <= bowl.pitch.w / 2 && Math.max(-b.min.z, b.max.z) <= bowl.pitch.d / 2 && b.max.y < bowl.pitch.up + 0.4) grass.push(mesh);
  });
  if (bowl) low.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const b = new THREE.Box3().setFromObject(m); if (Math.max(-b.min.x, b.max.x) <= bowl.pitch.w / 2 && Math.max(-b.min.z, b.max.z) <= bowl.pitch.d / 2 && b.max.y < bowl.pitch.up + 0.4) m.visible = false; });
  const whole = group(...holder.children), under = group(...low.children);
  return { whole, low: under, planes, bodies: parts ? [] : list, high: all.max.y, grass, box: all, ...(parts ? { parts } : {}) };
}

// Its parts in the order they are put up: what begins lower comes first. A group that is marked as one goes up in one lift.
function partsOf(model: THREE.Object3D): Part[] {
  const list: (Part & { from: number; size: number })[] = [];
  const look = (o: THREE.Object3D) => {
    if (!(o as THREE.Mesh).isMesh && !o.userData.lift) { for (const c of o.children) look(c); return; }
    const b = new THREE.Box3().setFromObject(o);
    const size = b.max.distanceTo(b.min); // what hangs on something comes after it, and gifts come last
    list.push({ o, until: 0, top: b.max.y, from: o.userData.last ? 99 : b.min.y + (size < 0.2 ? 0.14 : 0), size: o.userData.lift ? 2.5 : size });
  };
  look(model);
  list.sort((a, b) => Math.abs(a.from - b.from) < 1e-3 ? 0 : a.from - b.from);
  const sum = list.reduce((n, q) => n + q.size, 0);
  let n = 0;
  for (const q of list) q.until = (n += q.size) / sum;
  return list;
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
// The floors between the top of the walls and the top of the frame, each with the parts of the building it is in.
function floorsOf(model: Model, walls: number, frame: number): { y: number; bodies: Body[] }[] {
  const floors: { y: number; bodies: Body[] }[] = [];
  for (let n = Math.floor(walls / FLOOR); n * FLOOR <= frame; n++) { const bodies = [0.1, 0.2, 0.02].map(up => standing(model, n * FLOOR + up).filter(on(floors.at(-1)?.bodies))).find(l => l.length); if (bodies) floors.push({ y: n * FLOOR, bodies }); }
  return floors;
}
const on = (under: Body[] | undefined) => ({ box: b }: Body): boolean => !under || under.some(({ box: u }) => { const x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2; return x > u.min.x && x < u.max.x && z > u.min.z && z < u.max.z; });
function around(model: Model, y: number): THREE.Box3 | undefined {
  const list = standing(model, y);
  return list.length ? list.reduce((b, q) => b.union(q.box), new THREE.Box3()) : undefined;
}
