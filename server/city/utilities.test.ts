import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crowded, developed } from '../../scripts/migration/fixtures.ts';
import { drawnTrack } from '../../shared/city/drawnTrack.ts';
import { cells } from '../../shared/city/siteFit.ts';
import { CARE } from '../../shared/city/services.ts';
import { SERVICES, totalOf, WORKS } from '../../shared/city/utilities.ts';
import { withBays } from './bays.ts';
import { withServices } from './industry.ts';
import { checkCity } from './rebuild/check.ts';
import { rebuild } from './rebuild/rebuild.ts';
import { withStreets } from './spread.ts';
import { earnedBy, support, usesOf, withUtilities } from './support.ts';

const ours = Object.values(WORKS) as string[], isOurs = (s: { kind: string }) => ours.includes(s.kind) || s.kind === 'Substation' || s.kind === CARE.fire || s.kind === CARE.police;

for (const [name, make] of [['a mid-sized', developed], ['a full', crowded]] as const) {
  const town = make(), { plan, city: first } = rebuild(town), city = withBays(plan, support(plan, first).city, town), folders = new Set(town.buildings.map(b => b.folder));

  test(name + ' city builds none until they are turned on', () => {
    assert.ok(!city.sites.some(isOurs));
    assert.equal(city.utilities, undefined);
  });

  test(name + ' city gets its first at once: one of each, a street to each, nothing moved and no bay lost', () => {
    const was = structuredClone(city), { city: now, built } = withServices(plan, city, town), wide = withStreets(plan, now), track = drawnTrack(plan), added = now.sites.slice(city.sites.length);
    assert.deepEqual(city, was, 'the city given is not changed');
    assert.deepEqual(now.sites.slice(0, city.sites.length), city.sites);
    assert.deepEqual(now.addresses, city.addresses);
    checkCity(plan, now, { folders, edits: town.work!.folders });
    assert.ok(added.every(isOurs), 'and nothing else');
    for (const kind of ours) assert.equal(added.filter(s => s.kind === kind).length, 1, kind);
    for (const s of added) {
      assert.ok(now.streets.built.includes(s.door) && wide.road[s.door], s.id + ' has its street');
      assert.ok(cells(s.rect, plan.cols).every(i => !track.has(i)), s.id + ' is off the track');
    }
    assert.ok(city.streets.built.every(i => now.streets.built.includes(i)));
    const bay = (b: { cell: number; side: string; use: string }) => `${b.cell}/${b.side}/${b.use}`, have = new Set(now.bays!.map(bay));
    assert.ok(city.bays!.every(b => have.has(bay(b))));
    for (const s of SERVICES) { const before = totalOf(usesOf(city), s), after = totalOf(usesOf(now), s); assert.ok(after.gets > before.gets && after.gets / after.uses > 0.9, `${s}: ${after.gets} of ${after.uses}`); }
    assert.equal(built.length, added.length);
    assert.equal(withUtilities(plan, now).built.length, 0, 'asked again, it has them');
  });

  test(name + ' city goes on earning as before', () => {
    const { city: now } = withUtilities(plan, city), left = (c: typeof city) => earnedBy(c) - c.sites.filter(s => s.use === 'support').length;
    assert.ok(left(now) >= Math.min(0, left(city)) && left(now) <= Math.max(0, left(city)), `${left(city)}, then ${left(now)}`);
    assert.equal(support(plan, now, now.work.total).built.filter(b => ours.includes(b.kind)).length, 0, 'never a second one');
  });
}
