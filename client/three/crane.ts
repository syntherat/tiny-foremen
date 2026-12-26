// A tower crane over a building site of the 3D city: its mast grows with the building, its arm swings from the pile to the work.
import * as THREE from 'three';
import { Shape, SOLID } from './solids.ts';

const YELLOW = 0xf2b01e, CABLE = 0x3d454c, CONCRETE = 0xb9b7ae, RUST = 0xa5603c, WHITE = 0xfffdf7, GLASS = 0x26313d;
const STEP = 0.12, W = 0.052, ROD = 0.019; // cells: between two crosses of the mast, half its width, its rods
const mesh = (s: Shape) => { const m = new THREE.Mesh(s.geometry(), SOLID); m.frustumCulled = false; return m; };

export class Crane3 {
  readonly group = new THREE.Group();
  private readonly mast: THREE.Mesh; private readonly steps: number; private readonly own: number; private readonly foot: number;
  private readonly jib = new THREE.Group(); private readonly hook = new THREE.Group(); private readonly line: THREE.Mesh; private readonly load: THREE.Mesh;

  // most: as high as it ever gets; reach: how long its arm is; in cells.
  constructor(most: number, reach: number) {
    const mast = new Shape(), arm = new Shape(), rest = new Shape(), load = new Shape(), cable = new Shape();
    mast.post(0, 0, 0, 0.05, 0.13, 0.13, CONCRETE, 10); this.foot = mast.triangles * 3;
    this.steps = Math.ceil(most / STEP);
    for (let i = 0; i < this.steps; i++) {
      const y = i * STEP, s = i % 2 ? W : -W;
      for (const [x, z] of [[-W, -W], [W, -W], [W, W], [-W, W]] as const) mast.bar([x, y, z], [x, y + STEP, z], ROD, YELLOW);
      mast.bar([-s, y, W], [s, y + STEP, W], ROD * 0.6, YELLOW).bar([W, y, -s], [W, y + STEP, s], ROD * 0.6, YELLOW).bar([s, y, -W], [-s, y + STEP, -W], ROD * 0.6, YELLOW).bar([-W, y, s], [-W, y + STEP, -s], ROD * 0.6, YELLOW);
    }
    this.own = (mast.triangles * 3 - this.foot) / this.steps;
    // Its arm goes along +z: two rails below, one above, and the rods between them; shorter behind, with the weight.
    const lattice = (to: number) => {
      const n = Math.max(2, Math.round(Math.abs(to) * 5)), H = 0.075, B = 0.035;
      for (const x of [-B, B]) arm.bar([x, 0, 0], [x, 0, to], 0.018, YELLOW); arm.bar([0, H, 0], [0, H, to], 0.018, YELLOW);
      for (let i = 0; i < n; i++) { const a = to * i / n, m = to * (i + 0.5) / n, b = to * (i + 1) / n; for (const x of [-B, B]) arm.bar([x, 0, a], [0, H, m], 0.01, YELLOW).bar([0, H, m], [x, 0, b], 0.01, YELLOW); }
    };
    lattice(reach); lattice(-reach * 0.34);
    for (const x of [-0.03, 0.03]) arm.bar([x, 0, 0], [0, 0.38, 0], 0.024, YELLOW);
    arm.bar([0, 0.38, 0], [0, 0.075, reach * 0.75], 0.011, CABLE).bar([0, 0.38, 0], [0, 0.075, -reach * 0.31], 0.011, CABLE);
    arm.box(-0.055, -0.09, -reach * 0.34, 0.055, 0.05, -reach * 0.34 + 0.11, CONCRETE).box(-0.055, -0.03, -0.055, 0.055, 0.0, 0.055, YELLOW).box(0.045, -0.06, 0.02, 0.13, 0.07, 0.13, WHITE).box(0.05, -0.01, 0.07, 0.133, 0.05, 0.133, GLASS);
    rest.box(-0.022, -0.075, -0.022, 0.022, -0.03, 0.022, YELLOW);
    load.box(-0.12, -0.035, -0.03, 0.12, 0, 0.03, RUST).bar([0, 0.075, 0], [-0.09, 0, 0], 0.008, CABLE).bar([0, 0.075, 0], [0.09, 0, 0], 0.008, CABLE);
    cable.bar([0, 0, 0], [0, -1, 0], 0.01, CABLE);
    this.mast = mesh(mast); this.line = mesh(cable); this.load = mesh(load); this.load.position.y = -0.15; this.hook.add(mesh(rest), this.load);
    this.jib.add(mesh(arm), this.line, this.hook); this.group.add(this.mast, this.jib);
  }
  // high: of its mast; way: where its arm points on the plan, 0 to +x, a quarter turn to +z; out: how far along it the hook is; drop: how far down.
  update(high: number, way: number, out: number, drop: number, loaded: boolean): void {
    const n = Math.max(1, Math.min(this.steps, Math.round(high / STEP)));
    this.mast.geometry.setDrawRange(0, this.foot + n * this.own);
    this.jib.position.y = n * STEP; this.jib.rotation.y = Math.PI / 2 - way;
    this.line.position.z = this.hook.position.z = out; this.line.scale.y = drop; this.hook.position.y = -drop; this.load.visible = loaded;
  }
  drop(): void { this.group.removeFromParent(); this.group.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
}
