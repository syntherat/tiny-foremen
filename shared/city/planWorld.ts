// The world a city's plan was made for. It is worked out again from the seed each time, so the plan says how
// big its main island is: a city saved before that island grew keeps the land it stands on.
import { modernWorld, SHAPES, shapeOf, type ModernWorld } from '../worldShape.ts';
import { newAirport, widerFor } from './airportSite.ts';
import { CITY_GROW, HOME_GROW, type CityPlan } from './cityPlan.ts';

// airport: the land on its main island kept for the airport. In an older city that island was made bigger for it
// (server/city/airport.ts); a new one is planned with it, and its coast never changes.
export function planWorld(plan: Pick<CityPlan, 'seed' | 'home' | 'airport'>): ModernWorld {
  const made = modernWorld(plan.seed, CITY_GROW, plan.home);
  return plan.airport ? { ...made, world: { ...made.world, wider: widerFor(plan.airport, { w: made.width, h: made.height }) } } : made;
}

// How much wider a new city's main island is: room for the town, and for the biggest airport it can ever get.
const AIRPORT_LAND = 10000, LEAST = 216; // tiles: what that adds to its radius squared, and the smallest radius that takes one in
export function homeFor(seed: number): number {
  const own = SHAPES[shapeOf(seed)].radii[0]! * CITY_GROW;
  return Math.round(Math.max(LEAST, Math.hypot(own * HOME_GROW, Math.sqrt(AIRPORT_LAND))) / own * 1000) / 1000;
}
// home: only a test asks for another size; then it has no land for an airport.
export function newWorld(seed: number, home?: number): ModernWorld {
  if (home !== undefined) return planWorld({ seed, home });
  const bare = planWorld({ seed, home: homeFor(seed) });
  return planWorld({ seed, home: homeFor(seed), airport: newAirport(bare.world, { w: bare.width, h: bare.height }) });
}
