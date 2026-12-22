// Schema migrations (docs/city-store.md). Each one runs once, in order, in a
// transaction of its own, and is recorded in `schema_migrations`. Never edit a
// migration that has shipped: add the next one.
//
// A database from newer code is left alone (opening it throws), so an older
// version can never damage it. Before migrating a database that already holds
// anything, a backup is taken.

import type { DatabaseSync } from 'node:sqlite';
import { backupStore } from './backup.ts';

export type Migration = { version: number; name: string; up: (db: DatabaseSync) => void };

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'worlds, their saved plans and their history',
    up: (db) => db.exec(`
      CREATE TABLE worlds (
        id TEXT PRIMARY KEY,            -- permanent and random: never worked out from the path
        project TEXT NOT NULL UNIQUE,   -- the project's folder; can move (worlds.ts, moveWorld)
        name TEXT NOT NULL,
        seed INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        rules INTEGER NOT NULL          -- version of the generation rules the plan was made with
      ) STRICT;
      CREATE TABLE world_plans (
        world_id TEXT PRIMARY KEY REFERENCES worlds(id),
        saved_at INTEGER NOT NULL,
        format INTEGER NOT NULL,
        data BLOB NOT NULL              -- gzipped JSON (worlds.ts, encodePlan)
      ) STRICT;
      CREATE TABLE world_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        world_id TEXT NOT NULL REFERENCES worlds(id),
        at INTEGER NOT NULL,
        kind TEXT NOT NULL,
        data TEXT NOT NULL DEFAULT '{}'
      ) STRICT;
      CREATE INDEX world_events_by_time ON world_events(world_id, at);
    `),
  },
  {
    version: 2,
    name: 'the city standing on each plan',
    up: (db) => db.exec(`
      CREATE TABLE cities (
        world_id TEXT PRIMARY KEY REFERENCES worlds(id),
        dominant TEXT NOT NULL,         -- the main and second building styles, fixed for good
        complement TEXT NOT NULL,
        work_total INTEGER NOT NULL,    -- every edit in the project, with or without a building
        work_trips INTEGER NOT NULL,
        next_folder INTEGER NOT NULL    -- number of the next new folder's site, never used twice
      ) STRICT;
      CREATE TABLE city_work (          -- edits per folder, also for folders with no building
        world_id TEXT NOT NULL REFERENCES cities(world_id),
        folder TEXT NOT NULL,
        seq INTEGER NOT NULL,
        edits INTEGER NOT NULL,
        PRIMARY KEY (world_id, folder)
      ) STRICT;
      CREATE TABLE city_sites (         -- everything that stands on a plot; places are road cells
        world_id TEXT NOT NULL REFERENCES cities(world_id),
        id TEXT NOT NULL,
        seq INTEGER NOT NULL,           -- the order it was placed in
        use TEXT NOT NULL,              -- folder, annex, parking, yard, depot or structure
        design TEXT NOT NULL,           -- catalogue design id (a carried yard or structure has its own)
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        x INTEGER NOT NULL, y INTEGER NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL,
        door INTEGER NOT NULL,          -- the street cell it opens onto
        front TEXT NOT NULL,
        zone TEXT NOT NULL,
        district INTEGER NOT NULL,
        lot TEXT NOT NULL,              -- JSON rect: the whole plot, with its room to grow
        reserved INTEGER NOT NULL,      -- 1: land kept, nothing built yet
        PRIMARY KEY (world_id, id)
      ) STRICT;
      CREATE TABLE city_addresses (     -- where each folder of the project is
        world_id TEXT NOT NULL,
        folder TEXT NOT NULL,
        seq INTEGER NOT NULL,
        id TEXT NOT NULL,
        files INTEGER NOT NULL,
        site TEXT NOT NULL,
        how TEXT NOT NULL,              -- own, suite or parent
        suite TEXT NOT NULL,
        level INTEGER NOT NULL,
        history TEXT NOT NULL,          -- JSON: the levels it reached, and at how many edits
        PRIMARY KEY (world_id, folder),
        FOREIGN KEY (world_id, site) REFERENCES city_sites(world_id, id)
      ) STRICT;
      CREATE TABLE city_districts (
        world_id TEXT NOT NULL REFERENCES cities(world_id),
        id INTEGER NOT NULL,
        seq INTEGER NOT NULL,
        edits INTEGER NOT NULL,
        level INTEGER NOT NULL,
        PRIMARY KEY (world_id, id)
      ) STRICT;
      CREATE TABLE city_infrastructure ( -- harbour, ferries, bridges, parking links, streets, crossings
        world_id TEXT NOT NULL REFERENCES cities(world_id),
        kind TEXT NOT NULL,
        seq INTEGER NOT NULL,
        data TEXT NOT NULL,             -- JSON
        PRIMARY KEY (world_id, kind)
      ) STRICT;
    `),
  },
];

export function schemaVersion(db: DatabaseSync): number {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL) STRICT');
  const row = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get() as { v: number | null };
  return row.v ?? 0;
}

// Brings the database up to the last migration. backups: where to copy it first.
export function migrate(db: DatabaseSync, migrations = MIGRATIONS, backups?: string, now = Date.now()): number {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) throw Error(`migration ${m.name} should be number ${i + 1}, not ${m.version}`);
  });
  const current = schemaVersion(db);
  const latest = migrations.length;
  if (current > latest) throw Error(`the city database is at schema ${current}, newer than this code (${latest}): update Tiny Foremen`);
  if (current === latest) return current;
  if (current > 0 && backups) backupStore(db, backups, { now, label: `before-schema-${current + 1}` });
  for (const m of migrations.slice(current)) {
    db.exec('BEGIN IMMEDIATE');
    try {
      m.up(db);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(m.version, m.name, now);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw Error(`migration ${m.version} (${m.name}) failed, nothing of it was kept: ${(err as Error).message}`);
    }
  }
  return latest;
}
