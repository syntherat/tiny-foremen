import assert from 'node:assert/strict';
import test from 'node:test';
import { bridged, crowded, small } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { Terrain } from '../terrain.ts';
import type { When } from './day.ts';
import { TOWNSPEOPLE } from './folk.ts';
import { sceneryOf } from './scenery.ts';
import { Strollers } from './strollers.ts';
import { Walking } from './walking.ts';

const NOON: When = { hour: 12.5, weekend: true }, NIGHT: When = { hour: 3, weekend: false };
for (const [name, make] of [['islands', bridged], ['crowded', crowded], ['small', small]] as const) test(`townspeople walk from door to door: ${name}`, () => {
  const town = make(), { plan, city } = rebuild(town), v = viewOf(plan, city, town), walking = new Walking(v, sceneryOf(v, new Terrain(v.world, v.width, v.height)));
  const s = new Strollers(v, walking, NOON, 12), was = new Map<object, { x: number; y: number }>(), before = JSON.stringify(v.streets);
  assert.ok(s.count > 0 && s.count >= s.want * 0.8, `${s.count} of ${s.want} are out`);
  let ways = 0;
  for (let i = 0; i < 1200; i++) {
    s.update(0.05);
    for (const p of s.parties) {
      if (p.members.some(m => TOWNSPEOPLE[m.who] === 'child')) assert.ok(p.members.some(m => TOWNSPEOPLE[m.who] !== 'child'), 'no child goes alone');
      for (const m of p.members) {
        const { at, seen } = s.stand(p, m), old = was.get(m);
        assert.ok(Number.isFinite(at.x + at.y));
        if (old && seen === 1) assert.ok(Math.hypot(at.x - old.x, at.y - old.y) < 0.6, 'nobody jumps');
        was.set(m, at);
        ways++;
      }
    }
  }
  assert.ok(ways > 0);
  s.when = NIGHT;
  for (let i = 0; i < 6000; i++) s.update(0.05);
  assert.ok(s.count <= Math.max(2, s.want + 2), `at night they go in: ${s.count}, ${s.want}`);
  assert.equal(JSON.stringify(v.streets), before, 'the city is as it was');
});

test('they wait at the kerb for a car, and not for ever', () => {
  const town = crowded(), { plan, city } = rebuild(town), v = viewOf(plan, city, town), s = new Strollers(v, new Walking(v, sceneryOf(v, new Terrain(v.world, v.width, v.height))), NOON, 12);
  s.clear = () => false;
  const waits = new Map<object, number>();
  let longest = 0;
  for (let i = 0; i < 1600; i++) { s.update(0.05); for (const p of s.parties) { const w = p.going || p.stop && p.s >= p.stop.at ? 0 : (waits.get(p) ?? 0) + 0.05; waits.set(p, w); longest = Math.max(longest, w); } }
  assert.ok(longest > 3 && longest < 10, `${longest}`);
});
