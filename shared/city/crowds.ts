// What a match or a concert does to the city while people come and go (docs/events.md): how many are on their way on
// foot, where cars rather park, and whether the lights are on. Only numbers: strollers.ts, traffic.ts and parkers.ts
// move them. Nothing is saved.
import type { Biome } from '../terrain.ts';
import type { Point, Rect } from '../town.ts';
import type { Zone } from './cityPlan.ts';
import { pull, type When } from './day.ts';
import type { FairKind } from './concert.ts';
import { crowdAt, eventsNow, type CityEvent, type EventKind } from './events.ts';
import { bandOf, visitorsOf, type Show } from './audience.ts';
import { BOWLS, FAIR, FAIR_POLES, rimOf, SPORTS, type Bowl } from './stands.ts';
import { cityName, type CityView, type ViewSite } from './view.ts';

export type Draw = {
  site: string; rect: Rect; // where, in cells
  come: number; here: number; go: number; // 0 to 1: how much they stream in, how full it is, how much they stream out
  starts: number; show: Show; //                             what goes on inside (audience.ts)
  coming: number; going: number; //         people on foot on their way there, and home, at this moment
};
export const VENUES = new Set(['Stadium', 'Arena', 'Festival ground']); // nobody goes there while nothing is on

const FOOT = 0.6, WALK = 2.5; //   of all, how many come on foot; and minutes they would be on their way, at a true walking pace
const MOST = 160; //               on foot at once, for one event
const RUSH = { come: 0.012, go: 0.02 }; // of all, per minute, from which the streets are as full of them as can be
const ROUND = 9, WANTED = 6, BUSIER = 0.3; // cells from it where cars look for a space; how much rather there; and how many more cars drive

const FAIRS: Partial<Record<EventKind, FairKind>> = { market: 'market', food: 'food', festival: 'festival', winter: 'winter', newYear: 'concert' }; // how the festival ground is laid out for each

// Those of now.
// What is on changes with the minute, so it is looked up once for each.
let last: { view: CityView; minute: number; events: CityEvent[] } | undefined;
export function drawsOf(view: CityView, biome: Biome, now: Date): Draw[] {
  const minute = Math.floor(now.getTime() / 6e4);
  if (last?.view !== view || last.minute !== minute) last = { view, minute, events: eventsNow(view, biome, now).filter(e => e.kind === 'match' || e.kind === 'concert' || view.sites.some(s => s.id === e.site && s.design === FAIR)) };
  return last.events.flatMap(e => { const site = view.sites.find(s => s.id === e.site); return site ? [drawOf(e, site, now.getTime(), cityName(view), view.world.seed)] : []; });
}
export function drawOf(e: CityEvent, site: Pick<ViewSite, 'id' | 'rect'> & { design?: string }, now: number, city = 'Home', own = 0): Draw {
  const { here, coming, leaving } = crowdAt(e, now), walkers = (rate: number) => Math.min(MOST, Math.round(e.crowd * FOOT * rate * WALK));
  const seed = (Math.floor(e.starts / 6e4) + own % 99991) % 99991, sport = SPORTS[site.design ?? ''], show: Show = { kind: e.kind === 'concert' ? 'concert' : e.kind === 'match' ? 'match' : 'fair', ...(FAIRS[e.kind] ? { fair: FAIRS[e.kind]! } : {}), ...(sport ? { sport } : {}), minute: (now - e.starts) / 6e4, length: (e.ends - e.starts) / 6e4, crowd: e.crowd, here, seed, name: bandOf(seed), home: city, away: visitorsOf(seed, sport) };
  return { site: site.id, rect: site.rect, starts: e.starts, show, here, come: Math.min(1, coming / RUSH.come), go: Math.min(1, leaving / RUSH.go), coming: walkers(coming), going: walkers(leaving) };
}

// How near this place is to it: 1 beside it, 0 too far to leave the car. In tiles.
function near({ rect: r }: Draw, p: Point): number {
  const x = p.x / 3, y = p.y / 3, d = Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));
  return Math.max(0, 1 - d / ROUND);
}
// How much a driver wants to leave the car here: as day.ts says, and far rather by an event.
export const parkPull = (zone: Zone | undefined, at: Point, w: When): number => pull(zone, w) + (w.draws ?? []).reduce((n, d) => n + WANTED * d.come * near(d, at), 0);
// And how much those who parked here want to stay, 0 to 1: till it is over, then they all go.
export function stayPull(zone: Zone | undefined, at: Point, w: When): number {
  let stay = pull(zone, w);
  for (const d of w.draws ?? []) { const by = Math.min(1, near(d, at) * 2); stay = (stay + (1 - stay) * by * Math.max(d.come, d.here)) * (1 - by * d.go); }
  return stay;
}
// A stadium's own car park is for who goes there: how much of it is full now, 0 to 1. With nothing on only a few of the staff are there.
const STAFF = 0.07, SOLD = 0.92;
export const venueFull = (stadium: string, w: When): number => STAFF + (SOLD - STAFF) * Math.max(0, ...(w.draws ?? []).filter(d => d.site === stadium).map(d => d.here));
export const venuePull = (stadium: string, w: When): number => 0.02 + WANTED * Math.max(0, ...(w.draws ?? []).filter(d => d.site === stadium).map(d => d.come));
export const busier = (w: When): number => 1 + BUSIER * Math.max(0, ...(w.draws ?? []).map(d => Math.max(d.come, d.go)));

// The ways in: street cells right beside it, a few on every side that has a street.
const SIDES: { front: Dir; at: (r: Rect, k: number) => [number, number]; long: (r: Rect) => number }[] = [
  { front: 'N', at: (r, k) => [r.x + k, r.y - 1], long: r => r.w }, { front: 'S', at: (r, k) => [r.x + k, r.y + r.h], long: r => r.w },
  { front: 'W', at: (r, k) => [r.x - 1, r.y + k], long: r => r.h }, { front: 'E', at: (r, k) => [r.x + r.w, r.y + k], long: r => r.h },
];
type Dir = ViewSite['front'];
export type Gate = Pick<ViewSite, 'rect' | 'door' | 'front'>;
export function gatesOf(site: Gate, cols: number, isStreet: (cell: number) => boolean): Gate[] {
  const { rect } = site, out = SIDES.flatMap(({ front, at, long }) => {
    const cells: number[] = [];
    for (let k = 0; k < long(rect); k++) { const [x, y] = at(rect, k); if (x >= 0 && y >= 0 && x < cols && isStreet(y * cols + x)) cells.push(y * cols + x); }
    return cells.filter((_, i) => i % 2 === 1 || cells.length < 2).map(door => ({ rect, door, front }));
  });
  // One that stands back from its street, with its car parks round it: the main walk, for as many as all the others.
  const back = !SIDES.some(({ at, long }) => Array.from({ length: long(rect) }, (_, k) => at(rect, k)).some(([x, y]) => y * cols + x === site.door));
  return out.length ? back ? [...out, ...out.map(() => site)] : out : [site];
}

// ---------- the lights ----------

// Where a stadium's lamps are in its model (scripts/render/stadiumModels.ts): cells from the middle of its plot,
// across, up and to its front. They all point at the middle, or (across) straight over the pitch. pitch: how big the grass is that they shine on, and how high it lies.
export type Lamps = { at: [number, number, number][]; pitch: { w: number; d: number; up: number }; across?: true; flood?: number }; // flood: how much brighter its grass is than elsewhere
const both = (list: [number, number, number][]): [number, number, number][] => list.flatMap(([x, y, z]) => [[x, y, z], [x, y, -z]] as [number, number, number][]);
const round = (b: Bowl): [number, number, number][] => { if (b.shape !== 'oval') return []; const { out, high } = rimOf(b); return Array.from({ length: 20 }, (_, i) => { const a = (i + 0.5) * Math.PI / 10; return [Math.sin(a) * (out - 0.22) * b.wide, high(a) - 0.04, Math.cos(a) * (out - 0.22)]; }); };
const lamps = (id: string, at: [number, number, number][], across?: true): Lamps => ({ at, pitch: BOWLS[id]!.pitch, ...(across ? { across } : {}) });
// A place this many cells in front of a lamp: what it shines on.
export const ahead = ({ across }: Lamps, [x, y, z]: [number, number, number], far: number): [number, number, number] => { const d = across ? Math.abs(z) : Math.hypot(x, z); return [across ? x : x - x / d * far, y, z - z / d * far]; };
export const LAMPS: Record<string, Lamps> = {
  grounds0: lamps('grounds0', round(BOWLS.grounds0!)), oval: lamps('oval', round(BOWLS.oval!)),
  ballpark0: lamps('ballpark0', [[-4.55, 3.7, -0.6], [-2.9, 3.7, -3.75], [1.2, 3.7, -4.08], [4.35, 2.6, -2.3], [4.3, 2.6, 1.1], [0.9, 2.6, 4.2]]),
  football0: lamps('football0', [...both([-3, -1.8, -0.6, 0.6, 1.8, 3].map(x => [x, 1.8, 2.92])), ...[-3.92, 3.92].flatMap(x => [-1.7, -0.6, 0.6, 1.7].map(z => [x, 1.8, z] as [number, number, number]))]),
  scaleStadium: { ...lamps('scaleStadium', both([[-3.64, 2.6, 2.68], [3.64, 2.6, 2.68], ...[-2.5, -1.25, 0, 1.25, 2.5].map(x => [x, 1.75, 2.37] as [number, number, number])])), flood: 1.7 }, // on its masts, and under both long roofs
  [FAIR]: lamps(FAIR, FAIR_POLES.map(([x, z]) => [x, 0.95, z])),
  stands: lamps('stands', both([-2.4, -1.2, 0, 1.2, 2.4].map(x => [x, 1.34, 1.84])), true),
};
