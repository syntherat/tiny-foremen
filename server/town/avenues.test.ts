import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cellOf, planOf, ROAD } from '../../shared/masterPlan.ts';
import { streetsOf } from '../../shared/modernRoads.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { withAvenues } from './avenues.ts';
import { buildModernTown } from './planned.ts';
import { loadTown, saveTown } from './saved.ts';
import { assertSoundTown } from './townChecks.ts';

const files = Array.from({ length: 200 }, (_, i) => `d${i}/a.ts`);
function city(seed: number) {
  const town = buildModernTown('/x/p' + seed, files);
  const plan = planOf(town, terrainOf(town));
  const districts = Object.fromEntries(plan.districts.map(d => [d.id, 4]));
  return { ...town, levels: { districts, town: 4, harbour: 0 } };
}

test('level 4 upgrades fit the plan, keep all the plots and survive a restart', t => {
  const dir = mkdtempSync(join(tmpdir(), 'avenues-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const kinds = new Set<string>();
  for (const seed of [0, 2, 4, 9, 41]) {
    const town = city(seed);
    const terrain = terrainOf(town), plan = planOf(town, terrain);
    const before = { ...town, levels: { ...town.levels, districts: Object.fromEntries(plan.districts.map(d => [d.id, 3])) } };
    assert.equal(withAvenues(before), before);
    const built = withAvenues(town);
    assert.equal(built.buildings, town.buildings);
    assertSoundTown(built);
    saveTown(built, dir);
    const saved = loadTown(built.project, dir)!;
    assert.deepEqual(saved.streetUpgrades, built.streetUpgrades);
    assert.equal(withAvenues(saved), saved);
    const wet = (x: number, y: number) => terrain.isWater(x, y);
    const streets = streetsOf(saved, plan, wet);
    const waiting = streetsOf(saved, plan, wet, before.levels.districts);
    for (const [key, u] of Object.entries(saved.streetUpgrades!)) {
      kinds.add(u.kind);
      const s = streets.get(key)!;
      assert.equal(s.upgrade, u);
      assert.equal(waiting.get(key)?.upgrade, undefined);
      assert.equal(s.wet, false);
      if (u.kind !== 'arm') assert.equal(plan.road[s.cy * plan.cols + s.cx], ROAD.main);
      if (['mini', 'roundabout', 'flyover'].includes(u.kind)) {
        assert.equal(s.links.size, 4);
        assert.deepEqual(s.props, []);
      } else assert.equal(s.links.size, 2);
      if (u.kind === 'arm') continue;
      const dx = u.turn % 2 ? 0 : 1, dy = 1 - dx;
      const neighbour = (n: number) => streets.get(`${s.cx + n * dx},${s.cy + n * dy}`)?.upgrade?.kind;
      if (u.kind === 'flyover') {
        assert.equal(neighbour(-1), 'ramp');
        assert.equal(neighbour(1), 'ramp');
      }
      if (u.kind === 'divided') for (const n of [-1, 1]) assert.ok(['split', 'divided'].includes(neighbour(n)!));
      if (u.kind === 'avenue') for (const n of [-1, 1]) assert.ok(['merge', 'avenue', 'split'].includes(neighbour(n)!));
    }
  }
  assert.deepEqual(kinds, new Set(['avenue', 'merge', 'split', 'divided', 'mini', 'roundabout', 'arm', 'ramp', 'flyover']));
});

test('the flyover adds a short connection on planned roads and avoids doorstep paths', () => {
  const town = city(9), built = withAvenues(town), plan = planOf(town, terrainOf(town));
  const links = built.roads.slice(town.roads.length);
  assert.ok(links.length);
  for (const way of links) {
    assert.ok(way.points.length <= 28);
    for (const p of way.points) {
      const c = cellOf(p);
      assert.ok(plan.road[c.y * plan.cols + c.x]);
      assert.equal(plan.district[c.y * plan.cols + c.x], way.connector);
      assert.ok(!['ramp', 'flyover'].includes(built.streetUpgrades?.[`${c.x},${c.y}`]?.kind ?? ''));
    }
  }
  for (const w of built.paths) for (const p of w.points) {
    const c = cellOf(p);
    assert.notEqual(built.streetUpgrades?.[`${c.x},${c.y}`]?.kind, 'ramp');
  }
  // Isolate the crossing and ramps in their own district. No connection
  // can be completed there, even though both ramp cells still fit.
  const blocked = { ...plan, district: plan.district.slice() };
  const [k, deck] = Object.entries(built.streetUpgrades!).find(([, u]) => u.kind === 'flyover')!;
  const [x, y] = k.split(',').map(Number) as [number, number];
  const at = y * plan.cols + x, step = deck.turn ? plan.cols : 1;
  const district = plan.district[at]!;
  blocked.district.forEach((id, i) => {
    if (id === district && i !== at && Math.abs(i - at) !== step) blocked.district[i] = -1;
  });
  const fallback = withAvenues(town, blocked);
  assert.notEqual(fallback.streetUpgrades?.[k]?.kind, 'flyover');
});
