import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { before, test } from 'node:test';
import type { CityPlan } from '../../../shared/city/cityPlan.ts';
import { withLevels } from '../../../shared/work.ts';
import { buildModernTown } from '../../town/planned.ts';
import { savedFile, saveTown } from '../../town/saved.ts';
import { CityKeeper } from '../keeper.ts';
import { peopleOn, setPeople, turnOn } from '../people.ts';
import { loadCity, updateCity } from '../persistence/cities.ts';
import { openStore, storeFile } from '../persistence/store.ts';
import { allWorlds, eventsOf, loadPlan, savePlan } from '../persistence/worlds.ts';
import { checkCity } from '../rebuild/check.ts';
import { rebuild } from '../rebuild/rebuild.ts';
import { settleWorld, switchWorlds } from '../switch.ts';
import { RELAID_RULES } from './relay.ts';
import { drawnTrack } from '../../../shared/city/drawnTrack.ts';
import { blocked, switchRailway, undoRailway } from './switch.ts';

const FILES = ['README.md', 'src/a.ts', 'src/b.ts', 'docs/x.md'], names = ['One', 'Two'];
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'foremen-railway-')), cast = path.join(base, 'cast'), quick = { rounds: 1 };
const town = (name: string, edits: number) => withLevels({ ...buildModernTown('/fixtures/' + name, FILES), project: '/fixtures/' + name }, { folders: { src: edits }, total: edits, trips: 0 });
const read = (dir: string) => {
  const db = openStore(storeFile(dir));
  try { return allWorlds(db).map(w => ({ ...w, plan: loadPlan<CityPlan>(db, w.id)!, city: loadCity(db, w.id)!, people: peopleOn(db, w.id), kinds: eventsOf(db, w.id).map(e => e.kind) })).sort((a, b) => a.name < b.name ? -1 : 1); } finally { db.close(); }
};
const copy = (from: string) => { const dir = fs.mkdtempSync(path.join(base, 'saves-')); fs.cpSync(from, dir, { recursive: true }); return dir; };
const beside = (dir: string) => fs.readdirSync(dir).filter(n => n.startsWith('city.db') && n !== 'city.db');

let moved: string; // a folder whose cities have their new railway, made once: laying it takes a while
before(async () => {
  for (const n of names) saveTown(town(n, 25), cast);
  switchWorlds(cast);
  setPeople(cast, true);
  moved = copy(cast);
  await switchRailway(moved, quick);
});
test.after(() => fs.rmSync(base, { recursive: true, force: true }));

test('every city gets its new railway; buildings, addresses and town saves stay', () => {
  const was = read(cast), now = read(moved);
  now.forEach((w, i) => {
    assert.ok(w.plan.laid && !was[i]!.plan.laid);
    assert.deepEqual([w.id, w.city.sites, w.city.addresses, w.city.work], [was[i]!.id, was[i]!.city.sites, was[i]!.city.addresses, was[i]!.city.work]);
    assert.deepEqual(w.kinds.slice(-2), ['plan-rebuilt', 'railway-laid']);
  });
  for (const n of names) { const f = savedFile('/fixtures/' + n, moved); assert.ok(fs.readFileSync(f).equals(fs.readFileSync(savedFile('/fixtures/' + n, cast)))); }
  assert.equal(beside(moved).length, 1, 'only the copy for the undo is left beside it');
});

test('undo puts them back as they were, keeps what it replaced, and works once', async () => {
  const dir = copy(moved), { aside, worlds, later } = await undoRailway(dir);
  assert.deepEqual([worlds.sort(), later], [names, []]);
  assert.deepEqual(read(dir), read(cast));
  assert.ok(fs.existsSync(aside));
  await assert.rejects(undoRailway(dir), /nothing to undo/);
  await assert.rejects(undoRailway(copy(cast)), /nothing to undo/);
});

test('work done after the switch comes back after an undo', async () => {
  const dir = copy(moved), files = [...FILES, 'api/s.ts'], worked = town('One', 65);
  const follow = async () => { const k = new CityKeeper(dir); k.follow(worked, files); await k.close(); };
  await follow();
  const grown = read(dir)[0]!;
  assert.ok(grown.plan.laid);
  await undoRailway(dir);
  assert.equal(read(dir)[0]!.city.work.total, 25);
  await follow();
  const { plan, city } = read(dir)[0]!;
  checkCity(plan, city, { folders: new Set(['', 'src', 'docs', 'api']), edits: { src: 65 } });
  assert.deepEqual([city.work.total, city.addresses.map(a => [a.folder, a.level])], [65, grown.city.addresses.map(a => [a.folder, a.level])]);
  assert.equal(city.sites.filter(s => s.use === 'support').length, grown.city.sites.filter(s => s.use === 'support').length);
});

test('homes and shops turned off after the switch stay off after an undo', async () => {
  const dir = copy(moved);
  setPeople(dir, false);
  await undoRailway(dir);
  for (const w of read(dir)) { assert.equal(w.people, false); assert.ok(!w.city.sites.some(s => s.use === 'support')); }
});

test('a project started later: run again, only that one is laid, and each run is undone in turn', async () => {
  const dir = copy(moved), was = read(dir), late = town('Late', 5);
  saveTown(late, dir);
  // One from before the server laid new projects' railways itself (worker.ts).
  const db = openStore(storeFile(dir)), made = rebuild(late);
  turnOn(db, settleWorld(db, late, made.plan, made.city)); db.close();
  const done = await switchRailway(dir, { ...quick, now: Date.now() + 1000 });
  assert.deepEqual([done.worlds.map(w => w.name), done.already.sort()], [['Late'], names]);
  assert.deepEqual(read(dir).filter(w => w.name !== 'Late'), was);
  await assert.rejects(switchRailway(dir, quick), /already/);
  assert.deepEqual((await undoRailway(dir)).worlds, ['Late']);
  assert.deepEqual(await undoRailway(dir, { now: Date.now() + 2000 }).then(u => [u.worlds.sort(), u.later]), [names, ['Late']]);
});

test('a city with a railway by older rules is laid afresh too, and only that one', async () => {
  const dir = copy(moved), was = read(dir), db = openStore(storeFile(dir)), old = { ...was[0]!.plan, rules: RELAID_RULES - 1 };
  savePlan(db, was[0]!.id, old, { rebuild: true }); db.close();
  const before = read(dir);
  const done = await switchRailway(dir, { ...quick, now: Date.now() + 1000 }), now = read(dir), homes = (w: typeof was[number]) => w.city.sites.filter(s => s.use !== 'support');
  assert.deepEqual([done.worlds.map(w => w.name), done.already], [['One'], ['Two']]);
  assert.equal(now[0]!.plan.rules, RELAID_RULES);
  assert.deepEqual([homes(now[0]!), now[0]!.city.addresses, now[1]!.plan], [homes(was[0]!), was[0]!.city.addresses, was[1]!.plan]);
  // And the undo gives it that older railway back, not none at all.
  assert.deepEqual((await undoRailway(dir, { now: Date.now() + 2000 })).worlds, ['One']);
  assert.deepEqual(read(dir), before);
});

test('whatever goes wrong, the database stays as it was and nothing is left beside it', async () => {
  const dir = copy(cast), was = read(dir), same = () => { assert.deepEqual(read(dir), was); assert.deepEqual(beside(dir), []); };
  await assert.rejects(switchRailway(dir, { ...quick, told: () => { throw Error('power cut'); } }), /power cut/);
  same();
  let asked = 0;
  await assert.rejects(switchRailway(dir, { ...quick, running: async () => ++asked > 1 }), /stop it first/);
  assert.equal(asked, 2, 'looked again right before the end');
  same();
  const other = openStore(storeFile(dir));
  other.prepare('SELECT 1 FROM worlds').get();
  await assert.rejects(switchRailway(dir, quick), /stop it first/);
  other.close();
  same();
  await assert.rejects(switchRailway(dir, { ...quick, told: () => {
    const db = openStore(storeFile(dir)), w = was[0]!;
    updateCity(db, w.id, w.city, w.city, [{ kind: 'meanwhile', data: {} }]);
    db.close();
  } }), /changed while/);
  assert.deepEqual(read(dir).map(w => w.plan), was.map(w => w.plan));
  assert.deepEqual(beside(dir), []);
});

test('a city whose town save cannot be read is named and left alone', async () => {
  const dir = copy(cast), was = read(dir);
  fs.writeFileSync(savedFile('/fixtures/Two', dir), '{"version":2,"tow');
  const { worlds, refused } = await switchRailway(dir, quick);
  assert.deepEqual([worlds.map(w => w.name), refused.map(r => r.name)], [['One'], ['Two']]);
  assert.deepEqual(read(dir)[1], was[1]);
});

test('a city whose new track would run over a building is known, so the others can go on without it', () => {
  const { plan, city } = read(moved)[0]!, on = [...drawnTrack(plan)][0]!, own = city.sites.findIndex(s => s.use !== 'support' && !s.reserved);
  assert.equal(blocked({ plan, city }), false);
  const over = city.sites.map((s, i) => i === own ? { ...s, rect: { x: on % plan.cols, y: Math.floor(on / plan.cols), w: 1, h: 1 } } : s);
  assert.equal(blocked({ plan, city: { ...city, sites: over } }), true);
});

test('before the first switch there is nothing to lay', async () => {
  const dir = fs.mkdtempSync(path.join(base, 'empty-'));
  await assert.rejects(switchRailway(dir), /no cities yet/);
  await assert.rejects(undoRailway(dir), /no cities yet/);
});
