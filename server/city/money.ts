// A city's savings (docs/money.md). Only edits add to them, so they never change while no agent works.
// A new city has them from the start; one that was there before only once they were turned on for it,
// which only the user's own command does. Until then the page shows what it would start with.
import fs from 'node:fs';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import { booksOf, opening, perEdit } from '../../shared/city/money.ts';
import type { CityView } from '../../shared/city/view.ts';
import type { TownMap } from '../../shared/town.ts';
import { backupStore } from './persistence/backup.ts';
import { loadCity, updateCity } from './persistence/cities.ts';
import { backupDir, inTransaction, openStore, storeFile } from './persistence/store.ts';
import { allWorlds, loadPlan } from './persistence/worlds.ts';
import type { City } from './rebuild/rebuild.ts';
import { viewOf } from './view.ts';

export const withSavings = (plan: CityPlan, city: City, town: TownMap): City =>
  ({ ...city, savings: opening(booksOf(viewOf(plan, city, town)), city.work.total) });

// What the edits since `before` have added, at what the city leaves over now.
export function earned(before: City, city: City, view: CityView): City {
  const edits = city.work.total - before.work.total;
  return city.savings === undefined || edits <= 0 ? city : { ...city, savings: city.savings + edits * perEdit(booksOf(view)) };
}

export type TurnedMoney = { backup: string; worlds: { name: string; savings: number }[] };

// On: every world starts with what it has earned so far. Off: the savings go, and nothing else changes.
export function setMoney(dir: string, on: boolean, townOf: (project: string) => TownMap | undefined): TurnedMoney {
  const file = storeFile(dir);
  if (!fs.existsSync(file)) throw Error('there are no new cities yet: run the switch first');
  const db = openStore(file);
  try {
    const backup = backupStore(db, backupDir(dir), { label: on ? 'before-money' : 'before-money-off' });
    const worlds = inTransaction(db, () => allWorlds(db).flatMap(({ id, name, project }) => {
      const city = loadCity(db, id)!, town = townOf(project);
      if ((city.savings !== undefined) === on) return [];
      if (on && !town) throw Error(`the saved town of ${name} is missing`);
      const { savings, ...without } = city, now: City = on ? withSavings(loadPlan<CityPlan>(db, id)!, city, town!) : without, said = (now.savings ?? savings)!;
      updateCity(db, id, city, now, [{ kind: on ? 'savings-on' : 'savings-off', data: { savings: said } }]);
      return [{ name, savings: said }];
    }));
    return { backup, worlds };
  } finally { db.close(); }
}
