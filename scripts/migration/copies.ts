// The worlds in a copy of the saves folder, for rehearsals. Never the real one.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import type { TownMap } from '../../shared/town.ts';
import { loadCity } from '../../server/city/persistence/cities.ts';
import { openStore } from '../../server/city/persistence/store.ts';
import { allWorlds, loadPlan } from '../../server/city/persistence/worlds.ts';
import { prepare } from '../../server/city/rebuild/prepare.ts';
import type { City } from '../../server/city/rebuild/rebuild.ts';
import { readIgnoreList } from '../../server/town/scan.ts';

export type Copied = { id: string; project: string; name: string; town: TownMap; plan: CityPlan; city: City };

export function copyOf(given: string | undefined): string {
  assert.ok(given && fs.existsSync(path.join(given, 'city.db')), 'give a copy of the saves folder that has a city.db');
  const dir = fs.realpathSync(given), live = path.join(os.homedir(), '.claude', 'tiny-foremen');
  if (fs.existsSync(live)) assert.ok(!(dir + path.sep).startsWith(fs.realpathSync(live) + path.sep), 'never the real saves');
  return dir;
}

export function readCopy(dir: string, file = 'city.db'): Copied[] {
  const towns = new Map(fs.readdirSync(path.join(dir, 'towns')).filter(n => n.endsWith('.json')).map(n => {
    const json = fs.readFileSync(path.join(dir, 'towns', n), 'utf8'), { project } = (JSON.parse(json) as { town: TownMap }).town;
    return [project, prepare(json, readIgnoreList(project)).town];
  }));
  const db = openStore(path.join(dir, file));
  try {
    return allWorlds(db).map(({ id, project, name }) => ({ id, project, name, town: towns.get(project)!, plan: loadPlan<CityPlan>(db, id)!, city: loadCity(db, id)! }));
  } finally { db.close(); }
}
