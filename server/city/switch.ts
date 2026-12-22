// The one switch to the new city plan (step 8.6E) and its undo. Run only by the `city` command,
// with the server stopped, and only when the user has said so.
//
// switchWorlds() backs up the saves and compares each copy with its original, builds every world's
// city in a draft database, reads each one back and checks it, and only then puts the database in
// place, in one move. If anything fails there is no city.db and nothing has changed. The town saves
// themselves are never written: today's towns stay on screen, and the undo only sets city.db aside.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import type { TownMap } from '../../shared/town.ts';
import { folderOf } from '../../shared/work.ts';
import { readIgnoreList, scanProject } from '../town/scan.ts';
import { follow } from './grow.ts';
import { backupSaves, isSound } from './persistence/backup.ts';
import { loadCity, saveCity, updateCity } from './persistence/cities.ts';
import { inTransaction, openStore, storeFile, type Store } from './persistence/store.ts';
import { claimWorld, loadPlan, savePlan } from './persistence/worlds.ts';
import { checkCity } from './rebuild/check.ts';
import { prepare, Unreadable } from './rebuild/prepare.ts';
import { rebuild, type City } from './rebuild/rebuild.ts';

export type Switched = { backup: string; worlds: { name: string; folders: number; own: number; changes: number; folderGone: boolean }[]; refused: { file: string; why: string }[] };

// A world with its plan and city, all of it or nothing.
export function settleWorld(db: Store, town: TownMap, plan: CityPlan, city: City): string {
  return inTransaction(db, () => {
    const { id } = claimWorld(db, { project: town.project, name: town.name, seed: plan.seed, rules: plan.rules });
    savePlan(db, id, plan);
    saveCity(db, id, city);
    return id;
  });
}

// scan: how to list a project's files today, or none to use only what is in the saves.
export function switchWorlds(dir: string, { scan = scanProject as typeof scanProject | undefined, ignore = readIgnoreList } = {}): Switched {
  const file = storeFile(dir), draft = file + '.draft';
  if (fs.existsSync(file)) throw Error('already switched: there is a city.db');
  const { folder: backup, manifest } = backupSaves(dir, { label: 'before-switch' });
  for (const { name } of manifest.files) assert.ok(fs.readFileSync(path.join(dir, name)).equals(fs.readFileSync(path.join(backup, name))), `${name} differs from its backup`);
  const out: Switched = { backup, worlds: [], refused: [] };
  clear(draft);
  try {
    const db = openStore(draft);
    try {
      for (const { name } of manifest.files.filter(f => f.name.startsWith('towns'))) {
        const json = fs.readFileSync(path.join(backup, name), 'utf8');
        let saved;
        try {
          const { project } = prepareProject(json);
          saved = prepare(json, project ? ignore(project) : []);
        } catch (err) {
          if (!(err instanceof Unreadable)) throw err;
          out.refused.push({ file: name, why: err.message });
          continue;
        }
        const { town } = saved, { plan, city: first } = rebuild(town), id = settleWorld(db, town, plan, first);
        let files = town.buildings.flatMap(b => b.desks.map(d => d.file)), city = first, count = 0, folderGone = !fs.existsSync(town.project);
        if (scan && !folderGone) { // what changed since the save
          files = scan(town.project).files;
          const now = follow(plan, first, town, files);
          updateCity(db, id, first, now.city, now.changes);
          ({ city } = now);
          count = now.changes.length;
        }
        const back = loadCity(db, id)!;
        assert.deepEqual(back, city, town.name + ' reads back as it was saved');
        const folders = city === first ? new Set(town.buildings.map(b => b.folder)) : new Set(files.map(folderOf));
        checkCity(loadPlan<CityPlan>(db, id)!, back, { folders, edits: town.work?.folders ?? {} });
        out.worlds.push({ name: town.name, folders: city.addresses.length, own: city.addresses.filter(a => a.how === 'own').length, changes: count, folderGone });
      }
    } finally {
      db.close();
    }
    if (!isSound(draft)) throw Error('the new database did not check out');
    fs.renameSync(draft, file);
  } catch (err) {
    clear(draft);
    throw err;
  }
  return out;
}

function prepareProject(json: string): { project?: string } {
  try { return { project: (JSON.parse(json) as { town: TownMap }).town.project }; } catch { return {}; }
}

function clear(file: string) {
  for (const end of ['', '-wal', '-shm']) fs.rmSync(file + end, { force: true });
}

// Back to before the switch: the database is set aside, not deleted. The town saves were never touched.
export function undoSwitch(dir: string, now = Date.now()): string {
  const file = storeFile(dir);
  if (!fs.existsSync(file)) throw Error('there is no city.db to undo');
  openStore(file).close(); // takes in anything still in the -wal file
  const aside = `${file}.undone-${new Date(now).toISOString().replace(/[:.]/g, '-')}`;
  fs.renameSync(file, aside);
  return aside;
}
