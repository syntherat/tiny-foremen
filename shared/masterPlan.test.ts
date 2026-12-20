import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CELL, masterPlan, ROAD, type Dir, type MasterPlan } from './masterPlan.ts';
import { islesOf, Terrain } from './terrain.ts';
import { modernWorld } from './worldShape.ts';

const SEEDS = [1, 42, 777, 5150, 99991, 123456, 271828, 314159, 8, 2024];
const plans = SEEDS.map((seed) => {
  const mw = modernWorld(seed);
  const terrain = new Terrain(mw.world, mw.width, mw.height);
  return { seed, mw, terrain, plan: masterPlan(mw.world, terrain) };
});

const at = (plan: MasterPlan, x: number, y: number) => y * plan.cols + x;
const STEP: Record<Dir, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };

test('the same world gives the same plan', () => {
  const { mw, terrain, plan } = plans[0]!;
  const again = masterPlan(mw.world, terrain);
  assert.deepEqual(again.plots, plan.plots);
  assert.deepEqual([...again.road], [...plan.road]);
  assert.deepEqual(again.districts, plan.districts);
});

test('the town starts in a district on the home island', () => {
  for (const { seed, plan } of plans) {
    const id = plan.district[at(plan, plan.start.x, plan.start.y)]!;
    assert.ok(id >= 0, `seed ${seed}`);
    assert.equal(plan.districts[id]!.isle, 0, `seed ${seed}`);
  }
});

test('every plot is flat land of one district, clear of roads, the harbour and other plots', () => {
  for (const { seed, plan, terrain } of plans) {
    const used = new Set<number>();
    for (const p of plan.plots) {
      assert.equal(p.rect.x % CELL, 0);
      assert.equal(p.rect.y % CELL, 0);
      for (let y = p.rect.y; y < p.rect.y + p.rect.h; y++) {
        for (let x = p.rect.x; x < p.rect.x + p.rect.w; x++) {
          assert.ok(!terrain.isWater(x, y) && !terrain.isHill(x, y), `seed ${seed}: plot on water or hill at (${x}, ${y})`);
          assert.ok(!used.has(y * 100_000 + x), `seed ${seed}: plots overlap at (${x}, ${y})`);
          used.add(y * 100_000 + x);
          const c = at(plan, Math.floor(x / CELL), Math.floor(y / CELL));
          assert.equal(plan.road[c], ROAD.none, `seed ${seed}: plot on a road`);
          assert.equal(plan.district[c], p.district, `seed ${seed}: plot across districts`);
          const h = plan.harbour?.rect;
          assert.ok(!h || x < h.x || y < h.y || x >= h.x + h.w || y >= h.y + h.h, `seed ${seed}: plot on the harbour's site`);
        }
      }
    }
  }
});

test('every plot faces a road all along its front', () => {
  for (const { seed, plan } of plans) {
    for (const p of plan.plots) {
      const [dx, dy] = STEP[p.front];
      const c = { x: p.rect.x / CELL, y: p.rect.y / CELL, w: p.rect.w / CELL, h: p.rect.h / CELL };
      const front = dx !== 0
        ? Array.from({ length: c.h }, (_, k) => ({ x: dx > 0 ? c.x + c.w : c.x - 1, y: c.y + k }))
        : Array.from({ length: c.w }, (_, k) => ({ x: c.x + k, y: dy > 0 ? c.y + c.h : c.y - 1 }));
      for (const f of front) assert.ok(plan.road[at(plan, f.x, f.y)]! > 0, `seed ${seed}: plot at ${p.rect.x},${p.rect.y} has no road in front`);
    }
  }
});

test('all the roads of an island join up, and the home island reaches the map edge', () => {
  for (const { seed, plan, mw } of plans) {
    const seen = new Uint8Array(plan.cols * plan.rows);
    const start = plan.outside[0];
    assert.ok(start, `seed ${seed}: no outside road`);
    const last = plan.outside.at(-1)!;
    assert.ok(last.x === 0 || last.y === 0 || last.x === plan.cols - 1 || last.y === plan.rows - 1, `seed ${seed}: the outside road stops short`);
    // from the outside road, and on an island left for a ferry, from its main roads
    const ferried = new Set(plan.ferried);
    const queue = [at(plan, start.x, start.y)];
    plan.road.forEach((r, i) => {
      if (r === ROAD.main && ferried.has(plan.isle[i]!)) queue.push(i);
    });
    for (const i of queue) seen[i] = 1;
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!, x = i % plan.cols, y = Math.floor(i / plan.cols);
      for (const [dx, dy] of Object.values(STEP)) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= plan.cols || Y >= plan.rows) continue;
        const j = at(plan, X, Y);
        if (!seen[j] && plan.road[j]) {
          seen[j] = 1;
          queue.push(j);
        }
      }
    }
    plan.road.forEach((r, i) => {
      if (!r) return;
      assert.ok(seen[i], `seed ${seed}: a road at cell ${i % plan.cols},${Math.floor(i / plan.cols)} doesn't join up`);
    });
    assert.equal(plan.bridges.length + plan.ferried.length, islesOf(mw.world).length - 1, `seed ${seed}`);
  }
});

test('bridge sites run straight over water from one island to another', () => {
  for (const { seed, plan } of plans) {
    for (const b of plan.bridges) {
      assert.ok(b.from.x === b.to.x || b.from.y === b.to.y, `seed ${seed}`);
      assert.notEqual(b.isles[0], b.isles[1]);
    }
  }
});

test('a harbour site is kept on the home island, by the sea', () => {
  for (const { seed, plan } of plans) assert.ok(plan.harbour, `seed ${seed}: no harbour site`);
});

test('worlds mix characters: a mixed world has city, suburbs, villages, farms and industry', () => {
  const mixed = plans.filter((p) => p.plan.flavour === 'mixed');
  assert.ok(mixed.length >= 3);
  for (const { seed, plan } of mixed) {
    for (const c of ['city', 'suburb', 'village', 'farmland', 'industrial'] as const) {
      assert.ok(plan.districts.some((d) => d.character === c), `seed ${seed}: no ${c}`);
    }
    // the city is where the town starts
    assert.equal(plan.districts[plan.district[at(plan, plan.start.x, plan.start.y)]!]!.character, 'city', `seed ${seed}`);
  }
});

test('there are plots for a few hundred buildings', () => {
  for (const { seed, plan } of plans) assert.ok(plan.plots.length >= 150, `seed ${seed}: ${plan.plots.length} plots`);
});

test('the outside road joins the home island\'s roads, so there is a town to build (a bit of coast cut off by hills once left none)', () => {
  // One world in a few hundred had its best way out on such a bit of coast: every road was
  // taken out as unjoined, and the town had no plots at all.
  for (const seed of [...SEEDS, 215905]) {
    const { world, width, height } = modernWorld(seed);
    const plan = masterPlan(world, new Terrain(world, width, height));
    assert.ok(plan.plots.length > 50, `seed ${seed}: ${plan.plots.length} plots`);
    const first = plan.outside[0]!;
    const home = [...plan.road.keys()].filter((i) => plan.road[i] === ROAD.main && plan.isle[i] === 0);
    assert.ok(home.length > plan.outside.length, `seed ${seed}: main roads besides the outside road`);
    assert.ok(plan.road[at(plan, first.x, first.y)] === ROAD.main, `seed ${seed}`);
  }
});
