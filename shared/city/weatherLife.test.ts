import assert from 'node:assert/strict';
import test from 'node:test';
import { crowded } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { Terrain } from '../terrain.ts';
import { afootAt, airOf, busyAt, careful, lingers, type When } from './day.ts';
import { renewables, sunNow, windNow } from './renewables.ts';
import { sceneryOf } from './scenery.ts';
import { sampleSky } from './sky.ts';
import { Strollers } from './strollers.ts';
import { Walking } from './walking.ts';

const NOON: When = { hour: 13, weekend: false }, air = (name: string, warm?: number) => airOf({ ...sampleSky(name)!, ...(warm === undefined ? {} : { warm }) });
const CLEAR = air('clear'), RAIN = air('rain'), STORM = air('storm'), HOT = air('clear', 33);

test('fewer walk in the rain, few in a storm, and nobody is slower on a fine day', () => {
  const dry = afootAt(NOON), of = (a: typeof CLEAR) => afootAt({ ...NOON, air: a }) / dry;
  assert.equal(of(CLEAR), 1);
  assert.ok(of(RAIN) > 0.5 && of(RAIN) < 0.75, `${of(RAIN)}`);
  assert.ok(of(STORM) > 0.1 && of(STORM) < 0.3, `${of(STORM)}`);
  assert.equal(careful(CLEAR, 0), 1); assert.equal(careful(undefined, 0), 1);
  assert.ok(careful(STORM, 0) < 0.7 && careful(STORM, 0) > careful(air('snowstorm'), 1) && careful(air('snowstorm'), 1) > 0.4);
  assert.ok(busyAt({ ...NOON, air: STORM }) < busyAt({ ...NOON, air: RAIN }));
});

test('parks fill in the heat, and empty in the rain and at night', () => {
  assert.ok(lingers({ ...NOON, air: HOT }) > 3 * lingers({ ...NOON, air: CLEAR }));
  assert.equal(lingers({ ...NOON, air: RAIN }), 0);
  assert.equal(lingers({ hour: 2, weekend: false, air: HOT }), 0);
});

test('visitors come to a park, stand inside it, and go when it rains', () => {
  const town = crowded(), { plan, city } = rebuild(town), v = viewOf(plan, city, town), walking = new Walking(v, sceneryOf(v, new Terrain(v.world, v.width, v.height)));
  const shops = v.sites.filter(s => s.use !== 'yard' && s.use !== 'support' && walking.isStreet(s.door)), park = shops[Math.floor(shops.length / 2)]!;
  park.use = 'structure'; park.name = 'Garden';
  const s = new Strollers(v, walking, { ...NOON, air: HOT }, 12), was = new Map<object, { x: number; y: number }>();
  let inside = 0;
  for (let i = 0; i < 2400; i++) {
    s.update(0.05);
    for (const p of s.parties) if (p.park) {
      if (p.park.site === park.id && p.stop && p.s >= p.stop.at) { const { at } = s.stand(p, p.members[0]!), r = park.rect; inside++; assert.ok(at.x > r.x * 3 && at.x < (r.x + r.w) * 3 && at.y > r.y * 3 && at.y < (r.y + r.h) * 3, 'they stand on its ground'); }
      for (const m of p.members) { const { at, seen } = s.stand(p, m), old = was.get(m); if (old && seen === 1) assert.ok(Math.hypot(at.x - old.x, at.y - old.y) < 0.9, 'nobody jumps'); was.set(m, at); }
    }
  }
  assert.ok(inside > 200, `${inside}`);
  assert.ok(new Set(s.parties.filter(p => p.park).map(p => p.park!.site + p.park!.spot)).size === s.parties.filter(p => p.park).length, 'each in a place of their own');
  s.setCity(v, walking);
  assert.ok(s.parties.some(p => p.park), 'they stay when the city grows');
  s.when = { ...NOON, air: RAIN };
  for (let i = 0; i < 200; i++) s.update(0.05);
  assert.ok(!s.parties.some(p => p.park && p.stop && p.s >= p.stop.at), 'out of the rain');
});

test('wind and sun give by the weather and the hour', () => {
  const clear = sampleSky('clear')!, storm = sampleSky('storm')!, all = { turbines: 1, courts: 2, park: true, level: 3 };
  assert.ok(windNow(storm) === 1 && windNow(clear) < 0.15 && windNow({ wind: 0 }) === 0);
  assert.ok(sunNow(clear, 12.75) > 0.95 && sunNow(storm, 12.75) < 0.25 && sunNow(clear, 23) < 0.001 && sunNow(clear, 3) < 0.001 && sunNow(clear, 12, 1) < 0.4);
  assert.deepEqual(renewables({ turbines: 0, courts: 0, park: false, level: 2 }, clear, 12), { makes: 0 });
  assert.ok(renewables(all, storm, 12).makes > renewables(all, clear, 0).makes);
});
