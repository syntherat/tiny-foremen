// How a plane gets about at an airport (docs/airport.md): in from the sky, down on the runway, off it by a taxiway,
// along the yellow lines to its stand; and the other way, pushed back by its tug first. Each trip is worked out whole,
// as where the plane is at every quarter of a second, so that the tower (tower.ts) can tell before it starts that it
// will meet nobody. In the airport's own cells, as airport.ts has them.
import type { Point } from '../town.ts';
import { now, reachOf, type Airport, type AirportLevel, type PlaneKind, type Stand } from './airport.ts';

export const STEP = 0.25; // seconds from one place of a trip to the next
// What a plane or a vehicle takes up: round spots at so far forward and so far to the right, this wide.
export type Body = readonly (readonly [number, number, number])[];
export type Track = { body: Body; n: number; x: Float32Array; y: Float32Array; up: Float32Array; head: Float32Array; tip: Float32Array }; // head: 0 towards +y, a quarter turn towards +x; tip: nose up
// runs: when it has which runway to itself (runways that cross are one); push: when the tug lets go; tug: what that does meanwhile.
export type Trip = Track & { kind: PlaneKind; stand: string; way: 'in' | 'out'; runs: { group: number; from: number; to: number }[]; tug?: Track; long: number };

const both = (...spots: [number, number, number][]): [number, number, number][] => spots.flatMap(([a, s, r]) => [[a, s, r], [a, -s, r]] as [number, number, number][]);
const line = (from: number, to: number, r: number): [number, number, number][] => { const n = Math.ceil((from - to) / (r * 1.7)); return Array.from({ length: n + 1 }, (_, i) => [from - r + (to - from + 2 * r) * i / n, 0, r]); };
const BIG: Body = [...line(1.5, -1.68, 0.24), ...both([0.12, 0.5, 0.22], [-0.18, 0.82, 0.19], [-0.32, 1.1, 0.13], [-0.45, 1.35, 0.11], [-0.57, 1.55, 0.08], [-1.5, 0.45, 0.16])];
export const BODIES: Record<PlaneKind, Body> = {
  light: [...line(0.31, -0.5, 0.1), ...both([0.02, 0.28, 0.09], [0.02, 0.5, 0.08])],
  courier: [...line(0.65, -0.66, 0.14), ...both([0.08, 0.35, 0.13], [0.01, 0.62, 0.08]), ...both([-0.55, 0.18, 0.1])],
  commuter: [...line(0.99, -1.12, 0.2), ...both([0.1, 0.45, 0.22], [0.02, 0.8, 0.12], [0.01, 1.1, 0.1], [-0.98, 0.3, 0.12])],
  jet: [...line(1.18, -1.35, 0.2), ...both([-0.15, 0.4, 0.18], [-0.3, 0.75, 0.13], [-0.41, 1, 0.1], [-1.25, 0.3, 0.13])],
  airliner: BIG, cargo: BIG,
};
export const TUG: Body = [[0.12, 0, 0.13], [-0.1, 0, 0.13]];
// nose: from its middle; fly: cells a second in the air; go, stop: how it gains and loses speed on the runway; bend: how tight it turns.
export const FLIES: Record<PlaneKind, { nose: number; tail: number; fly: number; go: number; stop: number; bend: number; climb: number }> = {
  light: { nose: 0.318, tail: 0.5, fly: 2.1, go: 0.3, stop: 0.32, bend: 0.5, climb: 0.2 },
  courier: { nose: 0.654, tail: 0.66, fly: 2.9, go: 0.34, stop: 0.34, bend: 0.8, climb: 0.18 },
  commuter: { nose: 0.991, tail: 1.12, fly: 3, go: 0.31, stop: 0.33, bend: 1.1, climb: 0.15 },
  jet: { nose: 1.178, tail: 1.36, fly: 3.6, go: 0.31, stop: 0.34, bend: 1.1, climb: 0.16 },
  airliner: { nose: 1.495, tail: 1.68, fly: 3.9, go: 0.31, stop: 0.35, bend: 1.1, climb: 0.14 },
  cargo: { nose: 1.495, tail: 1.68, fly: 3.8, go: 0.3, stop: 0.34, bend: 1.1, climb: 0.13 },
};
const TAXI = 0.95, SIDEWAYS = 0.34, SLOW = 0.36, PUSH = 0.42; // cells a second; what a bend allows; into the stand; backwards
const GRID = 0.1; //    a way is looked at this often
export const HOLD = 0.5; // the hold line, from the runway's edge
const GLIDE = 0.115, STRAIGHT = 9, ROUND = 15, AWAY = 22, BEND = 70 * Math.PI / 180; // the way down; then a wide bend, from over the sea

const add = (p: Point, d: Point, k = 1): Point => ({ x: p.x + d.x * k, y: p.y + d.y * k });
const less = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
const long = (p: Point): number => Math.hypot(p.x, p.y);
const unit = (p: Point): Point => { const l = long(p) || 1; return { x: p.x / l, y: p.y / l }; };
const headOf = (d: Point): number => Math.atan2(d.x, d.y);
export const noseWay = (s: Stand): Point => { const a = s.turn * Math.PI / 2; return { x: -Math.sin(a), y: Math.cos(a) }; };
export const parkedAt = (s: Stand, kind: PlaneKind): Point & { head: number } => { const n = noseWay(s); return { ...add(s.at, n, -FLIES[kind].nose), head: headOf(n) }; };

// ---------- the lines on the ground, joined up ----------

type Seg = { a: Point; b: Point; run: number; cuts: number[] }; // run: which runway it is the middle of, or -1
type Edge = { to: number; run: number; long: number; way: Point };
export type Strip = { a: Point; b: Point; way: Point; long: number; wide: number; group: number };
type Lead = { join: number; via: Point[] }; // from the stand backwards: the places it passes to the line it joins

function cross(a: Seg, b: Seg): [number, number] | undefined {
  const u = less(a.b, a.a), v = less(b.b, b.a), d = u.x * v.y - u.y * v.x; if (Math.abs(d) < 1e-6) return undefined;
  const w = less(b.a, a.a); return [(w.x * v.y - w.y * v.x) / d, (w.x * u.y - w.y * u.x) / d];
}

export class Taxiways {
  readonly airport: Airport;
  readonly level: AirportLevel;
  readonly strips: Strip[];
  readonly stands: Stand[];
  readonly out: Point; // where the sea is
  private readonly nodes: Point[] = [];
  private readonly edges: Edge[][] = [];
  private readonly leads = new Map<string, Lead>();
  private readonly known = new Map<string, Trip[]>();

  constructor(airport: Airport, level: AirportLevel) {
    this.airport = airport; this.level = level; this.out = airport.street === 'S' ? { x: 0, y: -1 } : { x: 1, y: 0 };
    this.stands = airport.stands.filter(s => now(s, level));
    this.strips = airport.runways.filter(r => now(r, level)).map((r, i) => { const { a, b } = reachOf(r, level), d = less(b, a); return { a, b, way: unit(d), long: long(d), wide: r.wide, group: i }; });
    const segs: Seg[] = [...this.strips.map((s, i) => ({ a: s.a, b: s.b, run: i, cuts: [0, 1] })), ...airport.taxi.filter(t => now(t, level)).flatMap(t => t.points.slice(1).map((b, i) => ({ a: t.points[i]!, b, run: -1, cuts: [0, 1] })))];
    if (level === 1) for (const s of this.stands) { const strip = this.strips[0]!, back = noseWay(s), away = add(s.at, back, -0.9), side = dot(less(away, strip.a), { x: -strip.way.y, y: strip.way.x }); segs.push({ a: away, b: add(away, { x: -strip.way.y, y: strip.way.x }, -side), run: -1, cuts: [0, 1] }); } // on grass each rolls straight out
    for (const [i, a] of segs.entries()) for (const b of segs.slice(i + 1)) {
      for (const [g, h] of [[a, b], [b, a]] as const) for (const q of [h.a, h.b]) { const d = less(g.b, g.a), k = dot(less(q, g.a), d) / dot(d, d); if (k > 0 && k < 1 && long(less(add(g.a, d, k), q)) < 0.15) g.cuts.push(k); } // one that only touches it
      const k = cross(a, b), ends = [0.6 / long(less(a.b, a.a)), 0.6 / long(less(b.b, b.a))]; // a line may stop just short of the next
      if (!k || k.some((v, j) => v < -ends[j]! || v > 1 + ends[j]!)) continue;
      a.cuts.push(k[0]); b.cuts.push(k[1]);
      if (a.run >= 0 && b.run >= 0) { const [g, h] = [this.strips[a.run]!.group, this.strips[b.run]!.group]; for (const s of this.strips) if (s.group === h) s.group = g; }
    }
    // Where each stand's own line meets the others: straight behind it, or a little back and across.
    const joins = this.stands.map(s => {
      const back = noseWay(s), ray: Seg = { a: s.at, b: add(s.at, back, -1), run: -1, cuts: [] }, small = level === 1 ? 1.05 : s.takes(level)[0] === 'courier' ? 2.7 : 4;
      const hits = segs.filter(g => g.run < 0).flatMap(g => { const k = cross(ray, g), end = 0.7 / long(less(g.b, g.a)); return k && k[0] > (level === 1 ? 0.5 : small * 0.7) && k[0] < (small === 2.7 ? 5 : 13) && k[1] > -end && k[1] < 1 + end ? [{ g, far: k[0], k: k[1] }] : []; }).sort((a, b) => a.far - b.far);
      if (hits[0]) { hits[0].g.cuts.push(hits[0].k); return { s, at: add(s.at, back, -hits[0].far), via: [] as Point[] }; }
      const away = add(s.at, back, -small), near = segs.filter(g => g.run < 0).map(g => { const d = less(g.b, g.a), k = Math.max(0, Math.min(1, dot(less(away, g.a), d) / dot(d, d))), at = add(g.a, d, k); return { g, k, at, far: long(less(at, away)) }; }).sort((a, b) => a.far - b.far)[0];
      if (!near) return undefined;
      near.g.cuts.push(near.k); return { s, at: near.at, via: [away] };
    });
    for (const g of segs) {
      const at = [...new Set(g.cuts)].sort((a, b) => a - b).map(k => this.node(add(g.a, less(g.b, g.a), k)));
      for (let i = 1; i < at.length; i++) if (at[i] !== at[i - 1]) this.link(at[i - 1]!, at[i]!, g.run);
    }
    for (const j of joins) if (j) this.leads.set(j.s.id, { join: this.node(j.at), via: j.via });
  }

  private node(p: Point): number { let i = this.nodes.findIndex(q => Math.hypot(q.x - p.x, q.y - p.y) < 0.12); if (i < 0) { i = this.nodes.push(p) - 1; this.edges.push([]); } return i; }
  private link(a: number, b: number, run: number): void {
    const d = less(this.nodes[b]!, this.nodes[a]!), l = long(d), w = unit(d);
    this.edges[a]!.push({ to: b, run, long: l, way: w }); this.edges[b]!.push({ to: a, run, long: l, way: { x: -w.x, y: -w.y } });
  }

  // The shortest way along taxiways from one crossing to every other, never turning back on itself.
  private from(start: number, first?: Point): Map<number, { far: number; via: number[] }> {
    type At = { node: number; way: Point | undefined; far: number; via: number[] };
    const open: At[] = [{ node: start, way: first, far: 0, via: [start] }], best = new Map<string, number>(), out = new Map<number, { far: number; via: number[] }>();
    while (open.length) {
      open.sort((a, b) => b.far - a.far); const p = open.pop()!, key = p.node + ':' + (p.way ? Math.round(headOf(p.way) * 10) : '');
      if (best.has(key)) continue; best.set(key, p.far);
      if (!out.has(p.node)) out.set(p.node, { far: p.far, via: p.via });
      for (const e of this.edges[p.node]!) { if (e.run >= 0) continue; const turn = p.way ? dot(p.way, e.way) : 1; if (turn < -0.45) continue; open.push({ node: e.to, way: e.way, far: p.far + e.long + (1 - turn) * 1.2, via: [...p.via, e.to] }); }
    }
    return out;
  }
  private on(strip: number): { node: number; along: number }[] {
    const s = this.strips[strip]!, all = new Map<number, number>();
    this.edges.forEach((list, i) => { if (list.some(e => e.run === strip)) all.set(i, dot(less(this.nodes[i]!, s.a), s.way)); });
    return [...all].map(([node, along]) => ({ node, along }));
  }
  private paths(from: number, first?: Point) { return this.from(from, first); }

  // Every way a plane of this kind can come to this stand or leave it, the best first. wind: which way along the first runway they fly, 1 or -1.
  trips(stand: string, kind: PlaneKind, way: 'in' | 'out', wind: 1 | -1): Trip[] {
    const key = [stand, kind, way, wind].join(); let got = this.known.get(key);
    if (!got) this.known.set(key, got = this.plan(stand, kind, way, wind));
    return got;
  }

  private plan(id: string, kind: PlaneKind, way: 'in' | 'out', wind: 1 | -1): Trip[] {
    const s = this.stands.find(q => q.id === id), lead = this.leads.get(id), f = FLIES[kind]; if (!s || !lead) return [];
    const home = parkedAt(s, kind), all: { cost: number; make: () => Trip | undefined }[] = [], need = way === 'out' ? f.fly ** 2 / (2 * f.go) + 2 : (f.fly ** 2 - 0.4) / (2 * f.stop) + 2.6;
    for (const [i, strip] of this.strips.entries()) {
      const sea = dot(strip.way, this.out), d = (Math.abs(sea) > 0.7 ? Math.sign(sea) * (way === 'out' ? 1 : -1) : wind) as 1 | -1, u = { x: strip.way.x * d, y: strip.way.y * d }, begin = d > 0 ? strip.a : strip.b;
      if (strip.long < need) continue;
      const spots = this.on(i).map(q => ({ node: q.node, along: d > 0 ? q.along : strip.long - q.along })), role = this.strips.length > 1 && (way === 'out') !== (i % 2 === 0) ? 14 : 0;
      if (way === 'out') {
        const ways = this.paths(lead.join);
        for (const q of spots) {
          const got = ways.get(q.node); if (!got) continue; const via = got.via.map(n => this.nodes[n]!), last = via.length > 1 ? unit(less(via.at(-1)!, via.at(-2)!)) : u;
          const first = via[1] && unit(less(via[1], via[0]!)), ends = first && !this.edges[lead.join]!.some(e => e.run < 0 && e.long > 1.4 && dot(e.way, first) < -0.9); // nothing paved behind it for its tail
          const room = strip.long - q.along, back = room < need ? need - room : 0;
          if (back > q.along + 0.05 || !back && dot(last, u) < -0.75) continue;
          for (const side of [1, -1, 0, 2]) all.push({ cost: got.far + (back ? 30 + back : 0) + q.along * 0.6 + role + (side === 2 ? 6 : side ? (ends && side > 0 ? 3 : 0) : 1), make: () => this.leave(s, kind, home, lead, via, strip, u, back ? add(this.nodes[q.node]!, u, -back) : undefined, side) });
        }
      } else for (const q of spots) {
        const over = need - q.along; // it rolls this much past the way off, and has to come back
        if (over > 0 && q.along + over > strip.long - 0.2) continue;
        const got = this.paths(q.node, over > 0 ? { x: -u.x, y: -u.y } : u).get(lead.join); if (!got) continue;
        all.push({ cost: got.far + Math.max(0, -over) * 0.9 + (over > 0 ? 30 + over : 0) + role, make: () => this.arrive(s, kind, home, lead, got.via.map(n => this.nodes[n]!), begin, u, over > 0 ? add(begin, u, need) : undefined) });
      }
    }
    // Only those that keep clear of every building; the best few.
    const out: Trip[] = [], walls = this.walls(home, kind);
    for (const a of all.sort((a, b) => a.cost - b.cost)) { const t = a.make(); if (t && !this.hits(t, walls)) out.push(t); if (out.length > (way === 'in' ? 1 : 2)) break; }
    return out;
  }

  private arrive(s: Stand, kind: PlaneKind, home: Point & { head: number }, lead: Lead, via: Point[], begin: Point, u: Point, turnAt?: Point): Trip | undefined {
    const f = FLIES[kind], touch = add(begin, u, 2), sky = this.sky(add(begin, u, 2 - 2 - STRAIGHT), { x: -u.x, y: -u.y }).reverse(), ground = [...via, ...[...lead.via].reverse(), home], ways: Phase[] = [];
    const flying = (points: Point[]) => { const w = smooth([...sky, touch, ...points], f.bend); let far = 0, at = 0, best = Infinity; w.forEach((q, i) => { const l = long(less(q, touch)); if (l < best) { best = l; at = i; } });
      for (let i = at; i >= 0; i--) { w[i]!.up = GLIDE * (Math.sqrt(far * far + 4) - 2); w[i]!.free = true; w[i]!.tip = far < 5 ? 0.07 * (1 - far / 5) + 0.01 : 0.01; if (i) far += long(less(w[i]!, w[i - 1]!)); }
      for (let i = at; i < w.length; i++) { const past = i - at; if (past < 14) w[i]!.tip = 0.07 * (1 - past / 14); if (Math.abs((w[i]!.x - touch.x) * u.y - (w[i]!.y - touch.y) * u.x) < 0.02) w[i]!.free = true; else break; } return w; };
    if (turnAt) ways.push({ way: flying([turnAt]), from: f.fly }, { turn: Math.PI }, { way: smooth([turnAt, ...ground], f.bend) }); else ways.push({ way: flying(ground), from: f.fly });
    const last = ways.at(-1)!.way!; let far = 0; for (let i = last.length - 1; i > 0 && far < 1.4; i--) { last[i]!.most = SLOW; far += GRID; }
    const track = drive(ways, f, BODIES[kind]); if (!track) return undefined;
    return { ...track, kind, stand: s.id, way: 'in', runs: this.held(track, kind), long: track.n * STEP };
  }

  private leave(s: Stand, kind: PlaneKind, home: Point & { head: number }, lead: Lead, via: Point[], strip: Strip, u: Point, turnAt: Point | undefined, side: number): Trip | undefined {
    const f = FLIES[kind], join = via[0]!, aside = lead.via[0], off = aside ? long(less(join, aside)) : 0, bent = aside && off > 0.12 && dot(unit(less(join, aside)), unit(less(aside, home))) < 0.9, spot = aside && off > 0.12 ? aside : join, b = unit(less(spot, home)), first = via[1] ? unit(less(via[1], join)) : u, swing = f.tail + 0.25, ways: Phase[] = [];
    // The tug pushes it back onto the line, its tail away from where it goes; where the line goes straight on, its tail to one side.
    let corner = spot, tail: Point, on = spot === join ? via : [spot, ...via], slip: Point | undefined, before: Point | undefined;
    if (side === 2) { if (!bent && dot(less(spot, home), b) > swing + 2) corner = add(spot, b, -1.2); tail = { x: 0, y: 0 }; on = [corner, ...on]; } // no room for that: straight back, and round on the spot
    else if (!side) { // the tail does not go past the line: it is pushed across it at a slant
      if (bent || dot(first, b) > 0.5) return undefined;
      const slant = add(spot, first, 0.95), from = add(spot, b, -2.1); tail = { x: -first.x, y: -first.y }; corner = slant; slip = dot(less(from, home), b) > 0.3 ? from : undefined; if (!slip) return undefined; on = via;
    } else if (bent) { corner = spot; const over = unit(less(join, corner)); tail = side > 0 ? { x: -over.x, y: -over.y } : over; if (side < 0) return undefined; on = [corner, ...via]; }
    else if (dot(first, b) > 0.5) { const d = long(less(spot, home)); if (d > swing + 3) corner = add(spot, b, -1.2); tail = { x: -b.y * side, y: b.x * side }; on = [corner, ...on]; }
    else { if (side < 0) return undefined; if (spot !== join) before = spot; corner = join; on = via; tail = { x: -first.x, y: -first.y }; }
    const end = add(corner, tail, slip ? 1.25 : swing), pushed = smooth([home, ...(slip ? [slip] : before ? [before] : []), corner, end], f.bend * (slip ? 0.7 : 0.9)); for (const q of pushed) { q.head += Math.PI; q.most = Math.min(PUSH, 0.62 / Math.hypot(1, f.nose * q.bend)); } // its nose swings further than its wheels
    const lift = f.fly ** 2 / (2 * f.go), runEnd = add(strip.a, u, dot(u, strip.way) > 0 ? strip.long : 0), sky = this.sky(add(runEnd, u, STRAIGHT - 1), u);
    const away = (points: Point[], line?: boolean) => {
      const w = smooth([...points, ...sky], f.bend); let far = -1, lined = -1;
      for (let i = 0; i < w.length; i++) { const q = w[i]!, off = less(q, strip.a), straight = Math.abs(off.x * strip.way.y - off.y * strip.way.x) < 0.03 && dot({ x: Math.sin(q.head), y: Math.cos(q.head) }, u) > 0.999; if (lined < 0 && straight) { lined = i; if (line) q.stop = 1.5; } if (lined < 0) continue;
        q.free = true; far = (i - lined) * GRID - lift; if (far > -3) q.tip = Math.min(0.14, (far + 3) * 0.05); if (far > 0) q.up = f.climb * (Math.sqrt(far * far + 9) - 3); }
      return w; };
    const start = kind === 'light' ? 2 : 8.5, round = (w: Spot[]): Phase[] => { const d = turnTo(pushed.at(-1)!.head, w[0]!.head); return Math.abs(d) > 0.03 ? [{ turn: d }] : []; };
    if (turnAt) { const w = smooth([end, ...on, turnAt], f.bend); this.hold(w, strip, f.nose); ways.push({ wait: start }, { way: pushed }, ...round(w), { wait: start * 0.8 }, { way: w }, { turn: Math.PI }, { way: away([turnAt], true) }); }
    else { const w = away([end, ...on], true); this.hold(w, strip, f.nose); ways.push({ wait: start }, { way: pushed }, ...round(w), { wait: start * 0.8 }, { way: w }); }
    const track = drive(ways, f, BODIES[kind]); if (!track) return undefined;
    const trip: Trip = { ...track, kind, stand: s.id, way: 'out', runs: this.held(track, kind), long: track.n * STEP };
    if (kind !== 'light') trip.tug = tugOf(s, trip, start);
    return trip;
  }

  // What stands there, without what it stands right beside: its own gate.
  private walls(home: Point & { head: number }, kind: PlaneKind): Wall[] {
    this.standing ??= this.airport.pieces.filter(p => now(p, this.level) && !BENT.test(p.design)).map(p => { const a = -(p.tilt ?? 0) * Math.PI / 180; return { x: p.x, y: p.y, w: p.w / 2, d: p.d / 2, c: Math.cos(a), s: Math.sin(a), round: /-disc$/.test(p.design) }; });
    return this.standing.filter(w => !BODIES[kind].some(([f, r, m]) => inside(w, home.x + Math.sin(home.head) * f + Math.cos(home.head) * r, home.y + Math.cos(home.head) * f - Math.sin(home.head) * r, m + 0.3)));
  }
  private standing?: Wall[];
  private hits(t: Track, walls: Wall[]): boolean {
    for (let i = 0; i < t.n; i += 2) { if (t.up[i]! > 0.4) continue; const s = Math.sin(t.head[i]!), c = Math.cos(t.head[i]!); for (const w of walls) { if (Math.abs(w.x - t.x[i]!) + Math.abs(w.y - t.y[i]!) > w.w + w.d + 4) continue; for (const [f, r, m] of t.body) if (inside(w, t.x[i]! + s * f + c * r, t.y[i]! + c * f - s * r, m)) return true; } }
    return false;
  }

  // It stops with its nose at the hold line, before it goes out on the runway.
  private hold(w: Spot[], strip: Strip, nose: number): void {
    const off = (q: Point) => { const d = less(q, strip.a), along = dot(d, strip.way); return along < -1 || along > strip.long + 1 ? 99 : Math.abs(d.x * strip.way.y - d.y * strip.way.x); }, at = strip.wide / 2 + HOLD + nose + 0.06;
    for (let i = 1; i < w.length; i++) if (off(w[i]!) <= at) { if (off(w[i - 1]!) > at && off(w[i - 1]!) < 90) w[i]!.stop = 2.5; return; }
  }

  // From here on into the sky: straight, then round towards the sea and away.
  private sky(from: Point, u: Point): Point[] {
    const right = { x: -u.y, y: u.x }, s = dot(right, this.out); if (Math.abs(dot(u, this.out)) > 0.7) return [from, add(from, u, 38)];
    const n = { x: right.x * Math.sign(s), y: right.y * Math.sign(s) }, out: Point[] = [from], mid = add(from, n, ROUND);
    for (let k = 1; k <= 28; k++) { const a = BEND * k / 28; out.push(add(add(mid, n, -Math.cos(a) * ROUND), u, Math.sin(a) * ROUND)); }
    out.push(add(out.at(-1)!, add({ x: u.x * Math.cos(BEND), y: u.y * Math.cos(BEND) }, n, Math.sin(BEND)), AWAY)); return out;
  }

  // While it is on a runway, comes down to it, or has just left it, nobody else may be on it.
  private held(t: Track, kind: PlaneKind): Trip['runs'] {
    const { nose, tail } = FLIES[kind], out: Trip['runs'] = [];
    for (const s of this.strips) {
      const near = (i: number, more: number) => [nose, 0, -tail].some(k => { const d = less({ x: t.x[i]! + Math.sin(t.head[i]!) * k, y: t.y[i]! + Math.cos(t.head[i]!) * k }, s.a), along = dot(d, s.way); return along > -0.3 - more && along < s.long + 0.3 + more && Math.abs(d.x * s.way.y - d.y * s.way.x) < s.wide / 2 + HOLD - 0.05; });
      const flown = (i: number) => t.up[i]! < 0.05 || Math.abs(Math.sin(t.head[i]! - headOf(s.way))) < 0.1;
      for (let i = 0; i < t.n; i++) if (flown(i) && near(i, t.up[i]! > 0.05 ? 5 : 0)) { const at = i * STEP, last = out.find(o => o.group === s.group && at - o.to < 4); if (last) last.to = Math.max(last.to, at + STEP); else out.push({ group: s.group, from: at, to: at + STEP }); }
    }
    return out;
  }
}

const BENT = /-(star-[ud]|horseshoe-|curve-(mid|l|r)$)/; // not at all as their plots: the stands along them keep the planes off
type Wall = Point & { w: number; d: number; c: number; s: number; round: boolean };
function inside(b: Wall, x: number, y: number, more: number): boolean {
  const dx = x - b.x, dy = y - b.y; if (b.round) return Math.hypot(dx, dy) < b.w + more;
  return Math.hypot(Math.max(0, Math.abs(dx * b.c + dy * b.s) - b.w), Math.max(0, Math.abs(dy * b.c - dx * b.s) - b.d)) < more;
}

// ---------- how it moves ----------

type Spot = Point & { head: number; bend: number; most?: number; stop?: number; free?: boolean; up?: number; tip?: number }; // most: how fast at most; free: as fast as it flies
type Phase = { way?: Spot[]; from?: number; wait?: number; turn?: number; rate?: number; stand?: Spot }; // from: how fast it already goes; turn: on the spot, this far, at this rate; stand: where it begins

// The way along these places, its corners round, a place every GRID.
export function smooth(points: Point[], bend: number): Spot[] {
  const p: Point[] = []; for (const [i, q] of points.entries()) { if (p.length && long(less(q, p.at(-1)!)) <= 0.02) continue; if (p.length > 1 && i && dot(unit(less(q, p.at(-1)!)), unit(less(p.at(-1)!, p.at(-2)!))) > 0.99999) p.pop(); p.push(q); } // a crossing passed straight over is no corner
  const out: Spot[] = []; let rest = 0;
  const go = (from: Point, u: Point, l: number) => { let d = rest; for (; d < l; d += GRID) out.push({ ...add(from, u, d), head: headOf(u), bend: 0 }); rest = d - l; };
  // How much of the way each corner would like, before and after it; two that are close share what is between them.
  const angleAt = (i: number): number => i > 0 && i < p.length - 1 ? Math.acos(Math.max(-1, Math.min(1, dot(unit(less(p[i]!, p[i - 1]!)), unit(less(p[i + 1]!, p[i]!)))))) : 0, wish = p.map((_, i) => bend * Math.min(40, Math.tan(angleAt(i) / 2)));
  const share = (i: number, j: number): number => { const l = long(less(p[i]!, p[j]!)); return Math.min(wish[i]!, l * wish[i]! / (wish[i]! + wish[j]! || 1)); };
  let at = p[0]!;
  for (let i = 1; i < p.length; i++) {
    const u = unit(less(p[i]!, p[i - 1]!)), next = p[i + 1], v = next && unit(less(next, p[i]!)), angle = v ? Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) : 0;
    if (!v || angle < 0.002) { go(at, u, long(less(p[i]!, at))); at = p[i]!; continue; }
    const cut = Math.min(share(i, i - 1), share(i, i + 1)), r = cut / Math.tan(angle / 2), a = add(p[i]!, u, -cut), side = Math.sign(u.x * v.y - u.y * v.x), mid = add(a, { x: -u.y * side, y: u.x * side }, r), l = r * angle;
    go(at, u, Math.max(0, dot(less(a, at), u))); let d = rest;
    for (; d < l; d += GRID) { const k = d / r * side, w = { x: u.x * Math.cos(k) - u.y * Math.sin(k), y: u.x * Math.sin(k) + u.y * Math.cos(k) }; out.push({ ...add(mid, { x: w.y * side, y: -w.x * side }, r), head: headOf(w), bend: 1 / r }); }
    rest = d - l; at = add(p[i]!, v, cut);
  }
  const end = p.at(-1)!, last = out.at(-1); if (!last || long(less(end, last)) > 0.001) out.push({ ...end, head: last?.head ?? 0, bend: 0 });
  return out;
}

// All of it as a track, or nothing where it cannot stop in time.
export function drive(phases: Phase[], f: { fly: number; go: number; stop: number }, body: Body): Track | undefined {
  const t: number[] = [], all: Spot[] = []; let clock = 0; const put = (at: number, q: Spot) => { t.push(at); all.push(q); };
  let last: Spot | undefined;
  for (const [n, ph] of phases.entries()) {
    if (ph.wait !== undefined) { const q = last ?? phases.slice(n).find(o => o.way)!.way![0]!; put(clock, q); clock += ph.wait; put(clock, q); last = q; continue; }
    if (ph.stand) { put(clock, last = ph.stand); continue; }
    if (ph.turn) { const q = last!, steps = 12, each = Math.abs(ph.turn) / (ph.rate ?? 0.55) / steps; for (let k = 1; k <= steps; k++) { clock += each; put(clock, last = { ...q, head: q.head + ph.turn * k / steps, bend: 0 }); } continue; }
    const w = ph.way!, v = w.map(q => q.free ? f.fly * ((q.up ?? 0) > 0.5 && ph.from === undefined ? 1.2 : 1) : Math.min(TAXI, q.most ?? 9, q.bend ? Math.sqrt(SIDEWAYS / q.bend) : 9)), at = [0]; // a place's distance along it
    w.forEach((q, i) => { if (i) at.push(at[i - 1]! + Math.max(0.0001, long(less(q, w[i - 1]!)))); if (q.stop) v[i] = 0; });
    v[v.length - 1] = phases[n + 1] || !w.at(-1)!.up ? 0 : v.at(-1)!;
    const begin = ph.from ?? 0; if (begin) v[0] = begin; else v[0] = 0;
    for (let i = w.length - 2; i >= 0; i--) { const most = Math.sqrt(v[i + 1]! ** 2 + 2 * (w[i]!.free ? f.stop : 0.45) * (at[i + 1]! - at[i]!)); if (v[i]! > most) { if (begin && w[i]!.up) return undefined; v[i] = most; } }
    for (let i = 1; i < w.length; i++) v[i] = Math.min(v[i]!, Math.sqrt(v[i - 1]! ** 2 + 2 * (w[i]!.free ? f.go : 0.35) * (at[i]! - at[i - 1]!)));
    put(clock, w[0]!);
    for (let i = 1; i < w.length; i++) { clock += 2 * (at[i]! - at[i - 1]!) / Math.max(0.06, v[i]! + v[i - 1]!); put(clock, w[i]!); if (w[i]!.stop) { clock += w[i]!.stop!; put(clock, w[i]!); } }
    last = w.at(-1)!;
  }
  const n = Math.ceil(clock / STEP) + 1, out: Track = { body, n, x: new Float32Array(n), y: new Float32Array(n), up: new Float32Array(n), head: new Float32Array(n), tip: new Float32Array(n) };
  for (let i = 0, k = 0; i < n; i++) {
    const at = Math.min(clock, i * STEP); while (k < t.length - 2 && t[k + 1]! < at) k++;
    const a = all[k]!, b = all[k + 1]!, m = Math.max(0, Math.min(1, (at - t[k]!) / (t[k + 1]! - t[k]! || 1))), mix = (p = 0, q = 0) => p + (q - p) * m;
    out.x[i] = mix(a.x, b.x); out.y[i] = mix(a.y, b.y); out.up[i] = mix(a.up, b.up); out.tip[i] = mix(a.tip, b.tip); out.head[i] = a.head + turnTo(a.head, b.head) * m;
  }
  return out;
}
export const turnTo = (a: number, b: number): number => { const d = (b - a) % (2 * Math.PI); return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };

// Beside each stand, out of the planes' way: where its tug waits (from the nose, on the side without the covered way).
export const beside = (s: Stand, back: number, side: number): Point => { const n = noseWay(s); return { x: s.at.x - n.x * back + n.y * side, y: s.at.y - n.y * back - n.x * side }; };
const TUG_IN = 0.2; // how far under the nose it goes
export const tugAt = (s: Stand): Point => s.bridge || s.id[0] === 'F' ? beside(s, 0.62, -0.8) : beside(s, 0.15, -0.45);

// The tug: under the nose and round to face it, back with the plane, then off backwards and round, and home by the stand's own
// line before the plane goes on.
function tugOf(s: Stand, t: Trip, start: number): Track {
  const nose = FLIES[t.kind].nose - TUG_IN, n = noseWay(s), home = { ...tugAt(s), head: headOf(n) }, hook = add(s.at, n, -TUG_IN), out: Track = { body: TUG, n: t.n, x: new Float32Array(t.n), y: new Float32Array(t.n), up: new Float32Array(t.n), head: new Float32Array(t.n), tip: new Float32Array(t.n) };
  let free = Math.ceil(start / STEP) + 2; while (free < t.n - 1 && (Math.abs(t.x[free + 1]! - t.x[free]!) > 1e-4 || Math.abs(t.y[free + 1]! - t.y[free]!) > 1e-4 || Math.abs(t.head[free + 1]! - t.head[free]!) > 1e-4)) free++; // the push is over
  const put = (i: number, q: Point & { head: number }) => { out.x[i] = q.x; out.y[i] = q.y; out.head[i] = q.head; };
  const goes = (phases: Phase[], from: number, to: number) => { const k = drive(phases, FLIES.light, TUG)!; for (let i = from; i < to; i++) put(i, poseAt(k, i - from)); };
  const way = (points: Point[], back = 0): Spot[] => smooth(points, 0.3).map(q => ({ ...q, head: q.head + back, most: 0.75 }));
  const turned = (a: number, b: number): Phase[] => Math.abs(turnTo(a, b)) > 0.05 ? [{ turn: turnTo(a, b), rate: 1.7 }] : [];
  const there = way([home, add(hook, { x: n.y, y: -n.x }, 0.7 * dot(less(home, hook), { x: n.y, y: -n.x })), hook]), first = there[0]!.head, last = there.at(-1)!.head;
  goes([{ stand: { ...home, bend: 0 } }, ...turned(home.head, first), { way: there }, ...turned(last, headOf(n) + Math.PI)], 0, Math.floor(start / STEP));
  // It points where it pushes, as far as its bar lets it.
  const at = (i: number): Point => ({ x: t.x[i]! + Math.sin(t.head[i]!) * nose, y: t.y[i]! + Math.cos(t.head[i]!) * nose }); let aside = 0;
  for (let i = Math.floor(start / STEP); i <= free; i++) { const p = at(i), d = less(at(Math.min(free, i + 1)), p), axis = t.head[i]! + Math.PI, wish = long(d) > 0.01 ? Math.max(-1.4, Math.min(1.4, turnTo(axis, headOf(d)))) : aside; aside += Math.max(-0.3, Math.min(0.3, wish - aside)); put(i, { ...p, head: axis + aside }); }
  // Backwards off the nose and round, until it faces the stand's side; then forwards.
  const q = poseAt(out, free), f = { x: Math.sin(t.head[free]!), y: Math.cos(t.head[free]!) }, p = { x: f.y, y: -f.x }, side = Math.sign(dot(p, less(home, q))) || 1, off = add(q, f, 0.42), round = add(off, p, -side * 0.4), back = way([q, off, round], Math.PI), on = way([round, add(s.at, n, -1.1 - Math.max(0, -dot(less(home, s.at), n))), home]);
  goes([{ stand: { ...q, bend: 0 } }, ...turned(q.head, back[0]!.head), { way: back }, ...turned(back.at(-1)!.head, on[0]!.head), { way: on }, ...turned(on.at(-1)!.head, home.head)], free, t.n);
  return out;
}

// ---------- who would meet whom ----------

const APART = 0.05, TALL = 1.1; // cells left between two at least; above this much between them, one is over the other
const reaches = new Map<Body, number>();
export const reachOfBody = (b: Body): number => { let r = reaches.get(b); if (r === undefined) reaches.set(b, r = Math.max(...b.map(([a, s, r]) => Math.hypot(a, s) + r))); return r; };
type Pose = { x: number; y: number; up: number; head: number };
export const poseAt = (t: Track, i: number): Pose => { const k = Math.max(0, Math.min(t.n - 1, i)); return { x: t.x[k]!, y: t.y[k]!, up: t.up[k]!, head: t.head[k]! }; };
export function touch(a: Body, p: Pose, b: Body, q: Pose, apart = APART): boolean {
  const dx = q.x - p.x, dy = q.y - p.y, far = reachOfBody(a) + reachOfBody(b) + apart; if (dx * dx + dy * dy > far * far || Math.abs(p.up - q.up) > TALL) return false;
  const [s, c, u, v] = [Math.sin(p.head), Math.cos(p.head), Math.sin(q.head), Math.cos(q.head)];
  for (const [f, r, w] of a) { const x = s * f + c * r - dx, y = c * f - s * r - dy; for (const [g, o, m] of b) { const i = x - u * g - v * o, j = y - v * g + u * o, d = w + m + apart; if (i * i + j * j < d * d) return true; } }
  return false;
}
