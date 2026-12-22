// The city's database (docs/city-store.md): one SQLite file for every world, kept
// beside the town saves, outside every project:
//
//   ~/.claude/tiny-foremen/city.db
//   ~/.claude/tiny-foremen/backups/   copies taken before migrations and on request (backup.ts)
//
// Node's built-in SQLite, so there is nothing to install. openStore() brings the file
// up to the code's schema (migrations.ts), taking a backup first if it has anything in it.
//
// Step 8.6A: the store exists, but the running server doesn't use it yet. Towns stay
// in their JSON files (server/town/saved.ts) until the approved one-time switch (8.6E).

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DIR } from '../../town/saved.ts';
import { migrate, MIGRATIONS, type Migration } from './migrations.ts';

export type Store = DatabaseSync;

export const storeFile = (dir = DIR) => path.join(dir, 'city.db');
export const backupDir = (dir = DIR) => path.join(dir, 'backups');

export function openStore(file = storeFile(), migrations: Migration[] = MIGRATIONS): Store {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    migrate(db, migrations, path.join(path.dirname(file), 'backups'));
  } catch (err) {
    db.close();
    throw err;
  }
  return db;
}

// Runs fn as one transaction: all of it is saved, or (if it throws) none of it.
// Inside another transaction it simply joins that one.
export function inTransaction<T>(db: Store, fn: () => T): T {
  if (db.isTransaction) return fn();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
