import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crowded, developed, small } from '../../scripts/migration/fixtures.ts';
import { CAPACITY, capacityOf } from '../../shared/city/capacity.ts';
import { catalogue } from '../../shared/city/catalogue.ts';
import { populationOf } from '../../shared/city/population.ts';
import { bedCells } from '../../shared/city/drawnTrack.ts';
import { cells } from '../../shared/city/siteFit.ts';
import { checkCity } from './rebuild/check.ts';
import { rebuild } from './rebuild/rebuild.ts';
import { EDITS_EACH, keptForFolders, peopleOf, support } from './support.ts';
import { placementOf } from './grow.ts';
import { levelFor, TOWN_STEPS } from '../../shared/work.ts';

test('every kind of building has a capacity, inside its range at every size and level', () => {
  assert.deepEqual(Object.keys(CAPACITY).sort(), [...new Set(catalogue.map(d => d.kind))].sort());
  for (const d of catalogue) {
    const c = CAPACITY[d.kind]!, all = [0, 1, 2, 3, 4].map(l => capacityOf(d.kind, d.width * d.depth, l));
    for (const [i, x] of all.entries()) {
      if (c.jobs) assert.ok(x.jobs >= c.jobs[0] && x.jobs <= c.jobs[1], d.id);
      if (c.residents) assert.ok(x.residents >= c.residents[0] && x.residents <= c.residents[1], d.id);
      if (i) assert.ok(x.jobs >= all[i - 1]!.jobs && x.residents >= all[i - 1]!.residents, d.id);
    }
  }
});

test('jobs without workers are filled by commuters, and the districts add up', () => {
  const p = populationOf([{ id: 'a', kind: 'Office', area: 9, level: 0, district: 1 }, { id: 'b', kind: 'Apartments', area: 6, level: 0, district: 2 }]);
  assert.equal(p.commuters, p.jobs - p.workers);
  assert.equal(p.districts.reduce((n, d) => n + d.residents, 0), p.residents);
  assert.equal(p.districts.reduce((n, d) => n + d.jobs, 0), p.jobs);
  assert.deepEqual(populationOf([]).demand.map(d => d.score), [0, 0, 0, 0, 0, 0, 0]);
});

for (const [name, town] of [['a mid-sized', developed()], ['a full', crowded()]] as const) test(name + ' city builds only what edits earned, keeps every rule and moves nothing', () => {
  const { plan, city } = rebuild(town), bed = bedCells(plan), folders = new Set(town.buildings.map(b => b.folder)), saved = structuredClone(city);
  assert.equal(support(plan, city, EDITS_EACH - 1).built.length, 0);
  let now = city;
  for (const edits of [50, 51, 300, town.work!.total]) {
    const { city: next, built } = support(plan, now, edits);
    assert.ok(next.sites.filter(s => s.use === 'support').length <= Math.floor(edits / EDITS_EACH));
    assert.deepEqual(next.sites.slice(0, now.sites.length), now.sites, 'nothing already built changes');
    assert.equal(next.sites.length, now.sites.length + built.length);
    checkCity(plan, next, { folders, edits: town.work!.folders });
    assert.equal(support(plan, next, edits).built.length, 0, 'the same work never builds twice');
    assert.ok(next.sites.slice(now.sites.length).every(s => !cells(s.rect, plan.cols).some(i => bed.has(i))), 'nothing new on the gravel under the track');
    now = next;
  }
  assert.ok(now.sites.length > city.sites.length);
  assert.deepEqual(city, saved, 'the city given is not changed');
  assert.deepEqual(support(plan, city), support(plan, city), 'the same city always builds the same');
  assert.ok(peopleOf(now).residents > peopleOf(city).residents);
  const work = ['downtown', 'commercial', 'industrial', 'village'];
  const free = (c: typeof city) => placementOf(plan, c).freeLots(l => work.includes(l.zone));
  // A small city keeps plots for them; a grown one, room to build beside its streets.
  const grown = levelFor(town.work!.total, TOWN_STEPS) >= 2, left = (c: typeof city) => grown ? placementOf(plan, c).roomIn(['downtown', 'commercial', 'industrial', 'village']) : free(c);
  assert.ok(left(now) >= Math.min(left(city), keptForFolders(city)), 'folders keep land to work on');
});

test('no edits, no supporting buildings', () => {
  const town = small(), { plan, city } = rebuild(town);
  assert.equal(town.work!.total, 0);
  assert.equal(support(plan, city).built.length, 0);
});

test('a supporting building comes with its street', () => {
  const town = crowded(), { plan, city } = rebuild(town), grown = support(plan, city).city, on = new Set(grown.streets.built);
  assert.ok(grown.sites.length > city.sites.length);
  for (const s of grown.sites) assert.ok(on.has(s.door), s.id);
  assert.ok(city.streets.built.every(i => on.has(i)));
});
