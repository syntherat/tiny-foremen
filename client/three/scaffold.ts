// What stands round a building that goes up in the 3D city: a rope round its plot, scaffolding that climbs with the walls, a
// tower crane over anything tall, and a heap of what came down first. As in the pictures (client/city/scaffold.ts).
import * as THREE from 'three';
import { RISE } from '../city/scaffold.ts';
import { UP_PX } from '../city/turn.ts';
import { wide } from './drawn.ts';
import { CLEAR, Shape, SOLID } from './solids.ts';

const POLE = 0x6f7780, PLANK = 0xc49a5c, NET = 0x3f8f7a, CRANE = 0xf0b429, CABLE = 0x3d454c, CONCRETE = 0xb9b7ae;
const STOREY = 11 / UP_PX, BAY = 0.5, OUT = 0.05; // cells: between planks and between poles, and how far off the walls
const CRANE_FROM = 95 / UP_PX;
export type Plot = { x0: number; z0: number; x1: number; z1: number; tall: number }; // in cells

const mesh = (shape: Shape, look: THREE.Material = SOLID) => { const m = new THREE.Mesh(shape.geometry(), look); m.frustumCulled = false; return m; };

export class Scaffold3 {
  readonly group = new THREE.Group();
  private readonly plot: Plot; private readonly span: readonly [number, number];
  private readonly rope: THREE.Mesh; private readonly bars: THREE.Mesh; private readonly net: THREE.Mesh; private readonly storeys: number;
  private readonly heap?: THREE.Mesh; private readonly crane?: { all: THREE.Group; jib: THREE.Group; hook: THREE.Group; line: THREE.Mesh };

  // span: when there is work on the walls; from before RISE where an old building is taken down first.
  constructor(plot: Plot, fresh: boolean, span: readonly [number, number] = RISE) {
    this.plot = plot; this.span = span;
    const { x0, z0, x1, z1, tall } = plot, rope = new Shape(), ends = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as const;
    if (fresh) rope.quad([x0, 0.025, z1], [x1, 0.025, z1], [x1, 0.025, z0], [x0, 0.025, z0], CONCRETE);
    ends.forEach(([x, z], i) => { const [a, b] = ends[(i + 1) % 4]!; rope.post(x, z, 0, 0.13, 0.014, 0.014, CRANE, 5).bar([x, 0.1, z], [a, 0.1, b], 0.012, 0xe8d9a8); });
    this.rope = mesh(rope);
    // Storey by storey, so as many of them are drawn as there are.
    const bars = new Shape(), net = new Shape(), a = [x0 - OUT, z0 - OUT, x1 + OUT, z1 + OUT] as const, sides = [[a[0], a[1], a[2], a[1]], [a[2], a[1], a[2], a[3]], [a[2], a[3], a[0], a[3]], [a[0], a[3], a[0], a[1]]] as const;
    this.storeys = Math.ceil((tall + 0.15) / STOREY);
    for (let k = 0; k < this.storeys; k++) for (const [x, z, u, v] of sides) {
      const y = k * STOREY, n = Math.max(1, Math.round(Math.hypot(u - x, v - z) / BAY));
      bars.bar([x, y + STOREY, z], [u, y + STOREY, v], wide(1.7), PLANK);
      for (let i = 0; i < n; i++) { const px = x + (u - x) * i / n, pz = z + (v - z) * i / n; bars.bar([px, y, pz], [px, y + STOREY + 0.04, pz], wide(1.2), POLE); }
      net.quad([x, y, z], [u, y, v], [u, y + STOREY, v], [x, y + STOREY, z], NET, true, 0.9, 45);
    }
    this.bars = mesh(bars); this.net = mesh(net, CLEAR); this.net.renderOrder = 6;
    this.group.add(this.rope, this.bars, this.net);
    if (tall > CRANE_FROM) this.group.add((this.crane = this.tower()).all);
    if (span !== RISE) {
      const heap = new Shape(), r = 0.12 + Math.min(0.14, (x1 - x0 + z1 - z0) * 0.03);
      heap.post(0, 0, 0, r * 0.75, r, r * 0.12, 0x9a948a, 7);
      for (let i = 0; i < 12; i++) { const t = i * 2.4, d = r * (0.25 + 0.7 * ((i * 0.37) % 1)), x = Math.cos(t) * d, z = Math.sin(t) * d, y = r * 0.75 * (1 - d / r); heap.box(x - 0.022, y, z - 0.022, x + 0.022, y + 0.03, z + 0.022, [0xb5654d, 0xc9c4ba, 0x74706a, PLANK][i % 4]!); }
      this.heap = mesh(heap); this.heap.position.set(x0 + (x1 - x0) * 0.3, 0, z1 + 0.16); this.group.add(this.heap);
    }
    this.update(0, 0, 0);
  }

  // Beside the plot, its load over it.
  private tower() {
    const { x0, z0, x1, z1, tall } = this.plot, all = new THREE.Group(), jib = new THREE.Group(), hook = new THREE.Group(), high = tall + 46 / UP_PX, w = 0.035, mast = new Shape(), arm = new Shape(), load = new Shape(), reach = Math.max(1.3, Math.min(3, (x1 - x0 + z1 - z0) * 0.55));
    for (const [x, z] of [[-w, -w], [w, -w], [w, w], [-w, w]] as const) mast.bar([x, 0, z], [x, high, z], 0.016, CRANE);
    for (let y = 0, k = 0; y < high - 0.14; y += 0.14, k++) { const s = k % 2 ? w : -w; mast.bar([-s, y, w], [s, y + 0.14, w], 0.011, CRANE).bar([w, y, -s], [w, y + 0.14, s], 0.011, CRANE).bar([s, y, -w], [-s, y + 0.14, -w], 0.011, CRANE).bar([-w, y, s], [-w, y + 0.14, -s], 0.011, CRANE); }
    arm.bar([0, 0, -reach * 0.32], [0, 0, reach], 0.04, CRANE).bar([0, 0, 0], [0, 0.24, 0], 0.02, CABLE).bar([0, 0.24, 0], [0, 0.02, reach * 0.85], 0.012, CABLE).bar([0, 0.24, 0], [0, 0.02, -reach * 0.3], 0.012, CABLE);
    arm.box(-0.06, -0.12, -reach * 0.32, 0.06, 0.02, -reach * 0.24, CONCRETE).box(-0.055, -0.1, 0.02, 0.055, 0.02, 0.12, 0xfffdf7);
    load.box(-0.09, -0.05, -0.05, 0.09, 0, 0.05, PLANK);
    const cable = new Shape(); cable.bar([0, 0, 0], [0, -1, 0], 0.01, CABLE);
    const line = mesh(cable); hook.add(mesh(load)); hook.position.z = line.position.z = reach * 0.72; jib.position.y = high; jib.add(mesh(arm), line, hook);
    all.add(mesh(mast), jib); all.position.set(x1 + 0.1, 0, z0 + Math.min(0.2, (z1 - z0) / 2));
    return { all, jib, hook, line };
  }

  // p: how far along. high: how far up the walls reach now, in cells.
  update(p: number, high: number, time: number): void {
    const [from, to] = this.span, on = p > from - 0.06 && p < to + 0.08, up = Math.min(1, Math.max(0, (p - from + 0.06) / 0.06)) * Math.min(1, Math.max(0, 1 - (p - to) / 0.08));
    this.rope.visible = p > 0 && p < 1;
    const n = on ? Math.min(this.storeys, Math.ceil((high + 16 / UP_PX) * up / STOREY)) : 0;
    this.bars.visible = this.net.visible = n > 0;
    for (const m of [this.bars, this.net]) { const all = m.geometry.getAttribute('position').count; m.geometry.setDrawRange(0, Math.floor(all / this.storeys * n)); }
    if (this.heap) { const k = Math.min(1, Math.max(0, (p - from) / 0.2)) * Math.min(1, Math.max(0, (0.5 - p) / 0.06)); this.heap.visible = k > 0; this.heap.scale.setScalar(Math.max(0.01, 0.4 + 0.6 * k)); }
    const { crane } = this; if (!crane) return;
    crane.all.visible = p > 0.08 && p < 0.97;
    if (!crane.all.visible) return;
    const come = Math.min(1, (p - 0.08) * 20, (0.97 - p) * 20), drop = (18 + (Math.sin(time / 1700) + 1) * 14) / UP_PX;
    crane.all.scale.y = come; crane.jib.rotation.y = -Math.PI * 0.32 + Math.sin(time / 2600) * 0.55; crane.hook.position.y = -drop; crane.line.scale.y = drop;
  }
  drop(): void { this.group.removeFromParent(); this.group.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
}
