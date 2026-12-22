import assert from 'node:assert/strict';
import test from 'node:test';
import { stationKey, stationNames } from './stationNames.ts';

type Args = Parameters<typeof stationNames>;
const at = (kind: string, name: string | undefined, x: number, w = 2) => ({ kind, name, rect: { x, y: 0, w, h: 2 } });
const plan = (n = 5) => ({
  cols: 1000, seed: 7, district: new Int16Array(4000), districts: [{ zone: 'farmland' }],
  sites: [...Array.from({ length: n }, (_, k) => at('station', k ? 'Red ' + k : 'Central', k * 8)), at('harbour', undefined, 35, 4)],
}) as unknown as Args[0];
const names = (city: object, n?: number) => [...stationNames(plan(n), { sites: [], addresses: [], harbour: null, ...city } as unknown as Args[1])].sort(([a], [b]) => a - b).map(([, name]) => name);
const home = (folder: string, x: number) => ({ sites: [{ id: 'a', ...at('Office', '', x) }], addresses: [{ folder, site: 'a', how: 'own' }] });

test('every station has a name of its own, never a colour and a number, and always the same one', () => {
  const all = names({}, 90);
  assert.equal(new Set(all).size, 90);
  assert.equal(new Set(all.slice(1).map(n => n.split(' ')[0])).size, 89, 'no first word twice');
  assert.ok(all.slice(1).every(n => /^[A-Z][a-z]+ [A-Z][a-z]+$/.test(n)), all.join());
  assert.deepEqual(names({}, 90), all);
});

test('a landmark close by names the nearest station, a folder the one beside it', () => {
  assert.equal(names({ sites: [at('Stadium', '', 11, 4)] })[1], 'Stadium');
  assert.ok(!names({ sites: [{ ...at('Stadium', '', 11, 4), reserved: true }] }).includes('Stadium'), 'only its land');
  assert.equal(names({ harbour: {} })[4], 'Harbour');
  assert.match(names(home('client/bookings', 11))[1]!, /^Bookings /);
  assert.ok(!names(home('src', 11)).some(n => n.startsWith('Src')));
});

test('a name once given stays, whatever is built later', () => {
  const stations = { [stationKey({ x: 8, y: 0 })]: 'Barley End' };
  const all = names({ stations, sites: [at('Stadium', '', 11, 4)] });
  assert.equal(all[1], 'Barley End');
  assert.ok(all.filter(n => n.startsWith('Barley')).length === 1);
});
