// Where the snowploughs have been (docs/weather.md), as a picture of the plan: each clears a strip as wide as its blade,
// leaves a low bank by the kerb, and the salt it throws melts what is left on that street after it.
import * as THREE from 'three';
import type { Car, Pose } from '../../shared/city/traffic.ts';
import type { Ploughs } from '../../shared/city/ploughs.ts';
import { CELL } from '../../shared/city/planGrid.ts';

const HALF = 0.14, SOFT = 0.05, BANK = 0.11; // cells: half a blade, its soft edge, and half the bank's width; that lies on the road's edge
const LEFT = 8, SALT = 255 / 20, SINKS = 255 / 45; // of 255: what a blade leaves; how fast the rest of the street goes a second, and the bank
const ROOM = 12e6, TURNS = 20; // bytes at most; and pictures in which each street has its turn once
const ease = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

export class Swept {
  readonly map: THREE.DataTexture; // red: how much lies at most; green: the bank
  readonly cols: number; readonly rows: number;
  private readonly fine: number; private readonly wide: number; private readonly data: Uint8Array; private readonly from: THREE.DataTexture;
  private readonly seen = new Set<number>(); private last = new Map<Car, { x: number; y: number }>(); private turn = 0;

  constructor(cols: number, rows: number) {
    this.cols = cols; this.rows = rows; this.fine = Math.max(2, Math.min(12, Math.floor(Math.sqrt(ROOM / 2 / cols / rows)), Math.floor(4096 / Math.max(cols, rows)))); this.wide = cols * this.fine;
    const high = rows * this.fine; this.data = new Uint8Array(this.wide * high * 2); for (let i = 0; i < this.data.length; i += 2) this.data[i] = 255;
    const made = () => { const t = new THREE.DataTexture(this.data, this.wide, high, THREE.RGFormat); t.unpackAlignment = 1; t.minFilter = t.magFilter = THREE.LinearFilter; return t; };
    this.map = made(); this.map.needsUpdate = true; this.from = made(); // from: the same numbers, to send a piece of them
  }

  // True if anything is different.
  update(renderer: THREE.WebGLRenderer, ploughs: Ploughs, pose: (c: Car) => Pose, amount: number, dt: number): boolean {
    const now = new Map<Car, { x: number; y: number }>(), busy = new Set<number>(); let changed = false;
    for (const c of ploughs.all) {
      if (c.spot || c.away > 0) continue;
      const { at, way } = pose(c), l = Math.hypot(way.x, way.y) || 1, ux = way.x / l, uy = way.y / l, to = { x: at.x / CELL + ux * c.long * 0.4 / CELL, y: at.y / CELL + uy * c.long * 0.4 / CELL }, old = this.last.get(c);
      now.set(c, to); busy.add(c.path.cell);
      if (old && Math.hypot(to.x - old.x, to.y - old.y) < 1.5 && this.strip(renderer, old, to, ux, uy)) changed = true;
    }
    this.last = now;
    // The other streets with a plough's mark, some in each picture.
    for (const cell of ploughs.marks.keys()) this.seen.add(cell);
    this.turn = (this.turn + 1) % TURNS;
    for (const cell of this.seen) if (cell % TURNS === this.turn && !busy.has(cell)) { if (this.settle(renderer, cell, ploughs.marks, amount, dt * TURNS)) changed = true; }
    return changed;
  }

  private strip(renderer: THREE.WebGLRenderer, a: { x: number; y: number }, b: { x: number; y: number }, ux: number, uy: number): boolean {
    const { fine, wide, data } = this, long = Math.hypot(b.x - a.x, b.y - a.y); if (long < 1e-4) return false;
    const edge = HALF + SOFT + BANK * 2, x0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - edge) * fine)), y0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - edge) * fine)), x1 = Math.min(wide, Math.ceil((Math.max(a.x, b.x) + edge) * fine)), y1 = Math.min(this.rows * fine, Math.ceil((Math.max(a.y, b.y) + edge) * fine));
    if (x1 <= x0 || y1 <= y0) return false;
    const step = 0.6 / fine; // a little over both ends, so that no gap is left between two pictures
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const px = (x + 0.5) / fine - b.x, py = (y + 0.5) / fine - b.y, ahead = px * ux + py * uy, side = py * ux - px * uy; // side: to its right
      if (ahead > step || ahead < -long - step) continue;
      const i = (y * wide + x) * 2, out = ease((Math.abs(side) - HALF) / SOFT), bank = 255 * ease(1 - Math.abs(side - HALF - 0.06) / BANK);
      data[i] = Math.min(data[i]!, LEFT + (255 - LEFT) * out); data[i + 1] = Math.max(data[i + 1]! * out, bank);
    }
    this.send(renderer, x0, y0, x1, y1);
    return true;
  }

  // What salt does to a street, or what falls on it: towards what lies there, blended with the cells round it so that none
  // stands out as a square; or as untouched.
  private settle(renderer: THREE.WebGLRenderer, cell: number, marks: ReadonlyMap<number, number>, amount: number, dt: number): boolean {
    const lies = marks.get(cell), near = (x: number, y: number) => marks.get(cell + x + y * this.cols) ?? amount;
    const { fine, wide, data } = this, x0 = cell % this.cols * fine, y0 = Math.floor(cell / this.cols) * fine, own = lies === undefined ? 255 : lies * 255; let changed = false;
    for (let y = y0; y < y0 + fine; y++) for (let x = x0; x < x0 + fine; x++) {
      const u = (x - x0 + 0.5) / fine - 0.5, v = (y - y0 + 0.5) / fine - 0.5, i = Math.sign(u), j = Math.sign(v), a = Math.abs(u), b = Math.abs(v);
      const to = lies === undefined ? 255 : 255 * ((near(0, 0) * (1 - a) + near(i, 0) * a) * (1 - b) + (near(0, j) * (1 - a) + near(i, j) * a) * b), k = (y * wide + x) * 2, had = data[k]!, bank = data[k + 1]!;
      const n = Math.round(had < own ? own : Math.max(Math.min(had, to), had - SALT * dt)), g = lies === undefined ? 0 : Math.max(0, Math.floor(bank - SINKS * dt));
      if (n !== had || g !== bank) { data[k] = n; data[k + 1] = g; changed = true; }
    }
    if (lies === undefined) this.seen.delete(cell);
    if (changed) this.send(renderer, x0, y0, x0 + fine, y0 + fine);
    return changed;
  }

  private readonly box = new THREE.Box2(); private readonly at = new THREE.Vector2();
  private send(renderer: THREE.WebGLRenderer, x0: number, y0: number, x1: number, y1: number): void {
    this.box.min.set(x0, y0); this.box.max.set(x1, y1); renderer.copyTextureToTexture(this.from, this.map, this.box, this.at.set(x0, y0));
  }
  dispose(): void { this.map.dispose(); }
}
