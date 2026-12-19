import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Terrain, wetnessOf, type Wetness, type World } from './terrain.ts';

const SIZE = 150;
const worldOf = (seed: number): World => ({ seed, cx: 75, cy: 75, radius: 56 });

// Share of the land inside the coast that is lake or river.
function inlandWater(terrain: Terrain): number {
  let land = 0, wet = 0;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (terrain.isSea(x, y)) continue;
    land++;
    if (terrain.isWater(x, y)) wet++;
  }
  return wet / land;
}

test('most islands are dry, some medium, a few watery', () => {
  const counts: Record<Wetness, number> = { dry: 0, medium: 0, watery: 0 };
  for (let seed = 0; seed < 1000; seed++) counts[wetnessOf(worldOf(seed))]++;
  assert.ok(counts.dry > 520 && counts.dry < 680, `dry ${counts.dry}`);
  assert.ok(counts.medium > 230 && counts.medium < 370, `medium ${counts.medium}`);
  assert.ok(counts.watery > 60 && counts.watery < 140, `watery ${counts.watery}`);
});

test('a dry island has little water inside it, a watery one plenty', () => {
  const shares: Record<Wetness, number[]> = { dry: [], medium: [], watery: [] };
  for (let seed = 0; shares.dry.length < 12 || shares.medium.length < 8 || shares.watery.length < 4; seed++) {
    const world = worldOf(seed), wetness = wetnessOf(world);
    if (shares[wetness].length >= 12) continue;
    shares[wetness].push(inlandWater(new Terrain(world, SIZE, SIZE)));
  }
  const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1]!;
  assert.ok(median(shares.dry) < 0.04, `dry ${median(shares.dry)}`);
  assert.ok(median(shares.medium) < 0.09, `medium ${median(shares.medium)}`);
  assert.ok(median(shares.watery) > 0.1, `watery ${median(shares.watery)}`);
  assert.ok(median(shares.dry) < median(shares.medium) && median(shares.medium) < median(shares.watery));
});
