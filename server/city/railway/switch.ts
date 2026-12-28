// Moving the saved cities to the railway laid round them (docs/railway-layout.md), and back. Run only
// by the `city railway` command, with the server stopped, and only when the user has said so.
//
// switchRailway() backs up the town saves and the city database, compares the copy with the original,
// lays every railway in a draft of the database, reads each city back and checks it, and only then
// puts the draft in place, in one move. If anything fails the database is as it was. It can be run
// again for projects started later: a city that has its new railway is left alone.
//
// undoRailway() puts the database from before back, and keeps the one it replaces. Work done in
// between is not lost: the town saves have it, and a city catches up when its town is next opened.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { type CityPlan } from '../../../shared/city/cityPlan.ts';
import { drawnTrack } from '../../../shared/city/drawnTrack.ts';
import { cells } from '../../../shared/city/siteFit.ts';
import { terrainOf } from '../../../shared/terrain.ts';
import type { TownMap } from '../../../shared/town.ts';
import { planWorld } from '../../../shared/city/planWorld.ts';
import { readIgnoreList } from '../../town/scan.ts';
import { peopleOn, turnPeople } from '../people.ts';
import { backupSaves, isSound } from '../persistence/backup.ts';
import { loadCity, updateCity } from '../persistence/cities.ts';
import { inTransaction, openStore, storeFile, type Store } from '../persistence/store.ts';
import { allWorlds, loadPlan, savePlan } from '../persistence/worlds.ts';
import { checkCity } from '../rebuild/check.ts';
import { prepare, Unreadable } from '../rebuild/prepare.ts';
import type { City } from '../rebuild/rebuild.ts';
import { viewOf } from '../view.ts';
import { faultsOf } from './faults.ts';
import type { Job } from './layer.ts';
import { RELAID_RULES, type Relaid } from './relay.ts';

type World = { id: string; project: string; name: string; plan: CityPlan; city: City };
export type RailwayMoved = {
  saves: string; before: string; // the backups: of the town saves, and the database the undo puts back
  worlds: { name: string; crossings: [before: number, after: number]; flyovers: number; moved: number }[];
  already: string[]; refused: { name: string; why: string }[];
};
type Options = { rounds?: number; now?: number; told?: (line: string) => void; running?: () => Promise<boolean> };

const BEFORE = '.before-railway-', SAME = ['sites', 'addresses', 'work', 'districts', 'bridges', 'harbour', 'ferries', 'styles', 'parking'] as const;
const isDone = ({ plan }: World) => !!plan.laid && plan.rules >= RELAID_RULES; // laid round its city by today's rules
// Everything stays as it was; only a home or shop on the new track's land is built again somewhere else (offTrack.ts).
const kept = (city: City, part: typeof SAME[number]) => part === 'sites' ? city.sites.filter(s => s.use !== 'support') : city[part];
// A building that keeps its place (all but homes and shops) stands on the new track.
export const blocked = ({ plan, city }: Pick<Relaid, 'plan' | 'city'>): boolean => { const track = drawnTrack(plan); return city.sites.some(s => !s.reserved && cells(s.rect, plan.cols).some(i => track.has(i))); };
// Laid again since: it had none then, or one by older rules.
const relaid = (then: World, now?: World) => !!now?.plan.laid && (!then.plan.laid || then.plan.rules < now.plan.rules);
const stamp = (now: number) => new Date(now).toISOString().replace(/[:.]/g, '-');
const worldsIn = (db: Store): World[] => allWorlds(db).map(({ id, project, name }) => ({ id, project, name, plan: loadPlan<CityPlan>(db, id)!, city: loadCity(db, id)! }));
const hash = (file: string) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const clear = (file: string) => { for (const end of ['', '-wal', '-shm']) fs.rmSync(file + end, { force: true }); };

function reading<T>(file: string, get: (db: Store) => T): T {
  const db = openStore(file);
  try { return get(db); } finally { db.close(); }
}

// The last program to close the database clears its -wal file away: while it's there, another has it open.
async function alone(file: string, running?: () => Promise<boolean>): Promise<void> {
  openStore(file).close();
  if (fs.existsSync(file + '-wal') || await running?.()) throw Error('Tiny Foremen is using the city database: stop it first. Nothing was changed');
}

export async function switchRailway(dir: string, { rounds, now = Date.now(), told, running }: Options = {}): Promise<RailwayMoved> {
  const file = storeFile(dir), draft = file + '.railway-draft', before = file + BEFORE + stamp(now);
  if (!fs.existsSync(file)) throw Error('there are no cities yet: start a project first');
  await alone(file, running);
  const first = reading(file, worldsIn), was = hash(file), todo = first.filter(w => !isDone(w));
  if (!todo.length) throw Error('every city has its new railway already');

  const { folder: saves, manifest } = backupSaves(dir, { now, label: 'before-railway' });
  for (const { name } of manifest.files) assert.ok(fs.readFileSync(path.join(dir, name)).equals(fs.readFileSync(path.join(saves, name))), `${name} differs from its backup`);
  const { towns, unread } = townsIn(saves, manifest.files.map(f => f.name).filter(n => n.startsWith('towns')));
  const out: RailwayMoved = { saves, before, worlds: [], already: first.filter(isDone).map(w => w.name), refused: [] };
  let jobs = todo.flatMap(world => {
    const town = towns.get(world.project);
    if (town) return [{ world, town }];
    out.refused.push({ name: world.name, why: unread.length ? 'its town save is missing or cannot be read' : 'it has no town save' });
    return [];
  });
  const none = () => `no city could be moved: ${out.refused.map(r => `${r.name} (${r.why})`).join(', ')}`;
  if (!jobs.length) throw Error(none());

  clear(draft);
  try {
    const db = openStore(file);
    try { for (const to of [before, draft]) db.prepare('VACUUM INTO ?').run(to); } finally { db.close(); }
    assert.ok(isSound(before), 'the backup of the city database did not check out');
    assert.deepEqual(reading(before, worldsIn), first, 'the backup of the city database holds the same cities');

    const all = await layAll(jobs.map(({ world, town }) => ({ plan: world.plan, city: world.city, town, ...(rounds ? { rounds } : {}) })), i => told?.(`${jobs[i]!.world.name}: laid`));
    // Where a city is too full for the new track to miss a folder's building, that city keeps its old railway. The others go on.
    const fits = all.map(r => !blocked(r));
    jobs.forEach(({ world }, i) => { if (!fits[i]) out.refused.push({ name: world.name, why: 'there is no room for the new track beside its buildings' }); });
    const laid = all.filter((_, i) => fits[i]);
    jobs = jobs.filter((_, i) => fits[i]);
    if (!jobs.length) throw Error(none());
    const store = openStore(draft);
    try {
      inTransaction(store, () => jobs.forEach(({ world: { id, city } }, i) => {
        const r = laid[i]!;
        savePlan(store, id, r.plan, { rebuild: true, now });
        updateCity(store, id, city, r.city, [{ kind: 'railway-laid', data: { crossings: r.faults.places.length, flyovers: r.plan.flyovers!.length, stations: r.moved } }], now);
      }));
    } finally { store.close(); }

    const back = new Map(reading(draft, worldsIn).map(w => [w.id, w]));
    for (const w of first) if (!jobs.some(j => j.world === w)) assert.deepEqual(back.get(w.id), w, w.name + ' is as it was');
    jobs.forEach(({ world: w, town }, i) => {
      const { plan, city } = back.get(w.id)!, r = laid[i]!;
      assert.deepEqual({ plan, city }, { plan: r.plan, city: r.city }, w.name + ' reads back as it was laid');
      for (const part of SAME) assert.deepEqual(kept(city, part), kept(w.city, part), `${w.name}: the same ${part}`);
      checkCity(plan, city, { folders: new Set(w.city.addresses.map(a => a.folder)), edits: w.city.work.folders });
      const faults = (p: CityPlan, c: City) => faultsOf(viewOf(p, c, town, true), p.plots, terrainOf(planWorld(p))), a = faults(w.plan, w.city), b = faults(plan, city);
      assert.ok(b.under.length <= a.under.length && b.slanted.length <= a.slanted.length, w.name + ': no more track under buildings or slanted crossings than before');
      out.worlds.push({ name: w.name, crossings: [a.places.length, b.places.length], flyovers: plan.flyovers!.length, moved: r.moved });
    });
    assert.ok(isSound(draft), 'the new database did not check out');
    await alone(file, running);
    if (hash(file) !== was) throw Error('the cities changed while the railway was being laid. Nothing was changed: run this again');
    fs.renameSync(draft, file);
  } catch (err) {
    clear(draft);
    clear(before);
    throw err;
  }
  return out;
}

function townsIn(saves: string, names: string[]) {
  const towns = new Map<string, TownMap>(), unread: string[] = [];
  for (const name of names) try {
    const json = fs.readFileSync(path.join(saves, name), 'utf8'), first = prepare(json, []).town;
    towns.set(first.project, prepare(json, readIgnoreList(first.project)).town);
  } catch (err) {
    if (!(err instanceof Unreadable)) throw err;
    unread.push(name);
  }
  return { towns, unread };
}

// Each in a thread of its own, leaving half the computer free.
async function layAll(jobs: Job[], done: (i: number) => void): Promise<Relaid[]> {
  const out: Relaid[] = [], here = import.meta.url, script = new URL('./layer' + here.slice(here.lastIndexOf('.')), here); // .ts from the source, .js in the package
  const open = new Set<Worker>();
  let next = 0;
  const work = async () => {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await new Promise<Relaid>((resolve, reject) => {
        const worker = new Worker(script, { workerData: jobs[i] });
        open.add(worker);
        worker.once('message', resolve).once('error', reject).once('exit', () => { open.delete(worker); reject(Error('a railway was left unfinished')); }); // after its message this says nothing
      });
      done(i);
    }
  };
  try { await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs.length, availableParallelism() >> 1)) }, work)); } finally { await Promise.all([...open].map(w => w.terminate())); }
  return out;
}

export type RailwayUndone = { aside: string; worlds: string[]; later: string[] }; // later: projects started since, planned again when their town is next opened

export async function undoRailway(dir: string, { now = Date.now(), running }: Pick<Options, 'now' | 'running'> = {}): Promise<RailwayUndone> {
  const file = storeFile(dir), name = path.basename(file) + BEFORE;
  if (!fs.existsSync(file)) throw Error('there are no cities yet');
  await alone(file, running);
  const present = reading(file, db => worldsIn(db).map(w => ({ ...w, people: peopleOn(db, w.id) }))), since = (w: World) => relaid(w, present.find(p => p.id === w.id));
  // The newest copy of these very cities from before one of them had the railway it has now.
  const from = fs.readdirSync(dir).filter(n => n.startsWith(name) && !/-(wal|shm)$/.test(n)).sort().reverse().map(n => path.join(dir, n)).find(f => {
    if (!isSound(f)) return false;
    const old = reading(f, worldsIn);
    return old.every(w => present.some(p => p.id === w.id)) && old.some(since);
  });
  if (!from) throw Error('there is nothing to undo: no copy of these cities from before their new railway');
  const draft = file + '.undo-draft', aside = `${file}.railway-undone-${stamp(now)}`;
  clear(draft);
  try {
    fs.copyFileSync(from, draft);
    // Homes and shops turned on or off since stay that way.
    const old = reading(draft, db => inTransaction(db, () => {
      for (const p of present) if (allWorlds(db).some(w => w.id === p.id) && peopleOn(db, p.id) !== p.people) turnPeople(db, p.id, p.people);
      return worldsIn(db);
    }));
    assert.ok(isSound(draft), 'the database from before did not check out');
    fs.copyFileSync(file, aside);
    assert.equal(hash(aside), hash(file), 'the copy of today\'s database is whole');
    await alone(file, running);
    fs.renameSync(draft, file);
    fs.rmSync(from); // it is the database again
    return { aside, worlds: old.filter(since).map(w => w.name), later: present.filter(p => !old.some(w => w.id === p.id)).map(p => p.name) };
  } catch (err) {
    clear(draft);
    throw err;
  }
}
