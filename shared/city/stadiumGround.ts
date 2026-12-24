// A stadium's ground (docs/events.md): the stadium at the back, its car parks on both sides and in front, all one
// piece with no street through it. The bigger the stadium, the more parking.
import type { CityPlot } from './cityPlan.ts';
import type { Rect } from '../town.ts';

type Front = CityPlot['front'];
type Spot = { rect: Rect; front: Front };
// side: how far a wing goes out; front: how deep the parking in front is. wings and fronts: [left, right], as seen from
// inside with the street in front.
// Each wing in full, then the shorter ones, for a city where something stands in the way at the back.
type Kit = { stadium: [w: number, d: number]; side: number; front: number; wings: [[id: string, long: number][], [id: string, long: number][]]; fronts: [[id: string, w: number], [id: string, w: number]] };
const KITS: Kit[] = [
  { stadium: [10, 9], side: 5, front: 3, wings: [[['wingl0', 12], ['wingl1', 11], ['wingl2', 7]], [['wingr0', 12], ['wingr1', 11], ['wingr2', 7]]], fronts: [['frontl0', 5], ['frontr0', 5]] },
  { stadium: [9, 7], side: 5, front: 3, wings: [[['midl0', 10]], [['midr0', 10]]], fronts: [['frontl0', 5], ['frontr1', 4]] },
  { stadium: [8, 6], side: 4, front: 3, wings: [[['sidel0', 9]], [['sider0', 9]]], fronts: [['frontl1', 4], ['frontr1', 4]] },
  { stadium: [7, 5], side: 3, front: 3, wings: [[['sidel1', 8]], [['sider1', 8]]], fronts: [['frontl1', 4], ['frontr2', 3]] },
];
const sizeOf = (k: Kit): [number, number] => [k.stadium[0] + 2 * k.side, k.stadium[1] + k.front];
export const groundSizes = (): [w: number, d: number][] => KITS.map(sizeOf);

// Land as seen with the front at the bottom, put where it is on the map.
function turned(r: Rect, front: Front, ground: Rect): Rect {
  const { x, y, w, h } = ground;
  if (front === 'S') return { x: x + r.x, y: y + r.y, w: r.w, h: r.h };
  if (front === 'N') return { x: x + w - r.x - r.w, y: y + h - r.y - r.h, w: r.w, h: r.h };
  if (front === 'E') return { x: x + r.y, y: y + h - r.x - r.w, w: r.h, h: r.w };
  return { x: x + w - r.y - r.h, y: y + r.x, w: r.h, h: r.w };
}
const TURN: Record<Front, Record<'S' | 'E' | 'W', Front>> = { S: { S: 'S', E: 'E', W: 'W' }, N: { S: 'N', E: 'W', W: 'E' }, E: { S: 'E', E: 'N', W: 'S' }, W: { S: 'W', E: 'S', W: 'N' } };

export type Ground = { stadium: Spot; back: number; parking: (Spot & { design: string })[] }; // back: how far the stadium stands from its street
// The ground a stadium of this size gets, and how many lengths each of its wings comes in.
export function groundFor(w: number, d: number): { size: [w: number, d: number]; wings: [number, number] } | undefined {
  const kit = KITS.find(k => k.stadium[0] === w && k.stadium[1] === d);
  return kit && { size: sizeOf(kit), wings: [kit.wings[0].length, kit.wings[1].length] };
}
// What stands where on this land, or nothing if it is no ground's size with this side to the street. short: which of its
// lengths each wing has.
export function groundOn(ground: Rect, front: Front, short: [left: number, right: number] = [0, 0]): Ground | undefined {
  const across = front === 'N' || front === 'S' ? [ground.w, ground.h] : [ground.h, ground.w];
  const kit = KITS.find(k => sizeOf(k).every((n, i) => n === across[i]));
  if (!kit) return undefined;
  const [w, d] = kit.stadium, [W, D] = sizeOf(kit), [left, right] = kit.fronts, [wl, wr] = [kit.wings[0][short[0]]!, kit.wings[1][short[1]]!];
  const at = (r: Rect, to: 'S' | 'E' | 'W'): Spot => ({ rect: turned(r, front, ground), front: TURN[front][to] });
  return { stadium: at({ x: kit.side, y: 0, w, h: d }, 'S'), back: kit.front, parking: [
    { design: wl[0], ...at({ x: W - kit.side, y: D - wl[1], w: kit.side, h: wl[1] }, 'E') },
    { design: wr[0], ...at({ x: 0, y: D - wr[1], w: kit.side, h: wr[1] }, 'W') },
    { design: left[0], ...at({ x: kit.side + right[1], y: d, w: left[1], h: kit.front }, 'S') },
    { design: right[0], ...at({ x: kit.side, y: d, w: right[1], h: kit.front }, 'S') },
  ] };
}
// Across the street from every way into the car parks, whichever long side is the front: cars can't turn in where another
// street comes out, so none may.
export function opposite(ground: Rect): Rect[] {
  const fronts: Front[] = ground.w > ground.h ? ['N', 'S'] : ['E', 'W'];
  return fronts.flatMap(front => {
    const across = front === 'N' || front === 'S' ? [ground.w, ground.h] : [ground.h, ground.w], kit = KITS.find(k => sizeOf(k).every((n, i) => n === across[i]));
    if (!kit) return [];
    const [W, D] = sizeOf(kit), [[, left], [, right]] = kit.fronts, walk = right > 3 ? 1 : 0;
    const clear = (middle: number) => { const from = Math.floor(middle - 1.5); return { from, long: Math.ceil(middle + 1.5) - from }; };
    const ahead = [kit.side + (right - walk) / 2, W - kit.side - (left - 1) / 2].map(clear).map(c => ({ x: c.from, y: D + 1, w: c.long, h: 1 })), { from, long } = clear(D / 2);
    return [...ahead, { x: -2, y: from, w: 1, h: long }, { x: W + 1, y: from, w: 1, h: long }].map(r => turned(r, front, ground));
  });
}
// The parking of a stadium has its id, then this. It comes and goes with it.
export const ofStadium = (id: string): string | undefined => id.includes('/ground-') ? id.split('/')[0] : undefined;
export const groundId = (stadium: string, n: number): string => `${stadium}/ground-${n}`;
