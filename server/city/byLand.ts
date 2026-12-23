// Turning "new homes, gardens and works go by the land" (choices.ts, docs/land.md) on and off for the saved
// cities, which only the user's own command does. Neither builds, moves nor removes anything: it only says how the city
// chooses from then on.
import fs from 'node:fs';
import { GARDEN } from '../../shared/city/scenery.ts';
import { GARDEN_IN } from './choices.ts';
import { peopleOn } from './people.ts';
import { backupStore } from './persistence/backup.ts';
import { loadCity, updateCity } from './persistence/cities.ts';
import { backupDir, inTransaction, openStore, storeFile, type Store } from './persistence/store.ts';
import { allWorlds } from './persistence/worlds.ts';
import type { City } from './rebuild/rebuild.ts';
import { EDITS_EACH } from './support.ts';

// One city, from now on.
export function chooseByLand(db: Store, id: string, city: City): City {
  // Gardens it got while this was on before are paid for: the next ones come out of the work from here on.
  const gardens = city.sites.filter(s => s.use === 'support' && s.kind === GARDEN).length, edits = city.work.total - gardens * EDITS_EACH * GARDEN_IN;
  const now = { ...city, byLand: { edits } };
  updateCity(db, id, city, now, [{ kind: 'land-on', data: { edits: city.work.total } }]);
  return now;
}

export function setByLand(dir: string, on: boolean): { backup: string; worlds: string[] } {
  const file = storeFile(dir);
  if (!fs.existsSync(file)) throw Error('there are no cities yet: start a project first');
  const db = openStore(file);
  try {
    const backup = backupStore(db, backupDir(dir), { label: `before-land${on ? '' : '-off'}` });
    return { backup, worlds: inTransaction(db, () => allWorlds(db).flatMap(({ id, name }) => {
      const city = loadCity(db, id)!;
      if (!!city.byLand === on || (on && !peopleOn(db, id))) return [];
      if (on) chooseByLand(db, id, city);
      else {
        const { byLand: _, ...now } = city;
        updateCity(db, id, city, now, [{ kind: 'land-off', data: { edits: city.work.total } }]);
      }
      return [name];
    })) };
  } finally { db.close(); }
}
