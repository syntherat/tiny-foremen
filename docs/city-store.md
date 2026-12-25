# City store: world identity, SQLite, backups and migrations

Step 8.6A, built 2026-12-20. [Architecture](city-architecture.md) sections 2, 3, 5 and 16 · [City plan](city-plan.md)

**Status: built and tested. The server keeps every city in it, and makes it on the first start ([rebuild.md](rebuild.md)). Schema 2 (the city itself) was added on 2026-12-22 for [the rebuild](rebuild.md).** Towns are still saved as JSON (`server/town/saved.ts`, see [town.md](town.md)). The `tiny-foremen backup` command works today.

## Where things live

| Path | What |
|---|---|
| `~/.claude/tiny-foremen/city.db` | One SQLite database for every world (WAL mode, foreign keys on) |
| `~/.claude/tiny-foremen/backups/db/` | Checked copies of the database, the newest 10 kept |
| `~/.claude/tiny-foremen/backups/saves-<time>/` | Byte-for-byte copies of the JSON town saves and the project list, with a SHA-256 manifest; never pruned |

`TINY_FOREMEN_DIR` moves all of it, as it does the JSON saves. Nothing is ever written inside a project. SQLite is Node's own `node:sqlite` (Node 24+, which the project already requires), so there is nothing to install.

## Files

| File | Job |
|---|---|
| `server/city/persistence/store.ts` | `openStore()` opens the database and brings it to the latest schema; `inTransaction()` keeps all of a change or none |
| `server/city/persistence/migrations.ts` | The numbered schema migrations and `migrate()` |
| `server/city/persistence/worlds.ts` | World identity, the saved plan and the world's history |
| `server/city/persistence/backup.ts` | Backups and restores of the database and of the JSON saves |
| `server/city/persistence/cities.ts` | `saveCity()` writes a rebuilt city once, whole; `updateCity()` writes the rows that changed as it grows; `loadCity()` gives it back exactly |
| `server/city/persistence/store.test.ts` | 16 tests: migrations, transactions, identity, plans, history, backups, restores |

## Schema 1

| Table | Holds |
|---|---|
| `schema_migrations` | Which migrations ran, and when |
| `worlds` | `id` (random UUID, permanent), `project` (folder, unique, can move), `name`, `seed`, `created_at`, `rules` (generation rules version the plan was made with) |
| `world_plans` | One saved plan per world: `saved_at`, `format`, `data` (gzipped JSON; typed arrays such as the master plan's per-cell grids are kept as typed arrays) |
| `world_events` | The world's dated history: `at`, `kind`, `data` (JSON). Kinds so far: `world-created`, `world-moved`, `plan-saved`, `plan-rebuilt` |

## Schema 2 (2026-12-22)

| Table | Holds |
|---|---|
| `cities` | One row per world: its two building styles, total edits and trips, and the next new folder's number |
| `city_work` | Edits per folder, also for folders with no building |
| `city_sites` | Everything on a plot: folder buildings, annexes, parking, yards, depot, structures. Design, place, door, zone, district, whole plot, and whether the land is only kept |
| `city_addresses` | Each folder's site, how it lives there (own, suite, parent), its level and the levels it reached |
| `city_districts` | Edits and level per district |
| `city_infrastructure` | Harbour, ferries, bridges, road bridges over the sea (their two ends), parking links, streets, crossings, the stations' names, land kept clear and what found no room, as JSON |

A saved city is never written over: a second `saveCity()` throws. Growth goes through `updateCity()`, with a dated line in the world's history for each folder, level or thing built. Tables for the simulation arrive with the steps that need them, each as a new migration.

## Rules the code enforces

- **A world's ID never changes.** It is random, not worked out from the folder path. `claimWorld()` returns the existing world for a project, keeping its first seed and rules. `moveWorld()` points it at a new folder and records the move.
- **A saved plan stays.** `savePlan()` throws if the world already has one, unless called with `rebuild: true`, which is only for the approved one-time rebuild and is recorded as `plan-rebuilt`. Later generation code can therefore never move what a world was planned as.
- **Migrations run once, in order, each in its own transaction.** A failing migration leaves nothing of itself. A database that already holds data is backed up (`before-schema-N`) before migrating. A database from newer code is refused, never changed. Shipped migrations are never edited; add the next one.
- **Backups are checked.** A database copy is made with `VACUUM INTO` and must pass `PRAGMA integrity_check`. A saves backup must match its manifest. Making a backup only reads the originals. The command checks the copy against its own manifest, so for the rebuild each file is also compared with its original.
- **Restores can be undone.** `restoreStore()` keeps the replaced database as `city.db.before-restore-<time>`; `restoreSaves()` backs up the current saves (`saves-<time>-before-restore`) before copying the backup back. Neither restores a backup that fails its check. Restore only with the server stopped.

## Backing up

```sh
tiny-foremen backup
```

Copies every saved town and `projects.json` into a new `backups/saves-<time>/` folder, checks it against its manifest, and also backs up `city.db` if there is one. Safe while the server runs: towns are always saved whole (written beside, then swapped in), and the command only reads them.

## How the rebuild will use this (8.6D, 8.6E)

The historical 8.6D rehearsal uses the original 117 designs. The [access comparison](access-review.md) runs the 126-design baseline and 138-design parking comparison in memory on its restored test data. `scripts/migration/fixtures.ts` generates version 2 towns in a fresh temporary directory, verifies the backup, restores to another directory and compares bytes before loading. It checks the source and backup again after the trial. No project scan or live save directory is involved.

1. `tiny-foremen backup`, then check the backup.
2. Build the new layouts into a test copy of the store, from test copies of the saves.
3. Show the migrated worlds for review.
4. On approval, claim each world, save its new plan once, and switch the server to the store, with the backups ready for a restore.
