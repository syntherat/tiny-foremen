// The grid under a city plan (shared/city/cityPlan.ts): one cell is one road piece,
// CELL by CELL tiles, as in shared/masterPlan.ts. What the land is in each cell, exact
// distances between cells, and routes over the land for roads and rail.
//
// The routing, bridges and outside road follow masterPlan.ts, which this replaces at the
// approved rebuild (step 8.6E); until then both exist, and today's towns use the old one.

import { noise } from '../noise.ts';
import type { Point, Rect } from '../town.ts';
import { islesOf, isOnIsle, type Terrain, type World } from '../terrain.ts';

export const CELL = 3; // tiles a side

export type Dir = 'N' | 'E' | 'S' | 'W';
export const STEPS: [Dir, number, number][] = [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]];

export const ROAD = { none: 0, lane: 1, street: 2, main: 3 } as const;

// Track headings, 45 degrees apart: east, south-east, south, ... (y grows down the map).
export const HEAD: [number, number][] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
export const headingOf = (dx: number, dy: number) => HEAD.findIndex(([x, y]) => x === Math.sign(dx) && y === Math.sign(dy));
export type RailState = { p: Point; h: number; run: number }; // a cell, the heading it was entered in, straight cells so far

// The cells next to a cell, on a grid w wide with n cells.
export function neighbours(i: number, w: number, n: number) {
  const out: number[] = [];
  if (i >= w) out.push(i-w);
  if (i % w < w-1) out.push(i+1);
  if (i+w < n) out.push(i+w);
  if (i % w) out.push(i-1);
  return out;
}

export function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export class Grid {
  readonly cols: number;
  readonly rows: number;
  readonly buildable: Uint8Array; // flat, dry land all through
  readonly wet: Uint8Array; //       mostly water
  readonly sea: Uint8Array; //       open sea
  readonly isle: Int16Array; //      which island, or -1
  readonly road: Uint8Array; //      ROAD
  readonly rail: Uint8Array; //      a railway runs here
  readonly ring = new Set<number>(); // the street round the stadium's ground: no track on it, nor over its corners
  readonly blocked: Uint8Array; //   no road may be laid here (reserved sites, rail)
  readonly kept: Uint8Array; //      a big site's land, but a station's: no track may cut its corner

  constructor(terrain: Terrain, world: World) {
    this.cols = Math.floor(terrain.width / CELL);
    this.rows = Math.floor(terrain.height / CELL);
    const n = this.cols * this.rows;
    this.buildable = new Uint8Array(n);
    this.wet = new Uint8Array(n);
    this.sea = new Uint8Array(n);
    this.isle = new Int16Array(n).fill(-1);
    this.road = new Uint8Array(n);
    this.rail = new Uint8Array(n);
    this.blocked = new Uint8Array(n);
    this.kept = new Uint8Array(n);
    const isles = islesOf(world);
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        let flat = 0, water = 0;
        for (let ty = 0; ty < CELL; ty++) {
          for (let tx = 0; tx < CELL; tx++) {
            const X = x * CELL + tx, Y = y * CELL + ty;
            if (terrain.isWater(X, Y)) water++;
            else if (!terrain.isHill(X, Y)) flat++;
          }
        }
        const i = y * this.cols + x;
        this.buildable[i] = flat === CELL * CELL ? 1 : 0;
        this.wet[i] = water * 2 > CELL * CELL ? 1 : 0;
        this.isle[i] = isles.findIndex((isle) => isOnIsle(isle, x * CELL + CELL / 2, y * CELL + CELL / 2));
        this.sea[i] = this.wet[i] && this.isle[i] === -1 ? 1 : 0;
      }
    }
  }

  at(p: Point): number {
    return p.y * this.cols + p.x;
  }
  point(i: number): Point {
    return { x: i % this.cols, y: Math.floor(i / this.cols) };
  }
  inside(p: Point): boolean {
    return p.x >= 0 && p.y >= 0 && p.x < this.cols && p.y < this.rows;
  }
  canBuild(p: Point): boolean {
    return this.inside(p) && this.buildable[this.at(p)] === 1;
  }
  isLand(i: number): boolean {
    return this.isle[i]! >= 0 && !this.wet[i];
  }

  // Every cell of a rectangle (in cells), or undefined if any is off the map.
  cellsOf(r: Rect): number[] | undefined {
    if (r.x < 0 || r.y < 0 || r.x + r.w > this.cols || r.y + r.h > this.rows) return undefined;
    const out: number[] = [];
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out.push(y * this.cols + x);
    return out;
  }

  // Exact straight-line distance (in cells, centre to centre) from every cell to the nearest
  // cell where `mask` is set; Infinity if there is none. Felzenszwalb and Huttenlocher's transform.
  distanceTo(mask: (i: number) => boolean): Float64Array {
    const { cols, rows } = this;
    const BIG = 1e12;
    const f = new Float64Array(cols * rows);
    for (let i = 0; i < f.length; i++) f[i] = mask(i) ? 0 : BIG;
    const pass = (get: (k: number) => number, set: (k: number, v: number) => void, n: number) => {
      const v = new Int32Array(n), z = new Float64Array(n + 1), d = new Float64Array(n);
      let k = 0;
      v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
      const meet = (q: number, p: number) => ((get(q) + q * q) - (get(p) + p * p)) / (2 * q - 2 * p);
      for (let q = 1; q < n; q++) {
        let s = meet(q, v[k]!);
        while (s <= z[k]!) { k--; s = meet(q, v[k]!); } // z[0] is -Infinity: stops at k = 0
        k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
      }
      k = 0;
      for (let q = 0; q < n; q++) {
        while (z[k + 1]! < q) k++;
        const p = v[k]!;
        d[q] = (q - p) * (q - p) + get(p);
      }
      for (let q = 0; q < n; q++) set(q, d[q]!);
    };
    for (let x = 0; x < cols; x++) pass((y) => f[y * cols + x]!, (y, val) => { f[y * cols + x] = val; }, rows);
    for (let y = 0; y < rows; y++) pass((x) => f[y * cols + x]!, (x, val) => { f[y * cols + x] = val; }, cols);
    for (let i = 0; i < f.length; i++) f[i] = f[i]! >= BIG / 2 ? Infinity : Math.sqrt(f[i]!);
    return f;
  }

  // Distance over the land (4 ways, with diagonals costing √2), from the given cells; water
  // and hills stop it. For rings round a centre that follow the coast and go round hills.
  landDistance(from: number[]): Float64Array {
    const d = new Float64Array(this.cols * this.rows).fill(Infinity);
    const heap = new Heap();
    for (const i of from) { d[i] = 0; heap.push(0, i); }
    while (heap.size > 0) {
      const [c, i] = heap.pop();
      if (c > d[i]!) continue;
      const x = i % this.cols, y = Math.floor(i / this.cols);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const q = { x: x + dx, y: y + dy };
          if (!this.canBuild(q)) continue;
          const j = this.at(q), nc = c + (dx && dy ? Math.SQRT2 : 1);
          if (nc < d[j]!) { d[j] = nc; heap.push(nc, j); }
        }
      }
    }
    return d;
  }

  // The cheapest way over the land from a cell to any goal, preferring straight runs and
  // roads already there; hills never, water only for short bridges (at most `water` cells in
  // a row). extra(i): what else a cell costs (Infinity: never), for keeping freight out of
  // neighbourhoods or rail along district edges.
  route(from: Point, goals: Point[], water: number, extra: (i: number) => number = () => 0, onRoads = true): Point[] | undefined {
    const n = this.cols * this.rows;
    const cost = new Float64Array(n * 4).fill(Infinity);
    const back = new Int32Array(n * 4).fill(-1);
    const wetRun = new Uint8Array(n * 4);
    const goal = new Set(goals.map((p) => this.at(p)));
    const heap = new Heap();
    for (let d = 0; d < 4; d++) {
      cost[this.at(from) * 4 + d] = 0;
      heap.push(0, this.at(from) * 4 + d);
    }
    while (heap.size > 0) {
      const [c, state] = heap.pop();
      if (c > cost[state]!) continue;
      const i = state >> 2, dir = state & 3;
      if (goal.has(i)) {
        const out: Point[] = [];
        for (let s = state; s !== -1; s = back[s]!) out.push(this.point(s >> 2));
        return out.reverse();
      }
      const x = i % this.cols, y = Math.floor(i / this.cols);
      for (let nd = 0; nd < 4; nd++) {
        const [, dx, dy] = STEPS[nd]!;
        const q = { x: x + dx, y: y + dy };
        if (!this.inside(q)) continue;
        const j = this.at(q);
        const isWet = this.wet[j] === 1;
        if (!isWet && !this.buildable[j] && !this.road[j]) continue;
        if (this.blocked[j] && !goal.has(j)) continue;
        const run = isWet ? wetRun[state]! + 1 : 0;
        if (run > water) continue;
        const more = extra(j);
        if (more === Infinity) continue;
        let step = onRoads && this.road[j]! >= ROAD.main ? 0.35 : 1;
        if (isWet) step += 3;
        if (nd !== dir && c > 0) step += 0.8;
        const ns = j * 4 + nd, nc = c + step + more;
        if (nc < cost[ns]!) {
          cost[ns] = nc;
          back[ns] = state;
          wetRun[ns] = run;
          heap.push(nc, ns);
        }
      }
    }
    return undefined;
  }

  // Track routing that can only turn gently (step 8.6B railway, the user's request: no right
  // angles). A step goes one cell straight on in one of eight headings; the heading may change by
  // 45 degrees only after `straight` cells since the last change. So every corner can take an arc
  // of radius at least straight / 2 / tan(22.5 degrees). Open sea is never crossed here (bridges are
  // laid on their own); lakes and hills may be, at a cost (bridges, cuttings and tunnels).
  // goals: cells to reach; arrive: the heading to arrive in, with at least arriveRun straight cells.
  railRoute(from: RailState[], goals: Point[], opts: { straight: number; cost: (i: number) => number; arrive?: number; arriveRun?: number; margin?: number }): RailState[] | undefined {
    const L = opts.straight, margin = opts.margin ?? 40;
    const all = [...from.map((f) => f.p), ...goals];
    const x0 = Math.max(0, Math.min(...all.map((p) => p.x)) - margin), x1 = Math.min(this.cols - 1, Math.max(...all.map((p) => p.x)) + margin);
    const y0 = Math.max(0, Math.min(...all.map((p) => p.y)) - margin), y1 = Math.min(this.rows - 1, Math.max(...all.map((p) => p.y)) + margin);
    const W = x1 - x0 + 1, H = y1 - y0 + 1, R = L + 1;
    const goal = new Set(goals.map((p) => this.at(p)));
    const local = (p: Point) => (p.y - y0) * W + (p.x - x0);
    const stateOf = (p: Point, h: number, run: number) => (local(p) * 8 + h) * R + run;
    const n = W * H * 8 * R;
    const cost = new Float64Array(n).fill(Infinity);
    const back = new Int32Array(n).fill(-1);
    const heap = new Heap();
    const sample = goals.length > 40 ? goals.filter((_, k) => k % Math.ceil(goals.length / 40) === 0) : goals;
    const guess = (p: Point) => Math.min(...sample.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
    const passable = (q: Point) => {
      if (q.x < x0 || q.y < y0 || q.x > x1 || q.y > y1) return false;
      const j = this.at(q);
      if (this.sea[j]) return false;
      if (this.blocked[j] && !this.rail[j] && !goal.has(j) || this.ring.has(j)) return false;
      return true;
    };
    const extra = (j: number) => (this.wet[j] ? 3 : !this.buildable[j] && this.isle[j]! >= 0 ? 3 : 0) + opts.cost(j);
    for (const f of from) {
      if (f.p.x < x0 || f.p.y < y0 || f.p.x > x1 || f.p.y > y1) continue;
      const s = stateOf(f.p, f.h, Math.min(f.run, L));
      cost[s] = 0;
      heap.push(guess(f.p), s);
    }
    while (heap.size > 0) {
      const [, s] = heap.pop();
      const c = cost[s]!;
      const run = s % R, h = Math.floor(s / R) % 8, cell = Math.floor(s / R / 8);
      const p = { x: (cell % W) + x0, y: Math.floor(cell / W) + y0 };
      if (goal.has(this.at(p)) && (opts.arrive === undefined || h === opts.arrive) && run >= (opts.arriveRun ?? 0)) {
        const out: RailState[] = [];
        for (let t = s; t !== -1; t = back[t]!) {
          const tc = Math.floor(t / R / 8);
          out.push({ p: { x: (tc % W) + x0, y: Math.floor(tc / W) + y0 }, h: Math.floor(t / R) % 8, run: t % R });
        }
        return out.reverse();
      }
      for (const dh of [0, 1, -1]) {
        if (dh !== 0 && run < L) continue;
        const nh = (h + dh + 8) % 8;
        const [dx, dy] = HEAD[nh]!;
        const q = { x: p.x + dx, y: p.y + dy };
        if (!passable(q)) continue;
        if (dx && dy && !passable({ x: q.x, y: p.y }) && !passable({ x: p.x, y: q.y })) continue; // no squeezing between corners
        if (dx && dy && (this.ring.has(this.at({ x: q.x, y: p.y })) || this.ring.has(this.at({ x: p.x, y: q.y })))) continue;
        const nrun = dh === 0 ? Math.min(run + 1, L) : 1;
        const ns = stateOf(q, nh, nrun);
        const nc = c + (dx && dy ? Math.SQRT2 : 1) + extra(this.at(q)) + (dh ? 0.4 : 0);
        if (nc < cost[ns]!) {
          cost[ns] = nc;
          back[ns] = s;
          heap.push(nc + guess(q), ns);
        }
      }
    }
    return undefined;
  }

  // The cells a run of track states covers, one step at a time (a diagonal step goes through the
  // side cell that is flat land, or else the other).
  railCells(states: RailState[]): Point[] {
    const out: Point[] = [];
    for (const st of states) {
      const last = out.at(-1);
      if (last && last.x !== st.p.x && last.y !== st.p.y) {
        const a = { x: st.p.x, y: last.y }, b = { x: last.x, y: st.p.y };
        const keptA = this.kept[this.at(a)]!, keptB = this.kept[this.at(b)]!;
        out.push(keptA !== keptB ? keptA ? b : a : this.canBuild(a) || !this.canBuild(b) ? a : b); // the land alone decides, so it's the same every time
      }
      if (!last || last.x !== st.p.x || last.y !== st.p.y) out.push(st.p);
    }
    return out;
  }

  lay(path: Point[] | undefined, kind: number): boolean {
    if (!path) return false;
    for (const p of path) this.road[this.at(p)] = Math.max(this.road[this.at(p)]!, kind);
    return true;
  }

  // Seeded order of cells, for picking places without bias to one corner.
  shuffled(cells: number[], seed: number): number[] {
    return cells.map((i) => [noise(i % this.cols, Math.floor(i / this.cols), seed), i] as const)
      .sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  }
}

// A small binary heap of (cost, value), cheapest first.
export class Heap {
  private costs: number[] = [];
  private values: number[] = [];
  get size(): number {
    return this.costs.length;
  }
  push(cost: number, value: number): void {
    const { costs, values } = this;
    let i = costs.length;
    for (costs.push(cost), values.push(value); i > 0;) {
      const p = (i - 1) >> 1;
      if (costs[p]! <= cost) break;
      costs[i] = costs[p]!; values[i] = values[p]!;
      i = p;
    }
    costs[i] = cost; values[i] = value;
  }
  pop(): [number, number] {
    const { costs, values } = this, top: [number, number] = [costs[0]!, values[0]!], cost = costs.pop()!, value = values.pop()!, n = costs.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        if (l >= n) break;
        const m = r < n && costs[r]! < costs[l]! ? r : l;
        if (costs[m]! >= cost) break;
        costs[i] = costs[m]!; values[i] = values[m]!;
        i = m;
      }
      costs[i] = cost; values[i] = value;
    }
    return top;
  }
}

// The grid of a piece of land, only to read: made once, since a growing city asks for it again for every street it tries.
const grids = new WeakMap<Terrain, Grid>();
export function gridOf(terrain: Terrain): Grid {
  let grid = grids.get(terrain);
  if (!grid) grids.set(terrain, grid = new Grid(terrain, terrain.world));
  return grid;
}
