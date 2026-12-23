import assert from 'node:assert/strict';
import test from 'node:test';
import { capacityOf } from './capacity.ts';
import { STYLES } from './designRules.ts';
import { GIVES, PASSES, totalOf, utilitiesOf, utilityDesign, utilityNeeds, VILLAGE, type PlacedAt } from './utilities.ts';

const home = { x: 0, y: 0 }, none = new Map<number, number>();
const flats = (n: number, district: number, x: number): PlacedAt[] => Array.from({ length: n }, (_, i) => ({ id: `${district}-${i}`, kind: 'Apartments', area: 6, level: 2, district, at: { x, y: 0 } }));
const one = (kind: string, x: number, district = 0): PlacedAt => ({ id: kind + x, kind, area: 4, level: 0, district, at: { x, y: 0 } });

test('a district uses more with more homes and jobs, with industry, and as it rises', () => {
  const use = (places: PlacedAt[], levels = none) => utilitiesOf(places, levels, 0, home)[0]!;
  const few = use(flats(2, 0, 0)), more = use(flats(4, 0, 0)), { residents, jobs } = capacityOf('Apartments', 6, 2);
  assert.equal(few.power.uses, 2 * (residents + jobs));
  assert.equal(more.water.uses, 2 * few.water.uses);
  assert.ok(use(flats(2, 0, 0), new Map([[0, 3]])).power.uses > few.power.uses * 1.25);
  const factory = capacityOf('Factory', 4, 0).jobs, shop = capacityOf('Shop', 4, 0).jobs;
  assert.ok(use([one('Factory', 0)]).power.uses / factory > 2 * use([one('Shop', 0)]).power.uses / shop);
});

test('a village needs no works; a town does, and the districts furthest off run short first', () => {
  const village = flats(2, 0, 0);
  assert.deepEqual(utilityNeeds(utilitiesOf(village, none, 0, home), village, 0), []);
  const town = [...flats(6, 0, 0), ...flats(6, 1, 30)], uses = utilitiesOf(town, none, 0, home);
  assert.equal(totalOf(uses, 'water').gets, VILLAGE);
  assert.ok(uses[0]!.water.gets > uses[1]!.water.gets);
  assert.deepEqual(utilityNeeds(uses, town, 0).map(d => d.need).sort(), ['power', 'recycling', 'water']);
});

test('its works end that; more power than one station passes on takes substations, up to what it makes', () => {
  const town = [...flats(20, 0, 0), ...flats(20, 1, 30)], works = [one('Power station', 10), one('Water works', 12), one('Recycling centre', 14)];
  const uses = utilitiesOf([...town, ...works], none, 2, home), needs = utilityNeeds(uses, [...town, ...works], 2);
  assert.ok(uses.every(d => d.water.gets === d.water.uses && d.recycling.gets === d.recycling.uses));
  assert.equal(Math.round(totalOf(uses, 'power').gets), VILLAGE + PASSES[2]);
  assert.deepEqual(needs.map(d => d.need), ['substations']);
  const all = [...town, ...works, one('Substation', 30, 1), one('Substation', 31, 1)];
  assert.deepEqual(utilityNeeds(utilitiesOf(all, none, 2, home), all, 2), []);
  // At its first level the station itself is the limit: no substation helps, the next level does.
  const big = [...flats(90, 0, 0), ...works, ...Array.from({ length: 9 }, (_, i) => one('Substation', i))];
  assert.equal(Math.round(totalOf(utilitiesOf(big, none, 0, home), 'power').gets), VILLAGE + GIVES.power[0]!);
  assert.deepEqual(utilityNeeds(utilitiesOf(big, none, 0, home), big, 0), []);
});

test('nobody gets more than they use, and nothing is handed out twice', () => {
  const uses = utilitiesOf([...flats(9, 0, 0), ...flats(3, 1, 9), ...flats(12, 2, 40), one('Hospital', 20, -1), one('Water works', 5, -1)], none, 1, home);
  assert.deepEqual(uses.map(d => d.id), [0, 1, 2], 'a big site counts with a district near it');
  for (const s of ['power', 'water', 'recycling'] as const) assert.ok(uses.every(d => d[s].gets >= 0 && d[s].gets <= d[s].uses + 1e-9));
  assert.ok(totalOf(uses, 'water').gets <= VILLAGE + GIVES.water[1]! + 1e-6);
});

test('every style of city has a look of its own for each', () => {
  for (const kind of ['Power station', 'Water works', 'Recycling centre', 'Substation']) {
    const looks = STYLES.map(s => { const d = utilityDesign(kind, { dominant: s, complement: 'green' }, 1); assert.ok(d.primary === s || d.secondary.includes(s), `${kind}, ${s}`); return d.id; });
    assert.equal(new Set(looks).size, 3);
  }
});
