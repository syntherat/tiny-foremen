import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crowded, developed } from '../../scripts/migration/fixtures.ts';
import { spotsOf } from '../../shared/city/hydrants.ts';
import { sceneryOf } from '../../shared/city/scenery.ts';
import { CARE, reached, servicesOf } from '../../shared/city/services.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { withBays } from './bays.ts';
import { hydrantsFor, withHydrants } from './hydrants.ts';
import { withServices } from './industry.ts';
import { rebuild, type City } from './rebuild/rebuild.ts';
import { support } from './support.ts';
import { viewOf } from './view.ts';

const count = (c: City, kind: string) => c.sites.filter(s => s.kind === kind).length;

for (const [name, make] of [['a mid-sized', developed], ['a full', crowded]] as const) {
  const town = make(), { plan, city: first } = rebuild(town), city = withBays(plan, support(plan, first).city, town), { city: now } = withServices(plan, city, town);

  test(name + ' city: police and fire within two minutes of nearly everybody', () => {
    assert.equal(count(city, CARE.fire) + count(city, CARE.police), 0, 'none before they are turned on');
    assert.ok(count(now, CARE.fire) && count(now, CARE.police));
    const s = servicesOf(viewOf(plan, now, town));
    for (const tab of ['fire', 'police'] as const) assert.ok(reached(s, tab, 'good', 'part') > 0.75, `${tab}: ${reached(s, tab, 'good', 'part')}`);
  });

  test(name + ' city has no hydrant before its first fire station', () => {
    assert.equal(city.hydrants, undefined);
    assert.equal(withHydrants(plan, city, town, 50), city);
    assert.ok(now.hydrants!.length > 0);
  });

  test(name + ' city: its hydrants stay, and more come with the work', () => {
    const later = { ...now, work: { ...now.work, total: now.work.total + 20 } }, n = hydrantsFor(now, later), more = withHydrants(plan, now, town, n), all = withHydrants(plan, now, town, 5000);
    assert.equal(n, 20);
    assert.deepEqual(more.hydrants!.slice(0, now.hydrants!.length), now.hydrants);
    assert.equal(more.hydrants!.length, Math.min(all.hydrants!.length, now.hydrants!.length + n));
    assert.deepEqual(withHydrants(plan, all, town, 5000).hydrants, all.hydrants, 'and then there are enough');
    const view = viewOf(plan, all, town), plain = { ...view }; delete plain.hydrants;
    const scenery = sceneryOf(view, terrainOf(view)), spots = spotsOf(plain, sceneryOf(plain, terrainOf(plain)));
    assert.equal(scenery.streets.flatMap(s => s.props).filter(p => p.id === 'made-fire-hydrant').length, all.hydrants!.length, 'each is drawn');
    const doors = new Map(view.sites.map(s => [s.door + s.front, s])), across = { N: 'S', S: 'N', E: 'W', W: 'E' } as const, at = (i: number) => [i % view.cols, Math.floor(i / view.cols)] as const;
    for (const [k, h] of all.hydrants!.entries()) {
      assert.ok(spots.get(h.cell)?.includes(h.side));
      assert.ok(!doors.has(h.cell + across[h.side]), 'not in front of a door');
      for (const o of all.hydrants!.slice(0, k)) assert.ok(Math.hypot(at(o.cell)[0] - at(h.cell)[0], at(o.cell)[1] - at(h.cell)[1]) >= 7, 'nor close to another');
    }
  });
}
