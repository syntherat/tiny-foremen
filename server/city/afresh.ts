// Lets one project's city go, so that the next time the project is opened its city is planned again from the
// start (worker.ts), on the land and by the rules of today: `tiny-foremen city rebuild`. The project's saved
// town, and with it all the work done, stays. The database is copied first, and undo puts that city back.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { inTransaction, openStore, storeFile, type Store } from './persistence/store.ts';
import { worldOf } from './persistence/worlds.ts';

const BEFORE = '.before-rebuild-';
// Everything saved of a world, what others point at last.
const TABLES = ['city_infrastructure', 'city_districts', 'city_addresses', 'city_sites', 'city_work', 'cities', 'world_events', 'world_plans'];

function drop(db: Store, id: string): void {
  for (const t of TABLES) db.prepare(`DELETE FROM ${t} WHERE world_id = ?`).run(id);
  db.prepare('DELETE FROM worlds WHERE id = ?').run(id);
}

export function forgetCity(dir: string, project: string, now = Date.now()): string {
  const file = storeFile(dir), backup = file + BEFORE + new Date(now).toISOString().replace(/[:.]/g, '-');
  if (!fs.existsSync(file)) throw Error('there are no cities yet: start a project first');
  const db = openStore(file);
  try {
    const world = worldOf(db, project);
    if (!world) throw Error(`${project} has no city yet`);
    db.prepare('VACUUM INTO ?').run(backup);
    const copy = openStore(backup);
    try { assert.ok(worldOf(copy, project), 'the copy of the city database did not check out'); } finally { copy.close(); }
    inTransaction(db, () => drop(db, world.id));
    return backup;
  } finally { db.close(); }
}

// The city as it was before its newest rebuild. What was done since is in the town, and comes back when it is opened.
export function undoForget(dir: string, project: string): string {
  const file = storeFile(dir), base = path.basename(file) + BEFORE, copies = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.startsWith(base)).sort().reverse() : [];
  const db = openStore(file);
  try {
    for (const name of copies) {
      const from = path.join(dir, name);
      db.prepare('ATTACH ? AS old').run(from);
      try {
        const was = db.prepare('SELECT id FROM old.worlds WHERE project = ?').get(project) as { id: string } | undefined;
        if (!was) continue;
        inTransaction(db, () => {
          const now = worldOf(db, project);
          if (now) drop(db, now.id);
          for (const t of ['worlds', ...TABLES.toReversed()]) {
            // By name: a later version of the database may have more columns than the copy.
            const cols = (db.prepare(`SELECT name FROM pragma_table_info(?, 'old')`).all(t) as { name: string }[]).map(c => c.name).join();
            db.prepare(`INSERT INTO main.${t} (${cols}) SELECT ${cols} FROM old.${t} WHERE ${t === 'worlds' ? 'id' : 'world_id'} = ?`).run(was.id);
          }
        });
        return from;
      } finally { db.exec('DETACH old'); }
    }
    throw Error(`no copy of the city of ${project} from before a rebuild`);
  } finally { db.close(); }
}
