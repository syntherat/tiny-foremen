// Putting up fire hydrants (docs/emergency.md). A city has none before its first fire station. From then on
// its workers go round: some with each new station, then one for every edit, those nearest a station first, till
// every street its engines reach has them. One that stands stays, unless its street changes.
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import { spotsOf, type Hydrant } from '../../shared/city/hydrants.ts';
import { sceneryOf } from '../../shared/city/scenery.ts';
import { CARE } from '../../shared/city/services.ts';
import { terrainOf } from '../../shared/terrain.ts';
import type { TownMap } from '../../shared/town.ts';
import type { City } from './rebuild/rebuild.ts';
import { viewOf } from './view.ts';

const FIRST = 8, ROUND = 5; // with a new station; and edits till the workers go out again, with one for each
const APART = 7; //            cells between two

const stations = (city: City) => city.sites.filter(s => s.kind === CARE.fire).length;

// How many the work since then has earned.
export function hydrantsFor(was: City, now: City): number {
  return Math.max(0, stations(now) - stations(was)) * FIRST + (Math.floor(now.work.total / ROUND) - Math.floor(was.work.total / ROUND)) * ROUND;
}

// The city with this many more.
export function withHydrants(plan: CityPlan, city: City, town: TownMap, more: number): City {
  if (!stations(city)) return city;
  const { hydrants: had = [], ...rest } = city, view = viewOf(plan, rest, town), scenery = sceneryOf(view, terrainOf(view)), { cols } = view, spots = spotsOf(view, scenery);
  const far = (a: number, b: number) => Math.hypot(a % cols - b % cols, Math.floor(a / cols) - Math.floor(b / cols));
  const stand: Hydrant[] = had.filter(h => spots.get(h.cell)?.includes(h.side)), start = stand.length;
  // Out along the streets from all the stations at once.
  const steps = new Set(city.sites.filter(s => s.kind === CARE.fire).map(s => s.door));
  for (const i of steps) {
    if (stand.length - start >= more) break;
    if (spots.has(i) && stand.every(h => far(h.cell, i) >= APART)) stand.push({ cell: i, side: spots.get(i)![0]! });
    for (const j of scenery.ways.get(i) ?? []) steps.add(j);
  }
  return stand.length ? { ...city, hydrants: stand } : rest;
}
