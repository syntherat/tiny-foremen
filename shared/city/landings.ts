// Where a city's ferries call, and the way each sails (docs/sea.md). A landing stands where the plan's footpath meets
// the sea. If a bridge is close by, it moves along the shore to the nearest place that is clear of every bridge,
// building and other landing, and the footpath goes there. Worked out when drawn: nothing of it is saved.
import type { Harbour } from '../harbour.ts';
import type { Dir } from '../masterPlan.ts';
import type { Terrain } from '../terrain.ts';
import type { Point, Rect } from '../town.ts';
import { CELL } from './planGrid.ts';
import type { SeaBridge } from './seaBridges.ts';
import { ferryKind, ferryPaint, longOf, wideOf, type FerryKind } from './ships.ts';
import type { CityView } from './view.ts';

// `path` leads down to it from the nearest street in use (`cell`), if there is one. boat: the middle of the ferry tied up there.
export type Landing = { id: string; turn: number; x: number; y: number; boat: Point; out: Dir; ferry: number; end: 0 | 1; cell?: number; path: Point[] };
export type Sailing = { kind: FerryKind; paint: number; way: Point[] }; // way: from berth to berth
export type Shore = {
  bridges: Pick<SeaBridge, 'line' | 'half'>[]; harbour?: Harbour | undefined; airport: Rect[]; // airport: all it will ever cover, in tiles
  kept: (cell: number) => boolean; //  no footpath goes there: buildings, track, streets
  link: (from: number) => number[]; // the cells from the nearest street in use to this one
};

const STEP: Record<Dir, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }, TURN: Record<Dir, number> = { S: 0, E: 1, N: 2, W: 3 };
export const APART = 4; //   tiles between a bridge and a landing, its boat and its way
export const PIER = 4.2; //         tiles from the shore to the pier's end
const SWING = 5; //          tiles in front of a boat that are open sea too
const FROM_OTHERS = 10; //   tiles between two landings
const FARTHEST = 700; //     how far a landing may move: tiles of path, those where a building could come count three times
const ROOM = 50; //          tiles round the straight way over, to look for a way in

export function landingsOf(v: CityView, terrain: Terrain, shore: Shore): { landings: Landing[]; sailings: Sailing[] } {
  const { width, height } = v, n = width * height, tile = (i: number): Point => ({ x: i % width, y: Math.floor(i / width) });
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height, wet = (x: number, y: number) => inside(x, y) && terrain.isWater(x, y);
  const cellOf = (x: number, y: number) => Math.floor(y / CELL) * v.cols + Math.floor(x / CELL), middle = (i: number): Point => ({ x: i % v.cols * CELL + 1, y: Math.floor(i / v.cols) * CELL + 1 });
  // Tiles too near a bridge, and where no landing goes for other reasons.
  const near = new Uint8Array(n), shut = new Uint8Array(n);
  for (const b of shore.bridges) for (const p of b.line) {
    const r = b.half + APART;
    for (let y = Math.max(0, Math.floor(p.y - r)); y <= Math.min(height - 1, p.y + r); y++) for (let x = Math.max(0, Math.floor(p.x - r)); x <= Math.min(width - 1, p.x + r); x++) if (Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) < r) near[y * width + x] = 1;
  }
  for (const r of [...shore.airport, ...shore.harbour ? [shore.harbour.area] : []]) for (let y = Math.max(0, r.y); y < Math.min(height, r.y + r.h); y++) shut.fill(1, y * width + Math.max(0, r.x), y * width + Math.min(width, r.x + r.w));

  const sailings: Sailing[] = v.ferries.map(f => ({ kind: ferryKind(f.water.length, v.townLevel), paint: ferryPaint(v.world.seed), way: [] })), landings: Landing[] = [];
  // Is there room for a pier here, going out this way, with this boat at its end?
  const clear = (p: Point, out: Dir, kind: FerryKind, strict: boolean): boolean => {
    const [dx, dy] = STEP[out], long = PIER + longOf(kind) + SWING, half = Math.ceil(wideOf(kind) / 2 + 0.5);
    for (let k = 1; k <= long; k++) for (let j = -half; j <= half; j++) {
      const x = p.x + dx * k - dy * j, y = p.y + dy * k + dx * j;
      if (near[y * width + x] || strict && (shut[y * width + x] || (k > 1 || !j) && !wet(x, y))) return false;
    }
    return !near[p.y * width + p.x];
  };
  const apart = (p: Point) => landings.every(l => Math.hypot(l.x - p.x, l.y - p.y) >= FROM_OTHERS);

  // The water a boat can reach from this tile. A landing that moves stays on it: a lake is no way over.
  const seas: Uint8Array[] = [], seaOf = (i: number): Uint8Array => {
    let sea = seas.find(s => s[i]); if (sea) return sea;
    seas.push(sea = new Uint8Array(n)); const queue = [i]; sea[i] = 1;
    for (const j of queue) { const p = tile(j); for (const [dx, dy] of Object.values(STEP)) { const x = p.x + dx, y = p.y + dy; if (wet(x, y) && !sea[y * width + x]) { sea[y * width + x] = 1; queue.push(y * width + x); } } }
    return sea;
  };

  // From the footpath there is, over open ground, to the nearest shore with room. Land where a building may come some day is
  // left alone where there's another way.
  const move = (path: Point[], kind: FerryKind, sea: Uint8Array): { path: Point[]; p: Point; out: Dir } | undefined => {
    const least = new Map<number, number>(), from = new Map<number, number>(), queue: number[][] = [];
    const put = (i: number, cost: number, before: number) => { if (cost > FARTHEST || (least.get(i) ?? Infinity) <= cost) return; least.set(i, cost); from.set(i, before); (queue[cost] ??= []).push(i); };
    path.forEach((p, k) => put(Math.floor(p.y) * width + Math.floor(p.x), 0, -1 - k));
    const wild = new Map<number, boolean>(), open = (c: number) => {
      let is = wild.get(c); if (is !== undefined) return is;
      const m = middle(c); is = true;
      for (let k = 0; k < CELL * CELL; k++) { const x = m.x - 1 + k % CELL, y = m.y - 1 + Math.floor(k / CELL); if (terrain.isWater(x, y) || terrain.isHill(x, y)) is = false; }
      wild.set(c, is); return is;
    };
    for (let cost = 0; cost < queue.length; cost++) for (const i of queue[cost] ?? []) {
      if (least.get(i) !== cost) continue;
      const p = tile(i);
      for (const out of ['N', 'E', 'S', 'W'] as const) if (sea[(p.y + STEP[out][1]) * width + p.x + STEP[out][0]] && apart(p) && clear(p, out, kind, true)) {
        const way: Point[] = []; let q = i;
        while (q >= 0) { way.push(tile(q)); q = from.get(q)!; }
        return { path: [...path.slice(0, -1 - q), ...way.reverse()], p, out };
      }
      for (const [dx, dy] of Object.values(STEP)) {
        const x = p.x + dx, y = p.y + dy, c = cellOf(x, y);
        if (inside(x, y) && !shut[y * width + x] && !terrain.isWater(x, y) && !terrain.isHill(x, y) && !shore.kept(c)) put(y * width + x, cost + (open(c) ? 3 : 1), i);
      }
    }
    return undefined;
  };

  v.ferries.forEach((f, ferry) => { for (const [end, from, first, inland, down] of [[0, f.approach.at(-1), f.water[0], f.from, f.approach], [1, f.exit[0], f.water.at(-1), f.to, [...f.exit].reverse()]] as const) {
    let p = from === undefined ? middle(inland) : tile(from);
    if (first === undefined) continue;
    const cells = shore.link(inland), way: Point[] = [], { kind } = sailings[ferry]!;
    for (let k = 0; k + 1 < cells.length; k++) for (let j = 0; j < CELL; j++) { const a = middle(cells[k]!), b = middle(cells[k + 1]!); way.push({ x: a.x + (b.x - a.x) * j / CELL, y: a.y + (b.y - a.y) * j / CELL }); }
    way.push(...down.map(tile));
    const q = tile(first);
    let out = (Object.keys(STEP) as Dir[]).find(d => STEP[d][0] === Math.sign(q.x - p.x) && STEP[d][1] === Math.sign(q.y - p.y)), line = way;
    if (!out) continue;
    if (!clear(p, out, kind, false)) { const to = move(way, kind, seaOf(first)); if (to) { ({ p, out } = to); line = to.path; } }
    const [dx, dy] = STEP[out], far = 0.5 + PIER + longOf(kind) / 2;
    landings.push({ id: 'ferry-landing', turn: (TURN[out] + 3) % 4, x: p.x + 0.5 + dx * 1.2, y: p.y + 0.5 + dy * 1.2, out, boat: { x: p.x + 0.5 + dx * far, y: p.y + 0.5 + dy * far }, ferry, end, path: even(line.map(p => ({ x: p.x + 0.5, y: p.y + 0.5 }))), ...(cells.length ? { cell: cells[0]! } : {}) });
  } });

  // The way over: clear of the shore and of every bridge where the sea is wide enough, and straight where nothing is in the way.
  sailings.forEach((s, ferry) => {
    const [a, b] = [0, 1].map(end => landings.find(l => l.ferry === ferry && l.end === end));
    if (!a || !b) return;
    const ahead = (l: Landing): Point => ({ x: l.boat.x + STEP[l.out][0] * SWING, y: l.boat.y + STEP[l.out][1] * SWING }), p = ahead(a), q = ahead(b);
    s.way = [a.boat, ...over(p, q), b.boat];
  });
  function over(a: Point, b: Point): Point[] {
    const left = Math.max(0, Math.floor(Math.min(a.x, b.x)) - ROOM), top = Math.max(0, Math.floor(Math.min(a.y, b.y)) - ROOM), w = Math.min(width, Math.ceil(Math.max(a.x, b.x)) + ROOM) - left, h = Math.min(height, Math.ceil(Math.max(a.y, b.y)) + ROOM) - top;
    // 1 on open water, more by the shore, most under a bridge; 0 on land.
    const cost = new Uint8Array(w * h), land = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) land[y * w + x] = terrain.isWater(left + x, top + y) ? 0 : 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (land[y * w + x]) continue;
      let by = 1;
      for (let r = 3; r > 0; r--) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]] as const) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h && land[Y * w + X]) by = Math.max(by, [0, 14, 8, 4][r]!); }
      cost[y * w + x] = near[(top + y) * width + left + x] ? 24 : by;
    }
    const at = (p: Point) => (Math.floor(p.y) - top) * w + Math.floor(p.x) - left, start = at(a), goal = at(b);
    const least = new Int32Array(w * h).fill(0x7fffffff), from = new Int32Array(w * h).fill(-1), queue: number[][] = [[start]];
    least[start] = 0;
    find: for (let d = 0; d < queue.length; d++) for (const i of queue[d] ?? []) {
      if (least[i] !== d) continue;
      if (i === goal) break find;
      const x = i % w, y = Math.floor(i / w);
      for (const [dx, dy, step] of [[1, 0, 5], [-1, 0, 5], [0, 1, 5], [0, -1, 5], [1, 1, 7], [1, -1, 7], [-1, 1, 7], [-1, -1, 7]] as const) {
        const X = x + dx, Y = y + dy, j = Y * w + X;
        if (X < 0 || Y < 0 || X >= w || Y >= h || !cost[j]) continue;
        const to = d + step * cost[j]!;
        if (to < least[j]!) { least[j] = to; from[j] = i; (queue[to] ??= []).push(j); }
      }
      if (queue[d]!.length > 1e6) break;
    }
    if (from[goal]! < 0) return [a, b];
    const line: number[] = []; for (let i = goal; i >= 0; i = from[i]!) line.push(i);
    line.reverse();
    // Pulled straight: on to the farthest place that is as good a way when sailed straight to.
    const point = (i: number): Point => ({ x: left + i % w + 0.5, y: top + Math.floor(i / w) + 0.5 }), sum = [0];
    for (let k = 1; k < line.length; k++) sum.push(sum[k - 1]! + cost[line[k]!]! * (Math.abs(line[k]! - line[k - 1]!) === 1 || Math.abs(line[k]! - line[k - 1]!) === w ? 1 : Math.SQRT2));
    const straight = (i: number, j: number): boolean => {
      const p = point(line[i]!), q = point(line[j]!), d = Math.hypot(q.x - p.x, q.y - p.y), steps = Math.ceil(d * 2); let all = 0;
      for (let k = 1; k <= steps; k++) { const c = cost[at({ x: p.x + (q.x - p.x) * k / steps, y: p.y + (q.y - p.y) * k / steps })]!; if (!c) return false; all += c * d / steps; }
      return all <= sum[j]! - sum[i]! + 0.5;
    };
    const out: Point[] = [a];
    for (let i = 0; i < line.length - 1;) { let j = line.length - 1; while (j > i + 1 && !straight(i, j)) j--; i = j; if (i < line.length - 1) out.push(point(line[i]!)); }
    return [...out, b];
  }
  return { landings, sailings };
}

// A path of tiles evened out: each place moved to the middle of its neighbours'.
function even(path: Point[]): Point[] {
  return path.map((_, k) => {
    const r = Math.min(3, k, path.length - 1 - k), near = path.slice(k - r, k + r + 1);
    return { x: near.reduce((n, p) => n + p.x, 0) / near.length, y: near.reduce((n, p) => n + p.y, 0) / near.length };
  });
}
