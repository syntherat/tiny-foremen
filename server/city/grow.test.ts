import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withAvenues } from '../town/avenues.ts';
import { withHarbour } from '../town/planned.ts';
import { growTown } from '../town/grow.ts';
import { buildModernTown } from '../town/planned.ts';
import type { TownMap } from '../../shared/town.ts';
import { noWork, withLevels, type Work } from '../../shared/work.ts';
import { follow, placementOf } from './grow.ts';
import { rebuild, type City } from './rebuild/rebuild.ts';

const list = (folders: Record<string, number>) => Object.entries(folders).flatMap(([f, n]) => Array.from({ length: n }, (_, i) => (f ? f + '/' : '') + i + '.ts'));
const FILES = list({ '': 6, src: 20, docs: 5, server: 30, 'server/api': 4 });
const start = buildModernTown('/fixtures/Shape', FILES);
const first = rebuild(withLevels(start, noWork())), plan = first.plan;
const worked = (town: TownMap, folders: Record<string, number>, trips = 0): TownMap => {
  const work: Work = { folders, total: Object.values(folders).reduce((a, b) => a + b, 0), trips };
  return withAvenues(withHarbour(withLevels(town, work)));
};
const stays = (old: City, now: City, but: string[] = []) => {
  for (const s of old.sites) if (!but.includes(s.id)) assert.deepEqual(now.sites.find(x => x.id === s.id), s, s.id);
};

test('a saved city is put back exactly as it was placed', () => {
  const p = placementOf(plan, first.city), was = first.carried.city;
  const sorted = (m: Map<unknown, unknown>) => [...m].sort((a, b) => Number(a[0]) - Number(b[0]) || String(a[0]).localeCompare(String(b[0])));
  assert.deepEqual(p.zones, was.zones);
  for (const k of ['occupied', 'land', 'used', 'held'] as const) assert.deepEqual(sorted((p as never)[k]), sorted((was as never)[k]), k);
  for (const [id, s] of was.sites) assert.deepEqual([p.sites.get(id)!.rect, p.sites.get(id)!.door, p.sites.get(id)!.design.id], [s.rect, s.door, s.design.id]);
});

test('with nothing new, nothing changes', () => {
  const { city, changes } = follow(plan, first.city, start, FILES);
  assert.deepEqual(changes, []);
  assert.deepEqual(city, first.city);
});

test('a new folder gets an address and nothing else moves; removed, its land is free and its work kept', () => {
  const files = [...FILES, ...list({ tests: 8 })], town = growTown(start, files, false);
  const grown = follow(plan, first.city, town, files);
  stays(first.city, grown.city);
  const home = grown.city.addresses.find(a => a.folder === 'tests')!;
  assert.equal(home.how, 'own');
  assert.ok(grown.changes.some(c => c.kind === 'folder-added' && c.data.folder === 'tests'));
  const busy = follow(plan, grown.city, worked(town, { tests: 12 }), files);
  assert.equal(busy.city.addresses.find(a => a.folder === 'tests')!.level, 1);
  const back = follow(plan, busy.city, worked(growTown(town, FILES, false), { tests: 12 }), FILES);
  assert.ok(!back.city.addresses.some(a => a.folder === 'tests') && !back.city.sites.some(s => s.id === home.id));
  assert.deepEqual(back.city.elsewhere, [{ folder: 'tests', edits: 12 }]);
  // Back again: a new site number, and its level with it.
  const again = follow(plan, back.city, worked(town, { tests: 12 }), files).city.addresses.find(a => a.folder === 'tests')!;
  assert.notEqual(again.id, home.id);
  assert.deepEqual([again.edits, again.level], [12, 1]);
});

test('edits raise levels once, at the door they had, and never lower them', () => {
  const one = follow(plan, first.city, worked(start, { src: 45 }), FILES);
  const src = one.city.addresses.find(a => a.folder === 'src')!;
  assert.deepEqual([src.edits, src.level, src.history.map(h => h.level)], [45, 2, [0, 1, 2]]);
  assert.equal(one.changes.filter(c => c.kind === 'level-up').length, 2);
  stays(first.city, one.city, [src.id]);
  assert.equal(one.city.sites.find(s => s.id === src.id)!.door, first.city.sites.find(s => s.id === src.id)!.door);
  assert.equal(follow(plan, one.city, worked(start, { src: 45 }), FILES).changes.length, 0, 'the same work again earns nothing');
  const over = follow(plan, one.city, start, FILES).city;
  assert.deepEqual([over.work.total, over.addresses.find(a => a.folder === 'src')!.level], [45, 2], 'a count started over takes nothing away');
});

test('step by step or all at once, the work is the same; the harbour and streets are earned', () => {
  let city = first.city;
  for (const n of [5, 60, 200, 700, 1600]) {
    const before = city;
    city = follow(plan, city, worked(start, { src: n, server: n }, 5), FILES).city;
    const src = city.addresses.filter(a => ['src', 'server'].includes(a.folder)).map(a => a.id);
    stays(before, city, [...src, ...city.parking.flatMap(l => [l.building, l.lot])]);
    for (const d of before.districts) assert.ok((city.districts.find(x => x.id === d.id)?.level ?? 0) >= d.level);
  }
  const once = follow(plan, first.city, worked(start, { src: 1600, server: 1600 }, 5), FILES).city;
  assert.deepEqual(city.addresses.map(a => [a.folder, a.edits, a.level]), once.addresses.map(a => [a.folder, a.edits, a.level]));
  assert.ok(city.harbour || city.unplaced.some(u => u.what === 'Harbour'));
});

test('a busy workplace gets parking where there is room, and keeps it', () => {
  const files = list({ '': 8, src: 40, scripts: 5, client: 2, docs: 4, server: 50 }), town = buildModernTown('/fixtures/Harbour', files), r = rebuild(town);
  assert.equal(r.city.parking.length, 0, 'none before any work');
  const one = follow(r.plan, r.city, worked(town, { '': 5, scripts: 5, src: 5 }), files).city;
  assert.ok(one.parking.length > 0);
  const two = follow(r.plan, one, worked(town, { '': 50, scripts: 50, src: 50 }), files).city;
  for (const l of one.parking) assert.deepEqual(two.parking.find(x => x.building === l.building), l);
});

test('a root file builds the hall on the land kept for it, and losing it keeps the land', () => {
  const files = list({ src: 20, docs: 5 }), town = buildModernTown('/fixtures/Noroot', files), r = rebuild(town);
  assert.ok(r.city.sites.find(s => s.id === 'hall')!.reserved);
  const more = [...files, 'README.md'], up = follow(r.plan, r.city, growTown(town, more, false), more).city;
  assert.equal(up.addresses.find(a => !a.folder)!.site, 'hall');
  assert.ok(!up.sites.find(s => s.id === 'hall')!.reserved);
  assert.ok(follow(r.plan, up, town, files).city.sites.find(s => s.id === 'hall')!.reserved);
});
