// The way to somewhere (docs/traffic.md): how far each piece of lane is from a place, over the streets as cars
// may drive them. Worked out once for each place anybody goes to. A big city has thousands of pieces of lane and dozens
// of places, all asked for at once when it grows, so it is done with numbers in arrays, not with the pieces themselves.
import type { Lanes, Path } from './lanes.ts';

const TURN = 2, ROUND = 14; // a turn, and going round at a dead end, cost as much as this many tiles
const KEEP = 80; //            places remembered

export type Far = Pick<ReadonlyMap<Path, number>, 'get' | 'has'>; // tiles from the start of a path; none: no way leads from it

export class Trips {
  private readonly at = new Map<Path, number>(); // each path's number
  private readonly cost: Float64Array; //           of driving along each, in tiles
  private readonly before: number[][]; //           the paths that end where each starts
  private readonly known = new Map<object, Far>();

  // `extra`: what else a lane costs, in tiles, for those who would rather avoid some.
  constructor(lanes: Lanes, extra: (q: Path) => number = () => 0) {
    const all = [...lanes.paths.values()], into = new Map<string, number[]>(), none: number[] = [];
    all.forEach((p, i) => { this.at.set(p, i); const list = into.get(p.to); if (list) list.push(i); else if (p.to) into.set(p.to, [i]); });
    this.before = all.map(p => p.from && into.get(p.from) || none);
    this.cost = Float64Array.from(all, q => q.long + (q.kind === 'back' ? ROUND : q.turn ? TURN : 0) + (4 - q.level) * 0.15 * q.long + extra(q));
  }

  // Tiles from the start of each path to the start of the nearest of these; a path no way leads from is left out.
  to(place: object, ends: Iterable<Path>): Far {
    const had = this.known.get(place);
    if (had) { this.known.delete(place); this.known.set(place, had); return had; }
    const { at, cost, before } = this, far = new Float64Array(cost.length).fill(Infinity), steps: number[][] = [];
    for (const p of ends) { const i = at.get(p); if (i !== undefined && far[i]) { far[i] = 0; (steps[0] ??= []).push(i); } }
    for (let n = 0; n < steps.length; n++) {
      const step = steps[n];
      if (step) for (let k = 0; k < step.length; k++) {
        const p = step[k]!, d = far[p]!;
        if (Math.round(d) !== n) continue; // reached by a shorter way since
        for (const q of before[p]!) { const e = d + cost[q]!; if (e < far[q]!) { far[q] = e; (steps[Math.round(e)] ??= []).push(q); } }
      }
    }
    const get = (p: Path) => { const i = at.get(p), d = i === undefined ? Infinity : far[i]!; return d < Infinity ? d : undefined; }, found: Far = { get, has: p => get(p) !== undefined };
    this.known.set(place, found);
    if (this.known.size > KEEP) this.known.delete(this.known.keys().next().value!);
    return found;
  }
}
