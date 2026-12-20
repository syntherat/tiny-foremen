import assert from 'node:assert/strict';
import { test } from 'node:test';
import { islesOf, isOnIsle, Terrain } from './terrain.ts';
import { CHANNEL, MARGIN, modernWorld, shapeOf, SHAPES, type Shape } from './worldShape.ts';

const SEEDS = Array.from({ length: 40 }, (_, i) => i * 7919 + 13);

test('the same seed gives the same world', () => {
  assert.deepEqual(modernWorld(4242), modernWorld(4242));
});

test('every shape comes up, about as often as it should', () => {
  const seen = new Map<Shape, number>();
  for (let seed = 0; seed < 2000; seed++) seen.set(shapeOf(seed), (seen.get(shapeOf(seed)) ?? 0) + 1);
  for (const [shape, { share }] of Object.entries(SHAPES) as [Shape, { share: number }][]) {
    const got = (seen.get(shape) ?? 0) / 2000;
    assert.ok(Math.abs(got - share) < 0.05, `${shape}: ${got} against ${share}`);
  }
});

test('a world has the islands its shape asks for, all on the map with sea round them', () => {
  for (const seed of SEEDS) {
    const { world, width, height, shape } = modernWorld(seed);
    const isles = islesOf(world);
    assert.equal(isles.length, SHAPES[shape].radii.length, `seed ${seed}, ${shape}`);
    assert.ok(world.modern);
    for (const isle of isles) {
      assert.ok(isle.cx - isle.radius >= MARGIN && isle.cy - isle.radius >= MARGIN, `seed ${seed}`);
      assert.ok(isle.cx + isle.radius < width - MARGIN && isle.cy + isle.radius < height - MARGIN, `seed ${seed}`);
    }
    // the map's edges are sea
    for (let x = 0; x < width; x += 5) assert.ok(isles.every((i) => !isOnIsle(i, x, 0) && !isOnIsle(i, x, height - 1)), `seed ${seed}`);
  }
});

test('islands never touch: there is open sea between every two', () => {
  for (const seed of SEEDS) {
    const { world, width, height } = modernWorld(seed);
    const isles = islesOf(world);
    if (isles.length < 2) continue;
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        const on = isles.map((isle) => isOnIsle(isle, x, y));
        assert.ok(on.filter(Boolean).length <= 1, `seed ${seed}: (${x}, ${y}) is on two islands`);
        const mine = on.indexOf(true);
        if (mine < 0) continue;
        // nothing of another island within half a channel
        for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
          const k = CHANNEL.least / 2;
          const other = isles.findIndex((isle, i) => i !== mine && isOnIsle(isle, x + dx! * k, y + dy! * k));
          assert.equal(other, -1, `seed ${seed}: islands ${mine} and ${other} too close at (${x}, ${y})`);
        }
      }
    }
  }
});

test('a world is big from the start: plenty of flat land, whatever its shape', () => {
  for (const seed of SEEDS.slice(0, 12)) {
    const { world, width, height } = modernWorld(seed);
    const terrain = new Terrain(world, width, height);
    let flat = 0;
    for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) if (!terrain.isWater(x, y) && !terrain.isHill(x, y)) flat += 4;
    assert.ok(flat > 40_000, `seed ${seed}: ${flat} tiles of flat land`);
  }
});
