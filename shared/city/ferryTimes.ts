// The ferries' timetable (docs/sea.md): each leaves its two landings by the clock, by turns, less often in the evening and
// at night, and less often where a bridge goes the same way. Somebody at work never waits for it (client/city/boats.ts).
import { joinedOver, standing, type RoadBridge } from './roadBridges.ts';
import type { FerryKind } from './ships.ts';

export const CALM: Record<FerryKind, number> = { foot: 2.4, fast: 3.6 }; // tiles a second, by the timetable
// Seconds it lies at a landing between two crossings.
export const lies = (hour: number, bridged: boolean): number => (hour >= 23 || hour < 5 ? 260 : hour >= 20 || hour < 6.5 ? 75 : 26) * (bridged ? 2.5 : 1);
// The first time from `t` on that it leaves this end. gap: seconds from leaving one end to leaving the other.
export const leaves = (end: 0 | 1, t: number, gap: number, phase: number): number => { const first = phase + end * gap, round = gap * 2; return first + Math.ceil((t - first) / round - 1e-9) * round; };
// Where it is as the page opens: the end it left last, and how long ago.
export function left(t: number, gap: number, phase: number): { end: 0 | 1; ago: number } {
  const ago = ([0, 1] as const).map(end => t - (leaves(end, t, gap, phase) - (leaves(end, t, gap, phase) > t ? gap * 2 : 0)));
  return ago[0]! <= ago[1]! ? { end: 0, ago: ago[0]! } : { end: 1, ago: ago[1]! };
}
// Can one go from one street to the other over a bridge?
export function bridged(from: number, to: number, ways: ReadonlyMap<number, number[]>, bridges: readonly RoadBridge[]): boolean {
  const all = joinedOver(ways, bridges.filter(b => standing(b))), seen = new Set([from]);
  for (const i of seen) { if (i === to) return true; for (const q of all.get(i) ?? []) seen.add(q); }
  return false;
}
