// The first city of a project, before its railway is laid (worker.ts). Every folder there is gets its
// place first; homes and shops take what is left. The other way round a big project's folders find the
// land full, and most end up as guests in the hall.
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import type { TownMap } from '../../shared/town.ts';
import { follow } from './grow.ts';
import { rebuild, type City } from './rebuild/rebuild.ts';
import { support } from './support.ts';

export function firstCity(town: TownMap, files: string[], people: boolean): { plan: CityPlan; city: City } {
  const { plan, city: old } = rebuild(town), { city } = follow(plan, old, town, files);
  if (!people) return { plan, city };
  // Those that found no land look once more, along the streets the homes brought.
  const grown = support(plan, city).city, housed = grown.addresses.filter(a => a.how !== 'parent');
  return { plan, city: housed.length === grown.addresses.length ? grown : follow(plan, { ...grown, addresses: housed }, town, files).city };
}
