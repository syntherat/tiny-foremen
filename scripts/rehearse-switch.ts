// Rehearse the whole switch on a copy of the saved worlds: the real command, the real server, real
// hook messages, a restart, and the undo. Nothing here writes to a project or to the real saves.
//
// Usage: node scripts/rehearse-switch.ts <backup folder> <new throwaway folder> [port]
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import type { CityPlan } from '../shared/city/cityPlan.ts';
import type { TownMap } from '../shared/town.ts';
import { BUILDING_STEPS, folderOf, levelFor } from '../shared/work.ts';
import { loadCity } from '../server/city/persistence/cities.ts';
import { openStore, storeFile } from '../server/city/persistence/store.ts';
import { allWorlds, loadPlan } from '../server/city/persistence/worlds.ts';
import { checkCity } from '../server/city/rebuild/check.ts';
import { prepare } from '../server/city/rebuild/prepare.ts';
import { rebuild } from '../server/city/rebuild/rebuild.ts';
import { readIgnoreList, scanProject } from '../server/town/scan.ts';
import { indexPage, summaryOf, worldPage } from './migration/rehearsalPage.ts';

const [backup, dir, port = '4790'] = process.argv.slice(2);
assert.ok(backup && dir && !fs.existsSync(dir), 'give a backup folder and a folder that does not exist yet');
const root = fileURLToPath(new URL('..', import.meta.url)), env = { ...process.env, TINY_FOREMEN_DIR: dir, PORT: port, NO_OPEN: '1' };
fs.mkdirSync(dir, { recursive: true });
for (const n of ['projects.json', 'towns']) fs.cpSync(path.join(backup, n), path.join(dir, n), { recursive: true });
const saves = () => Object.fromEntries(fs.readdirSync(path.join(dir, 'towns')).sort().map(n => [n, fs.readFileSync(path.join(dir, 'towns', n), 'utf8')]));
const command = (...args: string[]) => execFileSync(process.execPath, ['cli/main.ts', ...args, '--yes'], { cwd: root, env, encoding: 'utf8' });
const url = `http://127.0.0.1:${port}`, sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const read = () => {
  const db = openStore(storeFile(dir));
  try { return allWorlds(db).map(w => ({ project: w.project, name: w.name, plan: loadPlan<CityPlan>(db, w.id)!, city: loadCity(db, w.id)! })); } finally { db.close(); }
};

const before = saves(), at = performance.now();
console.log(command('city'));
console.log(`switch took ${((performance.now() - at) / 1000).toFixed(1)} s`);
assert.deepEqual(saves(), before, 'the switch does not touch the town saves');
const first = read();

// The switched cities beside today's towns, on the same private pages as the first rehearsal.
const out = path.join(root, 'assets/rendered/rehearsal'), names = Object.keys(before).map(n => ({ name: n.replace(/-[0-9a-f]{12}\.json$/, ''), file: n.replace(/\.json$/, '.html') }));
fs.mkdirSync(out, { recursive: true });
const summaries = Object.values(before).map((json, i) => {
  const { project } = (JSON.parse(json) as { town: TownMap }).town, saved = prepare(json, readIgnoreList(project));
  const { city, plan } = first.find(w => w.project === project)!, result = { ...rebuild(saved.town), plan, city };
  const summary = summaryOf(saved, result, !fs.existsSync(project));
  fs.writeFileSync(path.join(out, names[i]!.file), worldPage(saved, result, summary, names));
  return summary;
});
fs.writeFileSync(path.join(out, 'index.html'), indexPage(summaries, [], names));

let log = '';
async function serve(project: string): Promise<ChildProcess> {
  const child = spawn(process.execPath, ['server/main.ts', project], { cwd: root, env });
  for (const s of [child.stdout, child.stderr]) s.on('data', d => { log += d; });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(url + '/api/chart')).ok) return child; } catch { await sleep(100); } }
  child.kill();
  throw Error('the server did not start\n' + log);
}
const stop = (child: ChildProcess) => new Promise(r => { child.once('exit', r); child.kill(); });

// 45 edits in one folder of each world, which is level 2.
const EDITS = 45, worked = new Map<string, string>();
let server = await serve(first[0]!.project);
try {
  for (const { project, city } of first) {
    await fetch(url + '/api/projects', { method: 'POST', body: JSON.stringify({ folder: project }) });
    const answer = await fetch(`${url}/api/map?project=${encodeURIComponent(project)}`);
    assert.ok(answer.ok, 'the page still gets its town');
    const town = await answer.json() as TownMap;
    const own = new Set(city.addresses.filter(a => a.how === 'own' && a.folder).map(a => a.folder));
    const file = town.buildings.filter(b => own.has(b.folder)).flatMap(b => b.desks.map(d => d.file))[0]!;
    worked.set(project, folderOf(file));
    for (let i = 0; i < EDITS; i++) for (const hook_event_name of ['PreToolUse', 'PostToolUse']) {
      await fetch(url + '/hooks/claude', { method: 'POST', body: JSON.stringify({ session_id: 'rehearsal-' + project, cwd: project, hook_event_name, tool_name: 'Edit', tool_input: { file_path: path.join(project, file) } }) });
    }
  }
  await sleep(12_000); // saved 2 s after the last edit, then the worker thread
} finally { await stop(server); }

const check = (when: string) => {
  for (const { project, name, plan, city } of read()) {
    const folder = worked.get(project)!, a = city.addresses.find(x => x.folder === folder)!, old = first.find(w => w.project === project)!.city;
    const town = (JSON.parse(Object.entries(saves()).map(([, s]) => s).find(s => (JSON.parse(s) as { town: TownMap }).town.project === project)!) as { town: TownMap }).town;
    assert.equal(town.work!.folders[folder], city.work.folders[folder], name + ': the town and the city count the same work');
    assert.ok(a.edits >= EDITS && a.level === levelFor(a.edits, BUILDING_STEPS), name + ' level');
    const files = scanProject(project).files;
    checkCity(plan, city, { folders: new Set(files.map(folderOf)), edits: town.work!.folders });
    let kept = 0;
    for (const s of old.sites) if (s.id !== a.site) { assert.deepEqual(city.sites.find(x => x.id === s.id), s, name + ' ' + s.id); kept++; }
    console.log(`${when}  ${name}: ${folder} has ${a.edits} edits, level ${a.level}; ${kept} other sites did not move; ${city.addresses.length} folders`);
  }
};
check('after work   ');
server = await serve(first[0]!.project);
try { for (const { project } of first) await fetch(`${url}/api/map?project=${encodeURIComponent(project)}`); await sleep(6000); } finally { await stop(server); }
check('after restart');
const problems = log.split('\n').filter(l => /could not|error/i.test(l));
assert.deepEqual(problems, []);

const towns = saves();
console.log(command('city', 'undo'));
assert.ok(!fs.existsSync(storeFile(dir)));
assert.deepEqual(saves(), towns, 'the undo leaves the towns, with their new work');
console.log(command('restore', backup));
assert.deepEqual(saves(), before, 'the restore gives every save back as it was');
console.log('undone and restored: every save as in the backup');
