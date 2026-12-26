// What stands in the 3D city, thing by thing: whose it is, what is at a place on the screen, what is in the way of something
// else, and what of it is seen through or only partly there. That is drawn with what moves (Soft); the rest is in the kept picture.
import * as THREE from 'three';
import type { Placed } from '../city/turn.ts';
import { BEFORE, SOFT, SOFT_GLASS, type Solid } from './solids.ts';

export type Ray = { from: THREE.Vector3; way: THREE.Vector3 }; // in cells, as the plan lies
export type State = { alpha: number; low: number; high: number }; // how solid; and only between these heights, in cells
const FADED = 0.22, STAYS = 800, TALL = 60 / 58.8, HIDES = 6; // as client/city/structures.ts: how solid what is in the way stays; ms; cells high; spots
const FAINT = /^(street|hydrant|signal|air-tree|was)/; // nothing to click, and in nobody's way
const up = new THREE.Vector3(0, 1, 0);
export type Thing = { id: string; model: string; at: THREE.Matrix4; box: THREE.Box3; glass?: THREE.Box3 | undefined; solid: Solid }; // glass: round its clear glass

export class Stands {
  readonly soft = new Soft();
  private things: Thing[] = [];
  private readonly by = new Map<string, Thing[]>();
  private readonly states = new Map<string, State>();
  private readonly hid = new Map<string, number>(); // when it last hid somebody
  private wished = new Set<string>(); //               in the way of what is picked, or of the streets
  private readonly gone = new Set<string>();
  changed = false; // the kept picture is no longer right

  set(all: { p: Placed; solid: Solid }[]): void {
    this.by.clear();
    this.things = all.filter(({ p }) => p.id).map(({ p, solid }) => {
      const at = new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y ?? 0, p.z), new THREE.Quaternion().setFromAxisAngle(up, p.turn * Math.PI / 2), new THREE.Vector3().setScalar(p.size ?? 1)), round = (g: THREE.BufferGeometry) => { if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox!.clone().applyMatrix4(at); };
      const t = { id: p.id!, model: p.model, at, box: round(solid.levels[0]!), glass: solid.clear && round(solid.clear), solid }, list = this.by.get(t.id);
      if (list) list.push(t); else this.by.set(t.id, [t]);
      return t;
    });
    for (const id of [...this.states.keys(), ...this.gone]) if (!this.by.has(id)) { this.states.delete(id); this.gone.delete(id); }
    this.changed = true;
  }
  of(id: string): readonly Thing[] { return this.by.get(id) ?? []; }
  has(id: string): boolean { return this.by.has(id); }
  // Is it in the kept picture?
  kept(id: string | undefined): boolean { return !id || !this.states.has(id) && !this.gone.has(id); }
  boxOf(id: string): THREE.Box3 | undefined { const list = this.by.get(id); if (!list) return undefined; const box = new THREE.Box3(); for (const t of list) box.union(t.box); return box; }
  // The highest of it in the picture, in the city's pixels over the middle of its land, seen from this side (0 to 3).
  crown(id: string, middle: { x: number; y: number }, facing: number, high: (x: number, y: number, z: number) => number): number | undefined {
    let most: number | undefined;
    for (const { at, model, solid } of this.by.get(id) ?? []) {
      const [xx, , xz] = at.elements as unknown as number[], key = [model, xx!.toFixed(2), xz!.toFixed(2), facing].join(); let own = this.crowns.get(key);
      if (own === undefined) {
        const p = (solid.levels.at(-2) ?? solid.levels[0]!).getAttribute('position'), v = new THREE.Vector3(), turn = new THREE.Matrix3().setFromMatrix4(at); own = -Infinity;
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix3(turn); own = Math.max(own, high(v.x, v.y, v.z)); }
        this.crowns.set(key, own);
      }
      const e = at.elements; most = Math.max(most ?? 0, own + high(e[12]! - middle.x, e[13]!, e[14]! - middle.y));
    }
    return most;
  }
  private readonly crowns = new Map<string, number>();

  // ---------- what is there, and how much of it ----------

  // There, or not at all.
  have(id: string, on: boolean): void { if (this.gone.has(id) !== !on && this.by.has(id)) { if (on) this.gone.delete(id); else this.gone.add(id); this.changed = true; } }
  // Only this much of it for now; undefined: all of it.
  private readonly parts = new Map<string, State>();
  part(id: string, state: State | undefined): void { if (state) this.parts.set(id, state); else this.parts.delete(id); }

  // Fades what hides somebody, and back. x, y: the middle of the view, in tiles.
  update(dt: number, now: number, level: number): void {
    const want = new Set([...this.parts.keys(), ...this.wished, ...this.hid.keys(), ...this.states.keys()]);
    this.soft.begin();
    for (const id of want) {
      const things = this.by.get(id); if (!things) { this.states.delete(id); this.hid.delete(id); continue; }
      const seen = now - (this.hid.get(id) ?? -Infinity) < STAYS, wish = seen || this.wished.has(id) ? FADED : 1, part = this.parts.get(id); if (!seen) this.hid.delete(id);
      let s = this.states.get(id);
      if (!s && wish === 1 && !part) continue;
      if (!s) { this.states.set(id, s = { alpha: 1, low: -9, high: 99 }); this.changed = true; }
      const k = 1 - (1 - (wish < s.alpha ? 0.22 : 0.1)) ** (dt * 60);
      s.alpha = Math.abs(s.alpha - wish) < 0.02 ? wish : s.alpha + (wish - s.alpha) * k; s.low = part?.low ?? -9; s.high = part?.high ?? 99;
      if (s.alpha === 1 && wish === 1 && !part) { this.states.delete(id); this.changed = true; }
      if (!this.gone.has(id)) for (const t of things) this.soft.put(t, s.alpha * (part?.alpha ?? 1), s.low, s.high, level); // also as it goes back: the kept picture has it only from the next one on
    }
    this.soft.done();
  }

  // ---------- pointing ----------

  // All that is met on the way, the nearest first. glass: clear glass counts too; it hides nothing, but it can be clicked.
  hits({ from, way }: Ray, only?: (id: string) => boolean, glass = false): { id: string; far: number }[] {
    const ray = new THREE.Ray(from, way), out: { id: string; far: number }[] = [], spot = new THREE.Vector3(), own = new THREE.Ray(), back = new THREE.Matrix4();
    for (const t of this.things) {
      if (FAINT.test(t.id) || this.gone.has(t.id) || only && !only(t.id)) continue;
      const shapes = [ray.intersectBox(t.box, spot) && (t.solid.levels[1] ?? t.solid.levels[0]!), glass && t.glass && ray.intersectBox(t.glass, spot) && t.solid.clear].filter(g => !!g); if (!shapes.length) continue;
      const { origin: o, direction: d } = own.copy(ray).applyMatrix4(back.copy(t.at).invert()), s = this.states.get(t.id);
      const there = (far: number) => { const y = from.y + far * way.y; return !s || y >= s.low && y <= s.high; }; // a part not built yet is not met: what stands behind it is
      const far = Math.min(...shapes.map(g => nearest(g.getAttribute('position').array, g.index?.array, o, d, there) ?? Infinity)); if (far === Infinity) continue;
      const had = out.find(h => h.id === t.id); if (!had) out.push({ id: t.id, far }); else if (far < had.far) had.far = far;
    }
    return out.sort((a, b) => a.far - b.far);
  }
  // What is there: the front one first, and a solid one before a faded one.
  at(ray: Ray): string | undefined { const all = this.hits(ray, undefined, true); return (all.find(h => (this.states.get(h.id)?.alpha ?? 1) > 0.6) ?? all[0])?.id; }

  // ---------- in the way ----------

  // Each of these, spot by spot, seen along `way` to the eye: whoever hides most of one is seen through for a while.
  reveal(people: THREE.Vector3[][], way: THREE.Vector3, now: number): void {
    for (const spots of people) {
      const by = new Map<string, number>();
      for (const from of spots) for (const { id } of this.hits({ from, way }, id => now - (this.hid.get(id) ?? -Infinity) > STAYS / 4)) by.set(id, (by.get(id) ?? 0) + 1);
      for (const [id, n] of by) if (n > 1) this.hid.set(id, now);
    }
  }
  // Seen through as long as this is picked: what hides these. rays: from the eye, over their place in the picture. streets: every tall one too.
  seeThrough(ids: string[], land: { x: number; y: number; w: number; h: number } | undefined, rays: Ray[], streets: boolean): void {
    this.wished = new Set(streets ? [...this.by.keys()].filter(id => !ids.includes(id) && !FAINT.test(id) && this.boxOf(id)!.max.y > TALL) : []);
    const count = new Map<string, number>();
    for (const ray of rays) {
      const all = this.hits(ray), mine = all.find(h => ids.includes(h.id))?.far, t = -ray.from.y / ray.way.y, x = ray.from.x + ray.way.x * t, y = ray.from.z + ray.way.z * t;
      const far = mine ?? (land && x >= land.x && x < land.x + land.w && y >= land.y && y < land.y + land.h ? t : undefined);
      if (far !== undefined) for (const h of all) if (h.far < far && !ids.includes(h.id)) count.set(h.id, (count.get(h.id) ?? 0) + 1);
    }
    for (const [id, n] of count) if (n > HIDES) this.wished.add(id);
  }
}

// How far along it the ray meets the nearest of these triangles, of the places that are there.
function nearest(at: ArrayLike<number>, order: ArrayLike<number> | undefined, o: THREE.Vector3, d: THREE.Vector3, there: (far: number) => boolean): number | undefined {
  let best = Infinity;
  for (let i = 0, n = order?.length ?? at.length / 3; i < n; i += 3) {
    const a = (order ? order[i]! : i) * 3, b = (order ? order[i + 1]! : i + 1) * 3, c = (order ? order[i + 2]! : i + 2) * 3, ax = at[a]!, ay = at[a + 1]!, az = at[a + 2]!;
    const ux = at[b]! - ax, uy = at[b + 1]! - ay, uz = at[b + 2]! - az, vx = at[c]! - ax, vy = at[c + 1]! - ay, vz = at[c + 2]! - az, px = d.y * vz - d.z * vy, py = d.z * vx - d.x * vz, pz = d.x * vy - d.y * vx, det = ux * px + uy * py + uz * pz;
    if (Math.abs(det) < 1e-12) continue;
    const sx = o.x - ax, sy = o.y - ay, sz = o.z - az, u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue;
    const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (d.x * qx + d.y * qy + d.z * qz) / det; if (v < 0 || u + v > 1) continue;
    const t = (vx * qx + vy * qy + vz * qz) / det; if (t > 1e-4 && t < best && there(t)) best = t;
  }
  return best === Infinity ? undefined : best;
}

// ---------- seen through, or going up ----------

type Lot = { meshes: THREE.InstancedMesh[]; matrix: THREE.InstancedBufferAttribute; state: THREE.InstancedBufferAttribute; n: number; solid: Solid };
const LOOKS: Looks = [[BEFORE, 20], [SOFT, 21], [SOFT_GLASS, 22]]; // after whoever stands behind it
type Looks = [look: THREE.Material, order: number][];
export class Soft {
  readonly group = new THREE.Group();
  private readonly looks: Looks;
  constructor(looks = LOOKS) { this.looks = looks; }
  private readonly lots = new Map<string, Lot>();
  begin(): void { for (const l of this.lots.values()) l.n = 0; }
  put({ model, at, solid }: Thing, alpha: number, low: number, high: number, level: number): void {
    let l = this.lots.get(model);
    if (!l || l.n >= l.matrix.count || l.solid !== solid) l = this.lot(model, solid, l);
    l.matrix.array.set(at.elements, l.n * 16); l.state.setXYZ(l.n++, alpha, low, high);
    for (const m of l.meshes) if (m.material !== SOFT_GLASS) m.geometry = this.dressed(solid.levels[level]!, l);
  }
  done(): void {
    for (const [model, l] of this.lots) {
      if (!l.n) { for (const m of l.meshes) { this.group.remove(m); m.dispose(); } this.lots.delete(model); continue; }
      l.matrix.needsUpdate = l.state.needsUpdate = true;
      for (const m of l.meshes) m.count = l.n;
    }
  }
  private lot(model: string, solid: Solid, old?: Lot): Lot {
    const many = (old?.matrix.count ?? 2) * 2, matrix = new THREE.InstancedBufferAttribute(new Float32Array(many * 16), 16), state = new THREE.InstancedBufferAttribute(new Float32Array(many * 3), 3), l: Lot = { meshes: [], matrix, state, n: 0, solid };
    matrix.setUsage(THREE.DynamicDrawUsage); state.setUsage(THREE.DynamicDrawUsage);
    if (old) { matrix.array.set(old.matrix.array); state.array.set(old.state.array); l.n = old.n; for (const m of old.meshes) { this.group.remove(m); m.dispose(); } }
    for (const [look, order] of this.looks) {
      const g = look === SOFT_GLASS ? solid.clear : solid.levels[0]!; if (!g) continue;
      const m = new THREE.InstancedMesh(this.dressed(g, l), look, many); m.instanceMatrix = matrix; m.frustumCulled = false; m.renderOrder = order; l.meshes.push(m); this.group.add(m);
    }
    this.lots.set(model, l);
    return l;
  }
  // The same shape, with these states: its own numbers are shared.
  private dressed(g: THREE.BufferGeometry, l: Lot): THREE.BufferGeometry {
    let all = this.shapes.get(l); if (!all) this.shapes.set(l, all = new Map());
    let own = all.get(g);
    if (!own) { own = new THREE.BufferGeometry(); for (const [name, a] of Object.entries(g.attributes)) own.setAttribute(name, a); if (g.index) own.setIndex(g.index); own.setAttribute('state', l.state); all.set(g, own); }
    return own;
  }
  private readonly shapes = new WeakMap<Lot, Map<THREE.BufferGeometry, THREE.BufferGeometry>>();
}
