// Finds each railway line a new way, cell by cell, past the same stations in the same order.
//
//   headings are 45 degrees apart, with a straight stretch between two turns
//   never through a building or a station; across a street only squarely, and away from stations
//   lines share track where that helps, and part again on short, clean junctions
//
// A whole loop is weighed at once: at every station several ways on are kept, so a line can take a
// slightly longer way in to leave better.
import type { RailLine } from '../../../shared/city/cityPlan.ts';
import { dist, HEAD, headingOf, type RailState as State } from '../../../shared/city/planGrid.ts';
import type { Point, Rect } from '../../../shared/town.ts';
import { cells } from '../../../shared/city/siteFit.ts';
import type { Land } from './land.ts';
import { APART, apart, FURTHEST, roomFor } from './stations.ts';
import { callsOf } from './untangle.ts';

const STRAIGHT = 4; //  cells between two turns
const ENOUGH = 8; //    straight cells beyond this count the same
const LOOK = 60, WIDE_LOOK = 600, WAYS = 400; // how much dearer another way in to a station may be, and how many are kept
const ROAM = 11, MOVE = 15; // cells from its old place a station may move to, and what moving it costs
const WIND = 5; //      eighths of a circle: a way that winds round further than this may be a ring
const RING = 150, TIGHT = 130; // what a ring costs, and cells round one: a longer way round is no ring
const PROMISED = 80; // what a cell of land promised to a station costs
const DOOR = 3; //      track in front of a building's door, against any other bad crossing
const BEND = 2; //      cells from a corner to where its curve starts: everywhere the same, so lines on one track share its curves
const LEFT_OUT = 4; // stations at most that a line passes by because there is no way on from them
const PASSES = 2; // how often each line is laid, with the others there
const MARGIN = 26, WIDER = 70; // cells round the two ends that are searched: normally, and when that finds nothing

// What a step costs, on top of its length.
export type Costs = {
  own: number; //                   a cell of track of its own, where one on track that is there costs 1
  turn: number; join: number; //    a bend; coming onto or leaving another line's track
  over: number; //                  crossing another line's track
  plot: number; stray: number; //   over land for later; per cell away from where the railway was
  miss: number; //                  a station without straight track along its platform
  street: number; near: number; bad: number; // crossing a street: well, close to a station, badly
  tidy?: boolean; //                the plan's lines are known not to cross each other: each is laid with all the others there from the start
  avoid: Map<number, number>; //    cells that turned out badly before (relay.ts)
};

export type Route = { line: RailLine; path: Point[]; curve: Point[]; kept: boolean; stops: Map<number, number>; spots: Map<number, Rect>; rings: number }; // stops: how far along `path` it reaches each station. spots: where it has one move to. kept: no way found, so it stays as it was
type End = { state: State; cost: number; legs: State[][] };
type Goal = (p: Point, h: number, run: number) => number | undefined; // reached, and what that costs
type Leg = { goal: Goal; target: Point; near?: Point; station?: number; over?: Point[] };

const R = ENOUGH + 1, DX = HEAD.map(h => h[0]), DY = HEAD.map(h => h[1]);

// The open states of a search, cheapest first: as Heap (planGrid.ts), in arrays that are kept.
class Open {
  private costs = new Float64Array(1 << 16);
  private values = new Int32Array(1 << 16);
  size = 0;
  get least(): number { return this.costs[0]!; }
  clear(): void { this.size = 0; }
  push(cost: number, value: number): void {
    if (this.size === this.costs.length) {
      const { costs, values } = this;
      (this.costs = new Float64Array(this.size * 2)).set(costs); (this.values = new Int32Array(this.size * 2)).set(values);
    }
    const { costs, values } = this;
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (costs[p]! <= cost) break;
      costs[i] = costs[p]!; values[i] = values[p]!;
      i = p;
    }
    costs[i] = cost; values[i] = value;
  }
  pop(): number {
    const { costs, values } = this, top = values[0]!, n = --this.size, cost = costs[n]!, value = values[n]!;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      if (l >= n) break;
      const m = r < n && costs[r]! < costs[l]! ? r : l;
      if (costs[m]! >= cost) break;
      costs[i] = costs[m]!; values[i] = values[m]!;
      i = m;
    }
    costs[i] = cost; values[i] = value;
    return top;
  }
}

// What a search works in: large, so it is kept for the next of the same size. paid: see costOf. away: how far a cell is from the first one.
type Room = { cols: number; rows: number; best: Float64Array; back: Int32Array; wound: Int8Array; touched: number[]; paid: Float64Array; away: Float64Array; heap: Open };
let kept: Room | undefined;
function roomOf(cols: number, rows: number): Room {
  if (kept?.cols === cols && kept.rows === rows) return kept;
  const n = cols * rows, states = n * 8 * R * 2, origin = { x: 0, y: 0 };
  return kept = { cols, rows, best: new Float64Array(states).fill(Infinity), back: new Int32Array(states).fill(-1), wound: new Int8Array(states), touched: [],
    paid: new Float64Array(n * 8 * 4), away: Float64Array.from({ length: n }, (_, i) => dist({ x: i % cols, y: Math.floor(i / cols) }, origin)), heap: new Open() };
}

export type Again = { line: number; routes: Route[] }; // only this line is laid, and the others stay as they are

export function layTracks(land: Land, costs: Costs, again?: Again): Route[] {
  const { view, plan, cols, rows, at, inside, taken, round, station, near, later, water, hill, old, far, doors, ways } = land;
  const laidBy = new Map<number, Map<number, number>>(); // which lines run on a cell, and which way each: bit 1 along x, 2 and 8 slanted, 4 along y
  const promised = new Set<number>(); // land a station will move to, for a line laid already
  const linksOf = (i: number) => ways.get(i) ?? ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const).map(([dx, dy]) => land.step(i, dx, dy)).filter(j => j >= 0 && view.road[j]);
  // Nor right outside that street's corners: a bend is drawn rounder than its cells, and would cut them.
  const isRound = (x: number, y: number) => inside(x, y) && round.has(at(x, y));
  const outer = new Set([...round].filter(i => { const x = i % cols, y = Math.floor(i / cols); return (isRound(x - 1, y) || isRound(x + 1, y)) && (isRound(x, y - 1) || isRound(x, y + 1)); })
    .flatMap(i => [-1, 0, 1].flatMap(b => [-1, 0, 1].map(a => at(i % cols + a, Math.floor(i / cols) + b)))));
  const shut = (x: number, y: number) => !inside(x, y) || !!taken[at(x, y)] || round.has(at(x, y)) || outer.has(at(x, y)) || !!station[at(x, y)];
  const straightOver = (i: number, h: number) => { // the street doesn't also run along the track
    if (h % 2) return false;
    const [dx, dy] = HEAD[h]!, links = linksOf(i);
    return !links.includes(i + dx + dy * cols) && !links.includes(i - dx - dy * cols);
  };
  // Running along right beside a street: better a cell away.
  const beside = (x: number, y: number, h: number) => {
    if (h % 2) return 0;
    const [dx, dy] = HEAD[h]!;
    return [-1, 1].some(o => ways.has(at(x - dy * o, y + dx * o)) && ways.has(at(x - dy * o + dx, y + dx * o + dy))) ? 1.5 : 0;
  };

  function stepCost(p: Point, h: number, run: number, turn: number, line: number): number | undefined {
    const nh = (h + turn + 8) % 8, [dx, dy] = HEAD[nh]!, x = p.x + dx, y = p.y + dy;
    if (shut(x, y)) return undefined;
    const i = at(x, y), here = at(p.x, p.y), slant = !!(dx && dy);
    const corners = slant ? Number(shut(x, p.y)) + Number(shut(p.x, y)) : 0;
    if (slant && (round.has(at(x, p.y)) || round.has(at(p.x, y)))) return undefined; // it would clip that street's corner
    if (corners === 2 || (view.isle[i]! < 0 && !old[i])) return undefined; // between two buildings; new track over the sea
    const by = laidBy.get(i), on = (cell: number, way: number) => { const all = laidBy.get(cell); if (all) for (const ways of all.values()) if (ways >> way % 4 & 1) return true; return false; };
    const along = !!by && on(i, nh), shares = along && !by.has(line);
    let c = (slant ? Math.SQRT2 : 1) * (shares ? 1 : costs.own) + (turn ? costs.turn : 0) + (water[i] && !old[i] ? 6 : 0) + (hill[i] ? 2 : 0) + corners * 4 +
      (ways.has(i) || shares ? 0 : beside(x, y, nh)) + (shares ? 0 : (later[i] ? costs.plot : 0) + Math.min(1.5, far[i]! * costs.stray)) + (slant ? Math.max(costs.avoid.get(i) ?? 0, costs.avoid.get(at(x, p.y)) ?? 0, costs.avoid.get(at(p.x, y)) ?? 0) : costs.avoid.get(i) ?? 0) + (promised.has(i) ? PROMISED : 0);
    if (along !== on(here, h)) c += costs.join;
    if (by) { let over = 0; for (const ways of by.values()) if (ways & ~(1 << nh % 4)) over++; c += over * costs.over + (by.has(line) && along ? 4 : 0); }
    for (const j of slant ? [i, at(x, p.y), at(p.x, y)] : [i]) {
      const used = ways.has(j);
      if (!used && !view.road[j]) continue;
      const well = straightOver(j, nh) && !doors.has(j) && !turn && run >= 2;
      c += !used ? (well ? 2 : 5) : doors.has(j) ? costs.bad * DOOR : !well ? costs.bad / (slant ? 1.5 : 1) : near[j] === 2 ? costs.bad : near[j] ? costs.near : costs.street;
    }
    if (turn) { // no bend on a street or just after one
      if (ways.has(here)) c += costs.bad; else if (view.road[here]) c += 4;
      for (const b of [1, 2]) if (ways.has(at(p.x - HEAD[h]![0] * b, p.y - HEAD[h]![1] * b))) c += costs.bad / 2;
    }
    return c;
  }

  // For every cell, heading and straight run so far, winding round or not: the least cost to get
  // there, from where, and how far it has wound (in eighths of a circle, right is more). A way that
  // winds never hides a dearer one that doesn't.
  const { best, back, wound, touched, paid, away, heap } = roomOf(cols, rows);
  // What a step costs is worked out once for each line: it only changes when a line is laid. 0: not yet. Infinity: no way there.
  let paidBy = -1, turn = 0; // turn: goes up with every line laid
  const costOf = (cell: number, h: number, run: number, turn: number, line: number) => {
    const c = stepCost({ x: cell % cols, y: Math.floor(cell / cols) }, h, run, turn, line) ?? Infinity;
    paid[(cell * 8 + h) * 4 + (turn ? turn + 2 : run >= 2 ? 2 : 0)] = c;
    return c;
  };

  // The cheapest ways from any of `froms` to the goal: one for each state the goal is reached in.
  // This is where nearly all the time of a new city goes, so nothing is made anew in its loop.
  function route(froms: End[], goal: Goal, target: Point, line: number, margin = MARGIN, look = LOOK, over: Point[] = []): End[] {
    const from = froms[0]!.state.p;
    const xs = [from, target, ...over].map(p => p.x), ys = [from, target, ...over].map(p => p.y);
    const x0 = Math.max(0, Math.min(...xs) - margin), x1 = Math.min(cols - 1, Math.max(...xs) + margin);
    const y0 = Math.max(0, Math.min(...ys) - margin), y1 = Math.min(rows - 1, Math.max(...ys) + margin);
    const key = (cell: number, h: number, run: number, w: number) => ((cell * 8 + h) * R + run) * 2 + (w > WIND || w < -WIND ? 1 : 0);
    const stateOf = (both: number): State => { const k = both >> 1, cell = Math.floor(k / R / 8); return { p: { x: cell % cols, y: Math.floor(cell / cols) }, h: Math.floor(k / R) % 8, run: k % R }; };
    const left = (x: number, y: number) => away[Math.abs(y - target.y) * cols + Math.abs(x - target.x)]!; // how far from the target
    if (paidBy !== turn) { paid.fill(0); paidBy = turn; }
    for (const k of touched) { best[k] = Infinity; back[k] = -1; }
    touched.length = 0;
    heap.clear();
    const origin = new Map<number, End>(), ends: End[] = [], p = { x: 0, y: 0 };
    for (const e of froms) {
      const { p, h, run } = e.state;
      if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
      const k = key(at(p.x, p.y), h, Math.min(run, ENOUGH), 0);
      if (e.cost < best[k]!) { best[k] = e.cost; wound[k] = 0; touched.push(k); origin.set(k, e); heap.push(e.cost + left(p.x, p.y), k); }
    }
    for (let limit = Infinity, good = 0; heap.size;) {
      const guess = heap.least, k = heap.pop(), cost = best[k]!, both = k >> 1, run = both % R, way = (both - run) / R, h = way & 7, cell = way >> 3;
      p.x = cell % cols; p.y = (cell - p.x) / cols;
      if (guess > cost + left(p.x, p.y) + 1e-6) continue;
      if (guess > limit) break;
      const more = back[k] === -1 && origin.has(k) ? undefined : goal(p, h, run);
      if (more !== undefined) {
        const leg: State[] = [];
        let first = k;
        for (let t = k; t !== -1; t = back[t]!) { leg.push(stateOf(t)); first = t; }
        const legs = [...origin.get(first)!.legs, leg.reverse()], ring = ringAtEnd(legs) ? RING : 0;
        ends.push({ state: leg.at(-1)!, cost: cost + more + ring, legs });
        limit = Math.min(limit, cost + more + ring + look);
        if (!ring) good++;
        const most = look > LOOK ? WAYS * 10 : WAYS;
        if (good > most || ends.length > most * 3) break;
        if (!more) continue;
      }
      for (let n = 0; n < (run < STRAIGHT ? 1 : 3); n++) {
        const turn = n === 2 ? -1 : n, nh = (h + turn) & 7, x = p.x + DX[nh]!, y = p.y + DY[nh]!; // straight on, right, left
        if (x < x0 || y < y0 || x > x1 || y > y1) continue;
        const c = paid[way * 4 + (turn ? turn + 2 : run >= 2 ? 2 : 0)] || costOf(cell, h, run, turn, line);
        if (c === Infinity) continue;
        const w = wound[k]! + turn, t = key(y * cols + x, nh, turn ? 1 : run < ENOUGH ? run + 1 : ENOUGH, w), all = cost + c;
        if (all < best[t]!) { if (best[t] === Infinity) touched.push(t); best[t] = all; back[t] = k; wound[t] = w; heap.push(all + left(x, y), t); }
      }
    }
    return ends;
  }

  const inRect = (r: Rect, p: Point) => p.x >= r.x && p.y >= r.y && p.x < r.x + r.w && p.y < r.y + r.h;
  const keep = (line: RailLine): Route => ({ line, path: line.path, curve: line.curve, kept: true, stops: new Map(), spots: new Map(), rings: 0 });
  const done = (line: RailLine, states: State[]): Route => ({ line, path: cellsOf(states, i => shut(i % cols, Math.floor(i / cols)), cols), curve: smooth(states), kept: false, stops: new Map(), spots: new Map(), rings: ringsOf(states) });

  // Past a station: straight track along the whole platform and two cells on is free. Straight track
  // close by, with room for the station beside it, costs little: it will move there (stations.ts).
  // Part of a platform, or only passing by, costs a lot.
  const settled = new Map<number, Rect>(); // where an earlier line has a station move to
  const room = new Map<string, boolean>();
  const passed = new Set<number>(); // every cell with track on it, also where it only cuts a corner
  function besideTrack(r: Rect, q: Point, h: number, run: number): Rect | undefined {
    const long = Math.max(r.w, r.h), deep = Math.min(r.w, r.h);
    if (h % 2 || run !== Math.min(ENOUGH, long + 3)) return undefined;
    const [dx, dy] = HEAD[h]!, a = { x: q.x - dx * 2, y: q.y - dy * 2 }, b = { x: a.x - dx * (long - 1), y: a.y - dy * (long - 1) }, x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    return [-deep, 1].map(o => dx ? { x, y: y + o, w: long, h: deep } : { x: x + o, y, w: deep, h: long }).find(spot => {
      const key = [spot.x, spot.y, spot.w, spot.h].join();
      if (!room.has(key)) room.set(key, roomFor(land, spot) && !cells(spot, cols).some(i => station[i]) && !plan.sites.some(s => s.kind === 'station' && s.rect !== r && apart(s.rect, spot) < APART));
      return room.get(key) && apart(spot, r) <= FURTHEST && !cells(spot, cols).some(i => passed.has(i)) && ![...settled.values()].some(o => apart(o, spot) < APART);
    });
  }
  function pastStation(site: number, before: Point): Leg {
    const old = plan.sites[site]!.rect, r = settled.get(site) ?? old, wide = r.w >= r.h, long = wide ? r.w : r.h;
    const near = r === old ? before : { x: Math.floor(r.x + r.w / 2), y: Math.floor(r.y + r.h / 2) };
    return { station: site, near, target: { x: Math.floor(r.x + r.w / 2), y: Math.floor(r.y + r.h / 2) }, goal: (q, h, run) => {
      if (h % 4 === (wide ? 0 : 2) && (wide ? q.y === r.y - 1 || q.y === r.y + r.h : q.x === r.x - 1 || q.x === r.x + r.w)) {
        const past = h === 0 ? q.x - (r.x + r.w - 1) : h === 4 ? r.x - q.x : h === 2 ? q.y - (r.y + r.h - 1) : r.y - q.y;
        if (past === 2 && run >= Math.min(ENOUGH, long + 3)) return 0;
        if (past === 0 && run >= Math.min(ENOUGH, long - 1)) return costs.miss / 2;
      }
      if (r === old && dist(q, before) <= ROAM) { const spot = besideTrack(r, q, h, run); if (spot) return MOVE + apart(spot, r); }
      return dist(q, before) < 1.5 ? costs.miss : undefined;
    } };
  }

  const lie = (line: number, cell: number, h: number) => { const all = laidBy.get(cell) ?? new Map<number, number>(); all.set(line, (all.get(line) ?? 0) | 1 << h % 4); laidBy.set(cell, all); };
  function layLoop(line: RailLine, index: number): Route {
    turn++;
    const central = plan.sites[line.stops[0]!]!.rect, along: Point[] = [];
    for (const p of line.path) { if (!inRect(central, p)) break; along.push(p); }
    const h0 = headingOf(along.at(-1)!.x - along[0]!.x, along.at(-1)!.y - along[0]!.y), entry = { x: along[0]!.x - HEAD[h0]![0], y: along[0]!.y - HEAD[h0]![1] };
    // Its stations, in the order the line came past them.
    const events = callsOf(line, plan.sites).map(({ site, k }) => ({ k, leg: pastStation(site, line.path[k]!) }));
    // Each search covers all the ground the line covered between the two: over the sea it may be a long way round.
    const over = (a: number, b: number) => { const part = line.path.slice(a, b + 1), xs = part.map(p => p.x), ys = part.map(p => p.y); return [{ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.max(...ys) }]; };
    const legs: Leg[] = events.map(({ k, leg }, i) => ({ ...leg, over: over(events[i - 1]?.k ?? 0, k) }));
    legs.push({ target: entry, over: over(events.at(-1)?.k ?? 0, line.path.length - 1), goal: (p, h, run) => p.x === entry.x && p.y === entry.y && h === h0 && run >= 5 ? 0 : undefined });
    const states: State[] = along.map(p => ({ p, h: h0, run: 0 }));
    const go = (from: End[], leg: Leg, look = LOOK) => {
      let next = route(from, leg.goal, leg.target, index, MARGIN, look, leg.over);
      if (!next.length) next = route(from, leg.near ? p => dist(p, leg.near!) < 2.5 ? 0 : undefined : leg.goal, leg.near ?? leg.target, index, WIDER, look, leg.over);
      const seen = new Map<string, End>();
      for (const e of next.sort((a, b) => a.cost - b.cost)) {
        const id = [e.state.p.x, e.state.p.y, e.state.h, Math.min(e.state.run, STRAIGHT)].join();
        if (!seen.has(id)) seen.set(id, e);
      }
      return [...seen.values()];
    };
    const passAll = (look: number) => {
      let ends: End[] = [{ state: states.at(-1)!, cost: 0, legs: [] }];
      const reached: Leg[] = [], came: End[][] = []; // came: the ways each of `reached` was gone to from
      for (const [k, leg] of legs.entries()) {
        let from = ends, next = go(from, leg, look);
        // No way on from here: come in to the last place some other way, even a much dearer one.
        if (!next.length && came.length) { const other = go(came.at(-1)!, reached.at(-1)!, WIDE_LOOK); if (other.length) next = go(from = other, leg); }
        // Still none: leave out the last place, or the last few, and go straight on from before.
        for (let back = 1; !next.length && back <= Math.min(LEFT_OUT, came.length); back++) if ((next = go(came.at(-back)!, leg, look)).length) { from = came.at(-back)!; came.length -= back; reached.length -= back; }
        if (!next.length) { if (k === legs.length - 1) return undefined; continue; }
        came.push(from);
        reached.push(leg);
        ends = next;
      }
      return { end: ends[0]!, reached };
    };
    let found = passAll(LOOK);
    // A ring that can't be helped any more at its own station came from the way in to an earlier one:
    // with many more ways kept at each, the whole line is weighed again.
    if (found && ringsOf(found.end.legs.flat())) { const other = passAll(RING * 2); if (other && other.end.cost < found.end.cost) found = other; }
    if (!found) return keep(line);
    const { end, reached } = found;
    const calls: { site: number; state: number }[] = [], spots = new Map<number, Rect>();
    for (const [k, leg] of end.legs.entries()) {
      const { station: site } = reached[k]!, last = leg.at(-1)!, r = site === undefined ? undefined : plan.sites[site]!.rect;
      const spot = r && !settled.has(site!) && reached[k]!.goal(last.p, last.h, last.run)! >= MOVE && reached[k]!.goal(last.p, last.h, last.run)! < costs.miss / 2 ? besideTrack(r, last.p, last.h, last.run) : undefined;
      if (spot) { settled.set(site!, spot); for (const i of cells(spot, cols)) promised.add(i); }
      if (spot) spots.set(site!, spot);
      states.push(...leg.slice(1));
      if (site !== undefined) calls.push({ site, state: states.length - 1 });
      for (const { p, h } of leg) lie(index, at(p.x, p.y), h);
    }
    states.push({ p: along[0]!, h: h0, run: ENOUGH });
    const laid = { ...done(line, states), spots };
    for (const p of laid.path) passed.add(at(p.x, p.y));
    // Each state's place along the path. They go forward together, a few cells apart at most, so a
    // line that comes past the same place twice isn't mixed up.
    let k = 0;
    const place = states.map(({ p }) => {
      for (let q = k, best = dist(laid.path[k]!, p); q < Math.min(laid.path.length, k + 6); q++) if (dist(laid.path[q]!, p) < best) { best = dist(laid.path[q]!, p); k = q; }
      return k;
    });
    for (const { site, state } of calls) laid.stops.set(site, place[state]!);
    return laid;
  }

  // A freight line: from another line's track, along its yard, and onto a track again.
  function layFreight(line: RailLine, index: number): Route {
    turn++;
    const yard = plan.sites[line.stops[0]!]!.rect, from = line.path.findIndex(p => inRect(yard, p)), to = line.path.findLastIndex(p => inRect(yard, p));
    if (from < 0 || from === to) return keep(line);
    const inYard = line.path.slice(from, to + 1), h0 = headingOf(inYard.at(-1)!.x - inYard[0]!.x, inYard.at(-1)!.y - inYard[0]!.y);
    const head = line.path[0]!, entry = { x: inYard[0]!.x - HEAD[h0]![0], y: inYard[0]!.y - HEAD[h0]![1] };
    const way = from > 0 && laidBy.has(at(head.x, head.y)) ? route(HEAD.map((_, h) => ({ state: { p: head, h, run: ENOUGH }, cost: 0, legs: [] })),
      (p, h, run) => p.x === entry.x && p.y === entry.y && h === h0 && run >= STRAIGHT ? 0 : undefined, entry, index, 60)[0] : undefined;
    const states: State[] = [...(way?.legs[0] ?? []), ...inYard.map(p => ({ p, h: h0, run: ENOUGH }))];
    const out = route([{ state: states.at(-1)!, cost: 0, legs: [] }], (p, h, run) => run >= STRAIGHT && [...laidBy.get(at(p.x, p.y))?.values() ?? []].some(ways => ways >> h % 4 & 1) ? 0 : undefined, line.path.at(-1)!, index, 40)[0];
    if (!out) return keep(line);
    states.push(...out.legs[0]!.slice(1));
    return done(line, states);
  }

  // Each line in turn; then each is taken up and laid again now that the others are there, so an early one doesn't
  // lie in the way of a later one.
  const routes: (Route | undefined)[] = [];
  const put = (i: number, path: Point[]) => path.forEach((p, k) => {
    const q = path[(k + 1) % path.length]!, h = headingOf(q.x - p.x, q.y - p.y);
    for (const c of [p, q]) lie(i, at(c.x, c.y), h);
    passed.add(at(p.x, p.y));
  });
  const takeUp = (i: number) => {
    for (const [cell, all] of laidBy) if (all.delete(i) && !all.size) laidBy.delete(cell);
    for (const [site, spot] of routes[i]?.spots ?? []) { settled.delete(site); for (const c of cells(spot, cols)) promised.delete(c); }
    passed.clear(); room.clear();
    plan.lines.forEach((l, k) => { if (l.kind === 'loop' && k !== i) for (const p of routes[k]?.path ?? l.path) passed.add(at(p.x, p.y)); });
  };
  const each = (go: (line: RailLine, i: number) => void) => plan.lines.forEach((line, i) => { if (line.kind === 'loop') go(line, i); });
  if (again) {
    each((line, i) => { const r = routes[i] = again.routes[i]!; put(i, line.path); if (i !== again.line) for (const [site, spot] of r.spots) { settled.set(site, spot); for (const c of cells(spot, cols)) promised.add(c); } });
    takeUp(again.line);
    routes[again.line] = layLoop(plan.lines[again.line]!, again.line);
  } else {
    if (costs.tidy) each((line, i) => put(i, line.path)); else each((line, i) => { routes[i] = layLoop(line, i); });
    for (let n = costs.tidy ? 0 : 1; n < PASSES; n++) each((line, i) => { takeUp(i); routes[i] = layLoop(line, i); });
  }
  return plan.lines.map((line, i) => routes[i] ?? layFreight(line, i));
}

// Does the last leg close a ring: come back to its own track, all the way round, within TIGHT cells?
function ringAtEnd(legs: State[][]): boolean {
  const states: State[] = [];
  let last = 0; // where the last leg starts
  for (let i = legs.length - 1; i >= 0 && states.length < TIGHT + legs.at(-1)!.length; i--) { states.unshift(...legs[i]!); if (i < legs.length - 1) last += legs[i]!.length; }
  return ringsOf(states, last) > 0;
}
// How many rings a line has, one inside another counted once; only those closed at `from` or later.
export function ringsOf(states: State[], from = 0): number {
  const turned = [0], seen = new Map<number, number[]>(), key = (x: number, y: number) => y * 4096 + x;
  let rings = 0, start = 0;
  states.forEach(({ p, h }, i) => {
    if (i) { const t = (h - states[i - 1]!.h + 8) % 8; turned.push(turned[i - 1]! + (t > 4 ? t - 8 : t)); }
    if (i >= from) for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (seen.get(key(p.x + dx, p.y + dy))?.some(j => j >= start && i - j >= 12 && i - j <= TIGHT && Math.abs(turned[i]! - turned[j]!) >= 6)) { rings++; start = i; break; }
    }
    const k = key(p.x, p.y), list = seen.get(k);
    if (list) list.push(i); else seen.set(k, [i]);
  });
  return rings;
}

// Its cells one step at a time: a slanted step goes round by the corner that is free.
function cellsOf(states: State[], shut: (i: number) => boolean, cols: number): Point[] {
  const out: Point[] = [];
  for (const { p } of states) {
    const last = out.at(-1);
    if (last && last.x !== p.x && last.y !== p.y) out.push(shut(last.y * cols + p.x) ? { x: last.x, y: p.y } : { x: p.x, y: last.y });
    if (!last || last.x !== p.x || last.y !== p.y) out.push(p);
  }
  return out;
}

// Its centre line: straight runs joined by arcs, all of the same size for the same turn.
function smooth(states: State[]): Point[] {
  const mid = (p: Point) => ({ x: p.x + 0.5, y: p.y + 0.5 }), corners = [mid(states[0]!.p)];
  for (let i = 1; i < states.length; i++) if (states[i]!.h !== states[i - 1]!.h) corners.push(mid(states[i - 1]!.p));
  corners.push(mid(states.at(-1)!.p));
  const out = [corners[0]!];
  for (let i = 1; i < corners.length - 1; i++) {
    const a = corners[i - 1]!, p = corners[i]!, b = corners[i + 1]!, before = dist(a, p), after = dist(p, b);
    if (before < 0.01 || after < 0.01) continue;
    const u = { x: (p.x - a.x) / before, y: (p.y - a.y) / before }, t = { x: (b.x - p.x) / after, y: (b.y - p.y) / after };
    const side = Math.sign(u.x * t.y - u.y * t.x), turn = Math.acos(Math.max(-1, Math.min(1, u.x * t.x + u.y * t.y)));
    if (turn < 0.01) continue;
    const r = BEND / Math.tan(turn / 2), s = { x: p.x - u.x * BEND, y: p.y - u.y * BEND }, o = { x: s.x - u.y * r * side, y: s.y + u.x * r * side }, a0 = Math.atan2(s.y - o.y, s.x - o.x);
    for (let j = 0; j <= 24; j++) out.push({ x: o.x + Math.cos(a0 + side * turn * j / 24) * r, y: o.y + Math.sin(a0 + side * turn * j / 24) * r });
  }
  return [...out, corners.at(-1)!];
}
