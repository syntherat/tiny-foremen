// A new city's buildings that the railway still touches once it is laid (relay.ts): each gets another
// plot, clear of the track and its gravel, before the city is ever saved. In a saved city everything
// keeps its place but for a home or shop whose land the new track clips: that is built again elsewhere (rehomed).
import { AssertionError } from 'node:assert/strict';
import { bedCells } from '../../../shared/city/drawnTrack.ts';
import type { CityPlan } from '../../../shared/city/cityPlan.ts';
import { cells } from '../../../shared/city/siteFit.ts';
import { ofStadium } from '../../../shared/city/stadiumGround.ts';
import type { TownMap } from '../../../shared/town.ts';
import { follow } from '../grow.ts';
import type { City, CitySite } from '../rebuild/rebuild.ts';
import { support } from '../support.ts';

export function onTrack(plan: CityPlan, city: City): CitySite[] {
  const bed = bedCells(plan);
  return city.sites.filter(s => cells(s.rect, plan.cols).some(i => bed.has(i)));
}

// A saved city's homes and shops clear of the track: those it touches go, the last ones take their numbers, so there is
// no gap, and the city builds as many again where there is room.
const ownerOf = (id: string) => id.split('/')[0]!; // an addition's or annex's building
export function rehomed(plan: CityPlan, city: City): City {
  const number = (id: string) => Number(/^support-(\d+)$/.exec(id)?.[1] ?? 0), gone = new Set(onTrack(plan, city).map(s => s.id).filter(number));
  if (!gone.size) return city;
  const most = Math.max(...city.sites.map(s => number(s.id))), free = [...gone].filter(id => number(id) <= most - gone.size), last = city.sites.map(s => s.id).filter(id => number(id) > most - gone.size && !gone.has(id));
  const now = new Map(last.map((id, i) => [id, free[i]!])), named = (id: string) => { const [of, ...rest] = id.split('/'); return [now.get(of!) ?? of, ...rest].join('/'); };
  const left: City = { ...city, sites: city.sites.filter(s => !gone.has(ofStadium(s.id) ?? s.id)).map(s => ({ ...s, id: named(s.id) })), parking: city.parking.filter(l => !gone.has(ownerOf(l.building))).map(l => ({ ...l, building: named(l.building) })) };
  const { city: next } = support(plan, left, undefined, undefined, undefined, undefined, gone.size);
  // Each number where it was in the list, as the saved city has them; new ones last.
  const place = new Map(city.sites.map((s, i) => [s.id, i])), at = (id: string) => place.get(id) ?? Infinity;
  return { ...next, sites: next.sites.map((s, i) => ({ s, i })).sort((a, b) => at(a.s.id) === at(b.s.id) ? a.i - b.i : at(a.s.id) - at(b.s.id)).map(({ s }) => s) };
}

const owners = (city: City) => city.addresses.filter(a => a.how === 'own').length;

export function offTrack(plan: CityPlan, first: City, town: TownMap, files = town.buildings.flatMap(b => b.desks.map(d => d.file))): City {
  const touching = onTrack(plan, first);
  if (!touching.length) return first;
  // Homes and shops go, and at the end the city builds what it has earned again, where there is room.
  const homes = new Set(touching.filter(s => s.use === 'support').map(s => s.id));
  const now = new Map<string, string>(); // a stadium's car parks come after it
  let n = 0, city: City = { ...first, sites: first.sites.filter(s => !homes.has(ofStadium(s.id) ?? s.id)).map(s => { const of = ofStadium(s.id); if (s.use === 'support') now.set(s.id, 'support-' + ++n); return { ...s, id: of ? s.id.replace(of, now.get(of) ?? of) : now.get(s.id) ?? s.id }; }) }; // their numbers have no gaps
  // Folders' buildings, with their additions and car parks, and structures: all together, or else each that can. The hall stays.
  const root = first.addresses.find(a => !a.folder)?.id;
  const ids = [...new Set(touching.filter(s => s.use !== 'support').flatMap(s => { const whose = first.parking.filter(l => l.lot === s.id).map(l => ownerOf(l.building)); return whose.length ? whose : [ownerOf(s.id)]; }))].filter(id => id !== root && (id.startsWith('structure-') || first.addresses.some(a => a.id === id)));
  const together = ids.length ? moved(plan, city, town, files, ids) : undefined;
  if (together) city = together;
  else for (const id of ids) city = moved(plan, city, town, files, [id]) ?? city;
  return support(plan, city).city;
}

// The city with these buildings on other plots, or nothing if one of them finds none.
function moved(plan: CityPlan, city: City, town: TownMap, files: string[], ids: string[]): City | undefined {
  const mine = (id: string) => ids.includes(ownerOf(id)), parking = city.parking.filter(l => !mine(l.building));
  const lots = new Set(city.parking.filter(l => mine(l.building) && !parking.some(o => o.lot === l.lot)).map(l => l.lot));
  const without = { ...city, parking, sites: city.sites.filter(s => !mine(s.id) && !lots.has(s.id)), addresses: city.addresses.filter(a => !ids.includes(a.site)) };
  try {
    const next = follow(plan, without, town, files).city;
    return next.unplaced.length <= city.unplaced.length && owners(next) >= owners(city) ? next : undefined;
  } catch (err) {
    if (err instanceof AssertionError) return undefined; // it breaks a rule of the city (rebuild/check.ts)
    throw err;
  }
}
