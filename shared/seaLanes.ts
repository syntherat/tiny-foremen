// Where ships may sail when they roam the open sea, and how they get about.
//
// The sea is cut into squares of CELL tiles, also some way past the map's edges (it's
// all sea there). A square is open if everything round it is: no land, harbour, bridge
// or filled-in lot near its middle, so a ship that keeps to the line between two
// middles has room on both sides. Finding a way over them is the same as for
// workers (findPath in shared/grid.ts).

import { smoothLine } from './curve.ts';
import { findPath, type Grid } from './grid.ts';
import { along, dockSpots, harboursOf, harbourRect, mooring, type Berth, type Harbour, type ShipSize } from './harbour.ts';
import { terrainOf } from './terrain.ts';
import { BEYOND as BRIDGE_BEYOND } from './modernBridges.ts';
import { deckOf, lotOf, openingOf, yardsOf, type Point, type Rect, type TownMap } from './town.ts';

export const CELL = 3;
const BEYOND = 24; //    tiles of sea past the map's edges they may use
const CLEARANCE = 3; //  tiles of open water a ship needs on every side
const OFF_HARBOUR = 9; // tiles in front of the piers left to the ships that dock

export type Gate = { bridge: number; in: Point; out: Point }; // an opening bridge, and where ships wait on each side

export class SeaChart {
  readonly gates: Gate[] = []; // only those with open sea on both sides
  readonly open: number[] = []; // the squares of the open sea: all joined up
  private grid: Grid;
  private isOpen: Uint8Array; // 1: in `open`

  constructor(map: TownMap) {
    const W = map.width + 2 * BEYOND, H = map.height + 2 * BEYOND;
    const width = Math.floor(W / CELL), height = Math.floor(H / CELL);
    const taken = this.countTaken(map, W, H);
    const blocked = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const mx = x * CELL + 1, my = y * CELL + 1;
        if (taken(mx - CLEARANCE, my - CLEARANCE, mx + CLEARANCE, my + CLEARANCE) > 0) blocked[y * width + x] = 1;
      }
    }
    this.grid = { width, height, blocked };
    this.isOpen = new Uint8Array(width * height);
    this.open = this.biggestSea();
    for (const i of this.open) this.isOpen[i] = 1;
    (map.bridges ?? []).forEach((b, bridge) => {
      const gate = openingOf(b);
      if (gate && this.near(gate.in) !== undefined && this.near(gate.out) !== undefined) this.gates.push({ bridge, in: gate.in, out: gate.out });
    });
  }

  // The middle of a square, in tiles.
  middleOf(square: number): Point {
    const { width } = this.grid;
    return { x: (square % width) * CELL + 1.5 - BEYOND, y: Math.floor(square / width) * CELL + 1.5 - BEYOND };
  }

  // Is this place on the open sea, with room round it?
  isClear(p: Point): boolean {
    const square = this.squareAt(p);
    return square !== undefined && this.isOpen[square] === 1;
  }

  // The line to sail from one place to another, as close-set points; undefined if there's no way.
  route(from: Point, to: Point): Point[] | undefined {
    const a = this.near(from), b = this.near(to);
    if (a === undefined || b === undefined) return undefined;
    const { width } = this.grid;
    const tile = (i: number) => ({ x: i % width, y: Math.floor(i / width) });
    const path = findPath(this.grid, tile(a), [tile(b)]);
    if (!path) return undefined;
    // Rounded off while still in squares: the corners may be cut by more than in tiles.
    const line = smoothLine([tile(a), ...path]).map((p) => ({ x: p.x * CELL + 1.5 - BEYOND, y: p.y * CELL + 1.5 - BEYOND }));
    // The squares right by the ends may lie behind a ship that's already under way.
    const clear = line.filter((p) => Math.hypot(p.x - from.x, p.y - from.y) > CELL && Math.hypot(p.x - to.x, p.y - to.y) > CELL);
    return [{ ...from }, ...clear, { ...to }];
  }

  private squareAt(p: Point): number | undefined {
    const x = Math.floor((p.x + BEYOND) / CELL), y = Math.floor((p.y + BEYOND) / CELL);
    return x >= 0 && y >= 0 && x < this.grid.width && y < this.grid.height ? y * this.grid.width + x : undefined;
  }

  // The open square at this place, or right beside it.
  private near(p: Point): number | undefined {
    for (const reach of [0, CELL]) {
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
        const square = this.squareAt({ x: p.x + dx * reach, y: p.y + dy * reach });
        if (square !== undefined && this.isOpen[square]) return square;
      }
    }
    return undefined;
  }

  // Counts the tiles a ship can't be on in any rectangle (corners included), in four look-ups.
  private countTaken(map: TownMap, W: number, H: number): (x0: number, y0: number, x1: number, y1: number) => number {
    const taken = new Uint8Array(W * H);
    const terrain = terrainOf(map);
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) if (!terrain.isSea(x, y)) taken[(y + BEYOND) * W + x + BEYOND] = 1;
    }
    const fill = (r: Rect) => {
      for (let y = Math.max(0, r.y + BEYOND); y < Math.min(H, r.y + r.h + BEYOND); y++) {
        for (let x = Math.max(0, r.x + BEYOND); x < Math.min(W, r.x + r.w + BEYOND); x++) taken[y * W + x] = 1;
      }
    };
    for (const { rect } of [...map.buildings, ...yardsOf(map), ...map.structures]) fill(lotOf(rect));
    for (const r of map.cleared) fill(r);
    for (const b of map.bridges ?? []) fill(deckOf(b));
    for (const way of [...map.roads, ...map.paths]) for (const p of way.points) fill({ ...p, w: 1, h: 1 });
    // The outside road's bridge goes on past the map's edge (client/modernBridges.ts): ships keep off that too.
    const out = map.outside;
    if (out && out.length > 1) {
      const end = out.at(-1)!, dx = end.x - out.at(-2)!.x, dy = end.y - out.at(-2)!.y;
      for (let k = 1; k <= BRIDGE_BEYOND; k++) fill({ x: end.x + dx * k - 2, y: end.y + dy * k - 2, w: 5, h: 5 });
    }
    for (const h of harboursOf(map)) fill(harbourRect(h, 0, h.span[0] - 1, longest(h) + OFF_HARBOUR, h.span[1] + 1));

    const row = W + 1, totals = new Int32Array(row * (H + 1));
    for (let y = 0; y < H; y++) {
      for (let x = 0, line = 0; x < W; x++) {
        line += taken[y * W + x]!;
        totals[(y + 1) * row + x + 1] = totals[y * row + x + 1]! + line;
      }
    }
    return (x0, y0, x1, y1) => {
      const l = Math.max(0, x0), t = Math.max(0, y0), r = Math.min(W, x1 + 1), b = Math.min(H, y1 + 1);
      return totals[b * row + r]! - totals[b * row + l]! - totals[t * row + r]! + totals[t * row + l]!;
    };
  }

  // The largest stretch of open squares you can sail all over.
  private biggestSea(): number[] {
    const { width: W, height: H, blocked } = this.grid;
    const seen = blocked.slice();
    let best: number[] = [];
    for (let start = 0; start < seen.length; start++) {
      if (seen[start]) continue;
      const sea = [start];
      seen[start] = 1;
      for (let n = 0; n < sea.length; n++) {
        const i = sea[n]!, x = i % W;
        for (const next of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
          if (next < 0 || next >= W * H || seen[next]) continue;
          seen[next] = 1;
          sea.push(next);
        }
      }
      if (sea.length > best.length) best = sea;
    }
    return best;
  }
}

function longest(h: Harbour): number {
  return Math.max(...h.piers.map((p) => p.length));
}

// ---------- ferries ----------

// Where a ferry ties up at one end, and the places on the pier where you board and land.
export type FerryEnd = { port: number; harbour: Harbour; berth: Berth; mooring: Point; off: Point; spots: Point[] };

// `line`: the way over open sea, from the first end's `off` (straight out from its
// berth, past the piers) to the second's. In and out of the berths it goes straight.
export type FerryLink = { ends: [FerryEnd, FerryEnd]; line: Point[] };

const FERRY: ShipSize = 'medium';

// The map's ferries; undefined in place of one that has no way to sail.
export function ferryLinks(map: TownMap, chart: SeaChart): (FerryLink | undefined)[] {
  const harbours = harboursOf(map);
  return (map.ferries ?? []).map(({ a, b }) => {
    const ends = [a, b].map(({ port, berth: n }): FerryEnd => {
      const harbour = harbours[port]!, berth = harbour.berths[n]!;
      return {
        port, harbour, berth, mooring: mooring(harbour, berth, FERRY),
        off: along(harbour, berth, FERRY, longest(harbour) + OFF_HARBOUR + CLEARANCE + 2), spots: dockSpots(harbour, berth, FERRY),
      };
    }) as [FerryEnd, FerryEnd];
    const line = chart.route(ends[0].off, ends[1].off);
    return line && { ends, line };
  });
}

// How far a ferry sails over open sea, in tiles.
export function sailed({ line }: FerryLink): number {
  return line.reduce((sum, p, i) => sum + (i > 0 ? Math.hypot(p.x - line[i - 1]!.x, p.y - line[i - 1]!.y) : 0), 0);
}
