import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crowded, developed, small } from '../../scripts/migration/fixtures.ts';
import { RULES } from '../../shared/city/cityPlan.ts';
import { FARM, supplyOf } from '../../shared/city/goods.ts';
import { checkCity } from './rebuild/check.ts';
import { rebuild } from './rebuild/rebuild.ts';
import { gap } from './supply.ts';
import { earnedBy, peopleOf, placesOf, support, withGoods } from './support.ts';

const places = (kinds: Record<string, number>) => Object.entries(kinds).flatMap(([kind, n]) => Array.from({ length: n }, () => ({ kind })));
const needs = (kinds: Record<string, number>, residents: number) => Object.fromEntries(supplyOf(places(kinds), { residents }).filter(d => d.score > 0).map(d => [d.need, d.wanted]));

test('a village wants a farm, then a food plant; a town wants more, and workshops spare it a factory', () => {
  assert.deepEqual(needs({}, 40), {});
  assert.deepEqual(needs({}, 150), { farms: 4 });
  assert.deepEqual(needs({ Farmhouse: 1, Barn: 1, Silo: 1, Greenhouse: 1 }, 150), { foodPlants: 1 });
  assert.deepEqual(needs({}, 9000), { foodPlants: 2, farms: 32, warehouses: 2, factories: 2 });
  assert.ok(!('factories' in needs({ 'Workshop or garage': 60 }, 9000)));
});

for (const [name, town] of [['a mid-sized', developed()], ['a full', crowded()]] as const) {
  const { plan, city: first } = rebuild(town), city = support(plan, first).city, folders = new Set(town.buildings.map(b => b.folder));

  test(name + ' city builds no farm or food plant until they are turned on', () => {
    assert.ok(!city.sites.some(s => s.kind === 'Food plant' || (FARM as readonly string[]).includes(s.kind)));
    assert.equal(city.goods, undefined);
  });

  test(name + ' city gets its first farms and industry at once, whole, and nothing that stands moves', () => {
    const was = structuredClone(city), { city: now, built } = withGoods(plan, city);
    assert.deepEqual(city, was, 'the city given is not changed');
    assert.ok(built.length);
    assert.deepEqual(now.sites.slice(0, city.sites.length), city.sites);
    assert.deepEqual(now.addresses, city.addresses);
    checkCity(plan, now, { folders, edits: town.work!.folders });
    for (const s of now.sites.slice(city.sites.length)) assert.ok(now.streets.built.includes(s.door), s.id + ' has its street');
    const houses = now.sites.filter(s => s.kind === 'Farmhouse'), homes = now.sites.filter(s => ['House', 'Villa', 'Apartments', 'Mixed use'].includes(s.kind));
    assert.ok(houses.length);
    for (const s of now.sites) {
      if (['Barn', 'Silo', 'Greenhouse'].includes(s.kind)) assert.ok(houses.some(h => gap(h.rect, s.rect) <= 7), s.id + ' belongs to a farm');
      if (s.kind === 'Food plant') for (const h of homes) assert.ok(gap(h.rect, s.rect) > RULES.industryFromHomes, s.id + ' keeps away from homes');
    }
    assert.equal(withGoods(plan, now).built.length, 0, 'asked again, it has them');
    assert.ok(supplyOf(placesOf(now), peopleOf(now)).filter(d => d.need === 'farms').every(d => d.have > 0));
  });

  test(name + ' city goes on earning after what it was given', () => {
    const { city: now } = withGoods(plan, city), count = now.sites.filter(s => s.use === 'support').length;
    assert.ok(now.goods!.given >= 0);
    assert.ok(count <= earnedBy(now), 'what it was given is written down');
    if (now.goods!.given) assert.equal(count, earnedBy(now), 'and no more than that');
    assert.equal(earnedBy(now, now.work.total + 10), earnedBy(now) + 1);
  });
}

test('a project nobody has worked on gets nothing before it has people', () => {
  const { plan, city } = rebuild(small());
  const { built } = withGoods(plan, city);
  if (peopleOf(city).residents < 100) assert.deepEqual(built.map(b => b.kind), []);
});
