import assert from 'node:assert/strict';
import { test } from 'node:test';
import { terrainOf } from '../terrain.ts';
import { newWorld } from './planWorld.ts';
import { catalogue } from './catalogue.ts';
import { cityPlan } from './cityPlan.ts';
import { groundFor, groundOn, groundSizes, opposite } from './stadiumGround.ts';
import { cells } from './siteFit.ts';

const CELL = 3, SEEDS = [1, 42, 777, 5150, 99991, 23757, 79190, 293003, 150461, 87109];
const planOf = (seed: number) => { const w = newWorld(seed), terrain = terrainOf(w); return { plan: cityPlan(w.world, terrain), terrain }; };

test('the bigger the stadium, the bigger its car park, and its pieces fill the ground without overlapping', () => {
  const kits = [[10, 9], [9, 7], [8, 6], [7, 5]].map(([w, d]) => groundFor(w!, d!)!);
  const parked = kits.map(k => { const g = groundOn({ x: 0, y: 0, w: k.size[0], h: k.size[1] }, 'S')!; return g.parking.reduce((n, p) => n + p.rect.w * p.rect.h, 0); });
  assert.ok(parked.every((n, i) => !i || n < parked[i - 1]!), parked.join());
  for (const [w, h] of groundSizes()) for (const front of ['N', 'S'] as const) {
    const g = groundOn({ x: 5, y: 5, w, h }, front)!, all = [g.stadium.rect, ...g.parking.map(p => p.rect)].flatMap(r => cells(r, 100));
    assert.equal(new Set(all).size, all.length);
    for (const i of all) assert.ok(i % 100 >= 5 && i % 100 < 5 + w && Math.floor(i / 100) >= 5 && Math.floor(i / 100) < 5 + h);
  }
});

test('every stadium there is has a car park made for its size', () => {
  const stadiums = catalogue.filter(d => d.kind === 'Stadium');
  assert.ok(stadiums.length >= 6);
  for (const { id, width, depth } of stadiums) assert.ok(groundFor(width, depth), `${id}: ${width} x ${depth}`);
});

test('no new city gets a cut ground, or a stadium at the edge of its island', () => {
  let found = 0;
  for (const seed of SEEDS) {
    const { plan, terrain } = planOf(seed), site = plan.sites.find(s => s.kind === 'stadium');
    if (!site) continue; // no good spot inland: it goes without
    found++;
    const { x, y, w, h } = site.rect, at = (a: number, b: number): number => b * plan.cols + a;
    assert.ok(groundSizes().some(([a, b]) => (a === w && b === h) || (a === h && b === w)), `seed ${seed}: a whole ground, not ${w} x ${h}`);
    for (const i of cells(site.rect, plan.cols)) assert.ok(!plan.road[i] && !plan.rail[i], `seed ${seed}: nothing runs through it`);
    for (const i of opposite(site.rect).flatMap(r => cells(r, plan.cols))) assert.ok(!plan.road[i], `seed ${seed}: no street comes out opposite a way in`);
    for (let a = x; a < x + w; a++) assert.ok(plan.road[at(a, y - 1)] && plan.road[at(a, y + h)], `seed ${seed}: streets along it`);
    for (const a of [x - 1, x + w]) for (const b of [y - 1, y + h]) assert.ok(plan.road[at(a, b)] && !plan.rail[at(a, b)], `seed ${seed}: no track over its corners`);
    for (let b = y; b < y + h; b++) assert.ok(plan.road[at(x - 1, b)] && plan.road[at(x + w, b)], `seed ${seed}: streets along it`);
    for (let b = y - 5; b < y + h + 5; b++) for (let a = x - 5; a < x + w + 5; a++) assert.ok(!terrain.isSea(a * CELL + 1, b * CELL + 1), `seed ${seed}: the sea is well away`);
  }
  assert.ok(found >= SEEDS.length - 2, `${found} of ${SEEDS.length} have one`);
});

test('the stadium of a new city is on the main island, with Central', () => {
  for (const seed of [7919, 8080, 63352, 237570]) { // each had it on an outer island before
    const { plan, terrain } = planOf(seed), rect = (kind: string) => plan.sites.find(s => s.kind === kind)!.rect;
    const at = (r: { x: number; y: number; w: number; h: number }) => Math.floor(r.y + r.h / 2) * plan.cols + Math.floor(r.x + r.w / 2);
    const land = new Set([at(rect('station'))]); // all that can be reached from Central without crossing the sea
    for (const i of land) for (const d of [1, -1, plan.cols, -plan.cols]) {
      const j = i + d, x = j % plan.cols, y = Math.floor(j / plan.cols);
      if (x > 0 && y > 0 && x < plan.cols - 1 && y < plan.rows - 1 && !terrain.isSea(x * CELL + 1, y * CELL + 1)) land.add(j);
    }
    assert.ok(land.has(at(rect('stadium'))), `seed ${seed}`);
  }
});
