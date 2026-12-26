import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixture, today } from '../../scripts/migration/fixtures.ts';
import { Lanes } from '../../shared/city/lanes.ts';
import { placesOf } from '../../shared/city/parking.ts';
import { sceneryOf } from '../../shared/city/scenery.ts';
import { ofStadium } from '../../shared/city/stadiumGround.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { firstCity } from './first.ts';
import { follow } from './grow.ts';
import { offTrack } from './railway/offTrack.ts';
import { relay } from './railway/relay.ts';
import { viewBeforeRailway, viewOf } from './view.ts';

test('a big project: every folder finds land, also those that come later, and the street round the stadium is whole', () => {
  const work: Record<string, [number, number]> = { '': [8, 4000], src: [40, 4000] };
  for (let i = 1; i <= 20; i++) work['src/a' + i] = [4, 300];
  const town = today(fixture('Rowan', work, 40));
  // 250 folders the old town never had.
  const files = [...town.buildings.flatMap(b => b.desks.map(d => d.file)), ...Array.from({ length: 250 }, (_, i) => `src/more/n${i}/x.ts`)];
  const { plan: draft, city: first } = firstCity(town, files, true), laid = relay(draft, first, town, 1), plan = laid.plan, city = offTrack(plan, laid.city, town, files);
  assert.equal(city.addresses.length, 272);
  assert.deepEqual(city.addresses.filter(a => a.how === 'parent').map(a => a.folder), []);
  assert.ok(city.sites.filter(s => s.use === 'support').length > 500, 'and there are homes');

  // The page shows the city before its railway (worker.ts): no track in it yet. When it comes, only what is in its way moves.
  const early = viewBeforeRailway(draft, first, town), at = (s: { rect: object }) => Object.values(s.rect).join(), movedIn = (c: typeof city) => { const now = new Set(c.sites.map(at)); return early.sites.filter(s => !now.has(at(s))).length; };
  assert.ok(plan.lines.length && early.unlaid && !early.lines.length && !early.stations.length && !early.rail.some(Boolean));
  assert.equal(movedIn(laid.city), 0);
  assert.ok(movedIn(city) <= early.sites.length / 100, `${movedIn(city)} of ${early.sites.length} buildings move`);

  const later = follow(plan, city, town, [...files, ...Array.from({ length: 30 }, (_, i) => `later/n${i}/x.ts`)]).city.addresses.filter(a => a.folder.startsWith('later/'));
  assert.deepEqual(later.filter(a => a.how !== 'own').map(a => a.folder), [], 'homes leave land for folders to come');

  const { x, y, w, h } = plan.sites.find(s => s.kind === 'stadium')!.rect, built = new Set(city.streets.built);
  assert.ok(city.sites.some(s => s.kind === 'Stadium'));
  const view = viewOf(plan, city, town), scenery = sceneryOf(view, terrainOf(view)), parks = placesOf(view, scenery, new Lanes(view, scenery)).filter(p => ofStadium(p.id));
  assert.equal(parks.length, 4);
  for (const p of parks) assert.ok(p.spaces.every(s => s.in && s.out), `${p.id}: cars can get to every space`);
  for (let b = y - 1; b <= y + h; b++) for (let a = x - 1; a <= x + w; a++) if (a < x || a >= x + w || b < y || b >= y + h) assert.ok(built.has(b * plan.cols + a), `a street at ${a},${b}`);
});
