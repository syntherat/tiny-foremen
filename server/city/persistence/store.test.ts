import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { planOf } from '../../../shared/masterPlan.ts';
import { terrainOf } from '../../../shared/terrain.ts';
import { buildModernTown } from '../../town/planned.ts';
import { backupSaves, backupStore, checkSaves, isSound, restoreSaves, restoreStore } from './backup.ts';
import { migrate, MIGRATIONS, schemaVersion, type Migration } from './migrations.ts';
import { inTransaction, openStore, storeFile } from './store.ts';
import { allWorlds, claimWorld, eventsOf, loadPlan, moveWorld, recordEvent, savePlan, worldOf } from './worlds.ts';

function tempDir(t: { after: (fn: () => void) => void }): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiny-foremen-city-'));
  t.after(() => { for (const db of open.splice(0)) if (db.isOpen) db.close(); fs.rmSync(dir, { recursive: true, force: true }); }); // Windows keeps a file that is open
  return dir;
}
const open: DatabaseSync[] = [];
function store(t: { after: (fn: () => void) => void }, dir = tempDir(t), migrations = MIGRATIONS) {
  const db = openStore(storeFile(dir), migrations);
  open.push(db);
  return { db, dir };
}
const DEMO = { project: '/p/demo', name: 'demo', seed: 1234, rules: 1 };

// ---- Migrations ------------------------------------------------------------

test('a new database comes up at the latest schema, and opening it again changes nothing', (t) => {
  const { db, dir } = store(t);
  assert.equal(schemaVersion(db), MIGRATIONS.length);
  db.close();
  const again = openStore(storeFile(dir));
  assert.equal(schemaVersion(again), MIGRATIONS.length);
  assert.equal(fs.existsSync(path.join(dir, 'backups')), false, 'nothing to migrate, so no backup');
  again.close();
});

test('a migration that fails leaves nothing of itself behind', (t) => {
  const broken: Migration[] = [...MIGRATIONS, { version: MIGRATIONS.length + 1, name: 'half done', up: (db) => {
    db.exec('CREATE TABLE half (x INTEGER)');
    throw Error('stop');
  } }];
  const { db, dir } = store(t);
  db.close();
  assert.throws(() => openStore(storeFile(dir), broken), /half done.*nothing of it was kept/);
  const db2 = openStore(storeFile(dir));
  assert.equal(schemaVersion(db2), MIGRATIONS.length);
  assert.equal(db2.prepare("SELECT name FROM sqlite_master WHERE name = 'half'").get(), undefined);
  db2.close();
});

test('a database with data is backed up before it is migrated', (t) => {
  const { db, dir } = store(t);
  claimWorld(db, DEMO);
  db.close();
  const next: Migration[] = [...MIGRATIONS, { version: MIGRATIONS.length + 1, name: 'a column', up: (d) => d.exec('ALTER TABLE worlds ADD COLUMN note TEXT') }];
  const db2 = openStore(storeFile(dir), next);
  db2.close();
  const copies = fs.readdirSync(path.join(dir, 'backups', 'db'));
  assert.equal(copies.length, 1);
  assert.match(copies[0]!, new RegExp(`before-schema-${MIGRATIONS.length + 1}`));
  const copy = new DatabaseSync(path.join(dir, 'backups', 'db', copies[0]!), { readOnly: true });
  assert.equal(schemaVersion(copy), MIGRATIONS.length, 'the copy is from before the migration');
  assert.equal((copy.prepare('SELECT COUNT(*) AS n FROM worlds').get() as { n: number }).n, 1);
  copy.close();
});

test('a database from newer code is left alone', (t) => {
  const { db, dir } = store(t);
  db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(99, 'from the future', 0);
  db.close();
  assert.throws(() => openStore(storeFile(dir)), /newer than this code/);
});

test('migrations must be numbered 1, 2, 3...', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  assert.throws(() => migrate(db, [{ version: 2, name: 'skips one', up: () => {} }]), /should be number 1/);
});

test('a transaction keeps all of its changes or none', (t) => {
  const { db } = store(t);
  assert.throws(() => inTransaction(db, () => {
    claimWorld(db, DEMO);
    throw Error('stop');
  }));
  assert.equal(worldOf(db, DEMO.project), undefined);
});

// ---- Worlds ----------------------------------------------------------------

test('a world keeps its ID for good, across restarts and when its folder moves', (t) => {
  const { db, dir } = store(t);
  const world = claimWorld(db, DEMO, 1000);
  assert.match(world.id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(claimWorld(db, { ...DEMO, seed: 99 }), world, 'the second claim gives the same world, first seed kept');
  db.close();
  const db2 = openStore(storeFile(dir));
  assert.deepEqual(worldOf(db2, DEMO.project), world);
  moveWorld(db2, world.id, '/p/renamed', 2000);
  assert.equal(worldOf(db2, DEMO.project), undefined);
  assert.equal(worldOf(db2, '/p/renamed')!.id, world.id);
  assert.deepEqual(eventsOf(db2, world.id).map((e) => e.kind), ['world-created', 'world-moved']);
  db2.close();
});

test('two projects get two different worlds', (t) => {
  const { db } = store(t);
  const a = claimWorld(db, DEMO), b = claimWorld(db, { ...DEMO, project: '/p/other', name: 'other' });
  assert.notEqual(a.id, b.id);
  assert.equal(allWorlds(db).length, 2);
});

test('a real master plan is saved and comes back exactly, typed grids and all', (t) => {
  const { db, dir } = store(t);
  const town = buildModernTown('/p/demo', ['README.md', 'src/main.ts', 'src/a/b.ts', 'docs/guide.md']);
  const plan = planOf(town, terrainOf(town));
  const saved = { world: town.world, width: town.width, height: town.height, plan };
  const world = claimWorld(db, { ...DEMO, seed: town.world.seed });
  savePlan(db, world.id, saved);
  db.close();
  const db2 = openStore(storeFile(dir));
  const back = loadPlan<typeof saved>(db2, world.id)!;
  assert.deepEqual(back, saved);
  assert.ok(back.plan.district instanceof Int16Array);
  assert.ok(back.plan.road instanceof Uint8Array);
  db2.close();
});

test('a saved plan is never replaced, except by the approved rebuild, which is recorded', (t) => {
  const { db } = store(t);
  const world = claimWorld(db, DEMO, 5);
  savePlan(db, world.id, { v: 1 }, { now: 10 });
  assert.throws(() => savePlan(db, world.id, { v: 2 }), /never replaced/);
  assert.deepEqual(loadPlan(db, world.id), { v: 1 });
  savePlan(db, world.id, { v: 2 }, { now: 20, rebuild: true });
  assert.deepEqual(loadPlan(db, world.id), { v: 2 });
  assert.deepEqual(eventsOf(db, world.id).map((e) => [e.kind, e.data]), [
    ['world-created', { project: '/p/demo', seed: 1234, rules: 1 }], ['plan-saved', {}], ['plan-rebuilt', { replaced: 10 }],
  ]);
});

test('history comes back in time order', (t) => {
  const { db } = store(t);
  const world = claimWorld(db, DEMO, 5);
  recordEvent(db, world.id, 'later', { n: 2 }, 30);
  recordEvent(db, world.id, 'earlier', { n: 1 }, 20);
  assert.deepEqual(eventsOf(db, world.id).map((e) => e.kind), ['world-created', 'earlier', 'later']);
});

// ---- Backups ---------------------------------------------------------------

test('a database backup is a sound copy, the oldest are removed, and a restore can be undone', (t) => {
  const { db, dir } = store(t);
  const world = claimWorld(db, DEMO);
  const backups = path.join(dir, 'backups');
  const first = backupStore(db, backups, { now: 1000 });
  assert.ok(isSound(first));
  for (let i = 1; i <= 11; i++) backupStore(db, backups, { now: 1000 + i * 1000, keep: 10 });
  assert.equal(fs.readdirSync(path.join(backups, 'db')).length, 10);
  assert.equal(fs.existsSync(first), false, 'the oldest copy went');

  const kept = backupStore(db, backups, { now: 50_000 });
  claimWorld(db, { ...DEMO, project: '/p/after', name: 'after' });
  db.close();
  const replaced = restoreStore(kept, storeFile(dir), 60_000)!;
  const back = openStore(storeFile(dir));
  assert.deepEqual(allWorlds(back).map((w) => w.id), [world.id], 'back to the backup');
  back.close();
  const undo = new DatabaseSync(replaced, { readOnly: true });
  assert.equal((undo.prepare('SELECT COUNT(*) AS n FROM worlds').get() as { n: number }).n, 2, 'what was replaced is kept');
  undo.close();
});

test('a broken file is never restored', (t) => {
  const dir = tempDir(t);
  const bad = path.join(dir, 'bad.db');
  fs.writeFileSync(bad, 'not a database');
  assert.throws(() => restoreStore(bad, storeFile(dir)), /not a sound database/);
  assert.equal(fs.existsSync(storeFile(dir)), false);
});

function savesIn(dir: string) {
  fs.mkdirSync(path.join(dir, 'towns'));
  fs.writeFileSync(path.join(dir, 'towns', 'a-1.json'), '{"version":2,"town":{"name":"a"}}');
  fs.writeFileSync(path.join(dir, 'towns', 'b-2.json'), '{"version":2,"town":{"name":"b"}}');
  fs.writeFileSync(path.join(dir, 'projects.json'), '{"version":1,"started":{},"hidden":[]}');
}
const read = (dir: string) => Object.fromEntries(['projects.json', 'towns/a-1.json', 'towns/b-2.json'].map((n) => [n, fs.readFileSync(path.join(dir, n), 'utf8')]));

test('backing up the saves copies them byte for byte and leaves them untouched', (t) => {
  const dir = tempDir(t);
  savesIn(dir);
  const before = read(dir);
  const mtime = fs.statSync(path.join(dir, 'towns', 'a-1.json')).mtimeMs;
  const { folder, manifest } = backupSaves(dir, { now: 1000 });
  assert.deepEqual(read(dir), before);
  assert.equal(fs.statSync(path.join(dir, 'towns', 'a-1.json')).mtimeMs, mtime);
  assert.deepEqual(read(folder), before);
  assert.deepEqual(manifest.files.map((f) => f.name), ['projects.json', 'towns/a-1.json', 'towns/b-2.json']);
  assert.deepEqual(checkSaves(folder), []);
  assert.notEqual(backupSaves(dir, { now: 1000 }).folder, folder, 'a second backup at the same moment gets its own folder');
});

test('a changed or missing file in a backup is found, and such a backup is never restored', (t) => {
  const dir = tempDir(t);
  savesIn(dir);
  const { folder } = backupSaves(dir, { now: 1000 });
  fs.writeFileSync(path.join(folder, 'towns', 'a-1.json'), 'tampered');
  fs.rmSync(path.join(folder, 'projects.json'));
  assert.deepEqual(checkSaves(folder).sort(), ['projects.json is missing', 'towns/a-1.json has changed']);
  assert.throws(() => restoreSaves(folder, dir), /not whole/);
});

test('restoring the saves brings them back, and keeps what it replaced', (t) => {
  const dir = tempDir(t);
  savesIn(dir);
  const original = read(dir);
  const { folder } = backupSaves(dir, { now: 1000 });
  fs.writeFileSync(path.join(dir, 'towns', 'a-1.json'), '{"version":3,"town":{"name":"rebuilt"}}');
  const changed = read(dir);
  const before = restoreSaves(folder, dir, 2000);
  assert.deepEqual(read(dir), original);
  assert.deepEqual(read(before), changed, 'the rebuilt saves are kept, so the restore can be undone');
});
