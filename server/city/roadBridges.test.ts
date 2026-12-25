import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { bridged } from '../../scripts/migration/fixtures.ts';
import { bridgesEarned, ROAD_BRIDGE, roadBridgesOf } from '../../shared/city/roadBridges.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { loadCity } from './persistence/cities.ts';
import { openStore, storeFile } from './persistence/store.ts';
import { eventsOf, loadPlan, worldOf } from './persistence/worlds.ts';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import { rebuild } from './rebuild/rebuild.ts';
import { setRoadBridges, withRoadBridges } from './roadBridges.ts';
import { settleWorld } from './switch.ts';
import { viewOf } from './view.ts';

const town = bridged(), { plan, city } = rebuild(town), on = { ...city, roadBridges: [] }, NOW = 1_800_000_000_000;

test('a city builds the bridge it has earned, one at a time, and nothing that stands moves', () => {
  assert.equal(withRoadBridges(plan, city, town, NOW).city, city, 'not before bridges are turned on');
  const { city: now, changes } = withRoadBridges(plan, on, town, NOW), [b] = now.roadBridges!;
  assert.equal(now.roadBridges!.length, 1); assert.equal(b!.since, NOW);
  assert.deepEqual(changes.map(c => c.kind), ['built']);
  const { roadBridges: _, kept, ...rest } = now, { roadBridges: __, kept: was, ...before } = on;
  assert.deepEqual(rest, before);
  const { cells } = roadBridgesOf(now.roadBridges!, plan.cols, terrainOf(viewOf(plan, city, town)), plan.seed)[0]!;
  assert.ok(cells.length && cells.every(i => kept.cells.includes(i)) && was.cells.every(i => kept.cells.includes(i)), 'its land is kept');
  // One more earned: the crew comes when the first is done.
  const more = { ...now, roadBridges: [] as NonNullable<typeof now.roadBridges> };
  assert.equal(withRoadBridges(plan, now, town, NOW + 1000).city, now, 'no more than it has earned');
  assert.equal(withRoadBridges(plan, { ...more, roadBridges: [{ ...b!, since: NOW }] }, { ...town, levels: { harbour: 0, districts: {}, ...town.levels, town: 9 } }, NOW + ROAD_BRIDGE * 500).changes.length, 0, 'the crew is still at the first');
  assert.equal(withRoadBridges(plan, on, { ...town, levels: { harbour: 0, districts: {}, ...town.levels, town: 0 } }, NOW).changes.length, 0, 'a village has earned none');
});

test('road bridges are turned on for the cities there are, and off again, and then all is as it was', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bridges-'));
  const read = () => { const db = openStore(storeFile(dir)); try { const w = worldOf(db, town.project)!; return { plan: loadPlan<CityPlan>(db, w.id), city: loadCity(db, w.id)! }; } finally { db.close(); } };
  const db = openStore(storeFile(dir)); settleWorld(db, town, plan, city); const { id } = worldOf(db, town.project)!; db.close();
  const was = read(), made = setRoadBridges(dir, true, () => town), then = read();
  assert.ok(fs.existsSync(made.backup));
  assert.deepEqual(made.worlds.map(w => w.bridges), [bridgesEarned(town.levels?.town ?? 0, plan.seed)]);
  assert.equal(then.city.roadBridges!.length, made.worlds[0]!.bridges); assert.ok(then.city.roadBridges!.every(b => !b.since), 'they stand there at once');
  assert.deepEqual(then.plan, was.plan); assert.deepEqual(then.city.sites, was.city.sites); assert.deepEqual(then.city.streets, was.city.streets);
  assert.deepEqual(setRoadBridges(dir, true, () => town).worlds, [], 'once is enough');
  setRoadBridges(dir, false, () => town);
  assert.deepEqual(read(), was);
  const past = openStore(storeFile(dir)); assert.deepEqual(eventsOf(past, id).map(e => e.kind).filter(k => k.startsWith('bridges')), ['bridges-on', 'bridges-off']); past.close();
  fs.rmSync(dir, { recursive: true });
});
