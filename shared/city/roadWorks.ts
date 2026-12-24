// Road works (docs/building-works.md): a stretch of a street gets its new surface one lane at a time. Cones close a
// lane, the old road is taken off, the new one is laid, and then it is the other lane's turn. The street stays open:
// the two ways take turns on the lane that is left (docs/traffic.md). Worked out in the page and never saved.
import type { Street } from '../modernRoads.ts';
import type { Point } from '../town.ts';
import { straight } from './buses.ts';
import type { Drive } from './drivers.ts';
import { LANE, type Lanes, type Path } from './lanes.ts';
import { placesOf } from './parking.ts';
import { CELL } from './planGrid.ts';
import type { Scenery } from './scenery.ts';
import type { Car } from './traffic.ts';
import type { CityView } from './view.ts';

export const AT_ONCE = 4; //           stretches in the whole city
const LONGEST = 5, SHORTEST = 3; //    cells
const FIRST = 22, EACH = 14; //        seconds for a lane, and for each of its cells
export const TAPER = 1.6; //           tiles in which the cars move over, and back
const PACE = 1.9; //                   tiles a second past the works
const GREEN = 11, LINE = 0.3, GAP = 0.45; // seconds one way goes first while others wait; tiles before the works where they wait; and between two cars
const SOON = 14; //                    tiles

// Lane 0 goes the way its cells are listed (to the right or down on the plan), lane 1 comes back.
export type Side = 0 | 1;
export type Stretch = {
  id: string; cells: number[]; ahead: Point; //  ahead: one step along it
  lanes: [Path[], Path[]]; //                    each in the order it is driven
  done: 0 | 1 | 2; at: number; of: number; //    lanes that are finished; seconds into the one that is dug up now, and how many it takes
  shut?: Side; //                                 the lane cars can't use now
  go: Side; since: number; open: boolean; //      which way may drive in, since when, and whether it still may
  inside: { car: Car; side: Side; to: number }[]; claims: Map<Drive, Side>;
};
type Road = { cars: Car[]; clock: number; on: Map<Path, Car[]>; lanes: Lanes; further(car: Car): Path | undefined; drivers: { all: Drive[] }; parkers: { wallsOn(p: Path): readonly number[] | undefined } };
const other = (s: Side): Side => s ? 0 : 1, soft = (k: number) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };
const away = (c: Car) => c.away > 0 || !!c.spot || !!c.rush;

// How far along the work on a lane is: cones out, the old road off, the new one down, cones in. Each 0 to 1.
export const PARTS = { cones: [0, 0.07], off: [0.09, 0.47], on: [0.52, 0.9], clear: [0.93, 1] } as const;
export const part = (k: number, name: keyof typeof PARTS): number => Math.max(0, Math.min(1, (k - PARTS[name][0]) / (PARTS[name][1] - PARTS[name][0])));

// The streets that get works now: straight and plain, changed or used more than before, with a cell to wait in at both ends.
export function pickWorks(view: Pick<CityView, 'cols' | 'bays' | 'sites'>, old: Pick<Scenery, 'streets'>, now: Pick<Scenery, 'streets' | 'stations'> & Partial<Pick<Scenery, 'buses' | 'railCells'>>, lanes: Lanes, taken: number[][] = []): number[][] {
  const { cols } = view, room = AT_ONCE - taken.length, was = new Map(old.streets.map(s => [s.cy * cols + s.cx, s])), look = (s: Street) => s.piece.id + s.piece.turn + (s.upgrade?.kind ?? '');
  const here = new Map(now.streets.map(s => [s.cy * cols + s.cx, s])), changed = now.streets.filter(s => { const o = was.get(s.cy * cols + s.cx); return o && !o.upgrade && !s.upgrade && s.level > 0 && (look(o) !== look(s) || o.level < s.level) && o.piece.turn % 2 === s.piece.turn % 2; });
  if (room <= 0 || !changed.length) return [];
  const near = (i: number) => [i, i - 1, i + 1, i - cols, i + cols], no = new Set([...taken.flat().flatMap(near), ...(now.buses?.stops ?? []).map(s => s.cell), ...(now.railCells ?? []).flatMap(near), ...(view.bays ?? []).map(b => b.cell)]);
  for (const p of placesOf(view, now, lanes)) for (const s of p.spaces) for (const w of [s.in, s.out]) for (const c of w?.chain ?? []) no.add(c.path.cell);
  for (const { since, rect: { x, y, w, h } } of view.sites) if (since !== undefined) for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) no.add(j * cols + i); // lorries stop there
  const path = (a: number, b: number, c: number) => lanes.paths.get(`${a}>${b}>${c}`), plain = (i: number, d: number) => { const s = here.get(i); return [path(i - d, i, i + d), path(i + d, i, i - d)].every(p => p && straight(p, s, lanes, true)); };
  const waits = (i: number, d: number) => { const p = [...lanes.gates.get(`${i - d}>${i}`) ?? []]; return p.length > 0 && p.every(q => q.long > 2.9 && (q.kind === 'street' || q.kind === 'bend')) && !lanes.junctions.has(i); }; // room for the longest bus
  const good = new Set(changed.map(s => s.cy * cols + s.cx).filter(i => !no.has(i))), runs: number[][] = [], used = new Set<number>();
  for (const i of [...good].sort((a, b) => a - b)) for (const d of [1, cols]) {
    if (used.has(i) || !plain(i, d)) continue;
    const line = [i];
    while (good.has(line.at(-1)! + d) && !used.has(line.at(-1)! + d) && plain(line.at(-1)! + d, d)) line.push(line.at(-1)! + d);
    if (line.length > 1) for (const c of line) used.add(c);
    while (line.length && !waits(line[0]! - d, -d)) line.shift();
    while (line.length && !waits(line.at(-1)! + d, d)) line.pop();
    const from = Math.max(0, line.length - LONGEST) >> 1;
    if (line.length >= SHORTEST) runs.push(line.slice(from, from + LONGEST));
  }
  const out: number[][] = [], close = (a: number[], b: number[]) => a.some(i => b.some(j => Math.abs(i % cols - j % cols) + Math.abs(Math.floor(i / cols) - Math.floor(j / cols)) < 5));
  for (const r of runs.sort((a, b) => b.length - a.length || a[0]! - b[0]!)) if (out.length < room && !out.some(o => close(o, r)) && !taken.some(o => close(o, r))) out.push(r);
  return out;
}

export class RoadWorks {
  all: Stretch[] = [];
  private readonly road: Road;
  private readonly by = new Map<Path, { s: Stretch; side: Side; n: number }>();
  constructor(road: Road) { this.road = road; }

  begin(cells: number[], cols: number): Stretch | undefined {
    const lanes = this.lay(cells);
    if (!lanes) return undefined;
    const d = cells[1]! - cells[0]!, s: Stretch = { id: 'road:' + cells[0], cells, ahead: d === cols ? { x: 0, y: 1 } : { x: 1, y: 0 }, lanes, done: 0, at: 0, of: FIRST + EACH * cells.length, go: 0, since: this.road.clock, open: true, inside: [], claims: new Map() };
    this.all.push(s);
    this.index();
    this.find();
    return s;
  }
  private lay(cells: number[]): Stretch['lanes'] | undefined {
    const d = cells[1]! - cells[0]!, { paths } = this.road.lanes, go = cells.map(i => paths.get(`${i - d}>${i}>${i + d}`)), back = [...cells].reverse().map(i => paths.get(`${i + d}>${i}>${i - d}`));
    return [...go, ...back].every(p => p?.kind === 'street') ? [go as Path[], back as Path[]] : undefined;
  }
  private index(): void { this.by.clear(); for (const s of this.all) s.lanes.forEach((list, side) => list.forEach((p, n) => this.by.set(p, { s, side: side as Side, n }))); }

  // The city grew. A stretch whose street is no longer there is given up; the others carry on.
  set(keep: (s: Stretch) => boolean = () => true): void {
    this.all = this.all.filter(s => { const lanes = keep(s) && this.lay(s.cells); if (lanes) s.lanes = lanes; return !!lanes; });
    for (const s of this.all) { s.inside = []; s.claims.clear(); }
    this.index();
    this.find();
  }
  // Whoever is on it already.
  private find(): void {
    for (const c of this.road.cars) if (!away(c)) for (const p of [c.path, ...(c.before && c.s < c.long / 2 ? [c.before] : [])]) {
      const here = this.by.get(p);
      if (here && !here.s.inside.some(i => i.car === c)) here.s.inside.push({ car: c, side: here.side, to: c.odo + (p === c.path ? p.long - c.s : -c.s) + this.rest(here) + c.long / 2 });
    }
  }
  private rest({ s, side, n }: { s: Stretch; side: Side; n: number }): number { return s.lanes[side].slice(n + 1).reduce((d, p) => d + p.long, 0); }

  private at(p: Path, s: Stretch, side?: Side): boolean { const here = this.by.get(p); return here?.s === s && (side === undefined || here.side === side); }
  on(p: Path): boolean { return this.by.has(p); }
  has(cell: number): boolean { return this.all.some(s => s.cells.includes(cell)); }
  pace(p: Path): number { return this.by.get(p)?.s.shut === undefined ? Infinity : PACE; }
  // Tiles to the left of its lane that cars drive here: over on the other one, where theirs is closed.
  over(p: Path, s: number): number {
    const here = this.by.get(p);
    if (!here || here.s.shut !== here.side) return 0;
    const u = here.n * CELL + s, long = here.s.cells.length * CELL;
    return 2 * LANE * soft(Math.min(u, long - u) / TAPER);
  }

  // Tiles from a car's nose to where it has to wait. Undefined: it may go on.
  wait(car: Car): number | undefined { const g = this.all.length ? this.gate(car) : undefined; return g && Math.max(0, g.far - LINE); }
  private gate(car: Car): { s: Stretch; side: Side; far: number; k: number } | undefined {
    let far = car.path.long - car.s - car.long / 2;
    for (let k = 0; k < car.next.length && far < SOON; far += car.next[k++]!.long) {
      const here = this.by.get(car.next[k]!);
      if (here && !here.n && !here.s.inside.some(i => i.car === car)) return { s: here.s, side: here.side, far, k };
    }
    return undefined;
  }
  // May an agent's car, or one with its lights on, drive in now? If so, nobody else comes the other way.
  may(d: Drive, p: Path): boolean {
    const here = this.by.get(p);
    if (!here) return true;
    const { s, side } = here;
    if (s.shut !== undefined && !s.claims.has(d) && (s.inside.some(i => i.side !== side) || [...s.claims.values()].some(c => c !== side))) return false;
    s.claims.set(d, side);
    return true;
  }

  tick(dt: number): void {
    if (!this.all.length) return;
    const { road } = this, first = new Map<Stretch, [ReturnType<RoadWorks['gate']> & { car: Car } | undefined, ReturnType<RoadWorks['gate']> & { car: Car } | undefined]>();
    for (const car of road.cars) {
      if (away(car)) continue;
      const g = this.gate(car);
      if (!g) continue;
      let two = first.get(g.s);
      if (!two) first.set(g.s, two = [undefined, undefined]);
      if (g.far < (two[g.side]?.far ?? Infinity)) two[g.side] = { ...g, car };
    }
    for (const s of [...this.all]) {
      s.inside = s.inside.filter(({ car, to }) => !car.gone && !away(car) && car.odo < to);
      for (const d of s.claims.keys()) if (!d.here || !d.nears(p => this.at(p, s), 6)) s.claims.delete(d);
      for (const d of road.drivers.all) if (d.here && !s.claims.has(d)) for (const side of [0, 1] as const) if (d.nears(p => this.at(p, s, side), 0)) s.claims.set(d, side); // on it already
      // The next lane is closed, or the last one opened, once nobody is on it.
      const next = s.done < 2 ? s.done as Side : undefined, hold = s.shut !== next;
      if (hold && !s.inside.length && !s.claims.size) {
        if (next === undefined) { this.all.splice(this.all.indexOf(s), 1); this.index(); continue; }
        s.shut = next;
      }
      if (s.shut === next && next !== undefined && (s.at += dt) >= s.of) { s.at = 0; s.done++; }
      this.turns(s, first.get(s) ?? [undefined, undefined], hold);
    }
  }
  private turns(s: Stretch, asks: [ { car: Car; far: number; k: number } | undefined, { car: Car; far: number; k: number } | undefined ], hold: boolean): void {
    const { road } = this, wants = [0, 1].map(side => { const far = asks[side as Side]?.far; return far !== undefined && far < 5; }), hurry = road.drivers.all.find(d => d.here && !s.claims.has(d) && d.nears(p => this.at(p, s), SOON * 2));
    const there = (side: Side) => s.inside.some(i => i.side === side) || [...s.claims.values()].includes(side), o = other(s.go);
    if (s.shut !== undefined) {
      const way = hurry && ([0, 1] as const).find(side => hurry.nears(p => this.at(p, s, side), SOON * 2));
      const turn = way !== undefined ? way !== s.go : wants[o] && (!wants[s.go] || road.clock - s.since > GREEN);
      s.open = !hold && !turn;
      if (turn && !there(s.go)) { s.go = o; s.since = road.clock; s.open = !hold; }
    } else s.open = !hold;
    if (!s.open) return;
    for (const side of s.shut === undefined ? [0, 1] as const : [s.go]) {
      const a = asks[side];
      if (!a || (s.shut !== undefined && there(other(side))) || a.far > a.car.v * 1.1 + a.car.v * a.car.v / 5 + 1 || !this.room(a.car, s, side, a.k)) continue;
      s.inside.push({ car: a.car, side, to: a.car.odo + a.far + a.car.long + s.lanes[side].reduce((n, p) => n + p.long, 0) });
    }
  }
  // Is there room for it behind the works, with everybody who is there or on the way?
  private room(car: Car, s: Stretch, side: Side, k: number): boolean {
    const { road } = this, before = s.inside.filter(i => i.side === side), last = s.lanes[side].length;
    let need = car.long + GAP + before.reduce((n, i) => n + i.car.long + GAP, 0), has = 0;
    for (let i = k + last; ; i++) {
      const p = car.next[i] ?? road.further(car);
      if (!p) return true; // off the map
      if (p.kind !== 'over' && (road.lanes.junctions.has(p.cell) || this.on(p))) return has >= need;
      const wall = road.parkers.wallsOn(p);
      if (wall) return has + Math.min(...wall) >= need;
      has += p.long;
      for (const c of road.on.get(p) ?? []) if (!before.some(i => i.car === c)) need += c.long + GAP;
      if (has >= need) return true;
    }
  }
}
