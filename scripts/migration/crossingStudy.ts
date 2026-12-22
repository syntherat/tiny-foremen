// Every road and rail crossing in a generated town's test rebuild, and how each is built.
import { terrainOf } from '../../shared/terrain.ts';
import type { TownMap } from '../../shared/town.ts';
import { study } from './study.ts';

export function crossingStudy(town: TownMap) {
  const { review, carried } = study(town);
  return { name: town.name, plan: review.plan, terrain: terrainOf(review.world), carried, crossings: carried.crossings,
    meetings: carried.crossings.map(c => c.meeting) };
}
