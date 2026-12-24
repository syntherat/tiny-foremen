// The control tower (docs/airport.md): who may go when. A trip (taxiways.ts) is known whole before it starts, so a plane
// is let go only when nothing on its way, from its first metre to its last, comes near anybody else: no plane on the move
// or parked, no tug, no fuel truck. A runway belongs to one plane at a time. Until then it waits where it stands, or does
// not come down yet; whoever has waited longest goes first, and the agents' own planes before all.
// The trucks and carts on the apron's marked road plan the same way, from one place to wait to the next, and never stop
// where a plane passes: the planes go first.
//
// The planes of agents are their calls to connected services: out with the question, back with the answer. All others are
// the city's own, so that no airport stands empty. Nothing here is saved.
import { noise } from '../noise.ts';
import type { Point } from '../town.ts';
import { now, type PlaneKind, type Stand } from './airport.ts';
import { BODIES, drive, FLIES, parkedAt, poseAt, reachOfBody, smooth, STEP, touch, tugAt, turnTo, TUG, type Body, type Taxiways, type Track, type Trip } from './taxiways.ts';

export type Plane = { id: number; kind: PlaneKind; color: number; stand: string; state: 'in' | 'parked' | 'out' | 'away'; trip?: Trip; start: number; since: number; leaves: number; who?: string; back?: boolean; asked?: number }; // since: parked, or gone, from then on; who: the agent whose call it carries; back: it has its answer; asked: when it wanted to go
export type Truck = { id: number; model: string; at: Point & { head: number }; track?: Track; start: number; next: number };
type Want = { plane?: Plane; who?: string; color?: number; since: number };

const EVERY = [Infinity, 70, 52, 38, 26, 17, 12]; //  seconds between two arrivals, by level, on a busy day
const STAYS = [45, 150], TRUCKS = [0, 0, 1, 2, 4, 6, 8], MODELS = ['apron-fuel', 'apron-carts', 'apron-fuel', 'apron-carts', 'apron-loader'];
const GAP = 3, PATIENT = 45, HELD = 240, LOST = 600, IDLE = 300; // seconds: between two on a runway; till everybody else waits, and for how long they do; an answer that never came; an agent's plane is anybody's
const ROOM = 0.18; //    cells between two parked wings
const TRUCK: Body = [[0.26, 0, 0.09], [0.08, 0, 0.09], [-0.1, 0, 0.09], [-0.28, 0, 0.09]], LANE = 0.105, DRIVE = 0.8;
const PAINT = [0x24539c, 0xc43d33, 0x1f8f7d, 0xe07a2f, 0x7a3f98, 0x2b7fb8, 0xd6a11f, 0x3c4a5c], SMALL = [0xd9483b, 0x3a86ff, 0xf0b429, 0x2f9e6e, 0xe8e4d8];

// How busy it is at this hour, 0 to 1.
export const busyAt = (hour: number): number => hour < 5 ? 0.3 : hour < 7 ? 0.6 : hour < 10 ? 1 : hour < 16 ? 0.8 : hour < 21 ? 1 : 0.55;

export class Tower {
  readonly planes: Plane[] = [];
  readonly trucks: Truck[] = [];
  ways: Taxiways;
  private stands: Stand[] = [];
  private closed = false;
  private readonly seed: number;
  private wind: 1 | -1;
  private count = 0;
  private tick = 0;
  private arrives = 0;
  private readonly asked: Want[] = []; // planes that would come down
  private readonly roads: Roads = { posts: [], ready: 0 };

  // open: which of its stands can be used; the rest are still being built. now: seconds.
  constructor(ways: Taxiways, seed: number, now: number, hour: number, open?: number) {
    this.ways = ways; this.seed = seed; this.wind = noise(seed % 9973, Math.floor(now / 5400), 901) < 0.5 ? 1 : -1;
    this.set(ways, open);
    // It is a day like any other: planes stand there already, and the next is about to go.
    for (const s of this.stands) if (this.any() < 0.35 + 0.4 * busyAt(hour)) { const kind = this.kindFor(s); if (kind) this.planes.push({ id: ++this.count, kind, color: this.paint(kind), stand: s.id, state: 'parked', start: 0, since: now - 60, leaves: now + 3 + this.any() * STAYS[1]! }); }
    this.arrives = now + 2 + this.any() * 6;
  }

  private any(): number { return noise(this.seed % 9973, ++this.tick, 902); }
  private paint(kind: PlaneKind): number {
    const list = kind === 'light' || kind === 'courier' ? SMALL : PAINT, home = list[this.seed % list.length]!; // the city's own line flies here most
    return kind === 'cargo' ? 0xb8342f : this.any() < 0.4 ? home : list[Math.floor(this.any() * list.length)]!;
  }

  // The airport as it is now. While the old one is taken down (ways: nothing) everybody leaves who can.
  set(ways: Taxiways | undefined, open?: number): void {
    this.closed = !ways; if (!ways) return;
    const same = ways === this.ways && this.stands.length > 0; this.ways = ways;
    this.stands = ways.stands.filter(s => open === undefined || now(s, open));
    if (same) return;
    const here = new Map(ways.stands.map(s => [s.id, s]));
    for (let i = this.planes.length - 1; i >= 0; i--) { const p = this.planes[i]!, s = here.get(p.stand); if (p.state === 'parked' && !s?.takes(ways.level).includes(p.kind)) this.planes.splice(i, 1); }
    this.trucks.length = 0; this.roads.posts = []; this.roads.ready = 0; this.roads.swept = undefined;
  }

  // An agent calls a connected service, and has its answer.
  call(who: string, color: number, now: number): void {
    const mine = this.planes.find(p => p.who === who);
    if (mine) { mine.back = false; if (mine.state === 'parked') { mine.leaves = Math.min(mine.leaves, now); mine.asked ??= now; } return; }
    const small = this.stands.filter(s => s.takes(this.ways.level).some(k => k === 'light' || k === 'courier')), kind: PlaneKind = this.ways.level === 1 ? 'light' : 'courier';
    const idle = this.planes.find(p => p.state === 'parked' && !p.who && p.kind === kind) ?? this.planes.find(p => p.state === 'parked' && !p.who && (p.kind === 'light' || p.kind === 'courier'));
    if (idle) { Object.assign(idle, { who, color, leaves: now, asked: now, back: false }); return; }
    const free = small.find(s => this.free(s, now) && !this.passes({ ...parkedAt(s, kind), up: 0 }, BODIES[kind], now)); if (free) this.planes.push({ id: ++this.count, kind, color, stand: free.id, state: 'parked', start: 0, since: now, leaves: now + 1.5, asked: now, who }); // out of the hangar
  }
  // Whether somebody on the move, a tug on its way home too, still comes past here.
  private passes(at: Still, body: Body, now: number): boolean {
    const here: Track = { body, n: 1, x: Float32Array.of(at.x), y: Float32Array.of(at.y), up: Float32Array.of(at.up), head: Float32Array.of(at.head), tip: new Float32Array(1) };
    return this.planes.some(p => p.trip && [p.trip, ...(p.trip.tug ? [p.trip.tug] : [])].some(k => cross(here, now, false, k, p.start, k === p.trip && p.trip.way === 'out')));
  }
  answer(who: string): void { const p = this.planes.find(q => q.who === who); if (p) p.back = true; }

  update(now: number, hour: number): void {
    for (let i = this.planes.length - 1; i >= 0; i--) {
      const p = this.planes[i]!;
      if (p.state === 'in' && now >= p.start + p.trip!.long) { p.state = 'parked'; p.since = p.start + p.trip!.long; p.leaves = p.who ? Infinity : now + STAYS[0]! + this.any() * (STAYS[1]! - STAYS[0]!); delete p.trip; delete p.asked; }
      else if (p.state === 'out' && now >= p.start + p.trip!.long) { if (!p.who) { this.planes.splice(i, 1); continue; } p.state = 'away'; p.since = now; delete p.trip; delete p.asked; }
      if (p.state === 'away' && (p.back || now - p.since > LOST) && !this.asked.some(w => w.plane === p)) this.asked.push({ plane: p, since: now });
      if (p.state === 'parked' && p.who && p.leaves === Infinity && now - p.since > IDLE) { delete p.who; p.leaves = now + 20; }
    }
    if (now < this.next) return; this.next = now + 0.7;
    if (this.arrives < now && !this.closed) { this.arrives = now + (EVERY[this.ways.level] ?? 60) / busyAt(hour) * (0.6 + 0.8 * this.any()); if (this.asked.length < 3) this.asked.push({ since: now }); }
    if (this.closed) for (const p of this.planes) if (p.state === 'parked') p.leaves = Math.min(p.leaves, now);
    const wants: Want[] = [...this.closed ? [] : this.asked, ...this.planes.filter(p => p.state === 'parked' && p.leaves <= now).map(plane => ({ plane, since: plane.asked ??= now }))].sort((a, b) => Number(!!b.plane?.who) - Number(!!a.plane?.who) || a.since - b.since);
    // One at a time. Somebody has waited long, or an agent waits: nobody comes down till it is away, and when it is one that
    // would leave, nobody else sets off either. That never jams: a parked plane is in nobody's way (taxiways.ts), so once
    // those on the move have stopped it can go.
    let hold: 0 | 1 | 2 = 0;
    for (const w of wants) {
      const leaves = w.plane?.state === 'parked', waits = now - w.since; if (hold === 2 || hold && !leaves) continue;
      if (this.go(w, now) || leaves && w.plane!.who && this.swap(w.plane!, now)) break;
      if (w.plane?.who || waits > PATIENT) hold = leaves && waits < HELD ? 2 : 1;
    }
    this.drive(now, hold === 2);
  }
  private next = 0;

  // Another small plane that can go at once takes the agent's call.
  private swap(p: Plane, now: number): boolean {
    for (const o of this.planes) if (o.state === 'parked' && !o.who && (o.kind === 'courier' || o.kind === 'light') && this.go({ plane: o, since: now }, now)) {
      const { color } = o; Object.assign(o, { who: p.who, color: p.color, asked: p.asked, back: !!p.back }); Object.assign(p, { color, leaves: now + STAYS[0]!, back: false }); delete p.who; delete p.asked; return true;
    }
    return false;
  }

  private free(s: Stand, now: number): boolean { return !this.planes.some(p => p.stand === s.id && (p.state === 'in' || p.state === 'parked' || p.state === 'out' && now - p.start < 20)); }
  // Which plane fits there beside the ones on both sides.
  private kindFor(s: Stand, only?: PlaneKind): PlaneKind | undefined {
    const kinds = only ? [only] : s.takes(this.ways.level), from = Math.floor(this.any() * kinds.length);
    return kinds.map((_, i) => kinds[(i + from) % kinds.length]!).find(k => { if (!s.takes(this.ways.level).includes(k)) return false; const at = { ...parkedAt(s, k), up: 0 }; return !this.planes.some(p => { if (p.state === 'away' || p.state === 'out') return false; const o = this.ways.stands.find(q => q.id === p.stand); return o && o !== s && touch(BODIES[k], at, BODIES[p.kind], { ...parkedAt(o, p.kind), up: 0 }, ROOM); }); });
  }

  // Let it go, if its way is free.
  private go(w: Want, now: number): boolean {
    const p = w.plane;
    if (p?.state === 'parked') {
      const trip = this.ways.trips(p.stand, p.kind, 'out', this.wind).find(t => this.clear(t, now, p)); if (!trip) return false;
      Object.assign(p, { state: 'out', trip, start: now }); return true;
    }
    const open = this.stands.filter(s => this.free(s, now)), from = Math.floor(this.any() * open.length);
    for (let i = 0, tried = 0; i < open.length && tried < 3; i++) {
      const s = open[(i + from) % open.length]!, kind = this.kindFor(s, p?.kind); if (!kind) continue; tried++;
      const trip = this.ways.trips(s.id, kind, 'in', this.wind).slice(0, 2).find(t => this.clear(t, now, p)); if (!trip) continue;
      this.asked.splice(this.asked.indexOf(w), 1);
      if (p) { Object.assign(p, { state: 'in', trip, start: now, stand: s.id }); p.back = false; } else this.planes.push({ id: ++this.count, kind, color: this.paint(kind), stand: s.id, state: 'in', trip, start: now, since: now, leaves: 0 });
      return true;
    }
    return false;
  }

  // Whether this trip, starting now, meets nobody.
  private clear(t: Trip, at: number, me?: Plane): boolean {
    for (const o of this.planes) if (o !== me && o.trip) for (const r of t.runs) for (const q of o.trip.runs) if (r.group === q.group && at + r.from < o.start + q.to + GAP && o.start + q.from < at + r.to + GAP) return false;
    for (const o of this.planes) if (o !== me && o.state !== 'away') {
      if (!o.trip) { if (meets(t, BODIES[o.kind], this.still(o)) || t.tug && meets(t.tug, BODIES[o.kind], this.still(o))) return false; continue; }
      const mine = [t, ...(t.tug ? [t.tug] : [])], theirs = [o.trip, ...(o.trip.tug ? [o.trip.tug] : [])];
      for (const a of mine) for (const b of theirs) if (cross(a, at, a === t && t.way === 'out', b, o.start, b === o.trip && o.trip.way === 'out')) return false;
    }
    for (const c of this.trucks) for (const a of [t, ...(t.tug ? [t.tug] : [])]) if (c.track ? cross(a, at, a === t && t.way === 'out', c.track, c.start, false) : meets(a, TRUCK, { ...c.at, up: 0 })) return false;
    return true;
  }
  private still(p: Plane) { return { ...parkedAt(this.ways.stands.find(s => s.id === p.stand) ?? this.ways.airport.stands.find(s => s.id === p.stand)!, p.kind), up: 0 }; }

  // ---------- the apron's own road ----------

  // Where no plane ever passes, trucks may wait. All the planes' ways are looked at first, one stand at a time.
  private drive(at: number, hold: boolean): void {
    const r = this.roads, all = this.ways.airport.service.filter(s => now(s, this.ways.level)); if (!all.length || this.closed) return;
    if (r.ready < this.ways.stands.length) {
      r.swept ??= new Uint8Array(Math.ceil(this.ways.airport.wide * 4 + 40) * Math.ceil(this.ways.airport.deep * 4 + 40)); const s = this.ways.stands[r.ready++]!, wide = Math.ceil(this.ways.airport.wide * 4 + 40);
      for (const kind of s.takes(this.ways.level).slice(0, 1)) for (const way of ['in', 'out'] as const) for (const t of this.ways.trips(s.id, kind, way, this.wind)) for (const [k, reach] of [[t, FLIES[kind].tail], ...(t.tug ? [[t.tug, 0.3] as const] : [])] as [Track, number][]) for (let i = 0; i < k.n; i += 2) {
        if (k.up[i]! > 1) continue; const m = Math.ceil((reach + 0.35) * 4), x = Math.round(k.x[i]! * 4) + 20, y = Math.round(k.y[i]! * 4) + 20;
        for (let a = -m; a <= m; a++) for (let b = -m; b <= m; b++) if (a * a + b * b <= m * m) { const n = (y + b) * wide + x + a; if (x + a >= 0 && x + a < wide && n >= 0 && n < r.swept.length) r.swept[n] = 1; }
      }
      if (r.ready < this.ways.stands.length) return;
      const free = (p: Point) => !r.swept![(Math.round(p.y * 4) + 20) * wide + Math.round(p.x * 4) + 20];
      r.net = new Net(all.map(s => s.points), free); r.posts = r.net.posts; delete r.swept;
      const n = Math.min(TRUCKS[this.ways.level]!, Math.floor(r.posts.length / 2)), from = r.posts.map((q, i) => ({ q, k: noise(this.seed % 9973, i, 903) })).sort((a, b) => a.k - b.k);
      for (const { q } of from.slice(0, n)) { const e = r.net.at(q); const c: Truck = { id: this.trucks.length, model: MODELS[this.trucks.length % MODELS.length]!, at: e, start: 0, next: at + this.any() * 8 }; if (!this.blocked(c, undefined, at)) this.trucks.push(c); }
      return;
    }
    for (const c of this.trucks) {
      if (c.track && at >= c.start + c.track.n * STEP) { c.at = poseAt(c.track, c.track.n - 1); delete c.track; c.next = at + 1 + this.any() * 9; }
      if (c.track || hold || at < c.next) continue;
      const to = r.posts[Math.floor(this.any() * r.posts.length)]!, track = r.net!.go(c.at, to); c.next = at + 1.2;
      if (track && !this.blocked(c, track, at)) { c.track = track; c.start = at; }
    }
  }
  private blocked(c: Truck, t: Track | undefined, at: number): boolean {
    const here = t ?? { body: TRUCK, n: 1, x: Float32Array.of(c.at.x), y: Float32Array.of(c.at.y), up: new Float32Array(1), head: Float32Array.of(c.at.head), tip: new Float32Array(1) };
    for (const p of this.planes) if (p.state !== 'away') { if (p.trip) { for (const k of [p.trip, ...(p.trip.tug ? [p.trip.tug] : [])]) if (cross(here, at, false, k, p.start, k === p.trip && p.trip.way === 'out')) return true; } else if (meets(here, BODIES[p.kind], this.still(p))) return true; }
    for (const o of this.trucks) if (o !== c && (o.track ? cross(here, at, false, o.track, o.start, false, 0) : meets(here, TRUCK, { ...o.at, up: 0 }, 0))) return true;
    return false;
  }
}

// A trip past somebody who stands still. A trip and a stand never change, so each answer is kept.
const FAST = 9 * STEP; // cells two of them can come closer in one step, at most
const kept = new WeakMap<Track, Map<string, boolean>>();
type Still = { x: number; y: number; up: number; head: number };
function meets(t: Track, body: Body, at: Still, apart?: number): boolean {
  const key = [at.x.toFixed(2), at.y.toFixed(2), at.head.toFixed(2), body.length, apart].join(); let all = kept.get(t); if (!all) kept.set(t, all = new Map());
  let got = all.get(key); if (got !== undefined) return got; got = false;
  const reach = reachOfBody(t.body) + reachOfBody(body) + 0.3;
  for (let i = 0; i < t.n;) { const far = Math.hypot(t.x[i]! - at.x, t.y[i]! - at.y) - reach; if (far > 0) { i += 1 + Math.floor(far / FAST); continue; } if (touch(t.body, poseAt(t, i), body, at, apart)) { got = true; break; } i++; }
  if (all.size > 60) all.clear(); all.set(key, got); return got;
}
// Two on the move: from when the later one starts till both have ended. gone: it is out of sight once its trip ends; else it stays.
function cross(a: Track, a0: number, aGone: boolean, b: Track, b0: number, bGone: boolean, apart?: number): boolean {
  const from = Math.max(a0, b0), to = Math.max(aGone ? 0 : b0 + b.n * STEP, bGone ? 0 : a0 + a.n * STEP, Math.min(a0 + a.n * STEP, b0 + b.n * STEP)), reach = reachOfBody(a.body) + reachOfBody(b.body) + 0.3;
  for (let t = from; t <= to;) {
    const i = Math.min(a.n - 1, Math.round((t - a0) / STEP)), j = Math.min(b.n - 1, Math.round((t - b0) / STEP)); if (aGone && t - a0 >= a.n * STEP || bGone && t - b0 >= b.n * STEP) break;
    const far = Math.hypot(a.x[i]! - b.x[j]!, a.y[i]! - b.y[j]!) - reach; if (far > 0) { t += STEP * (1 + Math.floor(far / FAST)); continue; }
    if (touch(a.body, poseAt(a, i), b.body, poseAt(b, j), apart)) return true; t += STEP;
  }
  return false;
}

// ---------- the roads of the trucks ----------

type Roads = { posts: Point[]; ready: number; swept?: Uint8Array | undefined; net?: Net };
class Net {
  readonly posts: Point[] = [];
  private readonly nodes: Point[] = [];
  private readonly links: number[][] = [];
  constructor(lines: Point[][], free: (p: Point) => boolean) {
    const segs = lines.flatMap(l => l.slice(1).map((b, i) => ({ a: l[i]!, b, cuts: [0, 1] })));
    for (const [i, s] of segs.entries()) for (const o of segs.slice(i + 1)) {
      const ux = s.b.x - s.a.x, uy = s.b.y - s.a.y, vx = o.b.x - o.a.x, vy = o.b.y - o.a.y, d = ux * vy - uy * vx; if (Math.abs(d) < 1e-6) continue;
      const wx = o.a.x - s.a.x, wy = o.a.y - s.a.y, k = (wx * vy - wy * vx) / d, m = (wx * uy - wy * ux) / d; if (k > -0.02 && k < 1.02 && m > -0.02 && m < 1.02) { s.cuts.push(k); o.cuts.push(m); }
    }
    for (const s of segs) {
      const l = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y), on = (k: number) => ({ x: s.a.x + (s.b.x - s.a.x) * k, y: s.a.y + (s.b.y - s.a.y) * k }), n = Math.floor(l / 0.25), cuts = new Set(s.cuts);
      // The middle of every stretch that is out of the planes' way.
      for (let i = 1, begin = -1; i <= n; i++) { const ok = i < n && free(on(i / n)) && free(on(Math.max(0, i / n - 0.4 / l))) && free(on(Math.min(1, i / n + 0.4 / l))); if (ok && begin < 0) begin = i; if ((!ok || i - begin > 10) && begin >= 0) { const k = (begin + i - 1) / 2 / n; cuts.add(k); this.posts.push(on(k)); begin = -1; } }
      const at = [...cuts].sort((a, b) => a - b).map(k => this.node(on(k)));
      for (let i = 1; i < at.length; i++) if (at[i] !== at[i - 1]) { this.links[at[i - 1]!]!.push(at[i]!); this.links[at[i]!]!.push(at[i - 1]!); }
    }
  }
  private node(p: Point): number { let i = this.nodes.findIndex(q => Math.hypot(q.x - p.x, q.y - p.y) < 0.06); if (i < 0) { i = this.nodes.push(p) - 1; this.links.push([]); } return i; }
  // In its lane there, heading along the road.
  at(p: Point): Point & { head: number } { const i = this.node(p), to = this.nodes[this.links[i]![0] ?? i]!, h = Math.atan2(to.x - p.x, to.y - p.y); return { x: p.x - Math.cos(h) * LANE, y: p.y + Math.sin(h) * LANE, head: h }; }
  // The way from where it stands to there, on the right of the road.
  go(from: Point & { head: number }, to: Point): Track | undefined {
    const near = (p: Point) => this.nodes.reduce((b, q, i) => Math.hypot(q.x - p.x, q.y - p.y) < Math.hypot(this.nodes[b]!.x - p.x, this.nodes[b]!.y - p.y) ? i : b, 0), a = near(from), b = near(to), was = new Map<number, number>([[a, -1]]), open = [a];
    if (a === b) return undefined;
    const ahead = (i: number, j: number) => { const p = this.nodes[i]!, q = this.nodes[j]!; return Math.sin(from.head) * (q.x - p.x) + Math.cos(from.head) * (q.y - p.y); };
    for (let k = 0; k < open.length && !was.has(b); k++) for (const n of [...this.links[open[k]!]!].sort((x, y) => k ? 0 : ahead(a, y) - ahead(a, x))) if (!was.has(n)) { was.set(n, open[k]!); open.push(n); }
    if (!was.has(b)) return undefined;
    const path: Point[] = []; for (let i = b; i >= 0; i = was.get(i)!) path.unshift(this.nodes[i]!);
    const lane = path.map((p, i) => { const u = i ? dir(path[i - 1]!, p) : undefined, v = path[i + 1] ? dir(p, path[i + 1]!) : u!, w = u ?? v, d = 1 + w.x * v.x + w.y * v.y; return { x: p.x - (w.y + v.y) / Math.max(0.6, d) * LANE, y: p.y + (w.x + v.x) / Math.max(0.6, d) * LANE }; });
    // From where it stands; if that is the other way, first round to the other side of the road.
    const f = { x: Math.sin(from.head), y: Math.cos(from.head) }, start: Point = { x: from.x, y: from.y }, back = lane[1] && (lane[1].x - from.x) * f.x + (lane[1].y - from.y) * f.y < 0;
    const over = (ahead: number, left: number): Point => ({ x: from.x + f.x * ahead + f.y * left, y: from.y + f.y * ahead - f.x * left });
    const way = smooth([start, ...(back ? [over(0.3, 0), over(0.3, 2 * LANE)] : []), ...lane.slice(1)], 0.24).map(q => ({ ...q, most: DRIVE }));
    const d = turnTo(from.head, way[0]!.head); return drive([{ stand: { ...start, head: from.head, bend: 0 } }, ...(Math.abs(d) > 0.05 ? [{ turn: d, rate: 1.2 }] : []), { way }], FLIES.light, TRUCK);
  }
}
const dir = (a: Point, b: Point): Point => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };

// ---------- beside a parked plane ----------

// What serves it: to its doors when it has come, out of the way again before it goes. t: 0 aside, 1 at work. In cells from
// the nose, back and to the side the covered way is on.
export type Helper = { model: string; back: number; side: number; head: number };
export function helpers(kind: PlaneKind, bridged: boolean, t: number): Helper[] {
  if (kind === 'light' || kind === 'courier') return [];
  const e = t * t * (3 - 2 * t), mix = (a: number, b: number) => a + (b - a) * e, out: Helper[] = [{ model: 'apron-loader', back: 0.56, side: mix(-1.1, -0.5), head: Math.PI / 2 }, { model: 'apron-carts', back: mix(1.2, 0.72), side: -0.98, head: 0 }];
  if (!bridged && kind !== 'cargo') out.push({ model: 'apron-steps', back: 0.34, side: mix(0.95, 0.36), head: 0 });
  return out;
}
export { tugAt, TUG };
