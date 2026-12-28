// What has no model but is built here, shape by shape: the bridges over rivers and out of the town, the harbour, the depot
// and the fences round yards. What is under the deck or the quay goes down past the water's surface: so the water looks lower than the land.
import { CELL } from '../../shared/city/planGrid.ts';
import { harbourTile, pavedOf, type Harbour } from '../../shared/harbour.ts';
import type { Dir } from '../../shared/masterPlan.ts';
import { seaBridgeKey } from '../../shared/city/seaBridges.ts';
import { crossingKey, type Bend, type Crossing, type Stretch } from '../../shared/modernBridges.ts';
import { DOCK_LOOKS } from '../../shared/modernLooks.ts';
import { noise } from '../../shared/noise.ts';
import { layOutPlot, type Base } from '../../shared/plotLayout.ts';
import type { Terrain } from '../../shared/terrain.ts';
import type { Point } from '../../shared/town.ts';
import { STONE } from '../harbour.ts';
import { lighten, shade } from '../iso.ts';
import type { Work } from '../city/growth.ts';
import { tilesOf, type World } from '../city/side.ts';
import { UP_PX } from '../city/turn.ts';
import { flyover, railBridge } from './raised.ts';
import { Shape } from './solids.ts';

type Dot = readonly [number, number, number];
export type Bulb = { x: number; y: number; z: number; size: number; colour: number; bright: number }; // in tiles, and pixels up; size: of its glow, in pixels
export type Drawn = { solid: Shape; clear: Shape; bulbs: Bulb[]; cranes: Crane[]; more: { model: string; x: number; y: number; turn: number; id?: string }[]; apart: Map<string, { solid: Shape; clear: Shape }> }; // more: models it has too; apart: what a crew works on, by work, and what it takes the place of ('was:')
export type Crane = { x: number; z: number; out: { x: number; y: number }; scale: number }; // in cells; out: over the water
const WIDE = 48 * Math.SQRT2; // pixels across a cell
export const at = (x: number, y: number, z: number): Dot => [x / CELL, z / UP_PX, y / CELL]; // tiles, and pixels up
export const wide = (pixels: number) => pixels / WIDE;

export function drawnOf({ view, scenery, terrain }: Pick<World, 'view' | 'scenery' | 'terrain'>, baseOf: (key: string) => Base, works: ReadonlyMap<string, Work> = new Map()): Drawn {
  const out: Drawn = { solid: new Shape(), clear: new Shape(), bulbs: [], cranes: [], more: [], apart: new Map() };
  // Unfinished, its lamps and cranes aren't there yet.
  const into = (id: string, old = false): Drawn => { if (!old && !works.has(id)) return out; const own = { solid: new Shape(), clear: new Shape() }; out.apart.set(old ? 'was:' + id : id, own); return { ...out, ...own, bulbs: [], cranes: [] }; };
  const onto = new Map(scenery.bridges.map(b => [b, into('bridge:' + crossingKey(b))]));
  for (const [b, to] of onto) new Bridge(b, terrain, view, to).draw();
  carry(scenery, terrain, view.cols, out, b => onto.get(b)!);
  for (const b of scenery.bends) bend(b, terrain, out);
  for (const f of scenery.flyovers) flyover(f, out);
  for (const b of scenery.seaBridges) railBridge(b, into(seaBridgeKey(b)));
  if (scenery.harbour) harbour(scenery.harbour, terrain, into('harbour'), baseOf);
  for (const [id, w] of works) {
    if (w.span?.was) railBridge(w.span.was, into(id, true));
    if (id === 'harbour' && w.old?.harbour) harbour(w.old.harbour, terrain, into(id, true), baseOf);
  }
  for (const s of view.sites) if (s.use === 'depot' || s.use === 'yard') {
    // The gate is where its street cell's middle meets the plot.
    const [dx, dy] = { N: [0, 1], S: [0, -1], W: [1, 0], E: [-1, 0] }[s.front] as [number, number], r = tilesOf(s.rect), gate = { x: s.door % view.cols * CELL + 1 + dx * 2, y: Math.floor(s.door / view.cols) * CELL + 1 + dy * 2 };
    const to = works.get(s.id)?.kind === 'new' ? into(s.id) : out, n = out.more.length;
    if (s.use === 'depot') depot(r, s.front, gate, to); else fence(r, gate, to.solid);
    for (const m of out.more.slice(n)) m.id = s.id;
  }
  return out;
}

// ---------- bridges ----------

// The road over a bridge is the street's own (its models, on the ground's level): here is what carries it, as wide as it is.
const LIFT = 0.02 * UP_PX, DEEP = { big: 26, small: 15 }, HALF = CELL / 2, THICK = { big: 5, small: 3.5 }, FINE = 6, PAVEMENT = 0.3; // LIFT: up to the top of its pavements
const CONCRETE = 0xc4c0b6, ASPHALT = 0x6b6967, KERB = 0xb9b7af, MARKING = 0xf1efe4, RAIL = 0xdadde0, WATER = 0x14283a;

// Places are along its line (0.5 is the middle of its first tile), across it from the middle, in tiles, and pixels up.
class Bridge {
  private readonly c: Crossing; private readonly terrain: Terrain; private readonly map: { width: number; height: number }; private readonly out: Drawn;
  private readonly d: Point; private readonly n: Point; private readonly half: number; private readonly deep: number; private readonly thick: number;
  private readonly edge: number; // the first tile of the line off the map

  constructor(c: Crossing, terrain: Terrain, map: { width: number; height: number }, out: Drawn) {
    this.c = c; this.terrain = terrain; this.map = map; this.out = out;
    this.d = { x: c.line[1]!.x - c.line[0]!.x, y: c.line[1]!.y - c.line[0]!.y }; this.n = { x: -this.d.y, y: this.d.x };
    const size = c.wide ? 'big' : 'small'; this.half = HALF; this.deep = DEEP[size]; this.thick = THICK[size];
    const off = c.line.findIndex(p => !this.onMap(p.x, p.y)); this.edge = off < 0 ? c.line.length : off;
  }
  private onMap(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.map.width && y < this.map.height; }

  draw(): void {
    for (const s of this.c.stretches) {
      this.deck(s);
      if (s.kind === 'beam' || s.kind === 'viaduct' || s.kind === 'truss') this.columns(s);
      if (s.kind === 'boxGirder') for (const a of s.piers) if (this.water(a)) { const top = LIFT - (this.c.wide ? 11 : 7); this.box(a - 0.35, a + 0.35, -this.half + 0.35, this.half - 0.35, -this.deep, top, CONCRETE); this.box(a - 0.45, a + 0.45, -this.half + 0.25, this.half - 0.25, top - 3, top, shade(CONCRETE, 0.92)); this.foam(a); }
      if (s.kind === 'deckArch') this.deckArch(s);
      if (s.kind === 'tiedArch') this.tiedArch(s);
      if (s.kind === 'truss') this.truss(s);
      if (s.kind === 'stayed') this.stayed(s);
      if (s.kind === 'suspension') this.suspension(s);
    }
    if (this.c.wide && this.c.stretches.length) for (let a = this.c.stretches[0]!.from + 1; a < this.c.stretches.at(-1)!.to; a += 3) for (const side of [-1, 1]) {
      const c = side * (this.half - 0.06), inner = c - side * 0.3;
      this.line(a, c, LIFT + 3, a, c, LIFT + 15, 1.2, 0x5c6168); this.line(a, c, LIFT + 15, a, inner, LIFT + 15.5, 1.2, 0x5c6168); this.line(a, inner - 0.04, LIFT + 15, a, inner + 0.04, LIFT + 15, 1.6, 0xfff1c2);
      this.bulb(a, inner, LIFT + 15, 32, 0xffd98a);
    }
  }

  // Past the map's edge no street lies: its road is drawn here, into the haze.
  private deck(s: Stretch): void {
    const h = this.half, { edge, down } = sideOf(this.c, s);
    for (let k = Math.max(this.edge, Math.floor(s.from)); k < Math.ceil(s.to); k++) {
      const a0 = k, a1 = Math.min(k + 1, s.to);
      for (const side of [-1, 1]) {
        const wall = (z0: number, z1: number, colour: number, solid?: number) => this.face([[a0, side * h, z1], [a1, side * h, z1], [a1, side * h, z0], [a0, side * h, z0]], colour, k, side > 0, solid);
        wall(-this.deep, LIFT - down, WATER, UNDER); wall(LIFT - down + 1.2, LIFT, edge); wall(LIFT - down, LIFT - down + 1.2, shade(edge, 0.75));
        wall(LIFT + RAILS[0][0] - 0.6, LIFT + RAILS[0][0] + 0.6, RAIL); // its railing
      }
      const flat = (c0: number, c1: number, up: number, colour: number) => this.face([[a0, c0, LIFT + up], [a0, c1, LIFT + up], [a1, c1, LIFT + up], [a1, c0, LIFT + up]], colour, k, false);
      flat(-h, -h + PAVEMENT, 0, KERB); flat(h - PAVEMENT, h, 0, KERB); flat(-h + PAVEMENT, h - PAVEMENT, -LIFT / 2, ASPHALT); flat(-0.03, 0.03, -LIFT / 2 + 0.2, MARKING);
    }
  }

  private columns(s: Stretch): void {
    const top = LIFT - this.thick, { half: h, deep } = this;
    for (const a of s.piers) if (this.water(a)) {
      if (this.c.wide) { for (const c of [-0.6, 0.6]) this.box(a - 0.22, a + 0.22, c - 0.22, c + 0.22, -deep, top, CONCRETE); this.box(a - 0.28, a + 0.28, -h + 0.1, h - 0.1, top - 4, top, shade(CONCRETE, 0.95)); }
      else this.box(a - 0.13, a + 0.13, -h + 0.15, h - 0.15, -deep, top, CONCRETE);
      this.foam(a);
    }
  }
  private deckArch(s: Stretch): void {
    const [a0, a1] = s.towers as [number, number], mid = (a0 + a1) / 2, span = (a1 - a0) / 2, bottom = -this.deep * 0.6, top = LIFT - this.thick, z = (a: number) => bottom + (top - 1 - bottom) * Math.sqrt(Math.max(0, 1 - ((a - mid) / span) ** 2)), h = this.half + 0.03;
    // Only on a side where its feet stand in open water, not on a bank.
    for (const side of [-1, 1]) if ([a0, a1].every(a => [0.4, 0.9, 1.3].every(d => this.wetAt(a, side * (h + d))))) for (let p = a0; p < a1 - 1e-6; p += 1 / FINE) {
      const q = Math.min(a1, p + 1 / FINE), k = Math.floor(p), zp = z(p), zq = z(q);
      this.face([[p, side * h, zp - 3.5], [q, side * h, zq - 3.5], [q, side * h, zq], [p, side * h, zp]], CONCRETE, k, side < 0);
      this.face([[p, side * h, zp], [q, side * h, zq], [q, side * h, top], [p, side * h, top]], shade(CONCRETE, 0.9), k, side < 0);
    }
  }
  private tiedArch(s: Stretch): void {
    const [a0, a1] = s.towers as [number, number], mid = (a0 + a1) / 2, span = (a1 - a0) / 2, paint = this.c.paint, z = (a: number) => LIFT + s.high * Math.max(0, 1 - ((a - mid) / span) ** 2), c = (a: number, side: number) => side * (this.half + 0.05 - 0.25 * (z(a) - LIFT) / s.high);
    for (const side of [-1, 1]) {
      for (let p = a0; p < a1 - 1e-6; p += 1 / FINE) { const q = Math.min(a1, p + 1 / FINE); this.line(p, c(p, side), z(p), q, c(q, side), z(q), this.c.wide ? 3.2 : 2.2, paint); }
      for (let a = a0 + 0.5; a < a1; a += 0.5) this.line(a, c(a, side), z(a), a, side * this.half, LIFT, 0.8, shade(paint, 0.8));
    }
    for (let a = a0 + span * 0.4; a <= a1 - span * 0.4 + 0.01; a += Math.max(1, span * 0.3)) this.line(a, c(a, -1), z(a), a, c(a, 1), z(a), 1.6, shade(paint, 0.9));
    for (const a of [a0, a1]) this.footing(a, 0.4, 0.2, 0.92);
  }
  private truss(s: Stretch): void {
    const ends = [s.from, ...s.piers, s.to], top = LIFT + s.high, w = this.c.wide ? 2 : 1.5, paint = this.c.paint;
    for (let i = 0; i + 1 < ends.length; i++) {
      const p = ends[i]! + 0.1, q = ends[i + 1]! - 0.1, n = Math.max(2, Math.round((q - p) / 0.9)), at = (k: number) => p + (q - p) * k / n;
      for (const side of [-1, 1]) {
        const c = side * (this.half + 0.04), bar = (a: number, z: number, b: number, y: number, thick: number) => this.line(a, c, z, b, c, y, thick, paint);
        bar(at(1), top, at(n - 1), top, w + 0.6); bar(p, LIFT, at(1), top, w); bar(at(n - 1), top, q, LIFT, w);
        for (let k = 1; k < n; k++) { bar(at(k), LIFT, at(k), top, w * 0.6); if (k + 1 < n) bar(at(k), k % 2 ? top : LIFT, at(k + 1), k % 2 ? LIFT : top, w * 0.6); }
      }
      for (let k = 1; k < n; k += 2) this.line(at(k), -this.half, top, at(k), this.half, top, 1.2, shade(paint, 0.9));
    }
  }
  private stayed(s: Stretch): void {
    const { pylon: shape, wide: big } = this.c, h = this.half, top = LIFT + s.high, reach = s.towers.length > 1 ? (s.towers[1]! - s.towers[0]!) / 2 : (s.to - s.from) / 2, w = big ? 0.2 : 0.13, colour = big ? CONCRETE : lighten(CONCRETE, 0.1), low = LIFT - this.thick;
    for (const t of s.towers) {
      this.footing(t, 0.45, 0.35, 0.9);
      if (shape === 'mast') this.box(t - w, t + w, -w, w, LIFT, top, colour);
      else for (const side of [-1, 1]) {
        const foot = side * (h + (shape === 'a' ? 0.45 : 0.15)), ring = (c: number, z: number) => [[-w, w], [w, w], [w, -w], [-w, -w]].map(([a, b]) => this.at(t + a!, c + b!, z));
        if (shape === 'h') this.box(t - w, t + w, foot - w, foot + w, low, top, colour); else this.out.solid.block(ring(foot, low), ring(side * 0.1, top), CONCRETE);
      }
      if (shape === 'a') this.box(t - w, t + w, -w * 1.6, w * 1.6, top - 2, top + 6, colour);
      if (shape === 'h') for (const z of [top - 8, LIFT + (top - LIFT) * 0.45]) this.box(t - w * 0.8, t + w * 0.8, -h - 0.15, h + 0.15, z, z + 4.5, shade(colour, 0.92));
      this.beacon(t, 0, shape === 'mast' ? top : top + 2);
      const n = Math.max(3, Math.round(reach / 0.8));
      for (let k = 1; k <= n; k++) for (const way of [-1, 1]) {
        const a = t + way * (reach - 0.3) * (k / n), hold = top - s.high * 0.28 * (1 - k / n) - 4;
        if (a > s.from && a < s.to) for (const side of shape === 'mast' ? [0] : [-1, 1]) this.line(t, shape === 'h' ? side * (h + 0.12) : 0, hold, a, side * (h - 0.05), LIFT + 0.5, 0.7, 0xe9e9e4);
      }
    }
    for (const a of s.piers) this.footing(a, 0.4, 0.2, 0.92);
  }
  private suspension(s: Stretch): void {
    const [t0, t1] = s.towers as [number, number], h = this.half, top = LIFT + s.high, low = LIFT + 5, { paint, wide: big } = this.c, w = big ? 0.22 : 0.15, colour = paint === 0xe8e6df || paint === 0x8c98a6 ? CONCRETE : paint;
    const hangs = (a: number): number => a <= t0 ? LIFT + 3 + (top - LIFT - 3) * ((a - s.from) / (t0 - s.from)) ** 1.3 : a >= t1 ? LIFT + 3 + (top - LIFT - 3) * ((s.to - a) / (s.to - t1)) ** 1.3 : low + (top - low) * ((a - (t0 + t1) / 2) / ((t1 - t0) / 2)) ** 2;
    for (const side of [-1, 1]) {
      const c = side * (h + 0.08);
      for (let p = s.from + 0.3; p < s.to - 0.3 - 1e-6; p += 1 / FINE) { const q = Math.min(s.to - 0.3, p + 1 / FINE); this.line(p, c, hangs(p), q, c, hangs(q), big ? 2.2 : 1.6, paint); }
      for (let a = Math.ceil((s.from + 0.6) * 2) / 2; a < s.to - 0.6; a += 0.5) if (Math.abs(a - t0) >= 0.3 && Math.abs(a - t1) >= 0.3) this.line(a, c, hangs(a), a, side * (h - 0.03), LIFT, 0.6, shade(paint, 0.7));
      for (const a of [s.from + 0.3, s.to - 0.3]) if (Math.floor(a) < this.c.line.length) this.box(a - 0.4, a + 0.4, side * h - 0.25, side * h + 0.25, LIFT - this.thick, LIFT + 6, shade(CONCRETE, 0.95));
    }
    for (const t of [t0, t1]) {
      this.footing(t, 0.5, 0.4, 0.9);
      for (const side of [-1, 1]) { const c = side * (h + 0.08); this.box(t - w, t + w, c - w, c + w, LIFT - this.thick, top + 4, colour); this.beacon(t, c, top + 5); }
      for (const z of [LIFT + (top - LIFT) * 0.55, top - 2]) this.box(t - w * 0.7, t + w * 0.7, -h, h, z, z + 5, shade(colour, 0.9));
    }
  }
  private footing(a: number, long: number, more: number, dark: number): void { if (!this.water(a)) return; this.box(a - long, a + long, -this.half - more, this.half + more, -this.deep, LIFT - this.thick, shade(CONCRETE, dark)); this.foam(a); }
  private beacon(a: number, c: number, z: number): void { this.line(a, c, z - 1.4, a, c, z + 1.4, 2.4, 0xb8322a); this.bulb(a, c, z, 14, 0xff4a3a); }
  private bulb(a: number, c: number, z: number, size: number, colour: number): void { const { u, v } = this.place(a, c); if (Math.floor(a) < this.edge) this.out.bulbs.push({ x: u, y: v, z, size, colour, bright: 0.9 }); }

  // ---------- how it is drawn ----------

  private tile(k: number): Point { const { line } = this.c, last = line.length - 1; return k <= last && k >= 0 ? line[k]! : { x: line[last]!.x + this.d.x * (k - last), y: line[last]!.y + this.d.y * (k - last) }; }
  private place(a: number, c: number): { u: number; v: number } { const o = this.c.line[0]!; return { u: o.x + 0.5 + this.d.x * (a - 0.5) + this.n.x * c, v: o.y + 0.5 + this.d.y * (a - 0.5) + this.n.y * c }; }
  private at(a: number, c: number, z: number): Dot { const { u, v } = this.place(a, c); return at(u, v, z); }
  private wetAt(a: number, c: number): boolean { const { u, v } = this.place(a, c), x = Math.floor(u), y = Math.floor(v); return !this.onMap(x, y) || this.terrain.isWater(x, y); }
  // Is there water on both sides of it here?
  private water(a: number): boolean { return [-1, 1].every(side => this.wetAt(a, side * (this.half + 1))); }
  // Past the map's edge it fades into the haze.
  private into(k: number): { shape: Shape; solid: number } { const far = k - this.edge + 1; return far <= 0 ? { shape: this.out.solid, solid: 255 } : { shape: this.out.clear, solid: 255 * Math.max(0, 1 - far / (this.c.line.length - this.edge + 1)) }; }
  private face(dots: [number, number, number][], colour: number, k: number, back: boolean, thin?: number): void {
    const { shape, solid } = this.into(k), d = dots.map(p => this.at(...p)); if (back) d.reverse();
    (thin ? this.out.clear : shape).quad(d[0]!, d[1]!, d[2]!, d[3]!, colour, false, undefined, thin ? thin * solid / 255 : solid);
  }
  private box(a0: number, a1: number, c0: number, c1: number, z0: number, z1: number, colour: number): void {
    if (Math.floor(a0) >= this.edge + 3) return; // far out in the haze
    const ring = (z: number) => [[a0, c1], [a1, c1], [a1, c0], [a0, c0]].map(([a, c]) => this.at(a!, c!, z));
    this.out.solid.block(ring(z0), ring(z1), colour);
  }
  private line(a0: number, c0: number, z0: number, a1: number, c1: number, z1: number, width: number, colour: number): void { if (Math.min(a0, a1) < this.edge + 3) this.out.solid.bar(this.at(a0, c0, z0), this.at(a1, c1, z1), wide(width), colour); }
  private foam(a: number): void { if (Math.floor(a) >= this.edge) return; const { u, v } = this.place(a, 0), r = this.c.wide ? 1 : 0.8; disc(this.out.clear, u, v, -this.deep, r, 0xe8f6fa, 80); }
}

const RAILS = [[4, 1.2, RAIL], [2, 0.8, shade(RAIL, 0.8)]] as const, UNDER = 150; // up, how thick, colour; and how dark it is under a deck
type Side = { edge: number; down: number; deep: number; to: Drawn };
function sideOf(c: Crossing, s?: Stretch): { edge: number; down: number } {
  const kind = s?.kind;
  return { edge: kind === 'boxGirder' ? c.paint : kind === 'tiedArch' || kind === 'truss' ? shade(c.paint, 0.8) : CONCRETE, down: kind === 'boxGirder' ? c.wide ? 11 : 7 : THICK[c.wide ? 'big' : 'small'] };
}

const STEPS: Record<Dir, Point> = { N: { x: 0, y: -1 }, E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 } }, PART = 1 / 4; // tiles to a piece of an edge

// The outer edges of a street's cell, from its middle: where no street goes on. Round where it turns.
function edgesOf(links: ReadonlySet<Dir>): Point[][] {
  const h = HALF, [p, q] = [...links].map(d => STEPS[d]) as [Point | undefined, Point | undefined], arc = (n: number, f: (t: number) => Point) => Array.from({ length: n + 1 }, (_, k) => f(k / n));
  if (links.size === 2 && p && q && p.x * q.x + p.y * q.y === 0) return [arc(18, k => { const t = k * Math.PI / 2; return { x: (p.x + q.x) * h - p.x * Math.sin(t) * 2 * h - q.x * Math.cos(t) * 2 * h, y: (p.y + q.y) * h - p.y * Math.sin(t) * 2 * h - q.y * Math.cos(t) * 2 * h }; })];
  if (links.size === 1 && p) { // a dead end: along one side, round, and back
    const side = (c: number) => arc(6, k => ({ x: p.x * h * (1 - k) - p.y * c * h, y: p.y * h * (1 - k) + p.x * c * h }));
    return [[...side(1), ...arc(18, k => ({ x: -p.x * Math.sin(k * Math.PI) * h - p.y * Math.cos(k * Math.PI) * h, y: -p.y * Math.sin(k * Math.PI) * h + p.x * Math.cos(k * Math.PI) * h })).slice(1, -1), ...side(-1).reverse()]];
  }
  return (Object.keys(STEPS) as Dir[]).filter(d => !links.has(d)).map(d => { const o = STEPS[d], n = CELL / PART; return arc(n, k => ({ x: o.x * h - o.y * (k - 0.5) * CELL, y: o.y * h + o.x * (k - 0.5) * CELL })); });
}

// What holds a street up over water, all along its edges: a beam, the dark under it and a railing, with a stone post where it comes to land.
function carry(scenery: World['scenery'], terrain: Terrain, cols: number, plain: Drawn, into: (c: Crossing) => Drawn): void {
  const index = (x: number, y: number) => y * cols + x, styles = new Map<number, Side>(), own: Side = { edge: CONCRETE, down: THICK.small, deep: DEEP.small, to: plain };
  const streets = new Set(scenery.streets.map(s => index(s.cx, s.cy))), off = new Set([...scenery.flyovers.flatMap(f => f.cells), ...scenery.railCells]), quay = scenery.harbour ? pavedOf(scenery.harbour, true) : new Set<string>();
  for (const c of scenery.bridges) { const to = into(c); c.line.forEach((p, k) => { if (k < c.wet[0] || k > c.wet[1]) return; const i = index(Math.floor(p.x / CELL), Math.floor(p.y / CELL)); if (!styles.has(i)) styles.set(i, { ...sideOf(c, c.stretches.find(s => k + 0.5 >= s.from && k + 0.5 <= s.to)), deep: DEEP[c.wide ? 'big' : 'small'], to }); }); }
  const wet = (x: number, y: number) => !terrain.isHill(Math.floor(x), Math.floor(y)) && terrain.waterAt(x, y) > 0 && !quay.has(Math.floor(x) + ',' + Math.floor(y));
  // How far down one sees under it here: all the way over open water, less and less towards a bank.
  const seen = (x: number, y: number, nx: number, ny: number, far: number) => { // far: how many tiles out it shows, at its deepest
    let least = 1;
    for (const [c, d] of [[1, 0], [Math.SQRT1_2, Math.SQRT1_2], [Math.SQRT1_2, -Math.SQRT1_2]] as const) for (let k = 1; k <= 16; k++) if (!wet(x + (nx * c - ny * d) * k / 16 * far, y + (ny * c + nx * d) * k / 16 * far)) { least = Math.min(least, (k - 1) / 16); break; }
    return least;
  };
  // It gets deeper only slowly along the edges, from one street cell to the next too, so a bank or a sandbank gives a slope, not a jag.
  const shown = new Map<string, number>(), spot = (x: number, y: number) => Math.round(x * 50) + ',' + Math.round(y * 50), slopes: [string, string, number][] = [];
  const under = (line: Point[], mx: number, my: number, deep: number): void => line.forEach((p, k) => {
    const a = line[Math.max(0, k - 1)]!, b = line[Math.min(line.length - 1, k + 1)]!, long = Math.hypot(b.x - a.x, b.y - a.y) || 1, tx = (b.x - a.x) / long, ty = (b.y - a.y) / long, side = ty * p.x - tx * p.y < 0 ? -1 : 1, nx = ty * side, ny = -tx * side, x = mx + p.x, y = my + p.y, key = spot(x, y);
    shown.set(key, Math.min(shown.get(key) ?? 1, wet(x + nx * 0.15, y + ny * 0.15) ? seen(x, y, nx, ny, deep / 10) : 0));
    if (k) slopes.push([spot(mx + a.x, my + a.y), key, Math.hypot(p.x - a.x, p.y - a.y) / (deep / 8 + 0.5)]);
  });
  const draw: (() => void)[] = [], drawn = new Map<string, number>(), ends = new Map<string, { x: number; y: number; deep: number; to: Drawn; n: number }>();
  for (const s of scenery.streets) {
    const i = index(s.cx, s.cy), mx = s.cx * CELL + HALF, my = s.cy * CELL + HALF;
    if (off.has(i) || s.surface === 'gravel' || ![-1.25, -0.5, 0.5, 1.25].some(a => [-1.25, -0.5, 0.5, 1.25].some(b => wet(mx + a, my + b)))) continue;
    const { edge, down, deep, to: { solid, clear } } = styles.get(i) ?? own, to = (styles.get(i) ?? own).to;
    for (const line of edgesOf(s.links)) {
      const parts = line.slice(1).map((b, k) => {
        const a = line[k]!, x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, long = Math.hypot(b.x - a.x, b.y - a.y) || 1; let nx = (b.y - a.y) / long, ny = -(b.x - a.x) / long; if (nx * x + ny * y < 0) { nx = -nx; ny = -ny; }
        const ox = mx + x + nx * 0.15, oy = my + y + ny * 0.15, next = index(Math.floor(ox / CELL), Math.floor(oy / CELL));
        return { a, b, nx, ny, on: wet(ox, oy) && (next === i || !streets.has(next)) };
      });
      const on = parts.map(({ on }, k) => on || !!parts[k - 1]?.on || !!parts[k + 1]?.on); // on to the land a little
      if (!on.includes(true)) continue;
      under(line, mx, my, deep);
      parts.forEach(({ a, b }, k) => { if (on[k]) for (const e of [a, b]) { const key = spot(mx + e.x, my + e.y); drawn.set(key, (drawn.get(key) ?? 0) + 1); } });
      draw.push(() => parts.forEach(({ a, b, nx, ny }, k) => {
        if (!on[k]) return;
        const x0 = mx + a.x, y0 = my + a.y, x1 = mx + b.x, y1 = my + b.y, turned = (b.x - a.x) * ny - (b.y - a.y) * nx > 0; // which way round its outside is seen
        const wall = (z0: number, z1: number, colour: number, shape = solid, thin?: number, z2 = z0) => { const d = [at(x0, y0, z1), at(x1, y1, z1), at(x1, y1, z2), at(x0, y0, z0)]; if (turned) d.reverse(); shape.quad(d[0]!, d[1]!, d[2]!, d[3]!, colour, false, undefined, thin); };
        const inside = (px: number, py: number): Point => ({ x: px - nx * 0.06, y: py - ny * 0.06 }), p = inside(x0, y0), q = inside(x1, y1);
        const low = LIFT - down, depth = (n: string) => low - (deep + low) * shown.get(n)!;
        wall(depth(spot(x0, y0)), low, WATER, clear, UNDER, depth(spot(x1, y1))); wall(low + 1.2, LIFT, edge); wall(low, low + 1.2, shade(edge, 0.75));
        for (const [z, w, hue] of RAILS) solid.bar(at(p.x, p.y, LIFT + z), at(q.x, q.y, LIFT + z), wide(w), hue);
        if (k % 2 === 0) solid.bar(at(p.x, p.y, LIFT), at(p.x, p.y, LIFT + RAILS[0][0]), wide(0.8), shade(RAIL, 0.75));
        for (const e of [{ x: x0, y: y0 }, { x: x1, y: y1 }]) { const key = Math.round(e.x * 50) + ',' + Math.round(e.y * 50), had = ends.get(key); if (had) had.n++; else ends.set(key, { x: e.x - nx * 0.12, y: e.y - ny * 0.12, deep, to, n: 1 }); }
      }));
    }
  }
  const edge = (p: number, most: number) => p < 0.5 || p > most - 0.5; // there the road goes on out of the picture
  for (const [key, n] of drawn) if (n === 1) { const [x, y] = key.split(',').map(v => +v / 50) as [number, number]; if (!edge(x, terrain.width) && !edge(y, terrain.height)) shown.set(key, 0); } // nothing under its two ends
  for (let more = true; more;) { more = false; for (const [a, b, up] of slopes) { const p = shown.get(a)!, q = shown.get(b)!; if (p > q + up + 1e-6) { shown.set(a, q + up); more = true; } else if (q > p + up + 1e-6) { shown.set(b, p + up); more = true; } } }
  for (const f of draw) f();
  for (const e of ends.values()) if (e.n === 1 && !edge(e.x, terrain.width) && !edge(e.y, terrain.height)) { const r = 0.16 / CELL; e.to.solid.box(e.x / CELL - r, -2 / UP_PX, e.y / CELL - r, e.x / CELL + r, (LIFT + RAILS[0][0] + 1.5) / UP_PX, e.y / CELL + r, CONCRETE); }
}

// Under a corner over water: a pier across it, square to the road.
function bend({ x, y, arms: [p, q], wide: big }: Bend, terrain: Terrain, { solid, clear }: Drawn): void {
  const size = big ? 'big' : 'small', low = LIFT - THICK[size], out = Math.SQRT1_2, dx = -(p.x + q.x) * out, dy = -(p.y + q.y) * out; // towards its outer edge
  const mx = x + (p.x + q.x) * HALF + dx * HALF, my = y + (p.y + q.y) * HALF + dy * HALF, wet = (far: number) => terrain.waterAt(mx + dx * far, my + dy * far) > 0;
  if (![0.3, 0.8, 1.3].every(d => wet(HALF + d)) || !wet(-HALF + 0.3)) return;
  const ring = (z: number) => [[-0.13, HALF - 0.2], [0.13, HALF - 0.2], [0.13, -HALF + 0.5], [-0.13, -HALF + 0.5]].map(([a, c]) => at(mx + dx * c! - dy * a!, my + dy * c! + dx * a!, z));
  solid.block(ring(-DEEP[size]), ring(low), CONCRETE);
  disc(clear, mx, my, -DEEP[size], big ? 1 : 0.8, 0xe8f6fa, 80);
}

function disc(s: Shape, x: number, y: number, z: number, r: number, colour: number, solid: number): void {
  const n = 14, dot = (i: number) => at(x + Math.cos(i / n * Math.PI * 2) * r, y - Math.sin(i / n * Math.PI * 2) * r, z);
  for (let i = 0; i < n; i++) s.tri(at(x, y, z), dot(i), dot(i + 1), colour, undefined, solid);
}

// ---------- the harbour ----------

const WALL = 9;
function harbour(h: Harbour, terrain: Terrain, { solid, clear, bulbs, cranes }: Drawn, baseOf: (key: string) => Base): void {
  const stone = shade(STONE[terrain.biome], h.design.tone), key = (p: Point) => `${p.x},${p.y}`, paved = new Set([...pavedOf(h, true)].filter(k => { const [x, y] = k.split(',').map(Number) as [number, number]; return !terrain.isHill(x, y); })), timber = new Set<string>(), pier = new Set(h.pier.map(key));
  if (h.design.wood) for (const { j, length } of h.piers.slice(1)) for (let k = 2; k <= length; k++) timber.add(key(harbourTile(h, k, j)));
  const wet = (x: number, y: number) => terrain.isWater(x, y) && !paved.has(`${x},${y}`) && !pier.has(`${x},${y}`), flat = (x0: number, y0: number, x1: number, y1: number, z: number, colour: number) => solid.quad(at(x0, y1, z), at(x1, y1, z), at(x1, y0, z), at(x0, y0, z), colour);
  for (const k of paved) {
    const [x, y] = k.split(',').map(Number) as [number, number], wood = timber.has(k);
    if (wood) for (let n = 0; n < 4; n++) { const a = n / 4, b = (n + 0.9) / 4, hue = shade(0xa9835a, 0.84 + noise(x * 4 + n, y * 4 + n, 62) * 0.26); if (h.out.x) flat(x + a, y, x + b, y + 1, 0.3, hue); else flat(x, y + a, x + 1, y + b, 0.3, hue); }
    else { const e = 0.022, hue = shade(stone, 0.9 + noise(x, y, 61) * 0.12), line = shade(stone, 0.78); flat(x + e, y + e, x + 1 - e, y + 1 - e, 0.3, hue); flat(x, y, x + 1, y + e, 0.3, line); flat(x, y + 1 - e, x + 1, y + 1, 0.3, line); flat(x, y + e, x + e, y + 1 - e, 0.3, line); flat(x + 1 - e, y + e, x + 1, y + 1 - e, 0.3, line); }
    if (!terrain.isWater(x, y)) continue; // on land, no wall
    for (const [dx, dy, a, b] of [[1, 0, [x + 1, y + 1], [x + 1, y]], [0, 1, [x, y + 1], [x + 1, y + 1]], [-1, 0, [x, y], [x, y + 1]], [0, -1, [x + 1, y], [x, y]]] as const) {
      if (!wet(x + dx, y + dy)) continue;
      const wall = (z0: number, z1: number, colour: number, s = solid, thin?: number) => s.quad(at(a[0], a[1], z1), at(b[0], b[1], z1), at(b[0], b[1], z0), at(a[0], a[1], z0), colour, false, undefined, thin);
      if (wood) { // a beam, and piles with water between them
        wall(0.3, -2.6, 0x6f5135); wall(-2.6, -WALL, 0x10222f, clear, 115);
        for (const t of [0.15, 0.85]) solid.bar(at(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, -WALL - 1), at(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0), wide(2.4), 0x5d442d);
      } else { wall(0.3, -4.1, shade(stone, 0.86)); wall(-4.1, -4.9, shade(stone, 0.66)); wall(-4.9, -WALL + 2.5, shade(stone, 0.82)); wall(-WALL + 2.5, -WALL, 0x3f4a3a); }
    }
  }
  const spot = (k: number, j: number) => ({ x: h.landing.x + 0.5 + h.out.x * k + h.across.x * j, y: h.landing.y + 0.5 + h.out.y * k + h.across.y * j }), post = (p: Point, z0: number, z1: number, r0: number, r1: number, colour: number, sides?: number) => solid.post(p.x / CELL, p.y / CELL, z0 / UP_PX, z1 / UP_PX, wide(r0), wide(r1), colour, sides);
  for (const { j, length } of h.piers) {
    for (let k = 2; k <= length; k += 2) for (const side of [-0.42, 0.42]) { const p = spot(k, j + side); post(p, 0, 4, 2.5, 2.5, 0x2f3338); post(p, 4, 5, 3, 2.6, 0x4a5058); }
    const p = spot(length, j + 0.35); post(p, 0, 22, 0.8, 0.8, 0x2f3338, 4); post(p, 22, 26, 2, 2, 0xffe49a, 4); post(p, 26, 27, 2.4, 1.4, 0x2f3338, 4); bulbs.push({ ...p, z: 24, size: 40, colour: 0xffd27a, bright: 0.9 });
  }
  for (const { j, length } of h.moles) {
    const boulder = (k: number, off: number) => {
      const p = spot(k, off), luck = (salt: number) => noise(Math.round(p.x * 8), Math.round(p.y * 8), salt), w = (8 + luck(64) * 5) / 2, hue = shade(stone, 0.6 + luck(65) * 0.25), q = { x: p.x + (luck(63) - 0.5) * 0.09, y: p.y + (luck(66) - 0.5) * 0.09 };
      post(q, -5, 0.5, w, w * 0.95, shade(hue, 0.75), 7); post(q, 0.5, 3.4, w * 0.95, w * 0.62, hue, 7); post(q, 3.4, 4.6, w * 0.62, w * 0.2, shade(hue, 1.2), 7);
    };
    for (let k = 1; k <= length + 0.5; k += 0.5) for (const side of [-0.55, 0.55]) boulder(k, j + side);
    for (const side of [-0.3, 0, 0.3]) boulder(length + 0.75, j + side);
    // A little lighthouse: green on one side of the way in, red on the other.
    const p = spot(length, j), hue = h.out.x ? 0xb23a2e : 0x2f7a55;
    for (const [z0, z1, r0, r1, c] of [[0, 3, 7, 7, 0x9a968c], [3, 11, 5, 4.4, 0xf3efe6], [11, 18, 4.4, 4, hue], [18, 25, 4, 3.5, 0xf3efe6], [25, 26, 5, 5, 0x2f3338], [26, 31, 2.5, 2.5, 0xffe49a], [31, 36, 4, 0.2, hue]] as const) post(p, z0, z1, r0, r1, c, 12);
    bulbs.push({ ...p, z: 28, size: 52, colour: 0xffd27a, bright: 0.9 });
  }
  // What moves on a container crane is in moving.ts.
  const front: Dir = h.out.x > 0 ? 'E' : h.out.x < 0 ? 'W' : h.out.y > 0 ? 'S' : 'N';
  for (const { dock, ...rect } of h.frontage) if (dock === 'containers') { const { at: p, scale } = layOutPlot(DOCK_LOOKS[dock], rect, front, baseOf).find(s => s.main)!; cranes.push({ x: p.x / CELL, z: p.y / CELL, out: h.out, scale }); }
}

// ---------- the depot, and fences ----------

type Box = { x: number; y: number; w: number; h: number };
function depot(r: Box, front: Dir, gate: Point, { solid, clear, more }: Drawn): void {
  const alongX = front === 'S' || front === 'N', deep = Math.floor((alongX ? r.h : r.w) / 2);
  const shed: Box = front === 'S' ? { ...r, h: deep } : front === 'N' ? { ...r, y: r.y + r.h - deep, h: deep } : front === 'E' ? { ...r, w: deep } : { ...r, x: r.x + r.w - deep, w: deep };
  const bay: Box = alongX ? { x: r.x, y: front === 'S' ? r.y + deep : r.y, w: r.w, h: r.h - deep } : { x: front === 'E' ? r.x + deep : r.x, y: r.y, w: r.w - deep, h: r.h };
  const box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, colour: number) => solid.box(x0 / CELL, z0 / UP_PX, y0 / CELL, x1 / CELL, z1 / UP_PX, y1 / CELL, colour);
  box(r.x, r.y, r.x + r.w, r.y + r.h, -0.2, 0.5, 0xb4b1a8);
  const x0 = bay.x + 0.15, y0 = bay.y + 0.15, x1 = bay.x + bay.w - 0.15, y1 = bay.y + bay.h - 0.15, l = 0.025;
  for (const [a, b, c, d] of [[x0, y0, x1, y0], [x0, y1, x1, y1], [x0, y0, x0, y1], [x1, y0, x1, y1]] as const) box(a - l, b - l, c + l, d + l, 0.5, 0.7, 0xe1b23a);
  box(shed.x + 0.1, shed.y + 0.1, shed.x + shed.w - 0.1, shed.y + shed.h - 0.1, 0.5, 20, 0xf0e9d8); box(shed.x, shed.y, shed.x + shed.w, shed.y + shed.h, 20, 23, 0x8d98a4);
  // Two roller doors towards the yard.
  const along = alongX ? shed.w : shed.h, face = front === 'S' ? shed.y + shed.h - 0.1 : front === 'N' ? shed.y + 0.1 : front === 'E' ? shed.x + shed.w - 0.1 : shed.x + 0.1, s = front === 'S' || front === 'E' ? 1 : -1;
  for (let n = 0; n < 2; n++) {
    const a = 0.35 + n * (along / 2), b = a + along / 2 - 0.7, door = (z0: number, z1: number, out: number, colour: number) => { const [f0, f1] = [Math.min(face, face + s * out), Math.max(face, face + s * out)]; if (alongX) box(shed.x + a, f0, shed.x + b, f1, z0, z1, colour); else box(f0, shed.y + a, f1, shed.y + b, z0, z1, colour); };
    door(0.5, 13, 0.02, 0x8a949c); for (let z = 2; z < 13; z += 2.2) door(z, z + 0.5, 0.03, shade(0x8a949c, 0.75));
  }
  for (const [ax, ay, bx, by] of [[r.x, r.y, r.x + r.w, r.y], [r.x, r.y, r.x, r.y + r.h], [r.x, r.y + r.h, r.x + r.w, r.y + r.h], [r.x + r.w, r.y, r.x + r.w, r.y + r.h]] as const) {
    const n = Math.max(bx - ax, by - ay) * 2, p = (i: number) => ({ x: ax + (bx - ax) * i / n, y: ay + (by - ay) * i / n });
    for (let i = 0; i < n; i++) {
      const a = p(i), b = p(i + 1), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (mx > gate.x - 0.05 && mx < gate.x + 1.05 && my > gate.y - 0.05 && my < gate.y + 1.05) continue;
      clear.quad(at(a.x, a.y, 0), at(b.x, b.y, 0), at(b.x, b.y, 6), at(a.x, a.y, 6), 0x6f777f, true, undefined, 56);
      solid.bar(at(a.x, a.y, 6), at(b.x, b.y, 6), wide(0.8), 0x6f777f).bar(at(a.x, a.y, 0), at(a.x, a.y, 7), wide(0.8), 0x6f777f);
    }
  }
  more.push({ model: 'made-car-van-white', ...(alongX ? { x: gate.x === r.x + r.w - 1 ? r.x + 0.8 : r.x + r.w - 0.9, y: bay.y + bay.h / 2, turn: 0 } : { x: bay.x + bay.w / 2, y: gate.y === r.y + r.h - 1 ? r.y + 0.8 : r.y + r.h - 0.9, turn: 1 }) });
}

// A low metal fence, a post at each corner of a tile and two rails between; none at the gate.
function fence(r: Box, gate: Point, solid: Shape): void {
  const posts = new Set<string>(), HIGH = 6;
  const side = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => {
    if (x === gate.x && y === gate.y) return;
    for (const z of [HIGH, HIGH / 2]) solid.bar(at(ax, ay, z), at(bx, by, z), wide(1), 0x9aa1ad);
    for (const [px, py] of [[ax, ay], [bx, by]] as const) if (!posts.has(`${px},${py}`)) { posts.add(`${px},${py}`); solid.bar(at(px, py, 0), at(px, py, HIGH + 1), wide(1.2), 0x6d7380); }
  };
  for (let x = r.x; x < r.x + r.w; x++) { side(x, r.y, x, r.y, x + 1, r.y); side(x, r.y + r.h - 1, x, r.y + r.h, x + 1, r.y + r.h); }
  for (let y = r.y; y < r.y + r.h; y++) { side(r.x, y, r.x, y, r.x, y + 1); side(r.x + r.w - 1, y, r.x + r.w, y, r.x + r.w, y + 1); }
}
