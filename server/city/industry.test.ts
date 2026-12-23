import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridged, crowded, developed } from '../../scripts/migration/fixtures.ts';
import { withBays } from './bays.ts';
import { keepingBays, withIndustry } from './industry.ts';
import { rebuild } from './rebuild/rebuild.ts';
import { support } from './support.ts';

for (const make of [developed, crowded, bridged]) test(`${make.name}: farms and industry come, and every building and kerb bay keeps its place`, () => {
  const town = make(), { plan, city: first } = rebuild(town), city = withBays(plan, support(plan, first).city, town), was = structuredClone(city);
  const { city: now, built } = withIndustry(plan, city, town), have = new Set(now.bays!.map(b => `${b.cell}/${b.side}/${b.use}`));
  assert.deepEqual(city, was, 'the city given is not changed');
  assert.ok(built.length > 0);
  assert.deepEqual(now.sites.slice(0, city.sites.length), city.sites);
  assert.deepEqual(city.bays!.filter(b => !have.has(`${b.cell}/${b.side}/${b.use}`)), []);
});

test('the buildings it earns later keep every kerb bay too', () => {
  const town = crowded(), { plan, city: first } = rebuild(town), start = withBays(plan, support(plan, first).city, town);
  let city = withIndustry(plan, start, town).city;
  for (const more of [200, 600]) {
    const { city: now, built } = keepingBays(plan, city, town, avoid => support(plan, city, city.work.total + more, undefined, avoid)), have = new Set(now.bays!.map(b => `${b.cell}/${b.side}/${b.use}`));
    assert.ok(built.length > 0);
    assert.deepEqual(city.bays!.filter(b => !have.has(`${b.cell}/${b.side}/${b.use}`)), []);
    city = now;
  }
});
