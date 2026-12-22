// Step 8.6E: rehearse the rebuild on a restored copy of a backup. The real saves are never opened.
//
//   TINY_FOREMEN_DIR=<throwaway folder> node scripts/rehearse-rebuild.ts <backup folder>
//
// Restores the backup into <throwaway>/restored, rebuilds every town twice (each in its own
// process), saves the cities in <throwaway>/city.db, reads them back, and writes the comparison
// pages to assets/rendered/rehearsal/ (git-ignored: they hold real project names).
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { checkSaves, restoreSaves } from '../server/city/persistence/backup.ts';
import { loadCity, saveCity } from '../server/city/persistence/cities.ts';
import { openStore } from '../server/city/persistence/store.ts';
import { claimWorld, loadPlan, savePlan } from '../server/city/persistence/worlds.ts';
import { checkCity } from '../server/city/rebuild/check.ts';
import { prepare, Unreadable } from '../server/city/rebuild/prepare.ts';
import { rebuild } from '../server/city/rebuild/rebuild.ts';
import { inTransaction } from '../server/city/persistence/store.ts';
import type { CityPlan } from '../shared/city/cityPlan.ts';
import { indexPage, summaryOf, worldPage, type Summary } from './migration/rehearsalPage.ts';

const real = (p: string) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const live = real(path.join(os.homedir(), '.claude', 'tiny-foremen'));
const dir = process.env.TINY_FOREMEN_DIR ? real(process.env.TINY_FOREMEN_DIR) : '';
if (!dir || dir === live || dir.startsWith(live + path.sep) || live.startsWith(dir + path.sep)) throw Error('set TINY_FOREMEN_DIR to a throwaway folder, outside the real saves');
const out = fileURLToPath(new URL('../assets/rendered/rehearsal/', import.meta.url));
const restored = path.join(dir, 'restored'), database = path.join(dir, 'city.db');
const [first, second, third] = process.argv.slice(2);

if (first === '--one') one(second!, JSON.parse(third!) as { name: string; file: string }[]);
else await all(first);

async function all(backup?: string) {
  assert.ok(backup && checkSaves(backup).length === 0, 'give the folder of a whole backup');
  for (const old of [restored, database, database + '-wal', database + '-shm', out]) fs.rmSync(old, { recursive: true, force: true });
  restoreSaves(backup, restored);
  fs.mkdirSync(out, { recursive: true });
  openStore(database).close(); // the tables, before the worlds are written side by side
  const files = fs.readdirSync(path.join(restored, 'towns')).filter(n => n.endsWith('.json')).sort();
  const names = files.map(f => ({ name: f.replace(/-[0-9a-f]{12}\.json$/, ''), file: f.replace(/\.json$/, '.html') }));
  const runs = await Promise.all(files.map(f => promisify(execFile)(process.execPath, [fileURLToPath(import.meta.url), '--one', f, JSON.stringify(names)], { maxBuffer: 1e8 })));
  const results = runs.map(r => JSON.parse(r.stdout) as Summary | { refused: string });
  const done = results.filter((r): r is Summary => !('refused' in r));
  const refused = results.flatMap((r, i) => 'refused' in r ? [{ file: files[i]!, why: r.refused }] : []);
  fs.writeFileSync(path.join(out, 'index.html'), indexPage(done, refused, names.filter((_, i) => !('refused' in results[i]!))));
  assert.deepEqual(checkSaves(backup), [], 'the backup is untouched');
  console.log(`${done.length} worlds rebuilt, ${refused.length} refused. Open ${path.join(out, 'index.html')}`);
}

function one(file: string, names: { name: string; file: string }[]) {
  const json = fs.readFileSync(path.join(restored, 'towns', file), 'utf8');
  let saved;
  try { saved = prepare(json); } catch (err) {
    if (!(err instanceof Unreadable)) throw err;
    console.log(JSON.stringify({ refused: err.message }));
    return;
  }
  const result = rebuild(saved.town), again = rebuild(prepare(json).town);
  assert.deepEqual(again.city, result.city, 'the same save always gives the same city');
  assert.deepEqual(again.plan, result.plan);
  let db = openStore(database), id = '';
  try {
    const { project, name } = saved.town, { plan } = result;
    id = inTransaction(db, () => {
      const world = claimWorld(db, { project, name, seed: plan.seed, rules: plan.rules });
      savePlan(db, world.id, plan);
      saveCity(db, world.id, result.city);
      return world.id;
    });
  } finally { db.close(); }
  db = openStore(database);
  try {
    const plan = loadPlan<CityPlan>(db, id)!, city = loadCity(db, id)!;
    assert.deepEqual(plan, result.plan);
    assert.deepEqual(city, result.city);
    checkCity(plan, city, { folders: new Set(saved.town.buildings.map(b => b.folder)), edits: saved.town.work?.folders ?? {} });
  } finally { db.close(); }
  const summary = summaryOf(saved, result, !fs.existsSync(saved.town.project));
  fs.writeFileSync(path.join(out, file.replace(/\.json$/, '.html')), worldPage(saved, result, summary, names));
  console.log(JSON.stringify(summary));
}
