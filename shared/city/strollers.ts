// The townspeople on foot (docs/townspeople.md): they come out of a door, walk to another one near by along the
// pavement, sometimes stop on the way, and go in. How many, who, and where to goes by the hour (day.ts). Only in
// the page: nothing is saved, and they never change the city. Plain data, in tiles.
//
// Some go by bus or train: `trip` says how far they have got with that (riders.ts).
//
// A party is one to three people who walk together. All of it goes by how far along its line it is.
import type { Point, Rect } from '../town.ts';
import { gatesOf, VENUES, type Draw, type Gate } from './crowds.ts';
import { aboutNow, afootAt, lingers, pull, type When } from './day.ts';
import { FOLK_IDS, TOWNSPEOPLE, type Folk } from './folk.ts';
import type { Barriers, Live } from './barriers.ts';
import type { Lift, Lifts } from './lifts.ts';
import { liftOf, type RoadBridge } from './roadBridges.ts';
import type { Scenery } from './scenery.ts';
import type { CityView, ViewSite } from './view.ts';
import { PATIENCE, type Riders, type Trip, type Wait } from './riders.ts';
import { smooth, type Place, type Walking } from './walking.ts';

const PER = [22, 6, 2.2, 1.3, 0.9]; // street cells to one person at the busiest hour, by the street's level
const MOST = 600;
const NEAR = [5, 26]; //     cells as the crow flies from door to door
const PACE = 1.45; //        tiles a second
const DOORSTEP = 0.5; //     from the pavement to the door
const COMES = 6; //          a second, at most, out of the doors
const FAST = 1.7; //         a runner's pace, next to others'
const KERB_WAIT = 9; //      seconds, then they go and the cars wait
const HURRY = 1.6; //        off a level crossing, before the arms come down
const LOOK = 0.3; //         seconds between looks at the road
const TAIL = 1; //          of the way they came by, when they walk on
const RIDERS = 0.55; //     of all those on foot, how many may be waiting for a bus or a train, or on their way to one
const OVER = 5; //          groups on their way over each road bridge, when most people are out
const BY_BRIDGE = 60; //    cells to it at the most
const FAR_STOP = 75; //     tiles they walk to it at the most
const SWING = 1.1; //       tiles a second they go sideways at a turn
const UNSERVED = 15; //     seconds they wait once nothing comes there any more
// Who comes to a park to stay a while: parties on a mild day, by what is there; and how they stand along its edge.
const PARKS: Record<string, number> = { Garden: 1, Playground: 1.2, Fountain: 0.7, 'Botanic garden': 3 };
const GUESTS = 150, EDGE = 0.3, APART = 2.1, STAY = [20, 75] as const; // parties in all; tiles inside the edge, and between two places; seconds
const FANS = 0.3, FAN_NEAR = 30; // seconds between two parties to or from a match; cells they come from
const SIDE = 0.13; //        tiles they keep to their own right

export type Member = { who: Folk; back: number; side: number; step: number; by?: Point }; // by: how far beside the line one on a trip is now, for turning on the spot; back: tiles behind the first; side: to the right; step: where in a step it starts
export type Party = {
  members: Member[]; line: Point[]; at: number[]; long: number; s: number; pace: number; // at: how far along each point is
  roads: { from: number; to: number; spots: Point[] }[]; //  where its line crosses a road
  rails: { from: number; to: number; track: number }[]; //   where it is between the arms of a level crossing, and first on the track
  over?: string; //                                         the bridge it goes to the other island by
  lifts: { from: number; to: number; key: string }[]; //    where it is between the barriers of a bridge that opens
  stop?: { at: number; left: number };
  waited: number; look: number; going: boolean; walked: number; // going: not standing still
  park?: { site: string; spot: number; from: number; to: number }; // they stay in a park on their way: from and to, along their line, they are in it
  fan?: { site: string; home: boolean; from: number; to: number }; // to a match, or home from it; from and to, along their line, they are on its forecourt
  trip?: Trip; ends: [boolean, boolean]; loose: [number, number]; // ends: do they come and go at a door there, or walk on; loose: tiles at both ends that are on no street
  away?: boolean; //                                        nobody sees them now: aboard, or inside a station
};
export type Stand = { at: Point; way: Point; seen: number; walking: boolean; step: number; floor?: { rect: Rect; up: number } | undefined; roof?: { at: Point; road: Point } | undefined }; // seen: 0 to 1, at a door; step: of its walk, in rounds; floor: of a station; roof: of the shelter they stand before

const BEFORE = new Set<Trip['stage']>(['to', 'through', 'in', 'wait', 'on']);
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
// How far along each point of a line is.
const lengths = (line: Point[]): number[] => { const at = [0]; for (let i = 1; i < line.length; i++) at.push(at[i - 1]! + apart(line[i]!, line[i - 1]!)); return at; };

export class Strollers {
  readonly parties: Party[] = [];
  when: When;
  clear: (spots: Point[], seconds: number) => boolean = () => true; // nothing comes over these places
  closed: (site: string) => boolean = () => false; //  nobody goes in there: it's being built
  private near = new WeakMap<RoadBridge, ViewSite[][]>();
  lifts?: Lifts; //                                 the bridges that open for ships
  private view: CityView;
  private bars: Barriers | undefined;
  private walking: Walking;
  private doors: ViewSite[] = [];
  private parks: ViewSite[] = [];
  private homes: ViewSite[] = []; //  where those at a match live
  private venues: ViewSite[] = [];
  private gates = new Map<string, Gate[]>();
  private crowd = 0;
  private next = 0;
  private full = 0;
  private due = 0;
  private riders?: Riders;
  private goals = new Map<Wait, number>();
  private asked = 0;
  private seed: number;
  private readonly share: number;

  constructor(view: CityView, walking: Walking, when: When, share = 1, bars?: Barriers) {
    this.bars = bars;
    this.view = view; this.walking = walking; this.when = when; this.share = share; this.seed = (view.world.seed ^ 0x5bd1e995) >>> 0;
    this.set(view, walking); this.near = new WeakMap();
    for (let tries = 0; this.count < this.want && tries < MOST * 4; tries++) this.come(true);
    for (let tries = 0; tries < this.parks.length * 8; tries++) this.visit(true);
    for (let tries = 0; tries < MOST && this.flock(true); tries++);
  }

  // The city as it is after it grew. Whoever's way is gone, is gone.
  setCity(view: CityView, walking: Walking): void {
    this.set(view, walking); this.near = new WeakMap();
    for (let i = this.parties.length; i--;) if (this.lost(this.parties[i]!)) { if (!this.parties[i]!.trip || !this.stays(this.parties[i]!)) this.parties.splice(i, 1); }
    for (const p of this.parties) if (!p.trip || p.trip.stage === 'to' || p.trip.stage === 'from') { p.rails = this.railsOn(p.line, p.at); p.lifts = this.liftsOn(p.line, p.at); }
  }
  private lost({ line, at, park, fan }: Party): boolean {
    if (fan && !this.venues.some(s => s.id === fan.site)) return true;
    const own = park ?? fan;
    if (park && !this.parks.some(s => s.id === park.site)) return true;
    return line.slice(1, -1).some((p, i) => !(own && at[i + 1]! >= own.from && at[i + 1]! <= own.to) && this.walking.cellAt(p) === undefined);
  }
  private stays(p: Party): boolean { return !!p.away || !['to', 'wait', 'from'].includes(p.trip!.stage) || !!p.trip!.from.hall && p.trip!.stage === 'wait' || p.line.every((q, i) => p.at[i]! < p.loose[0] || p.at[i]! > p.long - p.loose[1] || this.walking.cellAt(q) !== undefined); }
  private set(view: CityView, walking: Walking): void {
    this.view = view; this.walking = walking;
    this.doors = view.sites.filter(s => s.use !== 'yard' && s.use !== 'support' && walking.isStreet(s.door));
    this.homes = view.sites.filter(s => (s.people?.residents ?? 0) > 0 && walking.isStreet(s.door));
    this.venues = view.sites.filter(s => VENUES.has(s.kind) && walking.isStreet(s.door));
    this.gates = new Map(this.venues.map(s => [s.id, gatesOf(s, view.cols, c => walking.isStreet(c))]));
    this.parks = this.doors.filter(s => s.use === 'structure' && s.name in PARKS);
    this.full = this.doors.length < 2 ? 0 : Math.min(MOST, walking.levels.reduce((n, l) => n + 1 / (PER[l] ?? PER.at(-1)!), 0)) * this.share;
  }

  luck(): number { let t = this.seed = this.seed + 0x6d2b79f5 >>> 0; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  get count(): number { return this.parties.reduce((n, p) => p.away || p.park || p.fan ? n : n + p.members.length, 0); }
  get want(): number { return Math.round(this.full * afootAt(this.when)); }

  // ---------- who, and where to ----------

  private pick<T>(list: readonly T[], weight: (t: T) => number): T | undefined {
    const sums: number[] = [];
    let n = 0;
    for (const t of list) sums.push(n += weight(t));
    const r = this.luck() * n;
    return n > 0 ? list[sums.findIndex(s => s > r)] : undefined;
  }
  // The doors nearest to a bridge's two ends, each on its own island.
  private endsOf(b: RoadBridge): ViewSite[][] {
    let ends = this.near.get(b);
    if (!ends) {
      const { cols, isle } = this.view;
      this.near.set(b, ends = b.ends.map(({ cell }) => { const far = (s: ViewSite) => Math.abs(s.door % cols - cell % cols) + Math.abs(Math.floor(s.door / cols) - Math.floor(cell / cols)); return this.doors.filter(s => isle[s.door] === isle[cell] && far(s) <= BY_BRIDGE).sort((p, q) => far(p) - far(q)).slice(0, 40); }));
    }
    return ends;
  }
  private drawOf(s: ViewSite): Draw | undefined { return this.when.draws?.find(d => d.site === s.id); }
  private pullOf(s: ViewSite, when: When): number { return this.closed(s.id) ? 0 : VENUES.has(s.kind) ? 8 * (this.drawOf(s)?.come ?? 0) : pull(this.view.zones[this.view.district[s.door] ?? -1], when) * (1 + s.level); }

  // Somebody comes out of a door, or (`about`: as the page opens) is on the way already.
  private come(about = false): boolean {
    const { cols, isle } = this.view, before = { ...this.when, hour: (this.when.hour + 22) % 24 };
    // Some go for a walk over a bridge, from a door near its one end to one near its other.
    const over = this.walking.spans.find(b => this.endsOf(b).every(d => d.length) && this.parties.filter(p => p.over === b.key).length < OVER * afootAt(this.when)), way = this.luck() < 0.5 ? 1 : 0, by = (e: 0 | 1) => this.endsOf(over!)[e]!;
    const from = this.pick(over ? by(way) : this.doors, s => this.pullOf(s, before) + 0.05); // from where people were
    if (!from || this.closed(from.id)) return false;
    const x = from.door % cols, y = Math.floor(from.door / cols), near = this.doors.filter(s => { const d = Math.abs(s.door % cols - x) + Math.abs(Math.floor(s.door / cols) - y); return s !== from && isle[s.door] === isle[from.door] && d >= NEAR[0]! && d <= NEAR[1]!; });
    const to = this.pick(over ? by(way ? 0 : 1) : near.length ? near : this.doors.filter(s => s !== from && isle[s.door] === isle[from.door]), s => this.pullOf(s, this.when));
    if (!to) return false;
    const a = this.walking.door(from, Math.floor(this.luck() * 3)), b = this.walking.door(to, Math.floor(this.luck() * 3)), legs = this.walking.route(a, b), leg = legs?.[0];
    if (!leg || legs.length > 1 || !('line' in leg)) return false; // not by ferry
    const members = this.members();
    if (!members) return false;
    const party = this.party(members, [this.doorstep(a, from), ...leg.line, this.doorstep(b, to)]), { long } = party, slow = this.slowest(members);
    if (over) party.over = over.key;
    if (about) party.s = this.luck() * long;
    // Now and then somebody stops: to look around, or to talk.
    if (slow <= 1 && this.luck() < (members.length > 1 ? 0.4 : 0.22)) {
      const spot = long * (0.25 + 0.5 * this.luck());
      if (spot > party.s && ![...party.roads, ...party.rails, ...party.lifts].some(r => spot > r.from - 1 && spot < r.to + 1 + members.at(-1)!.back)) party.stop = { at: spot, left: 4 + 9 * this.luck() };
    }
    this.parties.push(party);
    return true;
  }

  // ---------- to a match, and home ----------

  // One more party on its way there or home, if there should be. All of them by the ways in on every side.
  private flock(about = false): boolean {
    const { cols, isle } = this.view, on = new Map<string, number>();
    if (!this.full || !this.when.draws?.length) return false;
    for (const { fan, members } of this.parties) if (fan) { const k = fan.site + fan.home; on.set(k, (on.get(k) ?? 0) + members.length); }
    const wish = this.when.draws.flatMap(d => [{ site: d.site, home: false, n: d.coming }, { site: d.site, home: true, n: d.going }]).map(w => ({ ...w, n: Math.round(w.n * this.share) - (on.get(w.site + w.home) ?? 0) })).filter(w => w.n > 0 && !this.closed(w.site));
    const wanted = this.pick(wish, w => w.n), fan = wanted && { site: wanted.site, home: wanted.home }, gate = fan && this.pick(this.gates.get(fan.site) ?? [], () => 1);
    if (!fan || !gate) return false;
    const x = gate.door % cols, y = Math.floor(gate.door / cols), far = (s: ViewSite) => Math.abs(s.door % cols - x) + Math.abs(Math.floor(s.door / cols) - y);
    const from = this.pick(this.homes, s => isle[s.door] === isle[gate.door] && far(s) >= NEAR[0]! && far(s) <= FAN_NEAR && !this.closed(s.id) ? s.people!.residents ** 0.5 : 0), members = from && this.members();
    const site = this.venues.find(s => s.id === fan.site);
    if (!from || !members || !site) return true; // nobody this time
    const a = this.walking.door(from, Math.floor(this.luck() * 3)), b = this.walking.door(gate, Math.floor(this.luck() * 5)), way = this.onFoot(a, b);
    if (!way) return true;
    // Round its forecourt to the doors in the middle of one of its sides.
    const { w, h } = site.rect, side = Math.floor(this.luck() * 4), doors = [w / 2, w + h / 2, w * 1.5 + h, w * 2 + h * 1.5][side]! + (this.luck() - 0.5) * 0.8;
    const line = [this.doorstep(a, from), ...way, ...this.edgeOf(site).round(b.at, doors / (w + h) / 2)], n = way.length + 1;
    const party = this.party(members, fan.home ? line.reverse() : line), { at } = party, last = at.length - 1;
    party.fan = { ...fan, from: fan.home ? 0 : at[n]! - 0.01, to: fan.home ? at[last - n]! + 0.01 : party.long };
    if (!fan.home && this.luck() < 0.35) party.stop = { at: at[n]! + (party.long - at[n]!) * (0.3 + 0.65 * this.luck()), left: 5 + 20 * this.luck() }; // they wait for friends
    if (about) party.s = this.luck() * party.long;
    this.parties.push(party);
    return true;
  }

  // ---------- in the parks ----------

  guests(s: ViewSite): number { return this.full && !this.closed(s.id) ? Math.floor(PARKS[s.name]! * lingers(this.when) + (s.rect.x * 7 + s.rect.y * 13) % 10 / 10) : 0; }
  // Somebody comes to a park that could have more, stands about in it, and walks on to another door.
  private visit(about = false): boolean {
    const taken = new Map<string, Set<number>>();
    let all = 0;
    for (const { park } of this.parties) if (park) { all++; const at = taken.get(park.site); if (at) at.add(park.spot); else taken.set(park.site, new Set([park.spot])); }
    if (all >= GUESTS) return false;
    const site = this.pick(this.parks, s => Math.max(0, this.guests(s) - (taken.get(s.id)?.size ?? 0)));
    if (!site) return false;
    const { cols, isle } = this.view, here = this.walking.door(site, Math.floor(this.luck() * 3)), near = this.doors.filter(s => !this.parks.includes(s) && isle[s.door] === isle[site.door] && Math.abs(s.door % cols - site.door % cols) + Math.abs(Math.floor(s.door / cols) - Math.floor(site.door / cols)) < NEAR[1]!);
    const from = this.pick(near, s => this.pullOf(s, this.when) + 0.1), to = this.pick(near, s => this.pullOf(s, this.when) + 0.1);
    if (!from || !to) return false;
    const a = this.walking.door(from, Math.floor(this.luck() * 3)), b = this.walking.door(to, Math.floor(this.luck() * 3)), come = this.onFoot(a, here), go = this.onFoot(here, b), { round, spots } = this.edgeOf(site);
    const free = Array.from({ length: spots }, (_, i) => i).filter(i => !taken.get(site.id)?.has(i)), spot = free[Math.floor(this.luck() * free.length)], members = this.members();
    if (!come || !go || spot === undefined || !members) return false;
    const way = round(here.at, (spot + 0.5) / spots), before = [this.doorstep(a, from), ...come], party = this.party(members, [...before, ...way, ...[...way].reverse().slice(1), ...go, this.doorstep(b, to)]), n = before.length;
    party.park = { site: site.id, spot, from: party.at[n]! - 0.01, to: party.at[n + way.length * 2 - 2]! + 0.01 };
    party.stop = { at: party.at[n + way.length - 1]! - 0.15, left: STAY[0] + (STAY[1] - STAY[0]) * this.luck() }; // just before, where they look to its middle
    if (about) { if (this.luck() < 0.75) { party.s = party.stop.at; party.stop.left *= this.luck(); } else { party.s = this.luck() * party.long; if (party.s > party.stop.at) delete party.stop; } }
    this.parties.push(party);
    return true;
  }
  // A park's edge, a little inside: the way along it from the street to a place `t` of the way round, and a step in.
  private edgeOf({ rect: r }: ViewSite) {
    const x0 = r.x * 3 + EDGE, y0 = r.y * 3 + EDGE, w = r.w * 3 - EDGE * 2, h = r.h * 3 - EDGE * 2, long = (w + h) * 2, turns = [0, w, w + h, w * 2 + h];
    const at = (d: number): Point => { d = (d % long + long) % long; return d < w ? { x: x0 + d, y: y0 } : d < w + h ? { x: x0 + w, y: y0 + d - w } : d < w * 2 + h ? { x: x0 + w - (d - w - h), y: y0 + h } : { x: x0, y: y0 + h - (d - w * 2 - h) }; };
    const round = (gate: Point, t: number): Point[] => {
      const u = Math.min(w, Math.max(0, gate.x - x0)), v = Math.min(h, Math.max(0, gate.y - y0)), from = gate.y <= y0 ? u : gate.x >= x0 + w ? w + v : gate.y >= y0 + h ? w + h + w - u : w * 2 + h + h - v;
      const by = ((t * long - from) % long + long * 1.5) % long - long / 2, sign = Math.sign(by) || 1, end = at(from + by), mid = { x: x0 + w / 2, y: y0 + h / 2 }, d = Math.hypot(mid.x - end.x, mid.y - end.y) || 1;
      const corners = turns.map(c => ((c - from) * sign % long + long) % long).filter(d => d > 0.01 && d < Math.abs(by) - 0.01).sort((a, b) => a - b).map(d => at(from + d * sign));
      return [at(from), ...corners, end, { x: end.x + (mid.x - end.x) / d * 0.4, y: end.y + (mid.y - end.y) / d * 0.4 }];
    };
    return { round, spots: Math.min(10, Math.floor(long / APART)) };
  }
  private doorstep({ at: p, face }: Place, s: Pick<ViewSite, 'door'>): Point { const { cols } = this.view, m = { x: (s.door % cols + 0.5) * 3, y: (Math.floor(s.door / cols) + 0.5) * 3 }, d = Math.hypot(p.x - m.x, p.y - m.y) || 1; return { x: p.x + (face ? (p.x - m.x) / d * DOORSTEP : 0), y: p.y + (face ? (p.y - m.y) / d * DOORSTEP : 0) }; }
  private slowest(members: Member[]): number { return Math.min(...members.map(m => TOWNSPEOPLE[m.who] === 'old' ? 0.62 : TOWNSPEOPLE[m.who] === 'child' ? 0.85 : TOWNSPEOPLE[m.who] === 'runner' ? FAST : 1)); }
  private party(members: Member[], line: Point[]): Party {
    const at = lengths(line);
    return { members, line, at, long: at.at(-1)!, s: 0, pace: PACE * this.slowest(members) * (0.9 + 0.2 * this.luck()), roads: this.roadsOn(line, at), rails: this.railsOn(line, at), lifts: this.liftsOn(line, at), waited: 0, look: 0, going: true, walked: 0, ends: [true, true], loose: [0, 0] };
  }

  // ---------- by bus and by train ----------

  // What there is to ride on, and where it stops: once the buses and trains run, and again after the city grew.
  carry(riders: Riders, scenery: Pick<Scenery, 'stations' | 'buses'>): void {
    const first = !this.riders;
    this.riders = riders;
    riders.set(this.view, scenery, this.walking, [...this.doors, ...this.venues]);
    for (let i = this.parties.length; i--;) { const { trip } = this.parties[i]!; if (trip && !riders.again(trip)) this.parties.splice(i, 1); }
    this.goals = this.full ? this.goalsNow() : new Map();
    if (first) for (let tries = 0; tries < this.goals.size * 6; tries++) this.send(true);
    while (first && this.count > this.want + 3) { const i = this.parties.findIndex(p => !p.trip && !p.park); if (i < 0) break; this.parties.splice(i, 1); }
  }

  // After a match every stop and platform near it fills up.
  private goalsNow(): Map<Wait, number> {
    const goals = this.riders!.goals(this.when, this.closed);
    if (this.when.draws?.length) for (const [w, n] of goals) { const go = Math.max(0, ...w.doors.map(s => this.drawOf(s)?.go ?? 0)); if (go) goals.set(w, Math.max(n, w.spots.length * go)); }
    return goals;
  }
  // Parties on their way to each stop and platform, and waiting there.
  private waiting(): Map<Wait, Party[]> { const out = new Map<Wait, Party[]>(); for (const p of this.parties) if (p.trip && BEFORE.has(p.trip.stage)) { const at = out.get(p.trip.from); if (at) at.push(p); else out.set(p.trip.from, [p]); } return out; }

  // Somebody sets out for a stop or a platform that has fewer than it should, or (`about`) waits there already.
  private send(about = false): boolean {
    const riders = this.riders!, here = this.waiting();
    let all = 0;
    for (const list of here.values()) for (const p of list) all += p.members.length;
    if (all >= Math.max(3, this.want * RIDERS) + 40 * Math.max(0, ...(this.when.draws ?? []).map(d => d.go))) return false;
    const from = this.pick([...this.goals.keys()], w => Math.max(0, this.goals.get(w)! - (here.get(w)?.length ?? 0))), to = from && this.pick(riders.reach(from, this.when), o => Math.max(...o.to.doors.map(s => this.pullOf(s, this.when))));
    if (!from || !to) return false;
    const taken = new Set(here.get(from)?.map(p => p.trip!.spot)), spot = from.spots.findIndex((_, i) => !taken.has(i));
    if (spot < 0) return false;
    const before = { ...this.when, hour: (this.when.hour + 22) % 24 }, school = (w: Wait) => w.doors.find(s => s.id === w.site) ?? this.doors.find(s => s.id === w.site);
    const start = to.school && from.site ? school(from) : this.pick(from.doors, s => VENUES.has(s.kind) ? 20 * (this.drawOf(s)?.go ?? 0) : this.pullOf(s, before) + 0.05), dest = to.school && to.to.site ? school(to.to) : this.pick(to.to.doors, s => this.pullOf(s, this.when));
    if (!start || !dest || this.closed(start.id)) return false;
    const members = to.school ? this.pupils(!from.site) : this.members(), trip: Trip = { from, to: to.to, spot, dest, stage: 'to', left: 0, ...(to.school ? { school: true } : {}) };
    if (!members) return false;
    const a = this.walking.door(start, Math.floor(this.luck() * 3)), way = this.onFoot(a, from.gate ?? { cell: from.cell, at: from.spots[spot]!.at });
    if (!way || lengths(way).at(-1)! > FAR_STOP) return false;
    const p = this.party(members, [this.doorstep(a, start), ...way, ...(from.hall ? [from.hall] : [])]);
    p.trip = trip; p.ends = [true, !!from.hall]; p.loose = [DOORSTEP, from.hall ? apart(from.gate!.at, from.hall) + 0.1 : 1.5];
    if (about && this.luck() < 0.7) {
      if (from.hall) { this.walkOn(p, this.platformWay(trip), [true, false], false); trip.stage = 'in'; }
      p.s = p.long; trip.stage = 'wait'; trip.left = this.luck() * 50;
    } else if (about) p.s = this.luck() * p.long;
    this.parties.push(p);
    return true;
  }
  private onFoot(a: Place, b: Place): Point[] | undefined { const legs = this.walking.route(a, b), leg = legs?.[0]; return leg && legs.length === 1 && 'line' in leg ? leg.line : undefined; }
  private platformWay({ from, spot }: Trip): Point[] { const s = from.spots[spot]!; return smooth([...s.way!, s.at]); }
  // On a school day: a child with a grown-up, who only comes along to the stop; or children on their way home.
  private pupils(brought: boolean): Member[] {
    const pick = (is: RegExp) => this.pick(FOLK_IDS, id => is.test(TOWNSPEOPLE[id]) ? 1 : 0)!, one = (who: Folk, back: number, side: number): Member => ({ who, back, side, step: this.luck() });
    const kids = [one(pick(/child/), 0.08, SIDE - 0.3), ...(this.luck() < 0.35 ? [one(pick(/child/), 0.62, SIDE - 0.05)] : [])];
    return brought ? [one(pick(/home|old|office/), 0, SIDE + 0.12), ...kids] : kids;
  }

  // On along another line. `on`: from where they are, the last bit of the way they came by included, so nobody jumps.
  private walkOn(p: Party, line: Point[], ends: Party['ends'], street: boolean, on = false): void {
    let start = 0, whole = line;
    if (on) {
      const from = Math.max(0, p.s - TAIL), last = [this.spotOn(p, from), ...p.line.filter((_, i) => p.at[i]! > from + 0.01 && p.at[i]! < p.s - 0.01), this.spotOn(p, p.s)];
      start = lengths(last).at(-1)!;
      whole = [...last, ...smooth([last.at(-1)!, ...line]).slice(1)];
    }
    p.line = whole; p.at = lengths(whole); p.long = p.at.at(-1)!; p.s = start; p.ends = ends; p.away = false; p.waited = p.look = 0; p.loose = [start + 1.5, DOORSTEP];
    p.roads = street ? this.roadsOn(whole, p.at) : []; p.rails = street ? this.railsOn(whole, p.at) : []; p.lifts = street ? this.liftsOn(whole, p.at) : [];
  }
  private spotOn(p: Party, s: number): Point { const i = this.piece(p, s), a = p.line[i]!, b = p.line[i + 1]!, t = Math.min(1, (s - p.at[i]!) / (p.at[i + 1]! - p.at[i]! || 1)); return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }

  // From a stop or a station's doors to a door near it. False: there is no way.
  private leave(p: Party, w: Wait, dest: ViewSite, start: Point[], from: Place, on: boolean): boolean {
    for (const to of [dest, ...w.doors.slice(0, 4)]) {
      if (this.closed(to.id) || VENUES.has(to.kind) && !this.pullOf(to, this.when) && to !== dest) continue;
      const b = this.walking.door(to, Math.floor(this.luck() * 3)), way = this.onFoot(from, b);
      if (!way) continue;
      this.walkOn(p, [...start, ...way, this.doorstep(b, to)], [!on, true], true, on);
      p.loose[0] = on ? TAIL + 2 : lengths([...start, from.at]).at(-1)! + 0.1;
      if (p.trip) p.trip.stage = 'from';
      return true;
    }
    return false;
  }

  // A trip, a moment further. False: it's over, and they are gone.
  private ride(p: Party, t: Trip, dt: number): boolean {
    const riders = this.riders!, last = p.members.at(-1)!.back, through = p.s - last >= p.long;
    switch (t.stage) {
      case 'to': case 'in':
        if (t.stage === 'to' && t.from.hall) { if (through) { t.stage = 'through'; p.away = true; t.left = 3 + 4 * this.luck(); } return true; }
        if (p.s >= p.long) { p.s = p.long; p.going = false; t.stage = 'wait'; t.left = 0; }
        return true;
      case 'through':
        if ((t.left -= dt) <= 0) { t.stage = 'in'; this.walkOn(p, this.platformWay(t), [true, false], false); }
        return true;
      case 'wait': {
        t.left += dt; p.look -= dt;
        if (p.look > 0) return true;
        p.look = LOOK;
        if (riders.board(t)) {
          if (t.school && !t.from.site) this.goHome(p, t);
          this.walkOn(p, t.from.spots[t.spot]!.on, [false, true], false, true);
          t.stage = 'on';
          return true;
        }
        if (t.left < (this.goals.has(t.from) ? PATIENCE : UNSERVED)) return true;
        // Nothing came: they go home.
        if (!t.from.hall) return this.leave(p, t.from, this.home(t.from), [], { cell: t.from.cell, at: this.spotOn(p, p.s) }, true);
        t.to = t.from; t.dest = this.home(t.from); t.stage = 'off';
        this.walkOn(p, [...t.from.spots[t.spot]!.way!].reverse(), [false, true], false, true);
        return true;
      }
      case 'on':
        riders.keep(t);
        if (through) { t.stage = 'ride'; p.away = true; }
        return true;
      case 'ride': {
        const there = riders.arrived(t);
        if (there === 'gone') return false;
        if (!there) return true;
        if (!t.to.hall) return this.leave(p, t.to, t.dest, t.to.off, { cell: t.to.cell, at: t.to.off.at(-1)! }, false);
        t.spot = Math.floor(this.luck() * t.to.spots.length); t.stage = 'off';
        const s = t.to.spots[t.spot]!;
        this.walkOn(p, smooth([...s.on].reverse().concat([...s.way!].reverse())), [true, true], false);
        p.s = -this.luck() * 1.5; // one after the other
        return true;
      }
      case 'off':
        if (through) { t.stage = 'out'; p.away = true; t.left = 2 + 3 * this.luck(); }
        return true;
      case 'out': return (t.left -= dt) > 0 || this.leave(p, t.to, t.dest, [t.to.hall!], t.to.gate!, false);
      case 'from': return !through;
    }
  }
  private home(w: Wait): ViewSite { return this.pick(w.doors, s => VENUES.has(s.kind) ? 0 : this.pullOf(s, this.when) + 0.01) ?? w.doors[0]!; }
  // The grown-up who brought a child to the school bus walks home again.
  private goHome(p: Party, t: Trip): void {
    const adult: Party = { ...p, members: p.members.slice(0, 1), loose: [...p.loose], pace: PACE * 0.9 };
    delete adult.trip;
    p.members = p.members.slice(1);
    if (adult.members[0] && p.members.length && this.leave(adult, t.from, this.home(t.from), [], { cell: t.from.cell, at: this.spotOn(p, p.s) }, true)) this.parties.push(adult);
  }

  // Mostly one; sometimes two together. A child always comes with a grown-up.
  private members(): Member[] | undefined {
    const about = (id: Folk) => aboutNow(TOWNSPEOPLE[id], this.when), first = this.pick(FOLK_IDS, about);
    if (!first) return undefined;
    const life = TOWNSPEOPLE[first], one = (who: Folk, back: number, side: number): Member => ({ who, back, side, step: this.luck() }), others = FOLK_IDS.filter(id => id !== first);
    if (life === 'child') {
      const adult = this.pick(others, id => /home|old|office/.test(TOWNSPEOPLE[id]) ? 1 : 0)!, second = this.luck() < 0.3 ? this.pick(others, id => TOWNSPEOPLE[id] === 'child' ? 1 : 0) : undefined;
      return [one(adult, 0, SIDE + 0.12), one(first, 0.08, SIDE - 0.3), ...(second ? [one(second, 0.62, SIDE - 0.05)] : [])];
    }
    if (life !== 'runner' && this.luck() < 0.2) { const friend = this.pick(others, id => TOWNSPEOPLE[id] === 'child' || TOWNSPEOPLE[id] === 'runner' ? 0 : TOWNSPEOPLE[id] === life ? 3 : about(id)); if (friend) return [one(first, 0, SIDE + 0.17), one(friend, 0.05, SIDE - 0.24)]; }
    return [one(first, 0, SIDE + 0.24 * (this.luck() - 0.5))];
  }

  private roadsOn(line: Point[], at: number[]): Party['roads'] {
    const out: Party['roads'] = [];
    let open: Party['roads'][number] | undefined;
    for (let i = 1; i < line.length; i++) {
      const n = Math.ceil((at[i]! - at[i - 1]!) / 0.15);
      for (let k = 0; k < n; k++) {
        const t = k / n, p = { x: line[i - 1]!.x + (line[i]!.x - line[i - 1]!.x) * t, y: line[i - 1]!.y + (line[i]!.y - line[i - 1]!.y) * t }, s = at[i - 1]! + (at[i]! - at[i - 1]!) * t;
        if (!this.walking.onRoad(p)) { open = undefined; continue; }
        if (!open) out.push(open = { from: s, to: s, spots: [] });
        open.to = s;
        if (!open.spots.length || Math.hypot(p.x - open.spots.at(-1)!.x, p.y - open.spots.at(-1)!.y) > 0.6) open.spots.push(p);
      }
    }
    return out;
  }

  private railsOn(line: Point[], at: number[]): Party['rails'] {
    const out: Party['rails'] = [], { bars } = this;
    if (!bars?.all.length) return out;
    let open: Party['rails'][number] | undefined;
    for (let i = 1; i < line.length; i++) for (let s = at[i - 1]!; s < at[i]!; s += 0.15) {
      const t = (s - at[i - 1]!) / (at[i]! - at[i - 1]!), p = { x: line[i - 1]!.x + (line[i]!.x - line[i - 1]!.x) * t, y: line[i - 1]!.y + (line[i]!.y - line[i - 1]!.y) * t };
      if (!bars.at(p)) { open = undefined; continue; }
      if (!open) out.push(open = { from: s, to: s, track: Infinity });
      open.to = s;
      if (open.track === Infinity && bars.onTrack(p)) open.track = s;
    }
    return out;
  }
  private liftsOn(line: Point[], at: number[]): Party['lifts'] {
    const out: Party['lifts'] = [];
    line.forEach((p, i) => {
      const on = this.walking.bridgeAt(p), l = on && liftOf(on.bridge), last = out.at(-1);
      if (!on || !l || on.s < l.from - 1.5 || on.s > l.to + 1.5) return;
      if (last?.key === on.bridge.key && last.to > at[i - 1]! - 0.01) last.to = at[i]!; else out.push({ from: at[i]!, to: at[i]!, key: on.bridge.key });
    });
    return out;
  }
  // Is somebody walking there, between the barriers of a bridge that opens?
  onLift(l: Lift): boolean { return this.parties.some(p => !p.away && p.lifts.some(r => r.key === l.bridge.key && p.s > r.from && p.s - p.members.at(-1)!.back < r.to)); }
  // As the page opens nobody is where they couldn't have walked on.
  clearLifts(): void { for (let i = this.parties.length; i--;) if (this.lifts?.all.some(l => (l.up > 0 || !this.lifts!.lets(l, 30)) && this.parties[i]!.lifts.some(r => r.key === l.bridge.key && this.parties[i]!.s > r.from && this.parties[i]!.s - this.parties[i]!.members.at(-1)!.back < r.to))) this.parties.splice(i, 1); }
  // Which crossing this stretch of its way is on.
  private railAt(p: Party, r: Party['rails'][number]): Live | undefined { const s = Math.min(r.to, r.from + 0.01), i = this.piece(p, s), a = p.line[i]!, b = p.line[i + 1]!, t = (s - p.at[i]!) / (p.at[i + 1]! - p.at[i]! || 1); return this.bars?.at({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); }
  // Is somebody walking there, between the arms?
  holds(c: Live): boolean { return this.parties.some(p => !p.away && p.rails.some(r => p.s > r.from && p.s - p.members.at(-1)!.back < r.to && this.railAt(p, r) === c)); }

  // ---------- every moment ----------

  update(dt: number): void {
    this.due += dt * COMES;
    if (this.due >= 1) { this.due = Math.min(this.due - 1, 1); if (this.count < this.want) this.come(); }
    if (this.riders && (this.asked -= dt) <= 0) { this.asked = 1; this.goals = this.full ? this.goalsNow() : new Map(); for (let k = 0; k < 3; k++) this.send(); }
    if ((this.next -= dt) <= 0) { this.next = 0.5; this.visit(); }
    if ((this.crowd -= dt) <= 0) { this.crowd = FANS; this.flock(); }
    const wet = (this.when.air?.fall ?? 0) > 0.1;
    for (let i = this.parties.length; i--;) {
      const p = this.parties[i]!, { trip } = p;
      if (wet && p.park && p.stop) { if (p.s < p.stop.at) delete p.stop; else p.stop.left = Math.min(p.stop.left, 1 + 3 * p.members[0]!.step); } // it rains: out of the park
      if (!p.away && trip?.stage !== 'wait') this.go(p, dt); else p.going = false;
      if (trip ? !this.ride(p, trip, dt) : p.s - p.members.at(-1)!.back >= p.long) this.parties.splice(i, 1);
      else if (trip || p.park || p.members[0]!.by) this.swing(p, dt);
    }
  }

  private go(p: Party, dt: number): void {
    p.going = false;
    if (p.stop && p.s >= p.stop.at) { p.stop.left -= dt; if (p.stop.left > 0) return; delete p.stop; }
    let step = p.pace * dt;
    const rail = p.rails.find(r => r.to > p.s), c = rail && this.railAt(p, rail);
    if (rail && c && (c.closing || c.up < 1)) { // a train is coming: wait at the arms, or hurry off
      const last = p.members.at(-1)!.back;
      if (p.s <= rail.from) { if (rail.from - p.s < 0.25 + 1.4 * p.members[0]!.step + step) return; }
      else if (c.up < 1 && p.s < rail.track && rail.track - p.s < step + 0.1) return;
      else if (p.s - last < rail.to) step *= HURRY;
    }
    const lift = p.lifts.find(r => r.from >= p.s), at = lift && this.lifts?.all.find(l => l.bridge.key === lift.key);
    if (lift && at && lift.from - p.s < 0.2 + 1.4 * p.members[0]!.step + step && !this.lifts!.lets(at, (lift.to - p.s + p.members.at(-1)!.back) / p.pace)) return; // a ship is coming
    const road = p.roads.find(r => r.from > p.s - 0.001);
    if (road && road.from - p.s <= step + 0.05) { // at the kerb
      p.waited += dt; p.look -= dt;
      if (p.look > 0) return;
      p.look = LOOK;
      if (p.waited < KERB_WAIT && !this.clear(road.spots, (road.to - road.from + p.members.at(-1)!.back) / p.pace + 0.4)) return;
      p.waited = 0; p.look = 0;
      step = Math.max(step, road.from - p.s + 0.01); // off it goes
    }
    p.s += step; p.walked += step; p.going = true;
  }

  // Where one of them is, and which way it looks.
  stand(p: Party, m: Member): Stand {
    const s = Math.max(0, Math.min(p.long, p.s - m.back)), i = this.piece(p, s), a = p.line[i]!, b = p.line[i + 1]!, d = p.at[i + 1]! - p.at[i]! || 1, t = (s - p.at[i]!) / d, way = { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
    const [from, to] = p.ends, by = m.side * Math.min(1, from ? s / 1.2 : 1, to ? (p.long - s) / 1.2 : 1), at = { x: a.x + (b.x - a.x) * t + (m.by?.x ?? -way.y * by), y: a.y + (b.y - a.y) * t + (m.by?.y ?? way.x * by) };
    const waits = p.trip?.stage === 'wait', talks = !p.going && (!!p.stop || waits && !p.trip!.school) && p.members.length === 2, sign = Math.sign(p.members[0]!.side - p.members[1]?.side!) * (m === p.members[0] ? -1 : 1);
    return { at, way: talks ? { x: -way.y * sign, y: way.x * sign } : waits ? p.trip!.from.look : way, seen: p.away ? 0 : Math.max(0, Math.min(1, from ? (p.s - m.back) / DOORSTEP : 1, to ? (p.long - (p.s - m.back)) / DOORSTEP : 1)), walking: p.going, step: m.step + p.walked / 1.05, floor: p.trip && this.riders?.floor(at, p.trip), roof: p.trip && this.riders?.roof(p.trip) };
  }
  // They swing round each other at a turn rather than change places at once.
  private swing(p: Party, dt: number): void {
    for (const m of p.members) {
      const was = m.by;
      delete m.by;
      if (p.away) continue;
      const { at, seen } = this.stand(p, m), on = this.spotOn(p, Math.max(0, Math.min(p.long, p.s - m.back))), x = at.x - on.x, y = at.y - on.y, d = was && seen > 0 ? Math.hypot(x - was.x, y - was.y) : 0, k = d > SWING * dt ? SWING * dt / d : 1;
      m.by = was && d ? { x: was.x + (x - was.x) * k, y: was.y + (y - was.y) * k } : { x, y };
    }
  }
  private piece(p: Party, s: number): number { let a = 0, b = p.at.length - 2; while (a < b) { const m = a + b + 1 >> 1; if (p.at[m]! <= s) a = m; else b = m - 1; } return a; }

  // Those on a road now, for the cars.
  crossing(): Point[] {
    const out: Point[] = [];
    for (const p of this.parties) if (!p.away) for (const r of p.roads) if (p.s > r.from && p.s - p.members.at(-1)!.back < r.to) { for (const m of p.members) if (p.s - m.back > r.from && p.s - m.back < r.to) out.push(this.stand(p, m).at); break; }
    return out;
  }
}
