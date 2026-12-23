// How somebody on foot gets about a new city: along the pavement of the streets in use, over the
// bridges, and by ferry where there is no bridge. Plain data, in tiles as the plan has them.
//
//   a place      a street cell, and the spot in it (or just off it) to stand on
//   a route      legs: a line to walk, or a ferry to take
//
// The line keeps to one pavement and turns corners on it, so it crosses a street only at a
// corner, or straight over at either end.
import type { Point, Rect } from '../town.ts';
import type { Dir } from '../masterPlan.ts';
import { country } from './flyover.ts';
import { CELL } from './planGrid.ts';
import type { Scenery } from './scenery.ts';
import type { CityView, ViewSite } from './view.ts';

export type Place = { cell: number; at: Point; face?: Point }; // face: what to turn to there
export type Leg = { line: Point[] } | { ferry: number; from: 0 | 1 };
export type Pier = { spot: Point; berth: Point; path: Point[]; cell: number }; // path: from the street down to the pier's end

const STEP: Record<Dir, Point> = { N: { x: 0, y: -1 }, E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 } };
const PAVED = 1.3, GRAVEL = 0.95, BRIDGE = 0.85; // tiles from a street's middle to where people walk
const KERB = 0.3; //      from there to the edge of the road
const BAY = 1.62; //       and past the cars in a bay, on the paving behind it
const ROUND = 3.9; //      and from a big roundabout's
const RIDE = 40; //        a ferry counts as this many cells of walking
const TIGHT = 0.12; //     tiles between the points of a line

export class Walking {
  readonly piers: [Pier, Pier][];
  readonly levels: number[] = []; // each street cell's, 0 to 4: how busy it is
  private readonly view: CityView;
  private readonly ways: Map<number, number[]>;
  private readonly aside = new Map<number, number>(); // street cell -> how far from its middle people walk
  private readonly bays: Map<number, Point>; //         cells with a bay, and the way to its side
  private readonly rounds = new Set<number>(); //       middles of big roundabouts
  private readonly rides = new Map<number, { to: number; ferry: number; from: 0 | 1 }[]>();

  constructor(view: CityView, scenery: Scenery) {
    this.view = view;
    this.ways = scenery.ways;
    this.bays = new Map(view.bays?.map(b => [b.cell, STEP[b.side]]));
    for (const i of this.ways.keys()) this.aside.set(i, BRIDGE);
    for (const s of scenery.streets) {
      const i = s.cy * view.cols + s.cx;
      this.levels.push(s.level);
      this.aside.set(i, s.wet ? BRIDGE : s.upgrade?.kind === 'divided' ? PAVED + CELL / 2 : s.surface === 'gravel' && !s.upgrade ? GRAVEL : PAVED);
      if (s.upgrade?.kind === 'roundabout') this.rounds.add(i);
    }
    for (const f of scenery.flyovers) for (const i of f.cells) this.aside.set(i, country(f) ? GRAVEL : PAVED);
    this.piers = [];
    view.ferries.forEach((_, n) => {
      const [a, b] = [0, 1].map(end => {
        const l = scenery.landings.find(l => l.ferry === n && l.end === end);
        if (l?.cell === undefined) return undefined; // no street in use there: nobody goes
        const { x, y } = STEP[l.out], spot = { x: l.x + x * 2.6, y: l.y + y * 2.6 };
        return { cell: l.cell, spot, berth: l.boat, path: [...l.path, { x: l.x, y: l.y }, spot] };
      });
      if (!a || !b) return;
      this.piers[n] = [a, b];
      const ride = (from: number, to: number, end: 0 | 1) => this.rides.set(from, [...this.rides.get(from) ?? [], { to, ferry: n, from: end }]);
      ride(a.cell, b.cell, 0);
      ride(b.cell, a.cell, 1);
    });
  }

  private middle(i: number): Point { return { x: i % this.view.cols * CELL + CELL / 2, y: Math.floor(i / this.view.cols) * CELL + CELL / 2 }; }
  isStreet(i: number): boolean { return this.ways.has(i); }
  cellAt(p: Point): number | undefined { const i = Math.floor(p.y / CELL) * this.view.cols + Math.floor(p.x / CELL); return this.ways.has(i) ? i : undefined; }

  // The street cell nearest to a place.
  nearest(p: Point): number {
    let best = -1, far = Infinity;
    for (const i of this.ways.keys()) { const m = this.middle(i), d = Math.hypot(m.x - p.x, m.y - p.y); if (d < far) { far = d; best = i; } }
    return best;
  }

  // Is this on the roadway, where cars drive, and not on the pavement?
  onRoad(p: Point): boolean {
    const i = this.cellAt(p);
    if (i === undefined) return false;
    const m = this.middle(i), u = p.x - m.x, v = p.y - m.y, half = (this.aside.get(i) ?? PAVED) - KERB, { cols } = this.view, ways = this.ways.get(i)!;
    const inX = Math.abs(u) < half, inY = Math.abs(v) < half;
    return (inX && inY) || (inX && ways.includes(i + Math.sign(v) * cols)) || (inY && ways.includes(i + Math.sign(u)));
  }

  // In front of a building's door, on its own pavement. `nth`: beside others already there.
  door(site: Pick<ViewSite, 'rect' | 'door' | 'front'>, nth = 0): Place {
    const { x, y } = STEP[site.front], cell = this.ways.has(site.door) ? site.door : this.nearest(this.middle(site.door)), m = this.middle(cell);
    const off = this.aside.get(cell) ?? PAVED, along = (nth % 2 ? 1 : -1) * Math.ceil(nth / 2) * 0.8;
    return { cell, at: { x: m.x - x * off - y * along, y: m.y - y * off + x * along }, face: middleOf(site.rect) };
  }

  // Inside a yard, a step from its gate.
  inside(site: Pick<ViewSite, 'rect' | 'door' | 'front'>, nth = 0): Place {
    const p = this.door(site, nth), { x, y } = STEP[site.front], m = this.middle(site.door), along = (nth % 2 ? 1 : -1) * Math.ceil(nth / 2) * 0.8;
    return { cell: p.cell, at: { x: m.x - x * (CELL / 2 + 1.3) - y * along, y: m.y - y * (CELL / 2 + 1.3) + x * along }, face: middleOf(site.rect) };
  }

  // The fewest steps over streets and ferries, or undefined where nothing goes.
  private cells(from: number, to: number): { cell: number; by?: { ferry: number; from: 0 | 1 } }[] | undefined {
    if (from === to) return [{ cell: from }];
    const cost = new Map([[from, 0]]), back = new Map<number, { cell: number; by?: { ferry: number; from: 0 | 1 } }>();
    const rings: number[][] = [[from]];
    for (let d = 0; d < rings.length; d++) for (const i of rings[d] ?? []) {
      if (cost.get(i) !== d) continue;
      if (i === to) {
        const out: { cell: number; by?: { ferry: number; from: 0 | 1 } }[] = [];
        for (let at = to; ;) { const b = back.get(at); out.unshift({ cell: at, ...(b?.by ? { by: b.by } : {}) }); if (!b) return out; at = b.cell; }
      }
      const reach = (q: number, n: number, by?: { ferry: number; from: 0 | 1 }) => {
        if (n >= (cost.get(q) ?? Infinity)) return;
        cost.set(q, n);
        back.set(q, { cell: i, ...(by ? { by } : {}) });
        (rings[n] ??= []).push(q);
      };
      for (const q of this.ways.get(i) ?? []) reach(q, d + 1);
      for (const r of this.rides.get(i) ?? []) reach(r.to, d + RIDE, { ferry: r.ferry, from: r.from });
    }
    return undefined;
  }

  // From where somebody stands (in or by this street cell) to a place.
  route(from: Place, to: Place): Leg[] | undefined {
    const cells = this.cells(from.cell, to.cell);
    if (!cells) return undefined;
    const legs: Leg[] = [];
    let start = from.at, run: number[] = [];
    for (const c of cells) {
      if (c.by) {
        const [a, b] = c.by.from ? [...this.piers[c.by.ferry]!].reverse() as [Pier, Pier] : this.piers[c.by.ferry]!;
        legs.push({ line: smooth([...this.pavement(start, run, a.path[0]!), ...a.path]) }, { ferry: c.by.ferry, from: c.by.from });
        // Ashore: up the pier and the path, then on.
        start = b.path[0]!;
        run = [c.cell];
        legs.push({ line: [...b.path].reverse() });
        continue;
      }
      run.push(c.cell);
    }
    const last = legs.at(-1), rest = this.pavement(start, run, to.at);
    if (last && 'line' in last) last.line = smooth([...last.line, ...rest]); else legs.push({ line: smooth(rest) });
    return legs;
  }

  // The line along one side of these street cells, from a to b. The side is the one b is on.
  private pavement(a: Point, cells: number[], b: Point): Point[] {
    if (cells.length < 2) {
      const m = this.middle(cells[0]!), off = this.aside.get(cells[0]!) ?? PAVED;
      const facing = (p: Point) => Math.abs(p.x - m.x) > Math.abs(p.y - m.y) ? 'x' : 'y';
      // Round the corner of the cell, not through its middle, when a and b are on different sides of it.
      return facing(a) === facing(b) || Math.hypot(a.x - b.x, a.y - b.y) < 1 ? [a, b]
        : [a, { x: m.x + Math.sign(facing(a) === 'x' ? a.x - m.x : b.x - m.x) * off, y: m.y + Math.sign(facing(a) === 'y' ? a.y - m.y : b.y - m.y) * off }, b];
    }
    const mid = cells.map(i => this.middle(i)), n = cells.length;
    const way = (i: number) => ({ x: Math.sign(mid[i + 1]!.x - mid[i]!.x), y: Math.sign(mid[i + 1]!.y - mid[i]!.y) });
    const sideOf = (p: Point, m: Point, d: Point) => Math.sign((p.y - m.y) * d.x - (p.x - m.x) * d.y); // 1: right of the way it goes
    const side = sideOf(b, mid[n - 1]!, way(n - 2)) || sideOf(a, mid[0]!, way(0)) || 1;
    const out: Point[] = [a];
    for (let i = 0; i < n; i++) {
      const into = i ? way(i - 1) : way(0), on = i < n - 1 ? way(i) : into, m = mid[i]!, off = this.aside.get(cells[i]!) ?? PAVED;
      if (this.rounds.has(cells[i]!) && i && i < n - 1) { out.push(...this.round(m, into, on, side)); continue; }
      const turned = into.x !== on.x || into.y !== on.y;
      const bay = this.bays.get(cells[i]!);
      if (bay && bay.x === -side * into.y && bay.y === side * into.x) { for (const k of [-1.4, 1.4]) out.push({ x: m.x + bay.x * BAY + into.x * k, y: m.y + bay.y * BAY + into.y * k }); continue; }
      out.push({ x: m.x - side * (into.y + (turned ? on.y : 0)) * off, y: m.y + side * (into.x + (turned ? on.x : 0)) * off });
    }
    // Straight across at each end, never back and forth: drop the first or last corner once it's been passed.
    if (n > 1 && ahead(a, out[1]!, way(0)) < 0) out.splice(1, 1, project(a, out[1]!, way(0)));
    if (ahead(out.at(-1)!, b, way(n - 2)) < 0) out.splice(out.length - 1, 1, project(b, out.at(-1)!, way(n - 2)));
    out.push(b);
    return out;
  }

  // Round the outside of a big roundabout.
  private round(m: Point, into: Point, on: Point, side: number): Point[] {
    const a = Math.atan2(-into.y, -into.x), b = Math.atan2(on.y, on.x), full = Math.PI * 2;
    let sweep = ((b - a) * -side % full + full) % full;
    const inset = 0.36; // where the pavement beside the street meets the ring
    sweep -= 2 * inset;
    const steps = Math.max(2, Math.ceil(sweep / 0.3));
    return Array.from({ length: steps + 1 }, (_, k) => { const t = a - side * (inset + sweep * k / steps); return { x: m.x + Math.cos(t) * ROUND, y: m.y + Math.sin(t) * ROUND }; });
  }
}

const middleOf = (r: Rect): Point => ({ x: (r.x + r.w / 2) * CELL, y: (r.y + r.h / 2) * CELL });
const ahead = (a: Point, b: Point, d: Point) => (b.x - a.x) * d.x + (b.y - a.y) * d.y;
// The point level with p along d, on the line q lies on.
const project = (p: Point, q: Point, d: Point): Point => d.x ? { x: p.x, y: q.y } : { x: q.x, y: p.y };

// Corners rounded off, a point every so often.
export function smooth(line: Point[]): Point[] {
  const sharp = line.filter((p, i) => !i || Math.hypot(p.x - line[i - 1]!.x, p.y - line[i - 1]!.y) > 0.01), out: Point[] = [sharp[0]!];
  const go = (to: Point) => { const from = out.at(-1)!, d = Math.hypot(to.x - from.x, to.y - from.y), n = Math.ceil(d / 0.5); for (let k = 1; k <= n; k++) out.push({ x: from.x + (to.x - from.x) * k / n, y: from.y + (to.y - from.y) * k / n }); };
  for (let i = 1; i < sharp.length - 1; i++) {
    const a = sharp[i - 1]!, b = sharp[i]!, c = sharp[i + 1]!, ab = Math.hypot(a.x - b.x, a.y - b.y), bc = Math.hypot(c.x - b.x, c.y - b.y), r = Math.min(0.5, ab / 2, bc / 2);
    const p = { x: b.x + (a.x - b.x) / ab * r, y: b.y + (a.y - b.y) / ab * r }, q = { x: b.x + (c.x - b.x) / bc * r, y: b.y + (c.y - b.y) / bc * r };
    go(p);
    for (let k = 1, n = Math.ceil(r / TIGHT); k <= n; k++) { const t = k / n, u = 1 - t; out.push({ x: u * u * p.x + 2 * u * t * b.x + t * t * q.x, y: u * u * p.y + 2 * u * t * b.y + t * t * q.y }); }
  }
  if (sharp.length > 1) go(sharp.at(-1)!);
  return out;
}
