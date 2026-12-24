// A city's own airport on its land (docs/airport.md): which design, where, which way round. The layouts have cells
// of their own (airport.ts); here they are turned and put in their place.
import type { Dir } from '../masterPlan.ts';
import { noise } from '../noise.ts';
import type { Isle, Wider, World } from '../terrain.ts';
import type { Point, Rect } from '../town.ts';
import { airportOf, kindOf, reachOf, shapeOf, type Airport, type AirportKind, type AirportLevel, type TerminalShape } from './airport.ts';
import type { AirportNow } from './airportWorks.ts';
import { CELL } from './planGrid.ts';
import { Turn } from './turned.ts';

// rect: all of its land, in the plan's cells, for the biggest it can get; turn: quarter turns, as the view turns;
// way: the street cells that lead to it, laid when it opens. level 0: only its land is kept.
// since: when it began to grow to this level, in ms; was: from which one. coast: the
// shape the main island was given to take it in, in tiles (shared/terrain.ts).
export type Coast = Pick<Wider, 'round' | 'keep'>;
export type AirportSite = { coast: Coast; kind: AirportKind; shape: TerminalShape; rect: Rect; turn: number; way: number[]; level: number; flights: number; since?: number; was?: number };
export type ViewAirport = Omit<AirportSite, 'way' | 'level' | 'was'> & { level: AirportLevel | 0; was?: AirportLevel | 0; now?: AirportNow }; // now: what stands there at this moment, worked out by the page

const SIDES: Dir[] = ['S', 'E', 'N', 'W'];
// Its size in whole cells before it is turned, and where the layout begins in them: its street side on a cell's edge.
export function sizeOf(a: Airport): { w: number; h: number; dx: number; dy: number } {
  const edge = edgeOf(a), h = Math.ceil(a.deep + (a.street === 'S' ? Math.ceil(edge) - edge : 0) - 0.01), w = Math.ceil(a.wide - 0.01);
  return a.street === 'S' ? { w, h, dx: (w - a.wide) / 2, dy: Math.ceil(edge - 0.001) - edge } : { w, h, dx: 0, dy: (h - a.deep) / 2 };
}
// How far towards the street its land goes where the roads come out.
export const edgeOf = (a: Airport): number => a.street === 'W' ? 0 : Math.max(...a.roads.flatMap(r => r.points.map(p => p.y)));

const UNDER = { wide: 2.2, long: 30 }; // cells to both sides of a runway's line, and on past its end
export const ROAD_UNDER = 10; // cells past a runway's end from where a street may pass under the planes: they are over a cell up there

export class Placed {
  readonly airport: Airport;
  readonly site: Pick<AirportSite, 'kind' | 'shape' | 'rect' | 'turn'>;
  private readonly by: Turn;
  private readonly size: ReturnType<typeof sizeOf>;
  constructor(site: Placed['site']) {
    this.site = site; this.airport = airportOf(site.kind, site.shape);
    this.size = sizeOf(this.airport); this.by = new Turn(site.turn, this.size.w, this.size.h);
  }
  // From the layout's cells to the plan's, and back.
  point(p: Point): Point { const { rect: r } = this.site, q = this.by.point({ x: p.x + this.size.dx, y: p.y + this.size.dy }); return { x: q.x + r.x, y: q.y + r.y }; }
  back(p: Point): Point { const { rect: r } = this.site, q = this.by.back({ x: p.x - r.x, y: p.y - r.y }); return { x: q.x - this.size.dx, y: q.y - this.size.dy }; }
  // And to its tiles.
  tile(p: Point): Point { const q = this.point(p); return { x: q.x * CELL, y: q.y * CELL }; }
  step(p: Point): Point { return this.by.step(p); }
  // The plan's cells it stands on, once it is as big as it gets: less than its rectangle where its runways make an L.
  land(cols: number): number[] {
    const { x, y, w, h } = this.site.rect, out: number[] = [];
    for (let b = y; b < y + h; b++) for (let a = x; a < x + w; a++) {
      const q = [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9], [0.5, 0.5]].map(([i, j]) => this.back({ x: a + i!, y: b + j! }));
      if (this.airport.land.some(l => q.some(p => p.x > l.x && p.y > l.y && p.x < l.x + l.w && p.y < l.y + l.h))) out.push(b * cols + a);
    }
    return out;
  }
  // The cells outside it that planes come in and leave over, still low: nothing is ever built there. On to where they are out of sight.
  low(cols: number, rows: number, long = UNDER.long): number[] {
    const own = new Set(this.land(cols)), out = new Set<number>();
    for (const r of this.airport.runways) {
      const { a, b } = reachOf(r, (r.to ?? 6) as AirportLevel), half = r.to === 1 ? 1.2 : UNDER.wide;
      for (const [from, end] of [[a, b], [b, a]] as const) {
        const p = this.point(from), q = this.point(end), l = Math.hypot(q.x - p.x, q.y - p.y), ux = (q.x - p.x) / l, uy = (q.y - p.y) / l;
        for (let s = 0; s <= long; s += 0.5) for (let t = -half; t <= half; t += 0.4) { const x = Math.floor(q.x + ux * s - uy * t), y = Math.floor(q.y + uy * s + ux * t), i = y * cols + x; if (x >= 0 && y >= 0 && x < cols && y < rows && !own.has(i)) out.add(i); }
      }
    }
    return [...out].sort((i, j) => i - j);
  }
  // Which way its street lies, and the street cells its roads come out on: a straight line along that side.
  get front(): Dir { return SIDES[(SIDES.indexOf(this.airport.street) + this.site.turn) % 4]!; }
  street(cols: number): number[] {
    const { airport: a } = this, west = a.street === 'W', edge = edgeOf(a), ends = a.roads.flatMap(r => [r.points[0]!, r.points.at(-1)!]).filter(p => west ? p.x <= edge + 0.05 : p.y >= edge - 0.05);
    const at = ends.map(p => west ? p.y : p.x), from = Math.floor(Math.min(...at) + (west ? this.size.dy : this.size.dx)) - 1, to = Math.floor(Math.max(...at) + (west ? this.size.dy : this.size.dx)) + 1, out: number[] = [];
    for (let k = from; k <= to; k++) {
      const q = this.by.point(west ? { x: -0.5, y: k + 0.5 } : { x: k + 0.5, y: edge + this.size.dy + 0.5 }), { rect: r } = this.site;
      out.push(Math.floor(q.y + r.y) * cols + Math.floor(q.x + r.x));
    }
    return out;
  }
}
const known = new WeakMap<object, Placed>();
export function placedAt(site: Placed['site']): Placed { let p = known.get(site); if (!p) known.set(site, p = new Placed(site)); return p; }

// What the main island is made bigger for (shared/terrain.ts). map: its size, in tiles.
export type AirportLand = Rect & Coast;
export const widerFor = ({ x, y, w, h, round, keep }: AirportLand, map: Wider['map']): Wider => ({ x: x * CELL, y: y * CELL, w: w * CELL, h: h * CELL, round, keep, map });

export const ROUND_IT = 16; // tiles of land between it and the island's new shape, at least
const ROOMIER = 1.03; //       the island's new shape, against the smallest that holds the old one and the airport
// The smallest circle, a little roomier, that holds the main island and this rectangle with land round it; in tiles.
export function roundOf({ cx, cy, radius }: Pick<Isle, 'cx' | 'cy' | 'radius'>, r: Rect): { x: number; y: number; r: number } {
  const all = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].map(([x, y]) => ({ x: x! * CELL, y: y! * CELL, r: ROUND_IT })), out = { x: cx, y: cy, r: radius };
  all.push({ x: cx, y: cy, r: radius });
  for (let k = 1; k < 400; k++) { // step towards what sticks out most, a little less each time
    const far = all.map(p => ({ p, d: Math.hypot(p.x - out.x, p.y - out.y) + p.r })).reduce((a, b) => b.d > a.d ? b : a);
    out.x += (far.p.x - out.x) / (k + 1); out.y += (far.p.y - out.y) / (k + 1);
  }
  out.r = Math.max(...all.map(p => Math.hypot(p.x - out.x, p.y - out.y) + p.r)) * ROOMIER;
  return { x: Math.round(out.x), y: Math.round(out.y), r: Math.round(out.r) };
}

// ---------- a new city: its land is there from the start ----------

const HEART = 0.7; //   of a new island's size, the part its shape goes round; beyond that its coast keeps its own bays
const ASIDE = 5; //     cells it may lie off the middle of its side
const OUT = 5; //       cells kept before the edge of the map
export type NewAirport = AirportLand & Pick<AirportSite, 'kind' | 'shape' | 'turn'>;
// On its main island, on the side with the most open sea, its street side towards the middle, where the town goes.
export function newAirport({ seed, cx, cy, radius, isles = [] }: World, map: Wider['map']): NewAirport {
  const kind = kindOf(seed), shape = shapeOf(seed), size = sizeOf(airportOf(kind, shape)), R = radius / CELL, x0 = cx / CELL, y0 = cy / CELL, all: (NewAirport & { free: number })[] = [];
  for (let turn = 0; turn < 4; turn++) {
    const w = turn % 2 ? size.h : size.w, h = turn % 2 ? size.w : size.h, front = new Placed({ kind, shape, turn, rect: { x: 0, y: 0, w, h } }).front;
    const [ox, oy] = { S: [0, -1], N: [0, 1], E: [-1, 0], W: [1, 0] }[front] as [number, number], aside = Math.round((noise(seed % 9973, turn, 874) * 2 - 1) * ASIDE);
    const across = (ox ? h : w) / 2 + Math.abs(aside), deep = ox ? w : h, far = Math.sqrt(Math.max(0, (R - ROUND_IT / CELL) ** 2 - across ** 2)) - deep / 2, x = x0 + ox * far + (ox ? 0 : aside), y = y0 + oy * far + (oy ? 0 : aside);
    const inside = (at: number, long: number, most: number) => Math.max(OUT, Math.min(Math.floor(most / CELL) - OUT - long, Math.round(at - long / 2))), rect = { x: inside(x, w, map.w), y: inside(y, h, map.h), w, h };
    const free = Math.min(400, ...isles.map(o => Math.hypot(o.cx / CELL - x, o.cy / CELL - y) - o.radius / CELL));
    all.push({ ...rect, kind, shape, turn, round: roundOf({ cx, cy, radius: radius * HEART }, rect), keep: [], free: free + noise(seed % 9973, turn, 875) * 6 });
  }
  const { free: _, ...best } = all.reduce((a, b) => b.free > a.free ? b : a);
  return best;
}
// The land it takes in a new plan: its rectangle and the two rows of cells before it, for its street and its verge.
export const FORE = 2;
export function withFore({ x, y, w, h }: Rect, front: Dir): Rect { return { x: x - (front === 'W' ? FORE : 0), y: y - (front === 'N' ? FORE : 0), w: w + (front === 'W' || front === 'E' ? FORE : 0), h: h + (front === 'N' || front === 'S' ? FORE : 0) }; }
