import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { crowded, small, today } from '../../scripts/migration/fixtures.ts';
import { planWorld } from '../../shared/city/planWorld.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { forgetCity, undoForget } from './afresh.ts';
import { loadCity } from './persistence/cities.ts';
import { openStore, storeFile } from './persistence/store.ts';
import { loadPlan, worldOf } from './persistence/worlds.ts';
import { rebuild } from './rebuild/rebuild.ts';
import { settleWorld } from './switch.ts';

test('a city is let go on its own, and comes back whole', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'afresh-')), towns = [small(), crowded()];
  const read = (project: string) => { const db = openStore(storeFile(dir)); try { const w = worldOf(db, project); return w && { plan: loadPlan(db, w.id), city: loadCity(db, w.id) }; } finally { db.close(); } };
  const db = openStore(storeFile(dir));
  for (const t of towns) { const { plan, city } = rebuild(t); settleWorld(db, t, plan, city); }
  db.close();
  const [a, b] = towns.map(t => t.project) as [string, string], was = read(a), other = read(b);
  assert.throws(() => undoForget(dir, a), /no copy/);
  assert.ok(fs.existsSync(forgetCity(dir, a)));
  assert.equal(read(a), undefined);
  assert.deepEqual(read(b), other, 'the others are not touched');
  // Built again, and then put back over it.
  const again = openStore(storeFile(dir)), { plan, city } = rebuild(towns[0]!); settleWorld(again, towns[0]!, plan, { ...city, sites: city.sites.slice(0, 1), addresses: [], parking: [] }); again.close();
  undoForget(dir, a);
  assert.deepEqual(read(a), was);
  assert.deepEqual(read(b), other);
  assert.throws(() => forgetCity(dir, '/nowhere'), /no city yet/);
  fs.rmSync(dir, { recursive: true });
});

test('a city saved before the main island grew keeps its land, and a new one has more', () => {
  const land = (home?: number) => { const w = planWorld({ seed: 42, ...(home ? { home } : {}) }), t = terrainOf(w); let n = 0; for (let y = 0; y < w.height; y += 3) for (let x = 0; x < w.width; x += 3) if (!t.isWater(x, y)) n++; return n; };
  assert.ok(rebuild(today(small())).plan.home! >= 1.1); // more with its airport's land
  assert.ok(land(1.1) > land() * 1.08);
  assert.equal(land(1), land());
});
