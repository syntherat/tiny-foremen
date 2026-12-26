// The trains (docs/trains.md): how many there are, where each one is, when it waits, and what the signals
// show. Worked out in the page from the clock; nothing is saved and no city is changed.
//
//   a way    where trains run one after the other: a line's right-hand track, once for each direction;
//            on a single track one way round. A line that isn't finished is one way there and back.
//   a berth  a place on a way where a train can stand clear of every other way: at a signal, mostly
//   a claim  the track a train may use. It leaves a berth only once it has all of the track to its next
//            berth, itself included; behind it the track is free again at once.
//
// So two trains never share a stretch, and they never lock each other in: one that waits stands where nobody
// else must pass, and one that runs always gets to the end of what it has.
import { noise } from '../noise.ts';
import type { Point } from '../town.ts';
import type { Barriers, Live } from './barriers.ts';
import { goodsRuns, trainsAt, type When } from './day.ts';
import { CELL } from './planGrid.ts';
import type { Signal } from './signals.ts';
import type { CityView } from './view.ts';

const APART = 0.56; //    tiles from the middle to each of two tracks (client/city/flats.ts)
const CLEAR = 0.94; //    tiles: rails nearer than this can't both have a train
const MARGIN = 1.5; //    tiles free before and behind a train
const SERVES = 0.55 * CELL; // from a station's land to the middle of its track
const EACH = 450; //      tiles of a way for each train at rush hour
const SPACE = 6; //       tiles between one berth and the next, besides the train
const SPEED = [3.4, 4, 4.6, 5.2, 6] as const; // tiles a second, by the city's level
const SPEED_GOODS = 3.4, STARTS = 0.8, STOPS = 1.1; // tiles a second, and a second each second
const STAY = 6, STAY_CENTRAL = 10, TURN_ROUND = 9; // seconds
const PATIENT = 15; //    seconds a train waits before no other may slip in ahead of it
const WARNS = 10.5; //   seconds before it comes that a level crossing starts to close
const BESIDE = 0.6; //   tiles kept free before and behind it there
const SECTION = 45; //    tiles a signal answers for at the most

export type Halt = { at: number; stay: number; station?: number }; // at: where the middle of the train stops
type Way = {
  line: number; closed: boolean; long: number; //  long: tiles
  points: Point[]; first: number; step: number; // points: `step` tiles apart; first: the number of its first one among all of them
  round: number; //                                how far a train goes until it's back where it was
  half: number; berths: number[]; halts: Halt[]; most: number; // most: trains
};
export type Train = {
  id: number; way: Way; goods: boolean; long: number; top: number; luck: number;
  at: number; speed: number; till: number; // at: how far it has come; till: how far it may go
  halted: number; served: number; //          seconds it still stands, and the last halt it made
  waited: number; blocked: boolean; held: number[]; leaving: boolean; gone: boolean; seen: number; // blocked: only by trains that run
};
export type Pose = { at: Point; way: Point };
export type Lengths = { line: number; goods: number }; // of whole trains, in tiles

const mod = (a: number, n: number) => ((a % n) + n) % n;

export class Trains {
  when: When;
  readonly all: Train[] = [];
  readonly ways: Way[] = [];
  lights: Signal['light'][] = [];
  unseen: (p: Point) => boolean = () => false; // nobody looks there now: trains may come and go
  lengths: Lengths; // of the trains the city has now
  private level = 0;
  private seed = 0;
  private ids = 1;
  private owner = new Int32Array(0); //  of every point: the train that has it
  private near: number[][] = []; //      of every point: the points a train there would be in the way of, on other ways too
  private signals: { way: number; back: boolean; from: number; to: number }[][] = []; // back: for trains on their way back on a line there and back; from, to: tiles along, their way
  private goodsWay = -1;
  private readonly bars: Barriers | undefined; // the level crossings
  private over = new Map<Way, { c: Live; from: number; to: number }[]>(); // which ones each way goes over: tiles along it
  private looked = 0;

  constructor(view: CityView, signals: Signal[], lengths: Lengths, when: When, bars?: Barriers) {
    this.lengths = lengths; this.when = when; this.bars = bars;
    this.setCity(view, signals);
  }

  // The city as it is after it grew. Its trains start afresh if the railway did.
  private laid = '';
  setCity(view: CityView, signals: Signal[]): void {
    const laid = JSON.stringify([view.townLevel, view.routes?.map(r => r.way), view.lines.map(l => [l.tracks, l.curve.length]), view.stations.map(s => [s.rect, s.routes])]);
    if (laid !== this.laid) {
      this.laid = laid; this.level = Math.min(4, view.townLevel); this.seed = view.world.seed;
      for (const t of this.all) t.gone = true;
      this.all.length = 0; this.ways.length = 0;
      this.lay(view);
    }
    this.see(signals);
    this.cross();
    this.berth();
    if (!this.all.length) this.muster(true);
    this.shine();
  }

  // ---------- the ways ----------

  private lay(view: CityView): void {
    // How many tracks there are at each place.
    const cells = new Map<number, { p: Point; tracks: number }[]>(), key = (x: number, y: number) => Math.floor(y) * 4096 + Math.floor(x);
    for (const l of view.lines) for (const p of l.curve) { const k = key(p.x, p.y), at = cells.get(k); if (at) at.push({ p, tracks: l.tracks }); else cells.set(k, [{ p, tracks: l.tracks }]); }
    const tracksAt = (p: Point) => {
      let best = 9, tracks = 1;
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) for (const c of cells.get(key(p.x + x, p.y + y)) ?? []) { const d = Math.hypot(c.p.x - p.x, c.p.y - p.y); if (d < best - 0.02 || (d < best + 0.02 && c.tracks > tracks)) { best = Math.min(d, best); tracks = c.tracks; } }
      return tracks;
    };
    let count = 0;
    view.routes?.forEach(({ way, stops }, line) => {
      if (!way || !stops) return;
      const off = way.points.map(p => tracksAt(p) === 2 ? APART : 0), n = off.length, WIDE = 3;
      // It eases over where two tracks become one.
      const eased = off.map((_, i) => { let sum = 0; for (let k = -WIDE; k <= WIDE; k++) sum += off[way.closed ? mod(i + k, n) : Math.min(n - 1, Math.max(0, i + k))]!; return sum / (2 * WIDE + 1); });
      const mostly = off.filter(o => o).length > n / 2;
      for (const back of way.closed && way.tracks === 2 && mostly ? [false, true] : [false]) {
        const src = back ? [...way.points].reverse() : way.points, side = back ? [...eased].reverse() : eased;
        const get = (i: number) => src[way.closed ? mod(i, n) : Math.min(n - 1, Math.max(0, i))]!;
        const rail = src.map((p, i) => { const a = get(i - 1), b = get(i + 1), d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: p.x * CELL - (b.y - a.y) / d * side[i]!, y: p.y * CELL + (b.x - a.x) / d * side[i]! }; });
        const { points, long } = even(rail, way.closed), step = long / (way.closed ? points.length : points.length - 1);
        this.ways.push({ line, closed: way.closed, long, points, first: count, step, round: long, half: 0, berths: [], halts: [], most: 1 });
        count += points.length;
      }
    });
    // A goods train has no station to call at: it goes round the longest finished line, right through.
    const loops = this.ways.filter(w => w.closed);
    this.goodsWay = this.level >= 3 && loops.length > 1 ? this.ways.indexOf(loops.reduce((a, b) => b.long > a.long ? b : a)) : -1;
    this.ways.forEach((w, i) => {
      w.half = Math.min(w.long / 2 - 1, (i === this.goodsWay ? Math.max(this.lengths.line, this.lengths.goods) : this.lengths.line) / 2);
      if (!w.closed) w.round = 2 * (w.long - 2 * w.half);
      w.halts = this.haltsOf(w, view);
    });
    // Which points are in each other's way.
    const grid = new Map<number, number[]>(), all = this.ways.flatMap(w => w.points);
    all.forEach((p, i) => { const k = key(p.x, p.y), at = grid.get(k); if (at) at.push(i); else grid.set(k, [i]); });
    this.near = all.map(p => { const out: number[] = []; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) for (const j of grid.get(key(p.x + x, p.y + y)) ?? []) if (Math.hypot(all[j]!.x - p.x, all[j]!.y - p.y) < CLEAR) out.push(j); return out; });
    this.owner = new Int32Array(all.length);
  }

  private haltsOf(w: Way, view: CityView): Halt[] {
    const halts: Halt[] = [], n = w.points.length;
    view.stations.forEach((s, station) => {
      if (s.routes && !s.routes.includes(w.line)) return;
      const r = { x: s.rect.x * CELL, y: s.rect.y * CELL, w: s.rect.w * CELL, h: s.rect.h * CELL };
      const by = w.points.map(p => Math.max(r.x - p.x, p.x - r.x - r.w, r.y - p.y, p.y - r.y - r.h) < SERVES + APART);
      const from = w.closed ? Math.max(0, by.indexOf(false)) : 0;
      for (let k = 0; k < n; k++) {
        if (!by[(from + k) % n]) continue;
        const start = k;
        while (k + 1 < n && by[(from + k + 1) % n]) k++;
        if ((k - start) * w.step > 5) halts.push({ at: (from + (start + k) / 2) * w.step, stay: s.name === 'Central' ? STAY_CENTRAL : STAY, station });
      }
    });
    if (w.closed) return halts.map(h => ({ ...h, at: mod(h.at, w.long) })).sort((a, b) => a.at - b.at);
    // There and back: once each way, and at both ends it turns round.
    const end = w.round / 2, on = halts.map(h => ({ ...h, at: h.at - w.half })), inside = on.filter(h => h.at > 6 && h.at < end - 6);
    const last = on.find(h => h.at >= end - 6), first = on.find(h => h.at <= 6), stand = (at: number, h?: Halt): Halt => ({ at, stay: TURN_ROUND, ...(h?.station === undefined ? {} : { station: h.station }) });
    return [stand(0, first), ...inside, stand(end, last), ...inside.map(h => ({ ...h, at: w.round - h.at }))].sort((a, b) => a.at - b.at);
  }

  // The points under a train whose middle goes from `a` to `b`, with its margins.
  private under(w: Way, a: number, b: number, half: number): number[] {
    const out: number[] = [], n = w.points.length, reach = half + MARGIN;
    if (w.closed) {
      const from = Math.floor((a - reach) / w.step), to = Math.min(from + n - 1, Math.ceil((b + reach) / w.step));
      for (let i = from; i <= to; i++) out.push(w.first + mod(i, n));
      return out;
    }
    const far = w.round / 2, A = this.along(w, a), B = this.along(w, b), turned = (at: number) => Math.floor(b / w.round + at) > Math.floor(a / w.round + at);
    const low = turned(0) ? 0 : Math.min(A, B), high = turned(0.5) ? far : Math.max(A, B);
    for (let i = Math.max(0, Math.floor((low + w.half - reach) / w.step)); i <= Math.min(n - 1, Math.ceil((high + w.half + reach) / w.step)); i++) out.push(w.first + i);
    return out;
  }
  private along(w: Way, at: number): number { const u = mod(at, w.round); return w.closed ? u : u <= w.round / 2 ? u : w.round - u; } // on a line: from its start, less half a train

  // The level crossings on each way.
  private cross(): void {
    this.over.clear();
    for (const w of this.ways) {
      const n = w.points.length, on = w.points.map(p => this.bars?.at(p)), list: { c: Live; from: number; to: number }[] = [], first = w.closed ? Math.max(0, on.findIndex(c => !c)) : 0;
      for (let k = 0; k < n; k++) {
        const c = on[(first + k) % n];
        if (!c) continue;
        const from = first + k;
        while (k + 1 < n && on[(first + k + 1) % n] === c) k++;
        list.push({ c, from: (from - 0.5) * w.step, to: (first + k + 0.5) * w.step });
      }
      this.over.set(w, list);
    }
  }
  // How far it is to each crossing: its near side and its far side, from the middle of the train.
  private ahead(t: Train): { c: Live; near: number; far: number }[] {
    const { way: w } = t, h = t.long / 2 + BESIDE, s = this.along(w, t.at) + (w.closed ? 0 : w.half), back = this.backwards(t);
    return (this.over.get(w) ?? []).map(({ c, from, to }) => {
      if (!w.closed) return back ? { c, near: s - to, far: s - from } : { c, near: from - s, far: to - s };
      const far = mod(to - s + h, w.long) - h;
      return { c, near: far - (to - from), far };
    });
  }
  // Has the crossings ahead closed in time. Returns how far it may go: not onto one that isn't shut.
  private call(t: Train, stopAt: number): number {
    if (!this.bars) return Infinity;
    let free = Infinity;
    const h = t.long / 2 + BESIDE;
    for (const { c, near, far } of this.ahead(t)) {
      if (far < -h) continue;
      const gap = near - h;
      if (gap < 0) { this.bars.call(c, true); continue; }
      if (!c.shut) free = Math.min(free, Math.max(0, gap - 0.5));
      if (gap > stopAt - t.at) continue; // it stops before it first
      const gains = (t.top * t.top - t.speed * t.speed) / (2 * STARTS), time = Math.max(0, t.halted) + (gap < gains ? (Math.sqrt(t.speed * t.speed + 2 * STARTS * gap) - t.speed) / STARTS : (t.top - t.speed) / STARTS + (gap - gains) / t.top);
      if (time < (c.closing ? WARNS + 3 : WARNS)) this.bars.call(c, gap - 0.5 < t.speed * t.speed / (2 * STOPS) + t.speed * 0.3 + 0.3);
    }
    return free;
  }

  // Where trains can wait: clear of every other way, at a signal if there is one.
  private berth(): void {
    const wayOf = (i: number) => this.ways.findLast(w => i >= w.first)!;
    this.ways.forEach((w, id) => {
      const n = w.points.length, steps = Math.floor(w.round / w.step), reach = w.half + MARGIN;
      const free = w.points.map((_, i) => this.near[w.first + i]!.every(j => { const o = wayOf(j); if (o !== w) return false; const d = Math.abs(j - w.first - i); return !w.closed || Math.min(d, n - d) <= 3; }));
      const roads = new Set((this.over.get(w) ?? []).flatMap(o => Array.from({ length: Math.ceil((o.to - o.from) / w.step) + 1 }, (_, k) => mod(Math.round(o.from / w.step) + k, n))));
      for (const open of [false, true]) { // not across a street, unless there is hardly another place
        const clear = (at: number) => this.under(w, at, at, w.half).every(i => free[i - w.first] && (open || !roads.has(i - w.first)));
        const ok = Array.from({ length: steps }, (_, k) => clear(k * w.step)), posts = w.closed ? this.signals.flatMap(s => s.filter(p => p.way === id).map(p => p.from - reach)) : [];
        const berths: number[] = [], apart = 2 * reach + SPACE, start = ok.indexOf(false);
        const put = (at: number) => { if (berths.every(b => { const d = mod(b - at, w.round); return Math.min(d, w.round - d) >= apart; })) berths.push(mod(at, w.round)); };
        for (let k = 1; k <= steps; k++) {
          const i = (start + k) % steps;
          if (start < 0 && k > 1) break;
          if (!ok[i]) continue;
          const from = i;
          let long = 0;
          while (long < steps - 1 && (start < 0 || ok[(from + long + 1) % steps])) { long++; k++; }
          // From the end back: the signal there, then the ones before it.
          const a = from * w.step, b = a + long * w.step, here = posts.map(p => a + mod(p - a, w.round)).filter(p => p <= b).sort((x, y) => y - x);
          if (!here.length || b - here[0]! > 14) put(b);
          here.forEach(put);
        }
        w.berths = berths.sort((x, y) => x - y);
        if (w.berths.length > Math.max(1, Math.round(w.long / EACH))) break;
      }
      // One berth is always left over, or nobody could move.
      w.most = Math.min(w.berths.length, w.closed ? Math.max(1, Math.min(w.berths.length - 1, Math.round(w.long / EACH))) : 1);
    });
  }

  // ---------- how many ----------

  // As many as belong to the hour, on every way. They come and go at a berth nobody looks at.
  private muster(now: boolean): void {
    const share = trainsAt(this.when);
    this.ways.forEach((w, i) => {
      const back = i > 0 && this.ways[i - 1]!.line === w.line, goods = i === this.goodsWay && w.most > 1, room = w.most - (goods ? 1 : 0);
      this.keep(w, false, Math.max(back ? 0 : 1, Math.round(room * share)), now);
      if (goods) this.keep(w, true, goodsRuns(this.when) ? 1 : 0, now);
    });
  }

  private keep(w: Way, goods: boolean, wanted: number, now: boolean): void {
    const here = this.all.filter(t => t.way === w && t.goods === goods), staying = here.filter(t => !t.leaving);
    staying.slice(wanted).forEach(t => { t.leaving = true; });
    for (const t of here.filter(t => t.leaving).slice(0, Math.max(0, wanted - staying.length))) t.leaving = false;
    const total = this.all.filter(t => t.way === w).length;
    let short = Math.min(wanted - here.length, Math.max(1, w.berths.length - 1) - total);
    // Spread out: each at the free berth farthest from the others.
    while (short-- > 0) {
      const gap = (b: number) => Math.min(w.round, ...this.all.filter(t => t.way === w).map(t => { const d = mod(t.at - b, w.round); return Math.min(d, w.round - d); }));
      const free = w.berths.filter(b => this.isFree(this.under(w, b, b, w.half), 0) && (now || this.unseen(this.on(w, b).at)));
      if (!free.length) return;
      const luck = noise(this.ids, w.first, this.seed + 881), at = this.all.some(t => t.way === w) ? free.reduce((a, b) => gap(b) > gap(a) ? b : a) : free[Math.floor(luck * free.length)]!;
      const long = Math.min(2 * w.half, goods ? this.lengths.goods : this.lengths.line);
      const t: Train = { id: this.ids++, way: w, goods, long, top: (goods ? SPEED_GOODS : SPEED[this.level as 0]) * (0.96 + 0.08 * luck), luck, at, speed: 0, till: at, halted: luck * 3, served: -1, waited: 0, blocked: false, held: [], leaving: false, gone: false, seen: now ? 1 : 0 };
      this.all.push(t);
      this.hold(t);
    }
  }

  // ---------- who may go ----------

  private isFree(points: number[], id: number): boolean { return points.every(i => this.near[i]!.every(j => !this.owner[j] || this.owner[j] === id)); }
  private hold(t: Train): void {
    for (const i of t.held) if (this.owner[i] === t.id) this.owner[i] = 0;
    t.held = this.under(t.way, t.at, t.till, t.way.half);
    for (const i of t.held) this.owner[i] = t.id;
  }
  private nextBerth(t: Train): number {
    const { berths, round } = t.way, u = mod(t.till, round), next = berths.find(b => b > u + 0.5) ?? berths[0]! + round;
    return t.till + (next - u);
  }
  private wants(t: Train): number[] { return this.under(t.way, t.till, this.nextBerth(t), t.way.half); }

  private ask(t: Train, first: Train | undefined): void {
    if (t.leaving && this.unseen(this.on(t.way, t.till).at)) return; // it ends its run there
    const wants = this.wants(t);
    if (this.isFree(wants, t.id)) {
      // Somebody has waited long for some of this: they go first. Not if they wait for this very train to be gone.
      if (first && first !== t) { const theirs = new Set(this.wants(first).flatMap(i => this.near[i]!)); if (wants.some(i => theirs.has(i)) && !t.held.some(i => theirs.has(i))) return; }
      t.till = this.nextBerth(t); t.waited = 0; t.blocked = false;
      this.hold(t);
      return;
    }
    // Behind a train of its own way that waits too, there's nothing to keep free for it.
    t.blocked = wants.every(i => this.near[i]!.every(j => { const o = this.owner[j]; if (!o || o === t.id) return true; const other = this.all.find(a => a.id === o); return !!other && (other.way !== t.way || other.till > other.at + 1); }));
  }

  // ---------- running ----------

  update(dt: number): void {
    this.looked -= dt;
    if (this.looked <= 0) { this.looked = 0.25; this.muster(false); this.shine(); }
    const waiting = this.all.filter(t => t.waited > PATIENT && t.blocked), first = waiting.reduce<Train | undefined>((a, b) => a && a.waited >= b.waited ? a : b, undefined);
    for (const t of this.all) {
      const { way: w } = t, brakes = t.speed * t.speed / (2 * STOPS);
      t.seen = Math.min(1, t.seen + dt * 2);
      if (t.halted > 0) t.halted -= dt;
      const halt = this.nextHalt(t), runs = Math.min(t.till, halt?.at ?? Infinity), stopAt = Math.min(runs, t.at + this.call(t, runs));
      if (t.till - t.at < brakes + t.top * 1.5 + 1) this.ask(t, first);
      if (t.speed === 0 && t.till - t.at < 0.05) { t.waited += dt; if (t.leaving && this.unseen(this.on(w, t.at).at)) { t.gone = true; continue; } } else t.waited = 0;
      if (t.halted > 0) continue;
      const left = stopAt - t.at;
      const most = Math.min(t.top, Math.sqrt(2 * STOPS * Math.max(0, left)));
      t.speed = Math.max(0, Math.min(most, t.speed + STARTS * dt));
      const came = t.at, before = Math.floor(came);
      t.at += Math.min(Math.max(0, left), t.speed * dt);
      if (left - t.speed * dt < 0.03) {
        t.speed = 0; t.at = t.at + Math.max(0, Math.min(0.03, left - t.speed * dt));
        if (halt && Math.abs(halt.at - t.at) < 0.08) { t.halted = halt.stay * (0.85 + 0.3 * noise(Math.round(t.at), t.id, 7)); t.served = halt.at; }
      }
      if (Math.floor(t.at) !== before || (t.speed === 0 && t.at !== came)) this.hold(t); // once it stands, all behind it is free
      // Numbers stay small: once round, it starts counting again.
      if (t.at >= w.round * 2 && t.speed > 0) { const k = w.round; t.at -= k; t.till -= k; t.served -= k; }
    }
    for (let i = this.all.length - 1; i >= 0; i--) if (this.all[i]!.gone) { const [t] = this.all.splice(i, 1); for (const p of t!.held) if (this.owner[p] === t!.id) this.owner[p] = 0; }
  }

  // The next place it calls at, as far along as it counts.
  private nextHalt(t: Train): { at: number; stay: number } | undefined {
    if (t.goods) return undefined;
    const { halts, round } = t.way, u = mod(t.at, round);
    let best: { at: number; stay: number } | undefined;
    for (const h of halts) {
      let ahead = mod(h.at - u, round);
      if (ahead > round - 0.2) ahead -= round; // it stands there
      const at = t.at + ahead;
      if (Math.abs(at - t.served) < 0.5) ahead += round;
      if (!best || t.at + ahead < best.at) best = { at: t.at + ahead, stay: h.stay };
    }
    return best;
  }

  // ---------- where they are ----------

  // Where a middle this far along is, and which way the track goes there.
  on(w: Way, at: number, off = 0): Pose {
    const s = this.along(w, at) + (w.closed ? 0 : w.half) + off, n = w.points.length, f = w.closed ? mod(s, w.long) / w.step : Math.min(n - 1.001, Math.max(0, s / w.step)), i = Math.floor(f), t = f - i;
    const a = w.points[i % n]!, b = w.points[(i + 1) % n]!, d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { at: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, way: { x: (b.x - a.x) / d, y: (b.y - a.y) / d } };
  }
  // The train with people in it that stands at this halt now (riders.ts).
  standing(w: Way, h: Halt): Train | undefined { return this.all.find(t => t.way === w && !t.goods && t.halted > 0 && t.speed === 0 && Math.abs(mod(t.served - h.at + 1, w.round) - 1) < 0.5 && Math.abs(t.served - t.at) < 0.5); }
  middle(t: Train): Point { return this.on(t.way, t.at).at; }
  // One of its cars, standing on its two bogies: `off` tiles ahead of the train's middle, `long` tiles long.
  car(t: Train, off: number, long: number): Pose {
    const a = this.on(t.way, t.at, off - long * 0.33).at, b = this.on(t.way, t.at, off + long * 0.33).at, d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, way: { x: (b.x - a.x) / d, y: (b.y - a.y) / d } };
  }
  // Going back the way it came, its last car in front.
  backwards(t: Train): boolean { return !t.way.closed && mod(t.at, t.way.round) >= t.way.round / 2; }

  // ---------- signals ----------

  // Which way each signal is for, and the track it answers for: up to the next one.
  private see(signals: Signal[]): void {
    const found = signals.map(s => this.ways.flatMap((w, way) => {
      let best = 1.7, at = -1;
      // Its points are a step apart, so from far away the next ones can't be near enough either.
      for (let i = 0; i < w.points.length;) { const p = w.points[i]!, d = Math.hypot(p.x - s.x, p.y - s.y); if (d < best) { best = d; at = i; } i += Math.max(1, Math.floor((d - best) / w.step)); }
      if (at < 0) return [];
      const n = w.points.length, a = w.points[w.closed ? mod(at - 1, n) : Math.max(0, at - 1)]!, b = w.points[w.closed ? (at + 1) % n : Math.min(n - 1, at + 1)]!, d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const ahead = -((b.x - a.x) * s.facing.x + (b.y - a.y) * s.facing.y) / d, right = ((s.x - a.x) * -(b.y - a.y) + (s.y - a.y) * (b.x - a.x)) / d;
      if (ahead > 0.8 && right > 0) return [{ way, back: false, from: at * w.step, to: 0 }];
      return ahead < -0.8 && right < 0 && !w.closed ? [{ way, back: true, from: w.long - at * w.step, to: 0 }] : [];
    }));
    for (const list of found) for (const s of list) {
      const w = this.ways[s.way]!, others = found.flat().filter(o => o !== s && o.way === s.way && o.back === s.back).map(o => w.closed ? mod(o.from - s.from, w.long) : o.from - s.from).filter(d => d > 1);
      s.to = Math.min(w.closed ? s.from + w.long / 2 : w.long, s.from + Math.min(SECTION, ...others));
    }
    this.signals = found;
    this.lights = signals.map(() => 'red');
  }

  // Red while somebody is on the track behind it or has it, unless that is the train it is showing the way.
  // One for a way no train goes stays red.
  private shine(): void {
    this.signals.forEach((list, i) => {
      this.lights[i] = !list.length || list.some(({ way, back, from, to }) => {
        const w = this.ways[way]!, n = w.points.length;
        let next: Train | undefined, nearest = 60;
        for (const t of this.all) {
          if (t.way !== w || this.backwards(t) !== back) continue;
          const s = this.along(w, t.at) + (w.closed ? 0 : w.half), nose = (back ? w.long - s : s) + t.long / 2, d = w.closed ? mod(from - nose + 1.5, w.long) : from - nose + 1.5;
          if (d >= 0 && d < nearest) { nearest = d; next = t; }
        }
        if (next && next.waited > 0) return true;
        for (let k = Math.ceil(from / w.step); k * w.step <= to; k++) {
          const at = w.closed ? mod(k, n) : Math.min(n - 1, Math.max(0, back ? n - 1 - k : k));
          for (const j of this.near[w.first + at]!) { const o = this.owner[j]; if (o && o !== next?.id) return true; }
        }
        return false;
      }) ? 'red' : 'green';
    });
  }
}

// The same line with points about a tile apart. closed: it joins up again.
function even(line: Point[], closed: boolean): { points: Point[]; long: number } {
  const src = closed ? [...line, line[0]!] : line, at = [0];
  for (let i = 1; i < src.length; i++) at.push(at[i - 1]! + Math.hypot(src[i]!.x - src[i - 1]!.x, src[i]!.y - src[i - 1]!.y));
  const long = at.at(-1)!, n = Math.max(2, Math.round(long)), points: Point[] = [];
  for (let k = 0, i = 0; k < n + (closed ? 0 : 1); k++) {
    const s = long * k / n;
    while (i < src.length - 2 && at[i + 1]! < s) i++;
    const a = src[i]!, b = src[i + 1]!, t = Math.min(1, (s - at[i]!) / (at[i + 1]! - at[i]! || 1));
    points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return { points, long };
}
