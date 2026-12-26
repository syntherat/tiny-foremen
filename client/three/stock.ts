// Whatever drives, sails, flies or rolls in the 3D city: every kind is one shape, drawn once for all of its kind in view.
// Each throws its own shadow on what it is on.
import * as THREE from 'three';
import { movesOf } from './shapes.ts';
import { CLEAR, FADES, type Solid } from './solids.ts';

const MANY = 16, SEEN = 3; // of one kind at first; numbers each has besides its place
const LEAN = { x: 0.45, z: -0.16 }, DARK = 0.24; // where a shadow goes, in cells for each it is high, as the sun stands to the picture; how dark
type Kind = Solid & { mesh: THREE.InstancedMesh; shade: THREE.InstancedMesh; glass?: THREE.InstancedMesh; seen: THREE.InstancedBufferAttribute; n: number };

export class Stock {
  readonly group = new THREE.Group();
  private readonly kinds = new Map<string, Kind>();
  private level = 0;
  private readonly of: string | undefined; private readonly asked = new Map<string, Promise<void>>();
  private readonly windows: boolean;

  // of: where models.ts finds them; without it their shapes are laid in (lay). windows: lit at night, all of them.
  constructor(of?: string, windows = false) { this.of = of; this.windows = windows; }

  begin(level: number): void {
    if (level !== this.level) { this.level = level; for (const k of this.kinds.values()) this.dress(k); }
    for (const k of this.kinds.values()) k.n = 0;
  }
  // seen: how much of it there is. floor: how high what it stands on lies, in cells. bright: how much light falls on it at night.
  put(id: string, at: THREE.Matrix4, seen = 1, floor = 0, bright = 0): void {
    const k = this.kinds.get(id); if (!k) { void this.want(id); return; } // here in a moment
    if (k.n >= k.mesh.instanceMatrix.count) this.more(k);
    k.mesh.setMatrixAt(k.n, at); k.seen.setXYZ(k.n++, seen, floor, bright);
  }
  done(): void {
    for (const { mesh, shade, glass, seen, n } of this.kinds.values()) { if (glass) { glass.count = n; glass.visible = n > 0; } shade.count = mesh.count = n; shade.visible = mesh.visible = n > 0; if (n) mesh.instanceMatrix.needsUpdate = seen.needsUpdate = true; }
  }
  // Beforehand, all that may come by.
  async warm(ids: Iterable<string>): Promise<void> { await Promise.all([...ids].map(id => this.want(id))); }
  private want(id: string): Promise<void> {
    let got = this.asked.get(id);
    if (!got) this.asked.set(id, got = !this.of || this.kinds.has(id) ? Promise.resolve() : movesOf(`${this.of}/${id}`, this.windows).then(s => this.lay(id, s), (err: unknown) => console.warn(`no model of ${id}:`, err)));
    return got;
  }

  // One whose shape was made elsewhere.
  lay(id: string, solid: Solid): void { if (!this.kinds.has(id)) { const k = { ...solid, n: 0 } as Kind; this.fit(k, MANY); this.kinds.set(id, k); } }
  has(id: string): boolean { return this.kinds.has(id); }

  private fit(k: Kind, many: number): void {
    const seen = new THREE.InstancedBufferAttribute(new Float32Array(many * SEEN), SEEN); seen.setUsage(THREE.DynamicDrawUsage);
    if (k.seen) seen.array.set(k.seen.array);
    k.seen = seen;
    const old = k.mesh, mesh = new THREE.InstancedMesh(k.levels[0]!, FADES, many), shade = new THREE.InstancedMesh(k.levels[0]!, SHADE, 0);
    if (old) { mesh.instanceMatrix.array.set(old.instanceMatrix.array); this.group.remove(old, k.shade); if (k.glass) this.group.remove(k.glass); old.dispose(); }
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); shade.instanceMatrix = mesh.instanceMatrix;
    mesh.frustumCulled = shade.frustumCulled = false; shade.renderOrder = 2;
    k.mesh = mesh; k.shade = shade; this.group.add(mesh, shade); this.dress(k);
    if (k.clear) { const glass = k.glass = new THREE.InstancedMesh(k.clear, CLEAR, 0); glass.instanceMatrix = mesh.instanceMatrix; glass.frustumCulled = false; glass.renderOrder = 3; this.group.add(glass); } // a propeller going round
  }
  private more(k: Kind): void { this.fit(k, k.mesh.instanceMatrix.count * 2); }
  private dress(k: Kind): void {
    k.mesh.geometry = k.levels[this.level]!; k.shade.geometry = k.levels[Math.min(k.levels.length - 1, Math.max(3, this.level + 1))]!; // a shadow needs no small parts
    for (const m of [k.mesh, k.shade]) m.geometry.setAttribute('seen', k.seen);
  }
}

// The shape pressed flat on what is under it. How far away a point of that floor is goes by its place in the picture alone,
// so every triangle over it says the same, and only the first darkens it.
const plane = { value: new THREE.Vector3() }, tall = { value: 1 };
export const SHADE = new THREE.ShaderMaterial({
  uniforms: { plane, tall }, transparent: true, side: THREE.DoubleSide, depthFunc: THREE.LessDepth,
  vertexShader: `attribute vec3 seen; varying float there; flat varying float lies;
void main() {
  there = seen.x; lies = seen.y + 0.022;
  vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0); float up = max(0.0, p.y - lies);
  there *= 1.0 / (1.0 + max(0.0, instanceMatrix[3].y - seen.y - 0.05) * 0.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(p.x + up * ${LEAN.x}, lies, p.z + up * ${LEAN.z}, 1.0);
}`,
  fragmentShader: `uniform vec3 plane; uniform float tall; varying float there; flat varying float lies;
void main() { gl_FragDepth = (plane.x * (gl_FragCoord.y / tall * 2.0 - 1.0) + plane.y * lies + plane.z) * 0.5 + 0.49999; gl_FragColor = vec4(0.11, 0.14, 0.22, ${DARK} * there); }`,
});
// Before each picture: how this camera sees level ground. high: the picture's, in points.
export function shadeFor(camera: THREE.OrthographicCamera, high: number): void {
  camera.updateMatrixWorld();
  const [o, a, up] = [[0, 0, 0], [1, 0, 1], [0, 1, 0]].map(p => new THREE.Vector3(...p as [number, number, number]).project(camera)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const x = (a.z - o.z) / (a.y - o.y), z = o.z - x * o.y;
  plane.value.set(x, up.z - x * up.y - z, z); tall.value = high;
}
