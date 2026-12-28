// The streets, once the tracks are laid. Every crossing that isn't square, or is close to a station,
// closes. What that cuts off is joined again another way: along streets, planned streets or free
// land, squarely over the track, or on a flyover. Everybody can still get everywhere.
import { OPEN, type Flight } from '../../../shared/city/cityPlan.ts';
import { dense } from '../../../shared/city/drawnTrack.ts';
import { dist, Heap } from '../../../shared/city/planGrid.ts';
import type { Point } from '../../../shared/town.ts';
import type { Land } from './land.ts';
import type { Route } from './tracks.ts';

const SQUARE = 12; //  degrees off a right angle that still count as square
const CLIMB = 3; //    cells a flyover takes to climb, and to come down
const FLYOVER = 24; // what one costs a new way, against 3 for a cell of new street on free land
const GIVE_UP = 260, LAST_RESORT = 900;
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

export type Streets = {
  built: Set<number>; //         in use, without the outside road
  flyovers: Flight[];
  open: Set<number>; //          planned street cells where a crossing may still open later
  track: Set<number>; //         cells with track on them
  cutOff: number; //             doors and landings nobody can reach any more
  added: number;
};

export function layStreets(land: Land, routes: { line: Pick<Route['line'], 'tracks'>; curve: Point[] }[]): Streets {
  const { view, cols, at, step, taken, station, near, later, hill, doors, ways, outside, flat } = land;
  const built = new Set(view.streets.built.filter(i => i >= 0)), before = new Set(built);
  const next = (i: number, d: number) => step(i, DIRS[d]![0], DIRS[d]![1]), sides = (i: number) => [0, 1, 2, 3].map(d => next(i, d)).filter(j => j >= 0);
  const street = (i: number) => built.has(i) || outside.has(i), busy = (i: number) => !!taken[i] || !!station[i];

  // Steps along the streets in use from a cell, with some of them taken out.
  const reach = (from: number, without: ReadonlySet<number> = new Set()) => {
    const steps = new Map([[from, 0]]);
    for (const i of steps.keys()) for (const j of sides(i)) if (street(j) && !without.has(j) && !steps.has(j)) steps.set(j, steps.get(i)! + 1);
    return steps;
  };
  // Who has to be able to get where: every door, bridge and ferry landing to the hall, or on an
  // island only a ferry goes to, to its landing.
  const hall = (view.sites.find(s => s.folders?.some(f => f.path === '')) ?? view.sites[0]!).door;
  const ends = [...view.ferries.flatMap(f => [f.to, f.from]), ...view.bridges.flatMap(b => [at(b.from.x, b.from.y), at(b.to.x, b.to.y)])].filter(street);
  const areas: { root: number; first: Map<number, number>; needs: number[] }[] = [], placed = new Set<number>();
  for (const root of [hall, ...ends, ...doors]) {
    if (placed.has(root)) continue;
    const first = reach(root), needs = [...new Set([...doors, ...ends])].filter(i => first.has(i));
    for (const i of first.keys()) placed.add(i);
    areas.push({ root, first, needs });
  }

  // Which way the track runs over each cell, in degrees from the x axis.
  const angles = new Map<number, Set<number>>();
  for (const { line, curve } of routes) {
    const points = dense(curve), half = line.tracks === 2 ? 0.33 : 0.17;
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)]!, b = points[Math.min(points.length - 1, i + 1)]!, long = dist(a, b) || 1, angle = Math.round(Math.atan2(Math.abs(b.y - a.y), Math.abs(b.x - a.x)) * 57.3);
      for (const o of [-half, 0, half]) {
        const j = at(Math.floor(p.x - (b.y - a.y) / long * o), Math.floor(p.y + (b.x - a.x) / long * o));
        angles.set(j, (angles.get(j) ?? new Set()).add(angle));
      }
    });
  }
  const tracked = (i: number) => angles.has(i);
  const squareTo = (i: number, alongX: boolean) => [...angles.get(i)!].every(a => Math.abs(a - (alongX ? 90 : 0)) < SQUARE);
  const crossesWell = (i: number, links: number[]) => {
    const x = links.some(j => Math.abs(j - i) === 1), y = links.some(j => Math.abs(j - i) === cols);
    return x !== y && squareTo(i, x);
  };
  const linksOf = (i: number) => ways.get(i) ?? sides(i).filter(j => view.road[j]);
  const crossings = [...built].filter(i => tracked(i) && !doors.has(i));
  const bad = crossings.filter(i => !crossesWell(i, linksOf(i)) || near[i]);
  for (const i of bad) built.delete(i);

  // ---- Flyovers: three cells up, over the tracks, three down. One may curve; nothing joins it, and
  // all of it is its own ground, clear of buildings and stations.
  type Flown = { way: number[]; cost: number; end: number; d: number };
  type Bit = { i: number; d: number; straight: number; down: number; over: boolean; cost: number; prev?: Bit };
  const flyovers: Flight[] = [], fixed = new Set<number>(), known = new Map<string, Flown[]>();
  const byStation = (i: number) => [-1, 0, 1].some(y => [-1, 0, 1].some(x => { const j = step(i, x, y); return j >= 0 && !!station[j]; }));
  const ground = (i: number) => !busy(i) && !tracked(i) && (street(i) || (view.isle[i]! >= 0 && view.open[i] !== OPEN.natural && flat(i)));
  const joined = (i: number, d: number) => [1, 3].some(q => { const j = next(i, (d + q) % 4); return j >= 0 && street(j); });
  const ramp = (i: number, d: number) => i >= 0 && !byStation(i) && ground(i) && !doors.has(i) && !fixed.has(i) && !joined(i, d);
  function flights(from: number, d0: number): Flown[] {
    const key = `${from}:${d0}:${built.size}`, had = known.get(key);
    if (had) return had;
    const out = new Map<string, Flown>(), up: number[] = [];
    known.set(key, []);
    if (tracked(from) || fixed.has(from) || busy(from)) return [];
    for (let i = from; up.length < CLIMB;) { i = next(i, d0); if (!ramp(i, d0)) return []; up.push(i); }
    let soon = false; // track close ahead, or there's no reason to climb here
    for (let k = 0, i = up.at(-1)!; k < 5 && !soon; k++) { i = next(i, d0); if (i < 0) break; soon = tracked(i); }
    if (!soon) return [];
    const bits: Bit[] = [{ i: up.at(-1)!, d: d0, straight: 3, down: 0, over: false, cost: 0 }], heap = new Heap(), best = new Map<string, number>();
    const id = (b: Bit) => [b.i, b.d, Math.min(2, b.straight), b.down, b.over].join();
    heap.push(0, 0);
    for (let tries = 0; heap.size && tries < 2500 && out.size < 6; tries++) {
      const [cost, k] = heap.pop(), b = bits[k]!;
      if ((best.get(id(b)) ?? Infinity) < cost) continue;
      if (b.down === CLIMB) {
        const end = next(b.i, b.d);
        if (end < 0 || !ground(end) || fixed.has(end) || out.has(end + ':' + b.d)) continue;
        const way: number[] = [];
        for (let q: Bit | undefined = b; q; q = q.prev) way.unshift(q.i);
        way.unshift(...up.slice(0, -1));
        if (new Set(way).size === way.length) out.set(end + ':' + b.d, { way, cost, end, d: b.d });
        continue;
      }
      for (const turn of b.down || b.straight < 2 ? [0] : [0, 1, 3]) {
        const d = (b.d + turn) % 4, i = next(b.i, d);
        if (i < 0 || (d + 2) % 4 === d0 || byStation(i) || busy(i) || fixed.has(i) || i === from) continue;
        if (turn) {
          // A curve sweeps over its inner corner, and no street may run on from it.
          const corner = next(i, (b.d + 2) % 4), ahead = next(b.i, b.d);
          if ((corner >= 0 && busy(corner)) || (ahead >= 0 && street(ahead))) continue;
        }
        for (const down of b.down ? [true] : b.over && !tracked(i) ? [false, true] : [false]) {
          if (down ? !ramp(i, d) : street(i) || doors.has(i) || hill[i] || joined(i, d) || view.isle[i]! < 0) continue;
          const c = cost + 1.6 + (turn ? 5 : 0) + sides(i).filter(j => taken[j]).length * 4;
          const bit: Bit = { i, d, straight: turn ? 1 : b.straight + 1, down: down ? b.down + 1 : 0, over: b.over || tracked(i), cost: c, prev: b };
          if (c > 40 || (best.get(id(bit)) ?? Infinity) <= c) continue;
          best.set(id(bit), c);
          heap.push(c, bits.push(bit) - 1);
        }
      }
    }
    known.set(key, [...out.values()]);
    return [...out.values()];
  }

  // ---- The cheapest street from some cells to others. close: crossings near a station are allowed.
  // any: even one that isn't square.
  function join(from: Set<number>, to: Set<number>, close = false, any = false): number[] | undefined {
    for (const banned = new Set<string>(); banned.size < 12;) {
      const found = cheapest(from, to, close, any, banned);
      if (!found) return undefined;
      // The way itself may come past its own flyover, or two of them touch: then without that one.
      const touching = found.flown.find(way => {
        const own = new Set(way), before = next(way[0]!, dirOf(way[1]!, way[0]!)), after = next(way.at(-1)!, dirOf(way.at(-2)!, way.at(-1)!));
        return way.some(i => sides(i).some(j => !own.has(j) && j !== before && j !== after && found.way.includes(j)));
      });
      if (touching) { banned.add(touching.join()); continue; }
      for (const way of found.flown) { flyovers.push({ way, climb: [CLIMB, CLIMB] }); for (const i of way) fixed.add(i); }
      return found.way;
    }
    return undefined;
  }
  const dirOf = (a: number, b: number) => DIRS.findIndex(([dx, dy]) => step(a, dx, dy) === b);
  function cheapest(from: Set<number>, to: Set<number>, close: boolean, any: boolean, banned: Set<string>): { way: number[]; flown: number[][] } | undefined {
    const cost = new Map<number, number>(), back = new Map<number, number>(), flown = new Map<number, number[]>(), heap = new Heap();
    const offer = (k: number, c: number, from: number, way?: number[]) => {
      if (c >= (cost.get(k) ?? Infinity)) return;
      cost.set(k, c); back.set(k, from); heap.push(c, k);
      if (way) flown.set(k, way); else flown.delete(k);
    };
    for (const i of from) for (let d = 0; d < 4; d++) { cost.set(i * 4 + d, 0); heap.push(0, i * 4 + d); }
    while (heap.size) {
      const [c, k] = heap.pop(), i = k >> 2, d = k & 3, start = from.has(i);
      if (c > cost.get(k)! + 1e-9) continue;
      if (to.has(i)) {
        const out: number[] = [], used: number[][] = [];
        for (let t: number | undefined = k; t !== undefined; t = back.get(t)) {
          out.push(t >> 2);
          const way = flown.get(t);
          if (way) { used.push(way); out.push(...way); }
        }
        return { way: out, flown: used };
      }
      if (c > (any ? LAST_RESORT : GIVE_UP)) return undefined;
      for (const e of !start ? [d] : d === 0 ? [0, 1, 2, 3] : []) for (const f of flights(i, e)) if (!banned.has(f.way.join())) offer(f.end * 4 + f.d, c + FLYOVER + f.cost, k, f.way);
      for (let e = 0; e < 4; e++) {
        if (!start && ((e + 2) % 4 === d || (e !== d && tracked(i) && !any))) continue;
        const j = next(i, e);
        if (j < 0 || busy(j) || fixed.has(j) || fixed.has(i) || (!street(j) && sides(j).some(q => fixed.has(q)))) continue;
        const free = view.isle[j]! >= 0 && view.open[j] !== OPEN.natural && !later[j];
        if (!street(j) && !view.road[j] && !((free || later[j]) && flat(j))) continue;
        let w = (street(j) ? 0.2 : view.road[j] ? 1 : free ? 3 : 6) + (e !== d ? 1.5 : 0);
        if (tracked(j)) {
          const wrong = (near[j] && !close) || !squareTo(j, e % 2 === 0) || (tracked(i) && e !== d);
          if (wrong && !any) continue;
          w += (wrong ? 45 : 0) + (tracked(i) ? 7 : 12) + (near[j] === 2 ? 120 : near[j] ? 15 : 0);
        }
        offer(j * 4 + e, c + w, k);
      }
    }
    return undefined;
  }
  const add = (way: number[]) => { for (const i of way) if (!outside.has(i)) built.add(i); };
  let cutOff = 0;
  for (const { root, needs } of areas) for (const door of needs) {
    const main = new Set(reach(root).keys());
    if (main.has(door)) continue;
    const own = new Set(reach(door).keys()), way = join(own, main) ?? join(own, main, true) ?? join(own, main, true, true);
    if (way) add(way);
    if (!reach(root).has(door)) cutOff++;
  }

  // Crossings that turn out not to be needed, or only save a short way round, close too.
  for (const i of [...bad, ...crossings.filter(i => !bad.includes(i))]) {
    if (!built.has(i) || fixed.has(i)) continue;
    const more = bad.includes(i) ? 200 : 40, area = areas.find(a => a.first.has(i));
    if (!area || area.needs.includes(i)) continue;
    const without = reach(area.root, new Set([i]));
    if (area.needs.every(d => without.has(d) && without.get(d)! <= area.first.get(d)! + more)) built.delete(i);
  }
  // A flyover the city can do without, now that all of them are up, goes too: the longest first.
  for (const f of [...flyovers].sort((a, b) => b.way.length - a.way.length)) {
    const area = areas.find(a => reach(a.root).has(f.way[0]!));
    if (!area) continue;
    const steps = reach(area.root, new Set(f.way));
    if (!area.needs.every(i => steps.has(i))) continue;
    for (const i of f.way) { built.delete(i); fixed.delete(i); }
    flyovers.splice(flyovers.indexOf(f), 1);
  }
  // Ends that lead nowhere now. One that was an end before may stay, unless it stops on the track.
  const arms = (i: number, on: (j: number) => boolean) => sides(i).filter(on).length, was = (i: number) => before.has(i) || outside.has(i);
  const needed = new Set([...doors, ...ends]);
  for (let more = true; more;) {
    more = false;
    for (const i of [...built]) if (!needed.has(i) && arms(i, street) <= 1 && (tracked(i) || !(before.has(i) && arms(i, was) <= 1))) { built.delete(i); more = true; }
  }

  const open = new Set([...angles.keys()].filter(i => view.road[i] && !near[i] && crossesWell(i, sides(i).filter(j => view.road[j]))));
  return { built, flyovers, open, track: new Set(angles.keys()), cutOff, added: [...built].filter(i => !before.has(i)).length };
}
