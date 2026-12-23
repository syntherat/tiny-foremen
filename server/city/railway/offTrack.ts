// A new city's buildings that the railway still touches once it is laid (relay.ts): each gets another
// plot, clear of the track and its gravel, before the city is ever saved or seen. Never for a saved
// city: what stands there keeps its place.
import { AssertionError } from 'node:assert/strict';
import { bedCells } from '../../../shared/city/drawnTrack.ts';
import type { CityPlan } from '../../../shared/city/cityPlan.ts';
import { cells } from '../../../shared/city/siteFit.ts';
import type { TownMap } from '../../../shared/town.ts';
import { follow } from '../grow.ts';
import type { City, CitySite } from '../rebuild/rebuild.ts';
import { support } from '../support.ts';

export function onTrack(plan: CityPlan, city: City): CitySite[] {
  const bed = bedCells(plan);
  return city.sites.filter(s => cells(s.rect, plan.cols).some(i => bed.has(i)));
}

const ownerOf = (id: string) => id.split('/')[0]!; // an addition's or annex's building
const owners = (city: City) => city.addresses.filter(a => a.how === 'own').length;

export function offTrack(plan: CityPlan, first: City, town: TownMap): City {
  const touching = onTrack(plan, first);
  if (!touching.length) return first;
  // Homes and shops go, and at the end the city builds what it has earned again, where there is room.
  const homes = new Set(touching.filter(s => s.use === 'support').map(s => s.id));
  let n = 0, city: City = { ...first, sites: first.sites.filter(s => !homes.has(s.id)).map(s => s.use === 'support' ? { ...s, id: 'support-' + ++n } : s) }; // their numbers have no gaps
  // Folders' buildings, with their additions, and structures: all together, or else each that can. The hall stays.
  const root = first.addresses.find(a => !a.folder)?.id;
  const ids = [...new Set(touching.filter(s => s.use !== 'support').map(s => ownerOf(s.id)))].filter(id => id !== root && (id.startsWith('structure-') || first.addresses.some(a => a.id === id)));
  const together = ids.length ? moved(plan, city, town, ids) : undefined;
  if (together) city = together;
  else for (const id of ids) city = moved(plan, city, town, [id]) ?? city;
  return support(plan, city).city;
}

// The city with these buildings on other plots, or nothing if one of them finds none.
function moved(plan: CityPlan, city: City, town: TownMap, ids: string[]): City | undefined {
  const mine = (id: string) => ids.includes(ownerOf(id)), parking = city.parking.filter(l => !mine(l.building));
  const lots = new Set(city.parking.filter(l => mine(l.building) && !parking.some(o => o.lot === l.lot)).map(l => l.lot));
  const without = { ...city, parking, sites: city.sites.filter(s => !mine(s.id) && !lots.has(s.id)), addresses: city.addresses.filter(a => !ids.includes(a.site)) };
  try {
    const next = follow(plan, without, town, town.buildings.flatMap(b => b.desks.map(d => d.file))).city;
    return next.unplaced.length <= city.unplaced.length && owners(next) >= owners(city) ? next : undefined;
  } catch (err) {
    if (err instanceof AssertionError) return undefined; // it breaks a rule of the city (rebuild/check.ts)
    throw err;
  }
}
