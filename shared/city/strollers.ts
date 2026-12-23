// The townspeople on foot (docs/townspeople.md): they come out of a door, walk to another one near by along the
// pavement, sometimes stop on the way, and go in. How many, who, and where to goes by the hour (day.ts). Only in
// the page: nothing is saved, and they never change the city. Plain data, in tiles.
//
// A party is one to three people who walk together. All of it goes by how far along its line it is.
import type { Point } from '../town.ts';
import { aboutNow, afootAt, pull, type When } from './day.ts';
import { FOLK_IDS, TOWNSPEOPLE, type Folk } from './folk.ts';
import type { CityView, ViewSite } from './view.ts';
import type { Walking } from './walking.ts';

const PER = [22, 6, 2.2, 1.3, 0.9]; // street cells to one person at the busiest hour, by the street's level
const MOST = 600;
const NEAR = [5, 26]; //     cells as the crow flies from door to door
const PACE = 1.45; //        tiles a second
const DOORSTEP = 0.5; //     from the pavement to the door
const COMES = 6; //          a second, at most, out of the doors
const FAST = 1.7; //         a runner's pace, next to others'
const KERB_WAIT = 9; //      seconds, then they go and the cars wait
const LOOK = 0.3; //         seconds between looks at the road
const SIDE = 0.13; //        tiles they keep to their own right

export type Member = { who: Folk; back: number; side: number; step: number }; // back: tiles behind the first; side: to the right; step: where in a step it starts
export type Party = {
  members: Member[]; line: Point[]; at: number[]; long: number; s: number; pace: number; // at: how far along each point is
  roads: { from: number; to: number; spots: Point[] }[]; //  where its line crosses a road
  stop?: { at: number; left: number }; to: string;
  waited: number; look: number; going: boolean; walked: number; // going: not standing still
};
export type Stand = { at: Point; way: Point; seen: number; walking: boolean; step: number }; // seen: 0 to 1, at a door; step: of its walk, in rounds

export class Strollers {
  readonly parties: Party[] = [];
  when: When;
  clear: (spots: Point[], seconds: number) => boolean = () => true; // nothing comes over these places
  closed: (site: string) => boolean = () => false; //  nobody goes in there: it's being built
  private view: CityView;
  private walking: Walking;
  private doors: ViewSite[] = [];
  private full = 0;
  private due = 0;
  private seed: number;
  private readonly share: number;

  constructor(view: CityView, walking: Walking, when: When, share = 1) {
    this.view = view; this.walking = walking; this.when = when; this.share = share; this.seed = (view.world.seed ^ 0x5bd1e995) >>> 0;
    this.set(view, walking);
    for (let tries = 0; this.count < this.want && tries < MOST * 4; tries++) this.come(true);
  }

  // The city as it is after it grew. Whoever's way is gone, is gone.
  setCity(view: CityView, walking: Walking): void {
    this.set(view, walking);
    for (let i = this.parties.length; i--;) if (this.parties[i]!.line.slice(1, -1).some(p => walking.cellAt(p) === undefined)) this.parties.splice(i, 1);
  }
  private set(view: CityView, walking: Walking): void {
    this.view = view; this.walking = walking;
    this.doors = view.sites.filter(s => s.use !== 'yard' && s.use !== 'support' && walking.isStreet(s.door));
    this.full = this.doors.length < 2 ? 0 : Math.min(MOST, walking.levels.reduce((n, l) => n + 1 / (PER[l] ?? PER.at(-1)!), 0)) * this.share;
  }

  luck(): number { let t = this.seed = this.seed + 0x6d2b79f5 >>> 0; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  get count(): number { return this.parties.reduce((n, p) => n + p.members.length, 0); }
  get want(): number { return Math.round(this.full * afootAt(this.when)); }

  // ---------- who, and where to ----------

  private pick<T>(list: readonly T[], weight: (t: T) => number): T | undefined {
    const sums: number[] = [];
    let n = 0;
    for (const t of list) sums.push(n += weight(t));
    const r = this.luck() * n;
    return n > 0 ? list[sums.findIndex(s => s > r)] : undefined;
  }
  private pullOf(s: ViewSite, when: When): number { return this.closed(s.id) ? 0 : pull(this.view.zones[this.view.district[s.door] ?? -1], when) * (1 + s.level); }

  // Somebody comes out of a door, or (`about`: as the page opens) is on the way already.
  private come(about = false): boolean {
    const { cols, isle } = this.view, before = { ...this.when, hour: (this.when.hour + 22) % 24 };
    const from = this.pick(this.doors, s => this.pullOf(s, before) + 0.05); // from where people were
    if (!from || this.closed(from.id)) return false;
    const x = from.door % cols, y = Math.floor(from.door / cols), near = this.doors.filter(s => { const d = Math.abs(s.door % cols - x) + Math.abs(Math.floor(s.door / cols) - y); return s !== from && isle[s.door] === isle[from.door] && d >= NEAR[0]! && d <= NEAR[1]!; });
    const to = this.pick(near.length ? near : this.doors.filter(s => s !== from && isle[s.door] === isle[from.door]), s => this.pullOf(s, this.when));
    if (!to) return false;
    const a = this.walking.door(from, Math.floor(this.luck() * 3)), b = this.walking.door(to, Math.floor(this.luck() * 3)), legs = this.walking.route(a, b), leg = legs?.[0];
    if (!leg || legs.length > 1 || !('line' in leg)) return false; // not by ferry
    const members = this.members();
    if (!members) return false;
    const step = (p: Point, face: Point | undefined, s: ViewSite) => { const m = { x: (s.door % cols + 0.5) * 3, y: (Math.floor(s.door / cols) + 0.5) * 3 }, d = Math.hypot(p.x - m.x, p.y - m.y) || 1; return { x: p.x + (face ? (p.x - m.x) / d * DOORSTEP : 0), y: p.y + (face ? (p.y - m.y) / d * DOORSTEP : 0) }; };
    const line = [step(a.at, a.face, from), ...leg.line, step(b.at, b.face, to)], at = [0];
    for (let i = 1; i < line.length; i++) at.push(at[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y));
    const long = at.at(-1)!, slow = Math.min(...members.map(m => TOWNSPEOPLE[m.who] === 'old' ? 0.62 : TOWNSPEOPLE[m.who] === 'child' ? 0.85 : TOWNSPEOPLE[m.who] === 'runner' ? FAST : 1));
    const party: Party = { members, line, at, long, s: 0, pace: PACE * slow * (0.9 + 0.2 * this.luck()), roads: this.roadsOn(line, at), to: to.id, waited: 0, look: 0, going: true, walked: 0 };
    if (about) party.s = this.luck() * long;
    // Now and then somebody stops: to look around, or to talk.
    if (slow <= 1 && this.luck() < (members.length > 1 ? 0.4 : 0.22)) {
      const spot = long * (0.25 + 0.5 * this.luck());
      if (spot > party.s && !party.roads.some(r => spot > r.from - 1 && spot < r.to + 1 + members.at(-1)!.back)) party.stop = { at: spot, left: 4 + 9 * this.luck() };
    }
    this.parties.push(party);
    return true;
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

  // ---------- every moment ----------

  update(dt: number): void {
    this.due += dt * COMES;
    if (this.due >= 1) { this.due = Math.min(this.due - 1, 1); if (this.count < this.want) this.come(); }
    for (let i = this.parties.length; i--;) { const p = this.parties[i]!; this.go(p, dt); if (p.s - p.members.at(-1)!.back >= p.long) this.parties.splice(i, 1); }
  }

  private go(p: Party, dt: number): void {
    p.going = false;
    if (p.stop && p.s >= p.stop.at) { p.stop.left -= dt; if (p.stop.left > 0) return; delete p.stop; }
    let step = p.pace * dt;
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
    const by = m.side * Math.min(1, s / 1.2, (p.long - s) / 1.2), at = { x: a.x + (b.x - a.x) * t - way.y * by, y: a.y + (b.y - a.y) * t + way.x * by };
    const talks = !p.going && !!p.stop && p.members.length > 1, sign = Math.sign(p.members[0]!.side - p.members[1]?.side!) * (m === p.members[0] ? -1 : 1);
    return { at, way: talks ? { x: -way.y * sign, y: way.x * sign } : way, seen: Math.max(0, Math.min(1, (p.s - m.back) / DOORSTEP, (p.long - (p.s - m.back)) / DOORSTEP)), walking: p.going, step: m.step + p.walked / 1.05 };
  }
  private piece(p: Party, s: number): number { let a = 0, b = p.at.length - 2; while (a < b) { const m = a + b + 1 >> 1; if (p.at[m]! <= s) a = m; else b = m - 1; } return a; }

  // Those on a road now, for the cars.
  crossing(): Point[] {
    const out: Point[] = [];
    for (const p of this.parties) for (const r of p.roads) if (p.s > r.from && p.s - p.members.at(-1)!.back < r.to) { for (const m of p.members) if (p.s - m.back > r.from && p.s - m.back < r.to) out.push(this.stand(p, m).at); break; }
    return out;
  }
}
