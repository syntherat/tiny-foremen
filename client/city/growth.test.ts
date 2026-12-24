import assert from 'node:assert/strict';
import test from 'node:test';
import { small } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { sceneryOf } from '../../shared/city/scenery.ts';
import { seaBridgeKey, type SeaBridge } from '../../shared/city/seaBridges.ts';
import { isHouse, pieceKey } from '../../shared/city/stations.ts';
import { Terrain } from '../../shared/terrain.ts';
import { Growth, looksOf } from './growth.ts';

const town = small(), { plan, city } = rebuild(town), v = viewOf(plan, city, town), s = sceneryOf(v, new Terrain(v.world, v.width, v.height));

test('nothing goes up unless the city changed', () => {
  const g = new Growth();
  g.add(v, v, s, s, 0);
  assert.equal(g.works.size, 0);
  assert.equal(looksOf(v), looksOf(structuredClone(v)));
});

test('a station that changes gets a crew, and the old one stands meanwhile', () => {
  const g = new Growth(), house = s.stations.find(p => isHouse(p.id))!, id = pieceKey(house), old = { ...house, id: 'station-vault-a-wood-hall' };
  const before = { ...s, stations: s.stations.map(p => p === house ? old : p) };
  g.add(v, v, before, s, 0);
  assert.deepEqual([...g.works.values()].map(w => [w.id, w.kind, w.station?.was?.id]), [[id, 'upgrade', old.id]]);
  assert.deepEqual(g.finished(1e6).map(w => w.id), [id]);
});

test('a sea bridge of a new kind gets a crew, with the old one standing meanwhile', () => {
  const g = new Growth(), line = Array.from({ length: 100 }, (_, i) => ({ x: i / 2, y: 5 })), was: SeaBridge = { line, long: 47, tracks: [{ off: 0, double: false }], half: 0.5, kind: 'timber', form: 0, paint: 1 }, now: SeaBridge = { ...was, kind: 'truss' };
  g.add(v, v, { ...s, seaBridges: [was] }, { ...s, seaBridges: [now] }, 0);
  assert.deepEqual([...g.works.values()].map(w => [w.id, w.kind, w.span?.was?.kind]), [[seaBridgeKey(now), 'upgrade', 'timber']]);
  const same = new Growth();
  same.add(v, v, { ...s, seaBridges: [now] }, { ...s, seaBridges: [now] }, 0);
  assert.equal(same.works.size, 0);
});

test('a new building and a level each get a crew, once', () => {
  const g = new Growth(), site = v.sites.find(x => x.use === 'folder')!;
  const before = { ...v, sites: v.sites.filter(x => x !== site) }, higher = { ...v, sites: v.sites.map(x => x === site ? { ...x, level: x.level + 1 } : x) };
  g.add(before, v, s, s, 0);
  assert.deepEqual([...g.works.values()].map(w => [w.id, w.kind]), [[site.id, 'new']]);
  g.add(before, v, s, s, 0);
  assert.equal(g.works.size, 1);
  assert.deepEqual(g.finished(1e6).map(w => w.id), [site.id]);
  g.add(v, higher, s, s, 1e6);
  assert.deepEqual([...g.works.values()].map(w => [w.id, w.kind, w.was?.level]), [[site.id, 'upgrade', site.level]]);
});

test('a car park whose road is paved gets a crew, and one whose road stays does not', () => {
  const rect = { x: 6, y: 3, w: 9, h: 6 }, lot = { id: 'lot0', turn: 0, x: 10.5, y: 6, rect }, road = (surface: 'gravel' | 'asphalt') => [{ cx: 3, cy: 3, links: new Set(['E', 'W']), level: 0, surface, wet: false, props: [], piece: { id: surface === 'gravel' ? 'made-gravel-straight' : 'roads-road-straight', turn: 0 } }] as unknown as typeof s.streets;
  const dirt = { ...s, stations: [lot], streets: road('gravel') }, paved = { ...s, stations: [lot], streets: road('asphalt') }, id = pieceKey(lot);
  const g = new Growth();
  g.add(v, v, dirt, paved, 0);
  const w = g.works.get(id);
  assert.deepEqual([w?.kind, w?.station?.was?.id, w?.old === dirt], ['upgrade', 'lot0', true]);
  const same = new Growth();
  same.add(v, v, dirt, { ...dirt }, 0);
  assert.equal(same.works.size, 0);
});

test('a large project goes on by the clock, after a reload too, and is finished once', () => {
  const site = v.sites.find(x => x.use === 'folder')!, big = (since: number) => ({ ...v, sites: v.sites.map(x => x === site ? { ...x, design: 'tower', since } : x) });
  const g = new Growth(), half = big(Date.now() - 5 * 60e3);
  g.resume(half);
  const w = g.works.get(site.id)!;
  assert.deepEqual([w.kind, w.seconds, Math.round(g.progress(w, 0) * 100)], ['new', 600, 50]);
  g.add(half, half, s, s, 0);
  assert.equal(g.works.size, 1);
  const done = new Growth();
  done.resume(big(Date.now() - 11 * 60e3));
  assert.equal(done.works.size, 0);
  const seen = new Growth();
  seen.add(v, big(Date.now()), s, s, 0);
  assert.deepEqual([...seen.works.values()].map(q => [q.id, q.kind, q.was?.design, q.seconds]), [[site.id, 'upgrade', site.design, 600]]);
});
