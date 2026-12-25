import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { openStore, storeFile } from './city/persistence/store.ts';
import { claimWorld, worldOf } from './city/persistence/worlds.ts';
import { folderName } from './folders.ts';
import { takeOldNames } from './oldNames.ts';
import { Registry } from './registry.ts';
import { pulledFile } from './town/pulled.ts';
import { loadTown, openTown, savedFile } from './town/saved.ts';

const top = fs.mkdtempSync(path.join(os.tmpdir(), 'old-names-'));
after(() => fs.rmSync(top, { recursive: true, force: true }));
const ONE = '/Dev/Shop', name = (folder: string) => folder.toLowerCase() === '/dev/shop' ? ONE : folder; // as folderName does on Windows

// Saved: a town, a city and pulled work under each name.
function saved(dir: string, ...folders: string[]): Record<string, string> {
  const db = openStore(storeFile(dir)), ids: Record<string, string> = {};
  fs.mkdirSync(path.join(dir, 'pulled'), { recursive: true });
  for (const [i, project] of folders.entries()) {
    openTown(project, () => ({ files: ['a.ts', `src/${i}.ts`], truncated: false }), dir);
    fs.writeFileSync(pulledFile(project, dir), project);
    ids[project] = claimWorld(db, { project, name: 'shop', seed: 7, rules: 1 }).id;
  }
  db.close();
  return ids;
}
const worldNow = (dir: string, project: string) => { const db = openStore(storeFile(dir)); try { return worldOf(db, project)?.id; } finally { db.close(); } };

test('a city saved under another spelling goes on under the one name, with all that belongs to it', () => {
  const dir = path.join(top, 'one'), ids = saved(dir, '/dev/shop', '/p/b'), town = loadTown('/dev/shop', dir)!, list = new Registry(dir);
  list.set('/dev/shop', 'started'); list.set('/p/b', 'started'); list.visit('/dev/shop', 50); list.call('/dev/shop', 'Orchard');
  takeOldNames(dir, name);
  assert.deepEqual(loadTown(ONE, dir), { ...town, project: ONE });
  assert.ok(!fs.existsSync(savedFile('/dev/shop', dir)));
  assert.equal(worldNow(dir, ONE), ids['/dev/shop']);
  assert.equal(fs.readFileSync(pulledFile(ONE, dir), 'utf8'), '/dev/shop');
  const now = new Registry(dir);
  assert.deepEqual([now.folders(), now.visitedAt(ONE), now.cityOf(ONE), now.cityOf('/dev/shop')], [[ONE, '/p/b'], 50, 'Orchard', undefined]);
  assert.equal(worldNow(dir, '/p/b'), ids['/p/b'], 'others stay as they are');
  const files = () => fs.readdirSync(dir, { recursive: true }).filter(f => !/-(shm|wal)$/.test(String(f))).sort(), before = files();
  takeOldNames(dir, name);
  assert.deepEqual([files(), worldNow(dir, ONE)], [before, ids['/dev/shop']], 'once is enough');
});

test('of two spellings the one visited last goes on, and the other stays saved', () => {
  const dir = path.join(top, 'two'), ids = saved(dir, '/dev/shop', '/DEV/SHOP'), list = new Registry(dir);
  list.set('/dev/shop', 'started'); list.set('/DEV/SHOP', 'started'); list.visit('/dev/shop', 1); list.visit('/DEV/SHOP', 2);
  takeOldNames(dir, name);
  assert.deepEqual([worldNow(dir, ONE), worldNow(dir, '/dev/shop')], [ids['/DEV/SHOP'], ids['/dev/shop']]);
  assert.ok(loadTown('/dev/shop', dir));
  assert.deepEqual(new Registry(dir).folders(), [ONE]);
});

test('a city that has the one name already is never replaced', () => {
  const dir = path.join(top, 'both'), ids = saved(dir, ONE, '/dev/shop'), town = loadTown(ONE, dir), list = new Registry(dir);
  list.set('/dev/shop', 'started'); list.visit('/dev/shop', 9); list.set(ONE, 'hidden');
  takeOldNames(dir, name);
  assert.deepEqual([worldNow(dir, ONE), worldNow(dir, '/dev/shop')], [ids[ONE], ids['/dev/shop']]);
  assert.deepEqual(loadTown(ONE, dir), town);
  assert.deepEqual([new Registry(dir).folders(), new Registry(dir).isHidden(ONE)], [[ONE], false]);
});

test('with nothing saved yet it makes nothing, and a broken list stops nobody', () => {
  const dir = path.join(top, 'none');
  takeOldNames(dir, name);
  assert.ok(!fs.existsSync(dir));
  fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'projects.json'), '{');
  takeOldNames(dir, name);
  assert.equal(fs.readFileSync(path.join(dir, 'projects.json'), 'utf8'), '{');
});

test('on Windows it goes by the name on the disk', { skip: process.platform !== 'win32' }, () => {
  const dir = path.join(top, 'windows'), shop = path.join(fs.realpathSync.native(top), 'Shop');
  fs.mkdirSync(shop);
  const old = shop.toLowerCase(), ids = saved(dir, old);
  new Registry(dir).set(old, 'started');
  takeOldNames(dir);
  assert.equal(worldNow(dir, folderName(old)), ids[old]);
  assert.deepEqual([loadTown(shop, dir)?.project, new Registry(dir).folders()], [shop, [shop]]);
});
