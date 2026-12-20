// Where workers can walk, and how they find their way.
//
// The town is a grid of tiles. Blocked: walls (doors are open), desks, the
// yards' fences (but their gates), structures, trees, rocks, props, hills, and
// water without a bridge. Everything else (streets, paths, grass, floors) is walkable.
// Roads, paths and bridges are quicker to walk: workers keep to them.

import { decorate, decorBlocks, type Decor } from './decor.ts';
import { harboursOf } from './harbour.ts';
import { terrainOf } from './terrain.ts';
import { yardGate, yardsOf, type Point, type TownMap } from './town.ts';

export type Grid = {
  width: number;
  height: number;
  blocked: Uint8Array;
  way?: Uint8Array; // 1 on a road, path or bridge: cheaper to walk (none: all the same)
};

const OFF_WAY = 1.6; // a step over grass or a floor costs this many steps on a way

// Pass `decor` if you already worked it out (it's the same either way).
export function buildGrid(map: TownMap, decor: Decor = decorate(map)): Grid {
  const blocked = new Uint8Array(map.width * map.height);
  const block = (x: number, y: number) => (blocked[y * map.width + x] = 1);

  // The land: hills and water, then what people made passable.
  const terrain = terrainOf(map);
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) if (terrain.isHill(x, y) || terrain.isWater(x, y)) block(x, y);
  }
  const open = (x: number, y: number) => (blocked[y * map.width + x] = 0);
  for (const p of decor.filled) open(p.x, p.y);
  for (const k of decor.bridge) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    open(x, y);
  }

  // The harbour: its quay and finger piers are stone and planks over the water;
  // its warehouses and yards can't be walked through.
  const harbours = harboursOf(map);
  for (const p of harbours.flatMap((h) => h.quay)) if (p.x >= 0 && p.y >= 0 && p.x < map.width && p.y < map.height) open(p.x, p.y);
  for (const r of harbours.flatMap((h) => h.frontage)) {
    for (let x = r.x; x < r.x + r.w; x++) for (let y = r.y; y < r.y + r.h; y++) block(x, y);
  }

  for (const { rect: r } of [...map.structures, ...(map.depot ? [map.depot] : [])]) {
    for (let x = r.x; x < r.x + r.w; x++) for (let y = r.y; y < r.y + r.h; y++) block(x, y);
  }

  for (const b of map.buildings) {
    const { x, y, w, h } = b.rect;
    if (b.solid) {
      for (let tx = x; tx < x + w; tx++) for (let ty = y; ty < y + h; ty++) block(tx, ty); // no going in
      continue;
    }
    for (let tx = x; tx < x + w; tx++) {
      for (let ty = y; ty < y + h; ty++) {
        const onWall = tx === x || ty === y || tx === x + w - 1 || ty === y + h - 1;
        const isDoor = tx === b.door.x && ty === b.door.y;
        if (onWall && !isDoor) block(tx, ty);
      }
    }
    for (const d of b.desks) block(d.x, d.y);
  }

  for (const { rect: t } of yardsOf(map)) {
    const gate = yardGate(t);
    for (let x = t.x; x < t.x + t.w; x++) {
      for (let y = t.y; y < t.y + t.h; y++) {
        const onFence = x === t.x || y === t.y || x === t.x + t.w - 1 || y === t.y + t.h - 1;
        if (onFence && !(x === gate.x && y === gate.y)) block(x, y);
      }
    }
  }

  for (const p of decorBlocks(decor)) block(p.x, p.y);
  const way = new Uint8Array(map.width * map.height);
  for (const k of [...decor.road, ...decor.path]) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    if (x >= 0 && y >= 0 && x < map.width && y < map.height) way[y * map.width + x] = 1;
  }
  return { width: map.width, height: map.height, blocked, way };
}

export function isWalkable(grid: Grid, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < grid.width && y < grid.height && grid.blocked[y * grid.width + x] === 0;
}

// The same grid with these tiles blocked too (a bridge or filled land still
// being laid: see client/groundwork.ts). A copy: `grid` is left as it is.
export function closeTiles(grid: Grid, tiles: Point[]): Grid {
  const blocked = grid.blocked.slice();
  for (const t of tiles) if (t.x >= 0 && t.y >= 0 && t.x < grid.width && t.y < grid.height) blocked[t.y * grid.width + t.x] = 1;
  return { ...grid, blocked };
}

export function isWay(grid: Grid, x: number, y: number): boolean {
  return grid.way?.[y * grid.width + x] === 1;
}

// Straight steps, and diagonal ones. A diagonal only where both tiles beside
// it are open too, so nobody squeezes past the corner of a wall or a tree.
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

// The cheapest walk from `start` to the nearest of `goals` (A*: the tiles that
// look closest to a goal are tried first). A step costs its length, more off
// the ways (OFF_WAY), so a worker takes the road unless the way round is long.
// Returns the tiles to step on (start excluded, goal included), [] if already
// there, or null if no goal can be reached.
export function findPath(grid: Grid, start: Point, goals: Point[]): Point[] | null {
  const W = grid.width;
  const key = (x: number, y: number) => y * W + x;
  const open = goals.filter((g) => isWalkable(grid, g.x, g.y));
  const goalKeys = new Set(open.map((g) => key(g.x, g.y)));
  if (goalKeys.size === 0) return null;
  if (goalKeys.has(key(start.x, start.y))) return [];

  // Never more than the true cost: the distance to the box round the goals, all on ways.
  const box = {
    x0: Math.min(...open.map((g) => g.x)), x1: Math.max(...open.map((g) => g.x)),
    y0: Math.min(...open.map((g) => g.y)), y1: Math.max(...open.map((g) => g.y)),
  };
  const guess = (x: number, y: number) => {
    const dx = Math.max(box.x0 - x, 0, x - box.x1), dy = Math.max(box.y0 - y, 0, y - box.y1);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };

  const spent = new Map<number, number>([[key(start.x, start.y), 0]]);
  const cameFrom = new Map<number, number>();
  const queue = new Heap();
  queue.push(key(start.x, start.y), guess(start.x, start.y));
  const done = new Set<number>();
  while (queue.size > 0) {
    const here = queue.pop();
    if (done.has(here)) continue;
    done.add(here);
    if (goalKeys.has(here)) {
      // Walk the breadcrumbs back to the start.
      const path: Point[] = [];
      for (let k = here; k !== key(start.x, start.y); k = cameFrom.get(k)!) path.push({ x: k % W, y: Math.floor(k / W) });
      return path.reverse();
    }
    const x = here % W, y = Math.floor(here / W);
    for (const [dx, dy] of STEPS) {
      const nx = x + dx, ny = y + dy, nk = key(nx, ny);
      if (!isWalkable(grid, nx, ny) || done.has(nk)) continue;
      const diagonal = dx !== 0 && dy !== 0;
      if (diagonal && (!isWalkable(grid, x + dx, y) || !isWalkable(grid, x, y + dy))) continue;
      const cost = spent.get(here)! + (diagonal ? Math.SQRT2 : 1) * (isWay(grid, nx, ny) ? 1 : OFF_WAY);
      if (cost >= (spent.get(nk) ?? Infinity)) continue;
      spent.set(nk, cost);
      cameFrom.set(nk, here);
      queue.push(nk, cost + guess(nx, ny));
    }
  }
  return null;
}

// A binary heap of tile keys, smallest priority first.
class Heap {
  private keys: number[] = [];
  private prios: number[] = [];

  get size(): number {
    return this.keys.length;
  }

  push(key: number, prio: number): void {
    const { keys, prios } = this;
    let i = keys.length;
    keys.push(key);
    prios.push(prio);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (prios[up]! <= prio) break;
      keys[i] = keys[up]!;
      prios[i] = prios[up]!;
      i = up;
    }
    keys[i] = key;
    prios[i] = prio;
  }

  pop(): number {
    const { keys, prios } = this;
    const top = keys[0]!;
    const lastKey = keys.pop()!, lastPrio = prios.pop()!;
    if (keys.length === 0) return top;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      let small = i, prio = lastPrio;
      if (l < keys.length && prios[l]! < prio) [small, prio] = [l, prios[l]!];
      if (r < keys.length && prios[r]! < prio) small = r;
      if (small === i) break;
      keys[i] = keys[small]!;
      prios[i] = prios[small]!;
      i = small;
    }
    keys[i] = lastKey;
    prios[i] = lastPrio;
    return top;
  }
}
