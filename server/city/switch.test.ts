import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import { unpack, type Packed } from '../../shared/city/view.ts';
import { noWork, withLevels } from '../../shared/work.ts';
import { buildTown } from '../town/layout.ts';
import { buildModernTown } from '../town/planned.ts';
import { savedFile, saveTown } from '../town/saved.ts';
import { setBays } from './bays.ts';
import { CityKeeper, type Shown } from './keeper.ts';
import { loadCity, updateCity } from './persistence/cities.ts';
import { openStore, storeFile } from './persistence/store.ts';
import { allWorlds, eventsOf, loadPlan, worldOf } from './persistence/worlds.ts';
import { setByLand } from './byLand.ts';
import { setGoods, setServices } from './industry.ts';
import { setMoney } from './money.ts';
import { setPeople } from './people.ts';
import { roomFor, setStadiums } from './stadiums.ts';
import { booksOf, perEdit } from '../../shared/city/money.ts';
import { viewOf } from './view.ts';
import { switchWorlds } from './switch.ts';

const FILES = ['README.md', 'src/a.ts', 'src/b.ts', 'docs/x.md', 'release/big.bin'];

function setUp(t: { after: (fn: () => void) => void }, close?: () => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foremen-switch-'));
  t.after(async () => { await close?.(); fs.rmSync(dir, { recursive: true, force: true }); }); // closed first: Windows keeps a file that is open
  const project = path.join(dir, 'project');
  for (const f of FILES) { fs.mkdirSync(path.dirname(path.join(project, f)), { recursive: true }); fs.writeFileSync(path.join(project, f), ''); }
  // Always the same city, whatever the folder is called: how much a city needs depends on its land.
  const town = withLevels({ ...buildModernTown('/fixtures/Switch', FILES), project }, { folders: { src: 12 }, total: 12, trips: 0 });
  saveTown(town, dir);
  const gone = buildTown('/no/such/project', ['a.ts', 'lib/b.ts']);
  fs.writeFileSync(savedFile(gone.project, dir), JSON.stringify({ version: 1, town: gone }));
  const saves = () => Object.fromEntries(fs.readdirSync(path.join(dir, 'towns')).map(n => [n, fs.readFileSync(path.join(dir, 'towns', n), 'utf8')]));
  return { dir, project, town, saves };
}

test('the switch moves every world, brings in what changed, and leaves the saves alone', (t) => {
  const { dir, project, saves } = setUp(t), before = saves();
  fs.writeFileSync(path.join(project, '.tinyforemenignore'), 'release/\n.tinyforemenignore\n');
  fs.mkdirSync(path.join(project, 'tests'));
  fs.writeFileSync(path.join(project, 'tests', 't.ts'), '');
  const done = switchWorlds(dir);
  assert.deepEqual(saves(), before);
  assert.deepEqual(done.worlds.map(w => [w.folders, w.folderGone]).sort(), [[2, true], [4, false]]);
  const db = openStore(storeFile(dir)), world = worldOf(db, project)!, city = loadCity(db, world.id)!;
  assert.equal(allWorlds(db).length, 2);
  assert.deepEqual(city.addresses.map(a => a.folder).sort(), ['', 'docs', 'src', 'tests']);
  assert.deepEqual([city.work.total, city.addresses.find(a => a.folder === 'src')!.level], [12, 1]);
  assert.deepEqual(eventsOf(db, world.id).map(e => e.kind), ['world-created', 'plan-saved', 'city-saved', 'folder-added']);
  db.close();
  assert.throws(() => switchWorlds(dir), /already/);
  assert.deepEqual(saves(), before);
});

test('a switch that fails leaves nothing behind', (t) => {
  const { dir, saves } = setUp(t), before = saves();
  assert.throws(() => switchWorlds(dir, { scan: () => { throw Error('disk gone'); } }), /disk gone/);
  assert.deepEqual(fs.readdirSync(dir).filter(n => n.startsWith('city.db')), []);
  assert.deepEqual(saves(), before);
});

test('a broken save is left alone and named; the others move', (t) => {
  const { dir } = setUp(t);
  fs.writeFileSync(path.join(dir, 'towns', 'bad-0.json'), '{"version":2,"tow');
  const { worlds, refused } = switchWorlds(dir);
  assert.equal(worlds.length, 2);
  assert.deepEqual(refused, [{ file: 'towns/bad-0.json', why: 'the file is not whole' }]);
});

test('the server\'s keeper follows each town, new projects too', async (t) => {
  const { dir, project, town } = setUp(t);
  switchWorlds(dir);
  const later = new CityKeeper(dir), files = [...FILES, 'api/s.ts'];
  later.follow(withLevels(town, { folders: { src: 41 }, total: 41, trips: 0 }), FILES);
  later.follow(withLevels(town, { folders: { src: 45 }, total: 45, trips: 0 }), files);
  const fresh = withLevels(buildModernTown('/fixtures/Later', ['a.ts', 'src/b.ts']), noWork());
  later.follow(fresh, ['a.ts', 'src/b.ts']);
  await later.close();
  const db = openStore(storeFile(dir)), id = worldOf(db, project)!.id, city = loadCity(db, id)!;
  assert.deepEqual([city.work.total, city.addresses.find(a => a.folder === 'src')!.level], [45, 2]);
  assert.ok(city.addresses.some(a => a.folder === 'api'));
  assert.equal(loadPlan<CityPlan>(db, id)!.seed, town.world.seed);
  assert.equal(loadCity(db, worldOf(db, fresh.project)!.id)!.addresses.length, 2);
  db.close();
});

test('with no cities at all, the first project gets one by itself, with everything on; looking makes none', async (t) => {
  const { dir, saves } = setUp(t), before = saves(), files = ['a.ts', 'src/b.ts'], town = withLevels(buildModernTown('/fixtures/Later', files), { ...noWork(), flights: 1 }), keeper = new CityKeeper(dir);
  t.after(() => keeper.close()); // also when a check fails: its worker would keep the test running
  assert.equal(await keeper.look(town.project, town), undefined);
  keeper.follow(town, files);
  // Its railway takes a while to work out. Until then the page has all the rest, and nothing that is saved yet.
  const first = await keeper.look(town.project);
  assert.ok(first === 'planning', 'the page can say what it waits for');
  const viewNow = async () => { let shown: Shown = await keeper.look(town.project); while (shown === 'planning') { await new Promise(r => setTimeout(r, 20)); shown = await keeper.look(town.project); } assert.ok(shown); return { version: shown.version, view: unpack(JSON.parse(shown.view) as Packed) }; };
  const early = await viewNow();
  assert.deepEqual([early.view.unlaid, early.view.lines, early.view.stations, early.view.rail.some(Boolean)], [true, [], [], false]);
  assert.ok(early.view.streets.built.length && early.view.sites.length);
  await keeper.settled();
  const late = await viewNow(), standing = new Map(late.view.sites.map(s => [s.id, s.rect]));
  assert.ok(late.version > early.version && !late.view.unlaid);
  for (const s of early.view.sites) assert.deepEqual(standing.get(s.id), s.rect, 'the buildings stay where they were first seen');
  await keeper.close();
  const db = openStore(storeFile(dir)), [world, ...others] = allWorlds(db), city = loadCity(db, world!.id)!, kinds = eventsOf(db, world!.id).map(e => e.kind);
  db.close();
  assert.equal(others.length, 0);
  assert.ok(city.goods && city.utilities && city.byLand && city.bays && city.savings !== undefined);
  assert.deepEqual([city.airport?.level, city.airport?.since], [1, undefined], 'its airport stands from the start');
  for (const kind of ['supporting-buildings-on', 'goods-on', 'services-on', 'land-on']) assert.ok(kinds.includes(kind), kind);
  assert.deepEqual(saves(), before, 'the saved towns are left alone');
});

test('supporting buildings come only once turned on, for new projects too, and can be taken away', async (t) => {
  const { dir, project, town } = setUp(t), worked = (n: number) => withLevels(town, { folders: { src: n }, total: n, trips: 0 });
  assert.throws(() => setPeople(dir, true), /no cities yet/);
  switchWorlds(dir);
  const run = async (...towns: [typeof town, string[]][]) => {
    const keeper = new CityKeeper(dir);
    for (const [map, files] of towns) keeper.follow(map, files);
    await keeper.close();
  };
  const read = (folder = project) => {
    const db = openStore(storeFile(dir)), { id } = worldOf(db, folder)!;
    try { return { city: loadCity(db, id)!, kinds: eventsOf(db, id).map(e => e.kind) }; } finally { db.close(); }
  };
  const count = (folder?: string) => read(folder).city.sites.filter(s => s.use === 'support').length;
  await run([worked(35), FILES]);
  assert.equal(count(), 0, 'off: nothing is built');
  const before = read().city;
  assert.deepEqual(setPeople(dir, true).worlds.map(w => w.count).sort(), [0, 3]);
  assert.equal(count(), 3, 'on: what was earned already');
  assert.deepEqual(setPeople(dir, true).worlds, [], 'on twice changes nothing');
  const files = ['a.ts', 'src/b.ts'], later = withLevels(buildModernTown('/fixtures/Later', files), { folders: { src: 20 }, total: 20, trips: 0 });
  await run([worked(62), [...FILES, 'api/s.ts']], [later, files]);
  assert.equal(count(), 6);
  assert.equal(count(later.project), 2);
  assert.equal(read().kinds.filter(k => k === 'support-built').length, 6);
  assert.ok(read().city.addresses.some(a => a.folder === 'api'), 'and folders still get their buildings');
  await run([worked(62), [...FILES, 'api/s.ts']]);
  assert.equal(count(), 6, 'the same work builds nothing more');
  setPeople(dir, false);
  assert.equal(count(), 0);
  for (const s of before.sites) assert.ok(read().city.sites.some(x => x.id === s.id));
  await run([worked(80), FILES]);
  assert.equal(count(), 0, 'off again');
});

test('kerb bays: none in a city that was there before until turned on, some in a new one from the start, and they can be taken away', async (t) => {
  const { dir, project, town } = setUp(t), townOf = () => town;
  assert.throws(() => setBays(dir, true, townOf), /no cities yet/);
  switchWorlds(dir);
  const read = (folder = project) => { const db = openStore(storeFile(dir)), { id } = worldOf(db, folder)!; try { return { city: loadCity(db, id)!, kinds: eventsOf(db, id).map(e => e.kind) }; } finally { db.close(); } };
  const later = buildModernTown('/fixtures/Later', ['a.ts', 'src/b.ts']), keeper = new CityKeeper(dir);
  keeper.follow(withLevels(town, { folders: { src: 45 }, total: 45, trips: 0 }), FILES);
  keeper.follow(later, ['a.ts', 'src/b.ts']);
  await keeper.close();
  const before = read().city;
  assert.equal(before.bays, undefined, 'work alone does not bring them to an older city');
  assert.ok(Array.isArray(read(later.project).city.bays));
  assert.equal(setBays(dir, true, townOf).worlds.length, 2, 'the new one has them already');
  assert.ok(Array.isArray(read().city.bays) && read().kinds.includes('kerb-bays-on'));
  assert.deepEqual(setBays(dir, true, townOf).worlds, [], 'on twice changes nothing');
  setBays(dir, false, townOf);
  assert.deepEqual(read().city, before, 'off again: just as it was');
});

test('savings: a guess until turned on, then only edits add to them; a new city has them from the start', async (t) => {
  const { dir, project, town } = setUp(t), worked = (n: number) => withLevels(town, { folders: { src: n }, total: n, trips: 0 }), townOf = () => worked(45);
  assert.throws(() => setMoney(dir, true, townOf), /no cities yet/);
  switchWorlds(dir);
  const read = (folder = project) => { const db = openStore(storeFile(dir)), { id } = worldOf(db, folder)!; try { return loadCity(db, id)!; } finally { db.close(); } };
  const run = async (map: typeof town, files = FILES) => { const keeper = new CityKeeper(dir); keeper.follow(map, files); await keeper.close(); };
  const seen = (map: typeof town) => { const db = openStore(storeFile(dir)), { id } = worldOf(db, map.project)!; try { return viewOf(loadPlan<CityPlan>(db, id)!, loadCity(db, id)!, map); } finally { db.close(); } };
  await run(worked(45));
  assert.equal(read().savings, undefined, 'work alone does not start them in an older city');
  const guess = seen(worked(45)), before = read();
  assert.ok(guess.guessed && guess.savings > 0);
  setMoney(dir, true, townOf);
  assert.equal(read().savings, guess.savings, 'it starts with what the page showed');
  assert.equal(seen(worked(45)).guessed, undefined);
  assert.deepEqual(setMoney(dir, true, townOf).worlds, [], 'on twice changes nothing');
  await run(worked(45));
  assert.equal(read().savings, guess.savings, 'no work, no change');
  await run(worked(48));
  assert.equal(read().savings, guess.savings + 3 * perEdit(booksOf(seen(worked(48)))), 'three edits');
  const kept = read().savings;
  await run(worked(48), [...FILES, 'api/s.ts']);
  assert.equal(read().savings, kept, 'a new file alone adds nothing');
  await run(worked(45), FILES);
  const later = withLevels(buildModernTown('/fixtures/Later', ['a.ts', 'src/b.ts']), { folders: { src: 4 }, total: 4, trips: 0 });
  await run(later, ['a.ts', 'src/b.ts']);
  assert.ok(read(later.project).savings! >= 20);
  setMoney(dir, false, townOf);
  assert.equal(read().savings, undefined);
  assert.deepEqual(read().sites, before.sites, 'nothing else changed');
});

test('farms and industry: none in a city from before until turned on, and off again it is just as it was', async (t) => {
  const { dir, project, town } = setUp(t), worked = (n: number) => withLevels(town, { folders: { src: n }, total: n, trips: 0 }), at = worked(400), townOf = () => at;
  assert.throws(() => setGoods(dir, true, townOf), /no cities yet/);
  switchWorlds(dir);
  const read = () => { const db = openStore(storeFile(dir)), { id } = worldOf(db, project)!; try { return { city: loadCity(db, id)!, kinds: eventsOf(db, id).map(e => e.kind) }; } finally { db.close(); } };
  const run = async (map: typeof town) => { const keeper = new CityKeeper(dir); keeper.follow(map, FILES); await keeper.close(); };
  await run(at);
  assert.deepEqual(setGoods(dir, true, townOf).worlds, [], 'only a city that builds for its people');
  setPeople(dir, true);
  setBays(dir, true, townOf);
  await run(at);
  const { city: before } = read(), done = setGoods(dir, true, townOf).worlds.find(w => w.count)!, { city: now, kinds } = read();
  assert.ok(done && now.goods && kinds.includes('goods-on'));
  assert.deepEqual(now.sites.slice(0, before.sites.length), before.sites);
  assert.equal(now.sites.length, before.sites.length + done.count);
  assert.deepEqual(setGoods(dir, true, townOf).worlds, [], 'on twice changes nothing');
  await run(at);
  assert.equal(read().city.sites.length, now.sites.length, 'the same work builds nothing more');
  setGoods(dir, false, townOf);
  assert.deepEqual(read().city, before, 'off again: just as it was');
  setGoods(dir, true, townOf);
  await run(worked(460));
  assert.ok(read().city.sites.length > now.sites.length, 'and it goes on growing');
  setGoods(dir, false, townOf);
  assert.deepEqual(read().city.sites.map(s => s.id), before.sites.map(s => s.id), 'what was built for people since goes too');
  await run(worked(460));
  const ids = read().city.sites.map(s => s.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.length > before.sites.length, 'and its work earns it again');
});

test('works, stations and hydrants: none until turned on, nothing moves, and off again it is just as it was', async (t) => {
  const { dir, project, town } = setUp(t), worked = (n: number) => withLevels(town, { folders: { src: n }, total: n, trips: 0 }), at = worked(600), townOf = () => at;
  assert.throws(() => setServices(dir, true, townOf), /no cities yet/);
  switchWorlds(dir);
  const read = () => { const db = openStore(storeFile(dir)), { id } = worldOf(db, project)!; try { return { city: loadCity(db, id)!, kinds: eventsOf(db, id).map(e => e.kind) }; } finally { db.close(); } };
  const run = async (map: typeof town) => { const keeper = new CityKeeper(dir); keeper.follow(map, FILES); await keeper.close(); };
  // What its work has earned comes a few buildings at a time (worker.ts): until there is no more.
  const settle = async (map: typeof town) => { for (let had = -1; had !== read().city.sites.length;) { had = read().city.sites.length; await run(map); } };
  setPeople(dir, true);
  setBays(dir, true, townOf);
  await run(at);
  await settle(at);
  setGoods(dir, true, townOf);
  const { city: before } = read();
  assert.ok(!before.utilities && !before.hydrants);
  const done = setServices(dir, true, townOf).worlds.find(w => w.count)!, { city: now, kinds } = read();
  assert.ok(done && now.utilities && kinds.includes('services-on'));
  assert.deepEqual(now.sites.slice(0, before.sites.length), before.sites);
  assert.deepEqual(now.addresses, before.addresses);
  assert.equal(now.sites.length, before.sites.length + done.count);
  assert.equal(now.hydrants?.length ?? 0, done.hydrants);
  assert.deepEqual(setServices(dir, true, townOf).worlds, [], 'on twice changes nothing');
  await run(at);
  assert.equal(read().city.sites.length, now.sites.length, 'the same work builds nothing more');
  assert.throws(() => setGoods(dir, false, townOf), /services away first/);
  setServices(dir, false, townOf);
  assert.deepEqual(read().city, before, 'off again: just as it was');
  setServices(dir, true, townOf);
  await run(worked(700));
  assert.ok(read().city.sites.length > now.sites.length, 'and it goes on growing');
  setServices(dir, false, townOf);
  const last = read().city;
  assert.deepEqual(last.sites.map(s => s.id), before.sites.map(s => s.id), 'what was built for people since goes too');
  assert.ok(!last.utilities && !last.hydrants);
});

test('going by the land: nothing changes when it is turned on or off, later work gets gardens, and those stay', async (t) => {
  const { dir, project, town } = setUp(t), worked = (n: number) => withLevels(town, { folders: { src: n }, total: n, trips: 0 });
  assert.throws(() => setByLand(dir, true), /no cities yet/);
  switchWorlds(dir);
  const read = () => { const db = openStore(storeFile(dir)), { id } = worldOf(db, project)!; try { return { city: loadCity(db, id)!, kinds: eventsOf(db, id).map(e => e.kind) }; } finally { db.close(); } };
  const run = async (n: number) => { const keeper = new CityKeeper(dir); keeper.follow(worked(n), FILES); await keeper.close(); };
  // What its work has earned comes a few buildings at a time (worker.ts): until there is no more.
  const settle = async (n: number) => { for (let had = -1; had !== read().city.sites.length;) { had = read().city.sites.length; await run(n); } };
  assert.deepEqual(setByLand(dir, true).worlds, [], 'only cities that build for their people');
  setPeople(dir, true);
  await run(600);
  await settle(600);
  const { city: before } = read();
  assert.ok(setByLand(dir, true).worlds.length > 0);
  assert.deepEqual(read().city, { ...before, byLand: { edits: 600 } });
  assert.ok(read().kinds.includes('land-on'));
  assert.deepEqual(setByLand(dir, true).worlds, [], 'on twice changes nothing');
  await run(600);
  assert.deepEqual(read().city.sites, before.sites, 'the same work builds nothing more');
  await run(1000);
  const { city: grown } = read(), gardens = grown.sites.filter(s => s.kind === 'Garden' && s.use === 'support').length;
  assert.deepEqual(grown.sites.slice(0, before.sites.length).map(s => s.id), before.sites.map(s => s.id));
  assert.ok(gardens > 0 && gardens <= 5, `${gardens} gardens`);
  setByLand(dir, false);
  const { byLand: _, ...off } = grown;
  assert.deepEqual(read().city, off, 'off again: what was built stays');
  setByLand(dir, true);
  assert.equal(read().city.byLand!.edits, 1000 - gardens * 80, 'the gardens it has are paid for');
});

test('the page gets a city as it looks now, and is told when it changes; looking saves nothing', async (t) => {
  const { dir, town } = setUp(t, async () => { await keeper.close(); await again?.close(); });
  let again: CityKeeper | undefined;
  switchWorlds(dir, { scan: undefined, ignore: () => [] });
  const told: number[] = [], keeper: CityKeeper = new CityKeeper(dir, (_, version) => told.push(version));
  assert.equal(await keeper.look('/nowhere'), undefined);
  const read = () => { const db = openStore(storeFile(dir)), w = worldOf(db, town.project)!, all = { city: loadCity(db, w.id), events: eventsOf(db, w.id) }; db.close(); return all; };
  const before = read(), seen = await keeper.look(town.project, town);
  assert.ok(seen && seen !== 'planning');
  assert.ok(unpack(JSON.parse(seen.view) as Packed).sites.some(s => s.folders?.some(f => f.path === 'src')));
  assert.deepEqual(read(), before);
  keeper.follow(town, FILES);
  await keeper.settled();
  const same = told.length;
  keeper.follow(withLevels(town, { folders: { src: 45 }, total: 45, trips: 0 }), FILES);
  await keeper.settled();
  assert.equal(told.length, same + 1);
  const names = read().city!.stations!;
  assert.ok(Object.keys(names).length, 'the stations have names, and they are saved');
  const now = await keeper.look(town.project);
  assert.ok(now && now !== 'planning' && now.version > seen.version && now.version === keeper.versionOf(town.project));
  const shown = unpack(JSON.parse(now.view) as Packed).stations;
  for (const st of shown) if (st.name !== 'Central') assert.equal(names[st.rect.x + ',' + st.rect.y], st.name);
  // After a new start of the server the saved city comes first, and what has changed since then comes after.
  await keeper.close();
  const views: string[] = [], next: CityKeeper = again = new CityKeeper(dir, () => { void next.look(town.project).then(s => views.push((s as { view: string }).view)); });
  next.follow(withLevels(town, { folders: { src: 90 }, total: 90, trips: 0 }), FILES);
  await next.settled();
  assert.equal(views.length, 2);
  assert.deepEqual(unpack(JSON.parse(views[0]!) as Packed).sites.map(s => s.id), unpack(JSON.parse(now.view) as Packed).sites.map(s => s.id));
  assert.notEqual(views[1], views[0]);
});

test('a round stadium gets bigger only over empty land, keeps its door, and goes back exactly', (t) => {
  const { dir, project, town } = setUp(t);
  assert.throws(() => setStadiums(dir, true, () => town), /no cities yet/);
  switchWorlds(dir);
  const use = <T>(f: (db: ReturnType<typeof openStore>, id: string) => T) => { const db = openStore(storeFile(dir)); try { return f(db, worldOf(db, project)!.id); } finally { db.close(); } };
  const plan = use((db, id) => loadPlan<CityPlan>(db, id)!), city = use((db, id) => loadCity(db, id)!);
  const siteAt = (x: number, y: number) => { const rect = { x, y: y + 1, w: 9, h: 7 }; return { id: 'support-900', use: 'support' as const, design: 'oval', name: 'Oval bowl', kind: 'Stadium', zone: 'entertainment' as const, district: -1, front: 'N' as const, door: y * plan.cols + x, lot: rect, rect, reserved: false }; };
  // A small one where a street passes and there is room for the big one.
  const at = plan.road.findIndex((road, i) => { if (!road) return false; const x = i % plan.cols, y = Math.floor(i / plan.cols), s = siteAt(x, y), clear = (k: number) => !plan.road[k] && !plan.rail[k] && plan.zone[k]! >= 0; return y + 9 < plan.rows && x + 9 < plan.cols && [1, 5, 9].every(b => [0, 4, 9].every(a => clear(i + a + b * plan.cols))) && !!roomFor(plan, { ...city, sites: [...city.sites, s] }, town, s); });
  assert.ok(at >= 0, 'room somewhere in the city');
  const found = siteAt(at % plan.cols, Math.floor(at / plan.cols));
  const small = { ...city, sites: [...city.sites, found] };
  use((db, id) => updateCity(db, id, city, small));
  const inOurs = setStadiums(dir, true, p => p === project ? town : undefined);
  assert.deepEqual(inOurs.worlds.map(w => [w.done, w.full]), [[1, 0]]);
  const big = use((db, id) => loadCity(db, id)!), now = big.sites.find(s => s.id === found.id)!;
  assert.deepEqual([now.design, now.door, now.front, now.rect.w * now.rect.h], ['grounds0', found.door, found.front, 90]);
  assert.deepEqual(big.sites.filter(s => s.id !== found.id), city.sites, 'nothing else moves');
  setStadiums(dir, false, p => p === project ? town : undefined);
  assert.deepEqual(use((db, id) => loadCity(db, id)!), small, 'and back');
  // Something in the way: it stays small.
  const crowded = { ...small, sites: [...small.sites, ...city.sites.slice(0, 1).map(s => ({ ...s, id: 'support-901', use: 'support' as const, rect: { x: now.rect.x + now.rect.w - 1, y: now.rect.y + now.rect.h - 1, w: 1, h: 1 } }))] };
  assert.ok(![crowded].some(c => { const r = roomFor(plan, c, town, found); return r && r.x === now.rect.x && r.y === now.rect.y; }));
});
