import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixture, small, today } from '../../../scripts/migration/fixtures.ts';
import { terrainOf } from '../../../shared/terrain.ts';
import { firstCity } from '../first.ts';
import { rebuild } from '../rebuild/rebuild.ts';
import { viewOf } from '../view.ts';
import { landOf } from './land.ts';
import { relay } from './relay.ts';

const on = <T extends ReturnType<typeof small>>(town: T, seed: number) => ({ ...town, world: { ...town.world, seed } });

test('the railway knows the street round a stadium, whichever way its ground lies', () => {
  const lies = [172390, 1].map(seed => {
    const town = on(today(small()), seed), { plan, city } = rebuild(town), view = viewOf(plan, city, town), { w, h } = plan.sites.find(s => s.kind === 'stadium')!.rect;
    plan.sites.filter(s => s.kind === 'station').sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h)[0]!.name = 'Central'; // the biggest is
    assert.equal(landOf(view, plan, terrainOf(view)).round.size, 2 * (w + h) + 4, `seed ${seed}: ${w} x ${h}`);
    return w > h;
  });
  assert.ok(lies.includes(true) && lies.includes(false), 'one lies wide and one tall');
});

test('no station takes a corner of that street', () => {
  const town = on(today(fixture('Rowan', { '': [4, 900], src: [12, 900] }, 10)), 777), files = town.buildings.flatMap(b => b.desks.map(d => d.file));
  const { plan: draft, city } = firstCity(town, files, false), { plan } = relay(draft, city, town, 1), { x, y, w, h } = plan.sites.find(s => s.kind === 'stadium')!.rect;
  for (let b = y - 1; b <= y + h; b++) for (let a = x - 1; a <= x + w; a++) if (a < x || a >= x + w || b < y || b >= y + h) assert.ok(plan.road[b * plan.cols + a] && !plan.rail[b * plan.cols + a], `a street at ${a - x},${b - y}`);
});
