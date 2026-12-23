// What a city builds for its people together with its kerb bays (docs/goods.md): no parking or loading
// bay loses its place to a new building's street. Where one would, that building goes elsewhere.
// And turning a city's farms and industry on and off, which only the user's own command does.
import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import type { Bay } from '../../shared/city/bays.ts';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import type { TownMap } from '../../shared/town.ts';
import { withBays } from './bays.ts';
import { hydrantsFor, withHydrants } from './hydrants.ts';
import { linesOf, peopleOn } from './people.ts';
import { backupStore } from './persistence/backup.ts';
import { loadCity, updateCity } from './persistence/cities.ts';
import { backupDir, inTransaction, openStore, storeFile } from './persistence/store.ts';
import { allWorlds, eventsOf, loadPlan } from './persistence/worlds.ts';
import type { City } from './rebuild/rebuild.ts';
import { withGoods, withUtilities, type Built } from './support.ts';

const TRIES = 8;
const key = (b: Bay) => `${b.cell}/${b.side}/${b.use}`;

type Grown = { city: City; built: Built[] };

// What the city builds for its people, by `build`, tried again round any bay it would take.
export function keepingBays(plan: CityPlan, was: City, town: TownMap, build: (avoid: Set<number>) => Grown): Grown {
  const avoid = new Set<number>(), far = (a: number, b: number) => Math.abs(a % plan.cols - b % plan.cols) + Math.abs(Math.floor(a / plan.cols) - Math.floor(b / plan.cols));
  let stay: Bay[] | undefined; // those that would be there without the new buildings
  for (let n = 1; ; n++) {
    const { city, built } = build(avoid);
    if (!was.bays || !built.length) return { city, built };
    const now = withBays(plan, city, town), have = new Set(now.bays!.map(key)), gone = (bays: Bay[]) => bays.filter(b => !have.has(key(b)));
    if (!gone(was.bays).length || n === TRIES) return { city: now, built };
    const lost = gone(stay ??= withBays(plan, was, town).bays!.filter(b => was.bays!.some(x => key(x) === key(b))));
    if (!lost.length) return { city: now, built };
    // What took it: a new door, or where a new street joins an old one.
    const old = new Set(was.streets.built), joins = city.streets.built.filter(i => !old.has(i)).flatMap(i => [i - 1, i + 1, i - plan.cols, i + plan.cols].filter(j => old.has(j)));
    const doors = [...city.sites.slice(was.sites.length).map(s => s.door), ...joins].filter(i => !avoid.has(i));
    for (const b of lost) { const [nearest] = doors.toSorted((x, y) => far(x, b.cell) - far(y, b.cell)); if (nearest !== undefined) avoid.add(nearest); }
  }
}

export const withIndustry = (plan: CityPlan, was: City, town: TownMap): Grown => keepingBays(plan, was, town, avoid => withGoods(plan, was, avoid));
// And their first hydrants.
export function withServices(plan: CityPlan, was: City, town: TownMap): Grown {
  const { city, built } = keepingBays(plan, was, town, avoid => withUtilities(plan, was, avoid));
  return { city: withHydrants(plan, city, town, hydrantsFor(was, city)), built };
}

const ON = 'goods-on', OFF = 'goods-off';
const LAND = ['streets', 'crossings', 'bays', 'ferries', 'bridges'] as const; // what comes with the buildings
type Before = { built: string[]; land: Pick<City, typeof LAND[number]> }; // its new buildings, and the land as it was

// The city as it was before. Supporting buildings put up since go too, as they are numbered after
// these; their work earns them again. With anything built since, the new streets stay.
function without(plan: CityPlan, city: City, town: TownMap, { built, land }: Before): City {
  const first = city.sites.findIndex(s => built.includes(s.id)), { goods, ...rest } = city;
  if (first < 0) return rest;
  const since = city.sites.slice(first).filter(s => !built.includes(s.id)), sites = city.sites.filter((s, i) => i < first || s.use !== 'support');
  if (!since.length) return { ...rest, ...land, sites };
  return city.bays ? withBays(plan, { ...rest, sites }, town) : { ...rest, sites };
}

export type TurnedGoods = { backup: string; worlds: { name: string; count: number; given: number }[] };

// On: every world that builds for its people gets the farms and industry they need by now. Off: they go again.
export function setGoods(dir: string, on: boolean, townOf: (project: string) => TownMap | undefined): TurnedGoods {
  const file = storeFile(dir);
  if (!fs.existsSync(file)) throw Error('there are no new cities yet: run the switch first');
  const db = openStore(file);
  try {
    const backup = backupStore(db, backupDir(dir), { label: on ? 'before-goods' : 'before-goods-off' });
    const worlds = inTransaction(db, () => allWorlds(db).flatMap(({ id, name, project }) => {
      const city = loadCity(db, id)!, town = townOf(project), plan = loadPlan<CityPlan>(db, id)!;
      if (!!city.goods === on || (on && !peopleOn(db, id))) return [];
      if (!town) throw Error(`the saved town of ${name} is missing`);
      if (on) {
        const { city: now, built } = withIndustry(plan, city, town), given = now.goods!.given;
        const before: Before = { built: built.map(b => b.site), land: Object.fromEntries(LAND.filter(k => !isDeepStrictEqual(city[k], now[k])).map(k => [k, city[k]])) as Before['land'] };
        updateCity(db, id, city, now, [{ kind: ON, data: { given, ...before } }, ...linesOf(built)]);
        return [{ name, count: built.length, given }];
      }
      const last = eventsOf(db, id).findLast(e => e.kind === ON);
      if (!last) return [];
      const now = without(plan, city, town, last.data as unknown as Before), count = city.sites.length - now.sites.length;
      updateCity(db, id, city, now, [{ kind: OFF, data: { count } }]);
      return [{ name, count, given: city.goods!.given }];
    }));
    return { backup, worlds };
  } finally { db.close(); }
}
