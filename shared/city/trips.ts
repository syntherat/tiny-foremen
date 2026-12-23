// The way to somewhere (docs/traffic.md): how far each piece of lane is from a place, over the streets as cars
// may drive them. Worked out once for each place anybody goes to.
import type { Lanes, Path } from './lanes.ts';

const TURN = 2, ROUND = 14; // a turn, and going round at a dead end, cost as much as this many tiles
const KEEP = 80; //            places remembered

export class Trips {
  private readonly into = new Map<string, Path[]>(); // the paths that end at each gate
  private readonly known = new Map<object, Map<Path, number>>();

  private readonly extra: (q: Path) => number;

  // `extra`: what else a lane costs, in tiles, for those who would rather avoid some.
  constructor(lanes: Lanes, extra: (q: Path) => number = () => 0) { this.extra = extra; for (const p of lanes.paths.values()) { const list = this.into.get(p.to); if (list) list.push(p); else if (p.to) this.into.set(p.to, [p]); } }

  // Tiles from the start of each path to the start of the nearest of these; a path no way leads from is left out.
  to(place: object, ends: Iterable<Path>): Map<Path, number> {
    const had = this.known.get(place);
    if (had) { this.known.delete(place); this.known.set(place, had); return had; }
    const far = new Map<Path, number>(), steps: Path[][] = [];
    const reach = (p: Path, d: number) => { if (d >= (far.get(p) ?? Infinity)) return; far.set(p, d); (steps[Math.round(d)] ??= []).push(p); };
    for (const p of ends) reach(p, 0);
    for (let n = 0; n < steps.length; n++) for (let i = 0; i < (steps[n]?.length ?? 0); i++) {
      const p = steps[n]![i]!, d = far.get(p)!;
      if (Math.round(d) !== n) continue; // reached by a shorter way since
      if (p.from) for (const q of this.into.get(p.from) ?? []) reach(q, d + q.long + (q.kind === 'back' ? ROUND : q.turn ? TURN : 0) + (4 - q.level) * 0.15 * q.long + this.extra(q));
    }
    this.known.set(place, far);
    if (this.known.size > KEEP) this.known.delete(this.known.keys().next().value!);
    return far;
  }
}
