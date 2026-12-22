// Turning supporting buildings on and off (docs/population.md). A world builds them only after they
// were turned on for it, which only the user's own command does. Both are dated in its history.
import fs from 'node:fs';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import { backupStore } from './persistence/backup.ts';
import { loadCity, updateCity } from './persistence/cities.ts';
import { backupDir, inTransaction, openStore, storeFile, type Store } from './persistence/store.ts';
import { allWorlds, eventsOf, loadPlan, recordEvent } from './persistence/worlds.ts';
import { support, type Built } from './support.ts';

const ON = 'supporting-buildings-on', OFF = 'supporting-buildings-off';

export function peopleOn(db: Store, id: string): boolean {
  return eventsOf(db, id).findLast(e => e.kind === ON || e.kind === OFF)?.kind === ON;
}

export const turnOn = (db: Store, id: string) => recordEvent(db, id, ON);
export const linesOf = (built: Built[]) => built.map(({ site, kind, need, reason }) => ({ kind: 'support-built', data: { site, building: kind, need, reason } }));

// One world. Gives back how many supporting buildings came or went.
export function turnPeople(db: Store, id: string, on: boolean): number {
  const city = loadCity(db, id)!;
  if (on) {
    const { city: now, built } = support(loadPlan<CityPlan>(db, id)!, city);
    turnOn(db, id);
    updateCity(db, id, city, now, linesOf(built));
    return built.length;
  }
  const sites = city.sites.filter(s => s.use !== 'support');
  updateCity(db, id, city, { ...city, sites }, [{ kind: OFF, data: {} }]);
  return city.sites.length - sites.length;
}

export type Turned = { backup: string; worlds: { name: string; count: number }[] };

// On: every world builds what its edits have earned already. Off: the supporting buildings go and
// nothing else changes; turned on again, the same work earns them again.
export function setPeople(dir: string, on: boolean): Turned {
  const file = storeFile(dir);
  if (!fs.existsSync(file)) throw Error('there are no new cities yet: run the switch first');
  const db = openStore(file);
  try {
    const backup = backupStore(db, backupDir(dir), { label: on ? 'before-people' : 'before-people-off' });
    const worlds = inTransaction(db, () => allWorlds(db).filter(w => peopleOn(db, w.id) !== on).map(({ id, name }) => ({ name, count: turnPeople(db, id, on) })));
    return { backup, worlds };
  } finally {
    db.close();
  }
}
