// Finds the way for a new road or path, the way feet would: over the easiest ground.
//
// Every tile has a price. The ground itself is a little uneven (wander(), below),
// so the cheapest way bends gently instead of running straight; hills, woods and
// walls push it aside, and water is so dear that it's crossed where it's narrow.
//
//   1. Search in 8 directions: a diagonal step costs what it's long, so a way
//      cuts corners instead of going round them.
//   2. Turn each diagonal step into two single ones, through a free tile beside
//      it. What comes out is a chain of neighbours:
//
//        . . 3        . . 5        (1 2 3 is the route found,
//        . 2 .   ->   . 3 4         1 to 5 the chain)
//        1 . .        1 2 .
//
// Tiles are numbers here: y * width + x.

import { noise } from './noise.ts';

const STRAIGHT = 10, DIAGONAL = 14; // lengths of a step, in tenths of a tile
const STEPS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]] as const;

// From this price on a tile is water, and gets a bridge: those are straight, so
// no diagonal steps there, and turning costs extra.
export const BRIDGE = 10;
const BRIDGE_TURN = 80;

export class RouteFinder {
  private width: number;
  private height: number;
  // Per tile. Kept between searches, and only the touched tiles wiped: on a big
  // map making these afresh would take longer than most searches.
  private cost: Int32Array;
  private from: Int32Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.cost = new Int32Array(width * height).fill(-1);
    this.from = new Int32Array(width * height).fill(-1);
  }

  // The chain of tiles from `start` to the cheapest one where `isGoal` is true,
  // both included; [] if there's no way. `priceOf` says how hard a tile is to
  // cross: 1 is ordinary ground, 0 means you can't go there.
  find(start: number, priceOf: (tile: number) => number, isGoal: (tile: number) => boolean): number[] {
    const { width: W, height: H, cost, from } = this;
    const touched: number[] = [];
    // Cheapest first. Costs are whole numbers, so a list of buckets, one per
    // cost, does as a queue.
    const buckets: number[][] = [];
    const reach = (tile: number, c: number, previous: number) => {
      if (cost[tile]! >= 0 && cost[tile]! <= c) return;
      cost[tile] = c;
      from[tile] = previous;
      touched.push(tile);
      (buckets[c] ??= []).push(tile);
    };
    reach(start, 0, -1);

    let found = -1;
    search: for (let c = 0; c < buckets.length; c++) {
      for (const tile of buckets[c] ?? []) {
        if (cost[tile] !== c) continue; // already reached more cheaply
        if (isGoal(tile)) {
          found = tile;
          break search;
        }
        const x = tile % W, y = Math.floor(tile / W);
        const onBridge = priceOf(tile) >= BRIDGE;
        for (const [dx, dy] of STEPS) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const next = ny * W + nx, price = priceOf(next);
          if (price === 0) continue;
          const overWater = onBridge || price >= BRIDGE;
          const diagonal = dx !== 0 && dy !== 0;
          if (diagonal && (overWater || cornerOf(tile, next, W, priceOf) < 0)) continue;
          const turns = from[tile]! >= 0 && tile - from[tile]! !== next - tile;
          reach(next, c + Math.round((diagonal ? DIAGONAL : STRAIGHT) * price) + (overWater && turns ? BRIDGE_TURN : 0), tile);
        }
      }
    }

    const route: number[] = [];
    for (let t = found; t >= 0; t = from[t]!) route.push(t);
    for (const tile of touched) cost[tile] = from[tile] = -1;
    return intoChain(route.reverse(), W, priceOf, isGoal);
  }
}

// Every diagonal step as two single ones. A tile put in between may itself be
// the goal (the edge of the road we were heading for): then that's the end.
function intoChain(route: number[], width: number, priceOf: (tile: number) => number, isGoal: (tile: number) => boolean): number[] {
  const chain: number[] = [];
  for (const tile of route) {
    const last = chain.at(-1);
    if (last !== undefined && last % width !== tile % width && Math.floor(last / width) !== Math.floor(tile / width)) {
      const corner = cornerOf(last, tile, width, priceOf);
      addTile(chain, corner, width);
      if (isGoal(corner)) break;
    }
    addTile(chain, tile, width);
  }
  return chain;
}

// Two diagonals in a row (up, then down again) can come out with a bump, or a
// step back onto a tile we had. Cut both out: go on from the older tile.
function addTile(chain: number[], tile: number, width: number): void {
  const before = chain.indexOf(tile, Math.max(0, chain.length - 4));
  if (before >= 0) chain.length = before;
  else if (chain.length >= 3 && areNeighbours(chain.at(-3)!, tile, width)) chain.length -= 2;
  chain.push(tile);
}

function areNeighbours(a: number, b: number, width: number): boolean {
  return Math.abs((a % width) - (b % width)) + Math.abs(Math.floor(a / width) - Math.floor(b / width)) === 1;
}

// The tile to go through on a diagonal step: the sideways one, unless it can't
// be walked or the other is much easier. (Always the same side, so a long
// diagonal is an even staircase.) -1 if both are blocked or water.
function cornerOf(a: number, b: number, width: number, priceOf: (tile: number) => number): number {
  const sideways = Math.floor(a / width) * width + (b % width);
  const other = Math.floor(b / width) * width + (a % width);
  const cost = (tile: number) => {
    const price = priceOf(tile);
    return price === 0 || price >= BRIDGE ? Infinity : price;
  };
  const first = cost(sideways), second = cost(other);
  if (first === Infinity && second === Infinity) return -1;
  return first <= second * 1.5 ? sideways : other;
}

// How easy the bare ground is to walk, 0.7 to 1.9: soft patches and rough ones,
// a few tiles across. This is what makes ways meander.
export function wander(seed: number, x: number, y: number): number {
  const n = patches(seed + 30, x / 9, y / 9) * 0.65 + patches(seed + 31, x / 5, y / 5) * 0.35;
  return 0.7 + 1.2 * Math.min(1, Math.max(0, (n - 0.25) * 2)); // stretched: mixed noise stays near its middle
}

// Smooth noise, 0 to 1: a random value on every whole point, eased in between.
function patches(salt: number, x: number, y: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const fx = ease(x - x0), fy = ease(y - y0);
  const top = noise(x0, y0, salt) * (1 - fx) + noise(x0 + 1, y0, salt) * fx;
  const bottom = noise(x0, y0 + 1, salt) * (1 - fx) + noise(x0 + 1, y0 + 1, salt) * fx;
  return top * (1 - fy) + bottom * fy;
}
