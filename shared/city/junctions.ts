// Who goes first where streets meet in a new city (docs/traffic.md), worked out from the streets and never saved:
//   lights  the busier junctions: one direction at a time
//   stop    other paved ones: at a T the road that ends stops; at a crossroads the smaller road, or everybody
//   round   roundabouts: wait for a gap, then go
//   plain   dirt roads: no signs, whoever is there first
//   rail    a level crossing: nobody waits on the track
// Junctions that touch count as one, and so do two with only a bend between them: no car fits in there.
import type { Dir } from '../masterPlan.ts';
import type { Prop, Street } from '../modernRoads.ts';
import { CELL } from './planGrid.ts';

export type Entry = { gate: string; cell: number; way: { x: number; y: number }; stops: boolean }; // way: heading in; cell: the junction's own that it comes to
// big: its lights hang over the road
export type Junction = { id: number; kind: 'lights' | 'stop' | 'round' | 'plain' | 'rail'; big?: boolean; cells: number[]; entries: Entry[] };
export type Lamp = 'green' | 'yellow' | 'red';
export const RULE_PICTURES = ['made-stop-sign', 'made-traffic-light', 'made-traffic-mast', 'made-stop-line'];
// Where the lamps are, in street cells: how high, and how far over the road from the post. On a post they
// stand on top of each other; on an arm they lie side by side, red to the driver's left.
export const LAMPS: Record<'made-traffic-light' | 'made-traffic-mast', Record<Lamp, { up: number; over: number }>> = {
  'made-traffic-light': { red: { up: 0.47, over: 0 }, yellow: { up: 0.415, over: 0 }, green: { up: 0.36, over: 0 } },
  'made-traffic-mast': { red: { up: 0.545, over: 0.35 }, yellow: { up: 0.545, over: 0.295 }, green: { up: 0.545, over: 0.24 } },
};

const GREEN = 8, YELLOW = 1.8, CLEAR = 1.4, TURN = GREEN + YELLOW + CLEAR; // seconds; CLEAR: red for everybody
const APART = 3; //      cells between two junctions with lights, at least
const CORNER = 0.43; //  cells from a junction's middle to its posts

export function junctionsOf(cols: number, streets: Street[], ways: Map<number, number[]>, over: Set<number>, rail: Iterable<number>): Junction[] {
  const at = new Map(streets.map(s => [s.cy * cols + s.cx, s])), track = new Set(rail), turns = (i: number) => ['mini', 'roundabout', 'arm'].includes(at.get(i)?.upgrade?.kind ?? '');
  const meets = (i: number) => !over.has(i) && (ways.get(i)!.length > 2 || turns(i)), rules = (i: number) => !over.has(i) && (meets(i) || track.has(i));
  const part = (i: number) => { const near = ways.get(i)!; return rules(i) || (!over.has(i) && near.length === 2 && near.every(rules) && near[0]! + near[1]! !== i * 2); };
  const seen = new Set<number>(), out: Junction[] = [], level = (i: number) => at.get(i)?.level ?? 0;
  for (const first of [...ways.keys()].filter(part).sort((a, b) => a - b)) {
    if (seen.has(first)) continue;
    const cells = [first]; seen.add(first);
    for (const i of cells) for (const n of ways.get(i)!) if (part(n) && !seen.has(n)) { seen.add(n); cells.push(n); }
    const own = cells.filter(meets), paved = own.some(i => at.get(i)?.surface !== 'gravel' && level(i) >= 1);
    out.push({ id: first, kind: !own.length ? 'rail' : own.some(turns) ? 'round' : paved ? 'stop' : 'plain', cells, entries: [] });
  }
  // Lights at the busiest first, never at two close together.
  const busy = (j: Junction) => Math.max(...j.cells.filter(meets).map(i => level(i) * 10 + ways.get(i)!.length)), lit: Junction[] = [], near = (a: number, b: number) => Math.max(Math.abs(a % cols - b % cols), Math.abs(Math.floor(a / cols) - Math.floor(b / cols))) < APART;
  for (const j of out.filter(j => j.kind === 'stop' && busy(j) >= 20).sort((a, b) => busy(b) - busy(a) || a.id - b.id)) if (!lit.some(k => k.cells.some(a => j.cells.some(b => near(a, b))))) { j.kind = 'lights'; if (busy(j) >= 30) j.big = true; lit.push(j); }
  for (const j of out) for (const i of j.cells) for (const from of ways.get(i)!) {
    if (j.cells.includes(from)) continue;
    const by = i - from, way = { x: i % cols - from % cols, y: Math.floor(i / cols) - Math.floor(from / cols) };
    let cell = i; // over a track first, to the junction behind it
    while (!meets(cell) && j.cells.includes(cell + by) && ways.get(cell)!.includes(cell + by)) cell += by;
    j.entries.push({ gate: `${from}>${i}`, cell, way, stops: j.kind === 'stop' && meets(cell) && mustStop(cell, by) });
  }
  return out;

  function mustStop(i: number, by: number): boolean {
    const near = ways.get(i)!, side = Math.abs(by) === 1 ? cols : 1;
    if (near.length < 4) return !near.includes(i + by); // the road that ends here
    const size = (step: number) => Math.max(level(i - step), level(i + step));
    return size(Math.abs(by)) <= size(side);
  }
}

// What a light shows to those heading this way: the two directions take turns.
export function lampOf(j: Junction, way: { x: number; y: number }, time: number): Lamp {
  const t = ((time + j.id % 17 * 1.3 + (way.x ? TURN : 0)) % (TURN * 2) + TURN * 2) % (TURN * 2);
  return t < GREEN ? 'green' : t < GREEN + YELLOW ? 'yellow' : 'red';
}

// Where a post stands, in tiles: on the driver's right before the junction, or behind it (`far`) with an arm over the road.
export function postAt(e: Entry, cols: number, far = false): { x: number; y: number } {
  const x = (e.cell % cols + 0.5) * CELL, y = (Math.floor(e.cell / cols) + 0.5) * CELL, c = CORNER * CELL, b = far ? c : -c;
  return { x: x + e.way.x * b - e.way.y * c, y: y + e.way.y * b + e.way.x * c };
}
// The white line in front of those who may have to stop, across their lane.
function lineAt(e: Entry, cols: number): { x: number; y: number } {
  return { x: (e.cell % cols + 0.5) * CELL - e.way.x * 1.45 - e.way.y * 0.48, y: (Math.floor(e.cell / cols) + 0.5) * CELL - e.way.y * 1.45 + e.way.x * 0.48 };
}

// The posts on the streets, in place of the ones a single junction would have; each faces its drivers.
export function postJunctions(junctions: Junction[], streets: Street[], cols: number): void {
  const at = new Map(streets.map(s => [s.cy * cols + s.cx, s]));
  for (const j of junctions) {
    if (j.kind === 'rail') continue;
    for (const i of j.cells) { const s = at.get(i); if (s) s.props = s.props.filter(p => p.id !== 'roads-road-sign-stop' && p.id !== 'roads-traffic-light'); }
    for (const e of j.entries) if (j.kind === 'lights' || e.stops) {
      const turn = FACING[side(e.way)], posts: Prop[] = [{ id: j.big ? 'made-traffic-mast' : j.kind === 'lights' ? 'made-traffic-light' : 'made-stop-sign', turn, ...postAt(e, cols, j.big) }, { id: 'made-stop-line', turn, ...lineAt(e, cols) }];
      at.get(e.cell)?.props.push(...posts);
    }
  }
}
const side = (way: { x: number; y: number }): Dir => way.x > 0 ? 'W' : way.x < 0 ? 'E' : way.y > 0 ? 'N' : 'S'; // where they come from
const FACING: Record<Dir, number> = { S: 0, E: 1, N: 2, W: 3 };
