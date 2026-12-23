// The world a city's plan was made for. It is worked out again from the seed each time, so the plan says how
// big its main island is: a city saved before that island grew keeps the land it stands on.
import { modernWorld, type ModernWorld } from '../worldShape.ts';
import { CITY_GROW, HOME_GROW, type CityPlan } from './cityPlan.ts';

export const planWorld = (plan: Pick<CityPlan, 'seed' | 'home'>): ModernWorld => modernWorld(plan.seed, CITY_GROW, plan.home);
// home: only a test asks for another size.
export const newWorld = (seed: number, home = HOME_GROW): ModernWorld => planWorld({ seed, home });
