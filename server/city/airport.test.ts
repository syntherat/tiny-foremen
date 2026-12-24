import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { crowded, small, today } from '../../scripts/migration/fixtures.ts';
import { cells } from '../../shared/city/siteFit.ts';
import { placedAt } from '../../shared/city/airportSite.ts';
import { planWorld } from '../../shared/city/planWorld.ts';
import { terrainOf, type Terrain } from '../../shared/terrain.ts';
import { setAirports, withAirportLand, withAirportLevel } from './airport.ts';
import { loadCity } from './persistence/cities.ts';
import { openStore, storeFile } from './persistence/store.ts';
import { loadPlan, worldOf } from './persistence/worlds.ts';
import { rebuild } from './rebuild/rebuild.ts';
import { withAirport } from './spread.ts';
import { support } from './support.ts';
import { settleWorld } from './switch.ts';

const flat = (t: Terrain, x: number, y: number) => !t.isWater(x, y);

for (const [name, town] of [['an older city', small()], ['a bigger one', crowded()], ['a new one', today(small())]] as const) test(`${name}: land for the biggest airport, and nothing that stands moves`, () => {
  const { plan, city: bare } = rebuild(town), city = support(plan, bare).city, kept = withAirportLand(plan, city), site = kept.airport!;
  assert.ok(site, 'there is room');
  assert.deepEqual([kept.sites, kept.addresses, kept.streets], [city.sites, city.addresses, city.streets]);
  const wide = withAirport(plan, site), was = terrainOf(planWorld(plan)), now = terrainOf(planWorld(wide)), own = placedAt(site).land(plan.cols), { width, height } = planWorld(plan);
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) if (flat(was, x, y)) assert.ok(flat(now, x, y), `land at ${x},${y} stays land`);
  for (const i of own) for (const [a, b] of [[0, 0], [2, 2], [1, 1]] as const) assert.ok(flat(now, i % plan.cols * 3 + a, Math.floor(i / plan.cols) * 3 + b), 'its field is dry');
  const stands = new Set(city.sites.flatMap(s => cells(s.rect, plan.cols))); assert.ok(!own.some(i => stands.has(i)));
  // A big project has a proper one at once. A small one's opens with its first flight, and its street with it. Whatever is built later keeps off its field and from under its planes.
  assert.equal(withAirportLevel(plan, { ...kept, work: { ...kept.work, total: 0, flights: 0 } }).city.airport!.level, name === 'a bigger one' ? 2 : 0, 'only size opens one without a flight');
  const opened = withAirportLevel(plan, { ...kept, work: { ...kept.work, flights: 1 } }).city;
  assert.ok(opened.airport!.level >= 1 && site.way.every(i => opened.streets.built.includes(i)));
  const low = new Set([...withAirport(plan, site).low!, ...own]), grown = support(plan, opened, opened.work.total + 2500).city, had = new Set(opened.sites.map(s => s.id)), fresh = grown.sites.filter(s => !had.has(s.id));
  assert.ok(fresh.length > 3); for (const s of fresh) assert.ok(!cells(s.rect, plan.cols).some(i => low.has(i)), `${s.id} is not under the planes`);
});

test('airports are turned on for the cities there are, and off again, and then all is as it was', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'airport-')), town = small();
  const read = () => { const db = openStore(storeFile(dir)); try { const w = worldOf(db, town.project)!; return { plan: loadPlan(db, w.id), city: loadCity(db, w.id)! }; } finally { db.close(); } };
  const db = openStore(storeFile(dir)), { plan, city } = rebuild(town); settleWorld(db, town, plan, city); db.close();
  const was = read(), on = setAirports(dir, true);
  assert.ok(fs.existsSync(on.backup) && on.worlds.length === 1 && on.worlds[0]!.land);
  assert.ok(read().city.airport); assert.deepEqual(read().plan, was.plan);
  assert.deepEqual(setAirports(dir, true).worlds, [], 'once is enough');
  setAirports(dir, false);
  assert.deepEqual(read(), was);
  fs.rmSync(dir, { recursive: true });
});
