// Rehearse the move to the new railway (docs/railway-layout.md) on a copy of the switched worlds: the
// real command, the real server with hook messages, a restart, and (on a copy of the copy) the undo
// and the work done in between coming back. It only reads the projects.
//
// Usage: node scripts/rehearse-railway.ts <copy of the saves folder, with city.db> [port]
// Then:  node scripts/render-city-view.ts <the same copy>   for the private page (real names)
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { CITY_GROW, type CityPlan } from '../shared/city/cityPlan.ts';
import { terrainOf } from '../shared/terrain.ts';
import type { TownMap } from '../shared/town.ts';
import { modernWorld } from '../shared/worldShape.ts';
import { folderOf } from '../shared/work.ts';
import { follow } from '../server/city/grow.ts';
import { faultsOf } from '../server/city/railway/faults.ts';
import { checkCity } from '../server/city/rebuild/check.ts';
import { viewOf } from '../server/city/view.ts';
import { scanProject } from '../server/town/scan.ts';
import { copyOf, readCopy, type Copied } from './migration/copies.ts';

const EDITS = 320, port = process.argv[3] ?? '4794', url = `http://127.0.0.1:${port}`, root = fileURLToPath(new URL('..', import.meta.url));
const dir = copyOf(process.argv[2]), first = readCopy(dir), sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const env = (at: string) => ({ ...process.env, TINY_FOREMEN_DIR: at, PORT: port, NO_OPEN: '1' });
const command = (at: string, ...args: string[]) => execFileSync(process.execPath, ['cli/main.ts', 'city', 'railway', ...args, '--yes'], { cwd: root, env: env(at), encoding: 'utf8' });
const towns = (at: string) => Object.fromEntries(fs.readdirSync(path.join(at, 'towns')).map(n => [n, fs.readFileSync(path.join(at, 'towns', n), 'utf8')]));
let log = '';

// The server, with this many edits in each world, over eight of its files.
async function work(at: string, edits: number) {
  const child = spawn(process.execPath, ['server/main.ts', first[0]!.project], { cwd: root, env: env(at) });
  for (const s of [child.stdout, child.stderr]) s.on('data', d => { log += d; });
  try {
    for (let i = 0; ; i++) { try { if ((await fetch(url + '/api/chart')).ok) break; } catch { assert.ok(i < 100, 'the server did not start\n' + log); await sleep(100); } }
    await Promise.all(first.map(async ({ project }) => {
      await fetch(url + '/api/projects', { method: 'POST', body: JSON.stringify({ folder: project }) });
      const town = await (await fetch(`${url}/api/map?project=${encodeURIComponent(project)}`)).json() as TownMap, files = town.buildings.flatMap(b => b.desks.slice(0, 1).map(d => d.file)).slice(0, 8);
      for (let i = 0; i < edits; i++) for (const hook_event_name of ['PreToolUse', 'PostToolUse']) await fetch(url + '/hooks/claude', { method: 'POST',
        body: JSON.stringify({ session_id: 'rehearsal-' + project, cwd: project, hook_event_name, tool_name: 'Edit', tool_input: { file_path: path.join(project, files[i % files.length]!) } }) });
    }));
    await sleep(9000); // saved 2 s after the last edit, then the worker thread
  } finally { await new Promise(r => { child.once('exit', r); child.kill(); }); }
}

const saves = towns(dir), at = performance.now();
fs.copyFileSync(path.join(dir, 'city.db'), path.join(dir, 'city-before.db')); // to show the two side by side
console.log(command(dir) + `took ${((performance.now() - at) / 1000).toFixed(0)} s`);
assert.deepEqual(towns(dir), saves, 'the town saves are not touched');
const moved = readCopy(dir);
for (const [i, { name, project, town, plan, city }] of moved.entries()) {
  const was = first[i]!;
  for (const part of ['sites', 'addresses', 'work', 'districts', 'bridges', 'harbour', 'styles'] as const) assert.deepEqual(city[part], was.city[part], name + ': same ' + part);
  const told = (p: CityPlan, c: Copied['city']) => { const f = faultsOf(viewOf(p, c, town, true), p.plots, terrainOf(modernWorld(p.seed, CITY_GROW))); return `${f.places.length} crossings, ${f.slanted.length} slanted, ${f.close.length} by a station, ${f.under.length} buildings with track under them, ${f.missed.length} stations without straight track`; };
  console.log(`\n${name}, ${city.sites.length} buildings\n  now: ${told(was.plan, was.city)}\n  new: ${told(plan, city)}`);
  if (!fs.existsSync(project)) { console.log('  its project folder is gone: not grown'); continue; }
  const files = scanProject(project).files, folders = (list: string[]) => new Set(list.map(folderOf)), edits = town.work?.folders ?? {};
  const quiet = follow(plan, city, town, files), more = [...files, ...Array.from({ length: 30 }, (_, n) => `later/part${n}/a.ts`)], grown = follow(plan, quiet.city, town, more).city;
  checkCity(plan, quiet.city, { folders: folders(files), edits });
  checkCity(plan, grown, { folders: folders(more), edits });
  console.log(`  30 new folders: crossings ${quiet.city.crossings.length} to ${grown.crossings.length}`);
}

// Everything after this on a copy of the copy, which stays as the command left it, for the page.
const trial = dir + '-worked';
fs.cpSync(dir, trial, { recursive: true });
await work(trial, EDITS);
const grown = readCopy(trial);
for (const [i, w] of grown.entries()) {
  assert.equal(w.city.work.total, first[i]!.city.work.total + EDITS, w.name);
  assert.deepEqual(w.plan, moved[i]!.plan, w.name + ': the plan stays');
  checkCity(w.plan, w.city, { folders: new Set(scanProject(w.project).files.map(folderOf)), edits: {} });
}
await work(trial, 0);
for (const [i, w] of readCopy(trial).entries()) assert.deepEqual(w.city, grown[i]!.city, w.name + ': a restart changes nothing');
console.log(`\n${EDITS} edits each on the server, then a restart: all as it should be\n`);
const worked = towns(trial);
console.log(command(trial, 'undo'));
for (const [i, w] of readCopy(trial).entries()) assert.deepEqual({ plan: w.plan, city: w.city }, { plan: first[i]!.plan, city: first[i]!.city }, w.name + ': exactly as before the move');
assert.deepEqual(towns(trial), worked, 'the town saves keep the work');
await work(trial, 0);
for (const [i, w] of readCopy(trial).entries()) {
  assert.equal(w.city.work.total, grown[i]!.city.work.total, w.name + ': the work is back');
  assert.deepEqual(w.city.addresses.map(a => [a.folder, a.level]), grown[i]!.city.addresses.map(a => [a.folder, a.level]), w.name + ': every level too');
  checkCity(w.plan, w.city, { folders: new Set(scanProject(w.project).files.map(folderOf)), edits: {} });
}
assert.deepEqual(log.split('\n').filter(l => /could not|error/i.test(l)), []);
console.log('Undone: every city exactly as before, and the work done in between came back when its town was opened');
