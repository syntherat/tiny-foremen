import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridged, crowded, fixture, today } from '../../../scripts/migration/fixtures.ts';
import type { TownMap } from '../../../shared/town.ts';
import { HOME_GROW } from '../../../shared/city/cityPlan.ts';
import { sceneryOf } from '../../../shared/city/scenery.ts';
import { Walking } from '../../../shared/city/walking.ts';
import { terrainOf } from '../../../shared/terrain.ts';
import { viewOf } from '../view.ts';
import { checkCity } from '../rebuild/check.ts';
import { rebuild } from '../rebuild/rebuild.ts';
import { support } from '../support.ts';
import { offTrack, onTrack, rehomed } from './offTrack.ts';
import { relay } from './relay.ts';

// As a new project gets its city (worker.ts), with a short search, which leaves more to put right.
function begun(town: TownMap) {
  const { plan, city } = rebuild(town), laid = relay(plan, support(plan, city).city, town, 1);
  return { plan: laid.plan, before: laid.city, city: offTrack(laid.plan, laid.city, town) };
}
const middling = () => fixture('Elm', { '': [8, 150], src: [40, 155], lib: [20, 60], docs: [4, 10], server: [50, 170], 'src/a': [6, 30], 'src/b': [9, 80] }, 5);

for (const [name, town] of [['a middling project', middling()], ['a crowded one', crowded()], ['one that fills its islands', bridged()]] as const) {
  test(`${name}: no building of a new city touches the track or its gravel, then or after more work`, () => {
    const { plan, before, city } = begun(today(town));
    assert.ok(plan.laid);
    assert.deepEqual(onTrack(plan, city).map(s => s.name), []);
    assert.ok(city.sites.length >= before.sites.length, 'none is lost');
    assert.ok(plan.home! >= HOME_GROW); // wider still with its airport's land
    // Everybody can walk from the hall to every building, both ways.
    const view = viewOf(plan, city, town), walking = new Walking(view, sceneryOf(view, terrainOf(view))), hall = walking.door(view.sites[0]!);
    for (const s of view.sites) assert.ok(walking.route(hall, walking.door(s)) && walking.route(walking.door(s), hall), `${s.id} can be reached`);
    assert.equal(new Set(city.sites.map(s => s.id)).size, city.sites.length);
    checkCity(plan, city, { folders: new Set(town.buildings.map(b => b.folder)), edits: town.work?.folders ?? {} });
    assert.deepEqual(onTrack(plan, support(plan, city, city.work.total + 1500).city).map(s => s.name), []);
    // A saved city keeps every folder's building where it is, and only homes and shops on the track are built again.
    const moved = rehomed(plan, before), home = (s: { id: string }) => s.id.startsWith('support-');
    assert.deepEqual(onTrack(plan, moved).filter(home).map(s => s.id), []);
    assert.deepEqual(moved.sites.filter(s => !home(s)), before.sites.filter(s => !home(s)));
    const numbers = moved.sites.filter(s => /^support-\d+$/.test(s.id)).map(s => Number(s.id.slice(8)));
    assert.deepEqual(numbers.sort((a, b) => a - b), numbers.map((_, i) => i + 1), 'no gap in their numbers');
    assert.ok(numbers.length >= before.sites.filter(s => /^support-\d+$/.test(s.id)).length - 2, 'as many as there is room for');
    checkCity(plan, moved, { folders: new Set(town.buildings.map(b => b.folder)), edits: town.work?.folders ?? {} });
  });
}
