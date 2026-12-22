// A rebuilt city in the database, and each world's building styles.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { hasCity, loadCity, saveCity } from '../../server/city/persistence/cities.ts';
import { openStore } from '../../server/city/persistence/store.ts';
import { claimWorld, loadPlan, savePlan } from '../../server/city/persistence/worlds.ts';
import { checkCity } from '../../server/city/rebuild/check.ts';
import { rebuild, stylesOf } from '../../server/city/rebuild/rebuild.ts';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import { developed } from './fixtures.ts';

test('a city comes back from the database exactly as saved, and is never written over', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foremen-city-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const town = developed(), { plan, city } = rebuild(town), file = path.join(dir, 'city.db');
  let db = openStore(file);
  const { id } = claimWorld(db, { project: town.project, name: town.name, seed: plan.seed, rules: plan.rules });
  savePlan(db, id, plan);
  saveCity(db, id, city);
  assert.throws(() => saveCity(db, id, city), /never written over/);
  db.close();
  db = openStore(file);
  assert.ok(hasCity(db, id));
  const back = loadCity(db, id)!;
  assert.deepEqual(back, city);
  checkCity(loadPlan<CityPlan>(db, id)!, back, { folders: new Set(town.buildings.map(b => b.folder)), edits: town.work?.folders ?? {} });
  db.close();
});

test('each world gets its own two styles, the same every time, never experimental as a main one', () => {
  const mixes = new Set<string>();
  for (let seed = 1; seed < 400; seed++) {
    const s = stylesOf(seed);
    assert.deepEqual(stylesOf(seed), s);
    assert.ok(s.dominant !== s.complement && ![s.dominant, s.complement].includes('experimental'));
    mixes.add(s.dominant + s.complement);
  }
  assert.equal(mixes.size, 30);
});
