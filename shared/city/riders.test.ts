import assert from 'node:assert/strict';
import test from 'node:test';
import { bridged, crowded } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { Terrain } from '../terrain.ts';
import type { When } from './day.ts';
import { TOWNSPEOPLE } from './folk.ts';
import { Lanes } from './lanes.ts';
import { Riders, type Stage } from './riders.ts';
import { sceneryOf } from './scenery.ts';
import { Strollers, type Party } from './strollers.ts';
import { Traffic } from './traffic.ts';
import { Trains } from './trains.ts';
import { Walking } from './walking.ts';

const RUSH: When = { hour: 8, weekend: false }, NIGHT: When = { hour: 3.5, weekend: false };
function city(make: typeof crowded, when = RUSH) {
  const town = make(), { plan, city } = rebuild(town), view = viewOf(plan, city, town), scenery = sceneryOf(view, new Terrain(view.world, view.width, view.height)), walking = new Walking(view, scenery);
  const traffic = new Traffic(view, scenery, new Lanes(view, scenery), 1, kind => kind.startsWith('bus') ? 2.12 : 1.3, 3, when), trains = new Trains(view, scenery.signals, { line: 12.5, goods: 15 }, when), folk = new Strollers(view, walking, when, 6);
  const riders = new Riders(traffic, trains);
  folk.carry(riders, scenery);
  const step = (seconds: number, each: () => void = () => {}) => { for (let k = 0; k < seconds * 20; k++) { traffic.update(0.05); folk.update(0.05); trains.update(0.05); each(); } };
  return { view, scenery, walking, traffic, trains, folk, riders, step };
}
const NEXT: Record<Stage, Stage[]> = { to: ['through', 'wait'], through: ['in'], in: ['wait'], wait: ['on', 'off', 'from'], on: ['ride'], ride: ['off', 'from'], off: ['out'], out: ['from'], from: [] };

for (const [name, make] of [['islands', bridged], ['crowded', crowded]] as const) test(`they wait, ride and walk on: ${name}`, () => {
  const c = city(make), { folk, riders } = c, before = JSON.stringify(c.view.streets), stages = new Map<Party, Stage>(), did = new Set<string>(), waited = new Map<Party, number>(), was = new Map<object, { x: number; y: number }>();
  assert.ok(riders.waits.some(w => w.by === 'bus') || riders.waits.some(w => w.by === 'train'), 'somewhere to wait');
  c.step(240, () => {
    const taken = new Set<string>();
    for (const p of folk.parties) {
      const { trip } = p;
      if (!trip) continue;
      const old = stages.get(p);
      if (old && old !== trip.stage) { assert.ok(NEXT[old].includes(trip.stage), `${old} to ${trip.stage}`); did.add(trip.from.by + ' ' + trip.stage); }
      stages.set(p, trip.stage);
      if (trip.stage === 'wait') { waited.set(p, (waited.get(p) ?? 0) + 0.05); assert.ok(waited.get(p)! < 265, 'nobody waits for ever'); const spot = `${trip.from.by} ${trip.from.id} ${trip.spot}`; assert.ok(!taken.has(spot), 'one party to a spot'); taken.add(spot); }
      assert.equal(!!p.away, ['through', 'ride', 'out'].includes(trip.stage));
      for (const m of p.members) { const { at, seen } = folk.stand(p, m), last = was.get(m); if (last && seen > 0.05) assert.ok(Math.hypot(at.x - last.x, at.y - last.y) < 0.35, `nobody jumps: ${old} to ${trip.stage}`); if (seen > 0.05) was.set(m, at); else was.delete(m); }
      if (!trip.school && p.members.some(m => TOWNSPEOPLE[m.who] === 'child')) assert.ok(p.members.some(m => TOWNSPEOPLE[m.who] !== 'child'), 'only the school bus takes a child alone');
    }
  });
  const by = riders.waits.some(w => w.by === 'bus') ? 'bus' : 'train';
  assert.ok(did.has(by + ' on') && did.has(by + ' ride') && did.has(by + ' from'), [...did].join(', '));
  assert.equal(JSON.stringify(c.view.streets), before, 'the city is as it was');
});

test('platform spots are on a platform, and nobody stands on a track or a road', () => {
  const { riders, trains, walking, scenery } = city(crowded);
  for (const w of riders.waits) for (const s of w.spots) {
    if (w.by === 'bus') { assert.ok(!walking.onRoad(s.at)); continue; }
    assert.ok(scenery.stations.some(p => /-(open|island)$/.test(p.id) && s.at.x >= p.rect.x && s.at.x <= p.rect.x + p.rect.w && s.at.y >= p.rect.y && s.at.y <= p.rect.y + p.rect.h));
    for (const way of trains.ways) for (const q of way.points) assert.ok(Math.hypot(q.x - s.at.x, q.y - s.at.y) > 0.6);
  }
});

test('nobody is left at a stop at night, or when the buses are gone', () => {
  const c = city(crowded);
  c.step(20);
  c.traffic.when = c.trains.when = c.folk.when = NIGHT;
  c.step(420);
  assert.ok(c.folk.parties.filter(p => p.trip).length <= 6);
  // No traffic at all: whoever comes along goes on foot.
  const t = city(crowded), none = new Riders(undefined, undefined);
  t.folk.carry(none, t.scenery);
  t.step(30);
  assert.equal(t.folk.parties.filter(p => p.trip).length, 0);
});

test('the city grows while they wait and ride', () => {
  const c = city(crowded);
  c.step(60);
  c.folk.setCity(c.view, c.walking);
  c.traffic.setCity(c.view, c.scenery, new Lanes(c.view, c.scenery));
  c.folk.carry(new Riders(c.traffic, c.trains), c.scenery);
  assert.ok(c.folk.parties.some(p => p.trip?.stage === 'wait'), 'who waits, waits on');
  c.step(60);
  assert.ok(c.folk.parties.every(p => !p.trip?.car || p.trip.stage === 'from' || c.traffic.cars.includes(p.trip.car)));
});
