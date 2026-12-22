// Rehearse supporting buildings on a copy of the switched worlds: the real command, the real server
// and real hook messages, then the undo. It only reads the projects.
//
// Usage: node scripts/rehearse-people.ts <copy of the saves folder, with city.db> [port]
// Private pages (real names) go to assets/rendered/rehearsal-people/, which is git-ignored.
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CityPlan } from '../shared/city/cityPlan.ts';
import type { TownMap } from '../shared/town.ts';
import { folderOf } from '../shared/work.ts';
import { loadCity } from '../server/city/persistence/cities.ts';
import { openStore, storeFile } from '../server/city/persistence/store.ts';
import { allWorlds, loadPlan } from '../server/city/persistence/worlds.ts';
import { checkCity } from '../server/city/rebuild/check.ts';
import { EDITS_EACH, peopleOf } from '../server/city/support.ts';
import { scanProject } from '../server/town/scan.ts';
import { capacity, n, populationPage } from './migration/populationPage.ts';
import { style } from './migration/rehearsalPage.ts';

const [given, port = '4792'] = process.argv.slice(2);
assert.ok(given && fs.existsSync(storeFile(given)), 'give a copy of the saves folder that has a city.db');
const dir = fs.realpathSync(given), live = fs.realpathSync(path.join(os.homedir(), '.claude', 'tiny-foremen'));
assert.ok(dir !== live && !dir.startsWith(live + path.sep), 'never the real saves');
const root = fileURLToPath(new URL('..', import.meta.url)), env = { ...process.env, TINY_FOREMEN_DIR: dir, PORT: port, NO_OPEN: '1' };
const command = (...args: string[]) => console.log(execFileSync(process.execPath, ['cli/main.ts', ...args, '--yes'], { cwd: root, env, encoding: 'utf8' }));
const url = `http://127.0.0.1:${port}`, sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const read = () => {
  const db = openStore(storeFile(dir));
  try { return allWorlds(db).map(w => ({ project: w.project, name: w.name, plan: loadPlan<CityPlan>(db, w.id)!, city: loadCity(db, w.id)! })); } finally { db.close(); }
};
type City = ReturnType<typeof read>[number]['city'];
const extra = (c: City) => c.sites.filter(s => s.use === 'support');

// The server with this many edits in each world, spread over ten folders.
let log = '';
async function work(edits: number) {
  const child: ChildProcess = spawn(process.execPath, ['server/main.ts', first[0]!.project], { cwd: root, env });
  for (const s of [child.stdout!, child.stderr!]) s.on('data', d => { log += d; });
  try {
    for (let i = 0; ; i++) { try { if ((await fetch(url + '/api/chart')).ok) break; } catch { assert.ok(i < 100, 'the server did not start\n' + log); await sleep(100); } }
    await Promise.all(first.map(async ({ project }) => {
      await fetch(url + '/api/projects', { method: 'POST', body: JSON.stringify({ folder: project }) });
      const town = await (await fetch(`${url}/api/map?project=${encodeURIComponent(project)}`)).json() as TownMap, files = town.buildings.flatMap(b => b.desks.slice(0, 1).map(d => d.file)).slice(0, 10);
      for (let i = 0; i < edits; i++) for (const hook_event_name of ['PreToolUse', 'PostToolUse']) {
        await fetch(url + '/hooks/claude', { method: 'POST', body: JSON.stringify({ session_id: 'rehearsal-' + project, cwd: project, hook_event_name, tool_name: 'Edit', tool_input: { file_path: path.join(project, files[i % files.length]!) } }) });
      }
    }));
    await sleep(8000); // saved 2 s after the last edit, then the worker thread
  } finally { await new Promise(r => { child.once('exit', r); child.kill(); }); }
}

const first = read();
await work(50);
const off = read();
for (const w of off) { assert.equal(w.city.work.total, 50, w.name); assert.equal(extra(w.city).length, 0, w.name + ': nothing before it is turned on'); }
console.log('50 edits each, off: nothing built\n');
command('city', 'people');
for (const w of read()) assert.equal(extra(w.city).length, Math.floor(w.city.work.total / EDITS_EACH), w.name);
await work(250);
const grown = read();
for (const [i, { name, project, plan, city }] of grown.entries()) {
  const people = peopleOf(city), built = extra(city), kinds = new Map<string, number>();
  for (const s of built) kinds.set(s.kind, (kinds.get(s.kind) ?? 0) + 1);
  assert.equal(city.work.total, 300, name);
  checkCity(plan, city, { folders: new Set(scanProject(project).files.map(folderOf)), edits: {} });
  const levelled = new Set(city.addresses.filter(a => a.level > 0).map(a => a.site));
  for (const s of off[i]!.city.sites) if (![...levelled].some(id => s.id === id || s.id.startsWith(id + '/'))) assert.deepEqual(city.sites.find(x => x.id === s.id), s, name + ' ' + s.id);
  console.log(`300 edits, on  ${name}: ${built.length} built (${[...kinds].map(([k, c]) => c + ' ' + k).join(', ')}); ${n(people.residents)} residents, ${n(people.jobs)} jobs, ${n(people.commuters)} commuters`);
}
await work(0);
for (const [i, w] of read().entries()) assert.deepEqual(w.city, grown[i]!.city, w.name + ': a restart changes nothing');
console.log('restarted: nothing changed\n');
command('city', 'people', 'undo');
for (const [i, w] of read().entries()) assert.deepEqual(w.city.sites, grown[i]!.city.sites.filter(s => s.use !== 'support'), w.name);
assert.deepEqual(log.split('\n').filter(l => /could not|error/i.test(l)), []);

// What each real city could become, from its state before the rehearsal.
const out = path.join(root, 'assets/rendered/rehearsal-people/'), names = first.map(w => w.name), rows: string[] = [];
fs.mkdirSync(out, { recursive: true });
for (const { name, project, plan, city } of first) {
  const { html, stages } = populationPage({ name, plan, city, folders: new Set(scanProject(project).files.map(folderOf)), total: 2000 }, names,
    'on a copy. Pick an amount of future work. Folder buildings are shown at the level they have today.');
  fs.writeFileSync(path.join(out, name + '.html'), html);
  for (const s of stages) rows.push(`${name} | ${n(s.edits)} edits | ${s.built.length} of ${Math.floor(s.edits / EDITS_EACH)} built | ${n(s.people.residents)} residents | ${n(s.people.jobs)} jobs | ${n(s.people.commuters)} commuters | unmet: ${s.people.demand.filter(d => d.score >= 0.2).map(d => d.need + ' ' + Math.round(d.score * 100) + '%').join(', ')}`);
}
fs.writeFileSync(path.join(out, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><title>Your cities</title>${style}<nav><b>Population</b>${names.map(x => `<a href="${encodeURI(x)}.html">${x}</a>`).join('')}</nav><h1>Your cities, on copies</h1>${capacity}</html>`);
console.log(rows.join('\n'));
