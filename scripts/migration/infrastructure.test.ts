import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CELL, cityPlan, EARNED_BRIDGE, OPEN } from '../../shared/city/cityPlan.ts';
import { cells } from '../../shared/city/siteFit.ts';
import { seedOf, terrainOf } from '../../shared/terrain.ts';
import { newWorld } from '../../shared/city/planWorld.ts';
import { bridged, busy, developed, harbour, small, farBridge, vale } from './fixtures.ts';
import { builtBridges, keepBridges } from '../../server/city/rebuild/carry.ts';
import { study } from './study.ts';

const cases = Object.fromEntries([small(), developed(), harbour(), vale(), bridged(), farBridge(), busy()].map(t => [t.name, { town: t, ...study(t) }]));

test('yards, depot and structures all find free land and move nothing', () => {
  for (const { town, review, stages, carried } of Object.values(cases)) {
    const moved = new Set(carried.moved.map(m => m.id)), final = carried.city;
    const p = review.plan, before = stages[4][1].city;
    const taken = new Set([...final.occupied].filter(([, id]) => !carried.places.some(x => x.id === id)).map(([i]) => i));
    assert.equal(carried.places.length, 3 + 1 + town.structures.length, town.name);
    for (const [id, s] of before.sites) if (!moved.has(id)) assert.equal(carried.city.sites.get(id), s);
    assert.ok(!before.sites.has('depot'), 'the comparison itself stays as it was');
    for (const { id, name, site } of carried.places) {
      assert.ok(site, town.name + ' ' + id);
      if (/Tank|Radio|turbine/.test(name)) assert.ok(['industrial', 'farmland'].includes(site.lot.zone), town.name + ' ' + name + ' in ' + site.lot.zone);
      if (id.startsWith('yard-')) assert.equal(site.lot.front, 'S');
      for (const i of cells(site.rect, p.cols)) {
        assert.ok(!taken.has(i) && !p.road[i] && !p.rail[i] && p.open[i] === OPEN.none, town.name + ' ' + id);
        taken.add(i);
      }
    }
  }
});

test('no harbour shrinks, now or full grown, and it stands clear', () => {
  for (const { town, review, carried } of Object.values(cases)) {
    const h = carried.harbour, p = review.plan;
    assert.equal(!!h, !!town.harbourAt, town.name);
    if (!h) continue;
    h.old.forEach((o, i) => assert.ok(h.now[i]!.berths >= o.berths && h.now[i]!.piers >= o.piers, town.name));
    const width = review.world.width;
    for (const i of h.taken) {
      const cell = Math.floor(i / width / CELL) * p.cols + Math.floor(i % width / CELL);
      assert.ok(!p.road[cell] && !p.rail[cell] && !carried.city.occupied.has(cell), town.name);
    }
    for (const l of carried.links) for (const i of [...l.approach, ...l.water, ...l.exit]) assert.ok(!h.taken.has(i), town.name);
  }
  assert.ok(cases.Delta!.carried.harbour!.moved);
});

test('only a town that built a bridge gets a longer one', () => {
  const { town, review, carried } = cases.Knollwick!;
  assert.deepEqual(builtBridges(town), [[0, 1]]);
  const [b] = carried.bridges.now;
  assert.deepEqual(b!.isles, [0, 1]);
  const water = Math.abs(b!.from.x - b!.to.x) + Math.abs(b!.from.y - b!.to.y) - 1;
  assert.ok(water > 11 && water <= EARNED_BRIDGE);
  const w = newWorld(town.world.seed, town.world.homeGrow);
  assert.equal(cityPlan(w.world, terrainOf(w)).bridges.length, 0);
  assert.ok(!review.plan.ferried.includes(1));
  // The longest of the test towns: 28 cells.
  assert.equal(builtBridges(cases.Knollhaven!.town).length, 1);
  assert.equal(cases.Knollhaven!.carried.bridges.lost, 0);
  for (const n of ['Pine', 'Delta', 'Harbour', 'Vale', 'Heath']) assert.deepEqual(builtBridges(cases[n]!.town), []);
});

test('kept bridges always lead home, and a lost one is reported', () => {
  const bridge = (a: number, b: number) => ({ from: { x: 0, y: 0 }, to: { x: 0, y: 9 }, isles: [a, b] as [number, number] });
  const isles = (old: [number, number][], plan: [number, number][]) => keepBridges(old, { bridges: plan.map(([a, b]) => bridge(a, b)) });
  assert.deepEqual(isles([[0, 2]], [[0, 1], [0, 2]]).now.map(b => b.isles), [[0, 2]]);
  assert.deepEqual(isles([[0, 2], [2, 3]], [[0, 1], [1, 2], [2, 3]]).now.map(b => b.isles), [[0, 1], [1, 2]]);
  assert.equal(isles([[0, 1]], []).lost, 1);
  // Elmbridge's islands are 37 cells apart: too far even for an earned bridge.
  const w = newWorld(seedOf('/fixtures/Elmbridge'), 1);
  assert.equal(cityPlan(w.world, terrainOf(w), [[0, 1]]).bridges.length, 0);
});

test('street upgrades are earned again from kept levels, off the railway', () => {
  const { carried, review } = cases.Heath!, p = review.plan;
  assert.ok(carried.streets.old.avenue! > 0);
  for (const [kind, n] of Object.entries(carried.streets.old)) assert.ok((carried.streets.now[kind] ?? 0) >= n - 1, kind); // other streets, the same rules: one more or fewer
  for (const { carried: c, review: r } of Object.values(cases)) for (const key of Object.keys(c.streets.at)) {
    const [x, y] = key.split(',').map(Number), i = y! * r.plan.cols + x!;
    assert.ok(r.plan.road[i] && !r.plan.rail[i] && c.streets.built.has(i));
  }
  assert.deepEqual(cases.Pine!.carried.streets.now, {}, 'nothing without work');
  assert.ok(p.road.length);
});
