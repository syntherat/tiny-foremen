import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BIOMES, biomeOf, Terrain, type Biome, type World } from './terrain.ts';
import { BLOCKS_WALKING, wildAt, wildsOf, type Wild, type WildKind } from './wilds.ts';

const SIZE = 150;
const worldOf = (seed: number): World => ({ seed, cx: 75, cy: 75, radius: 60 });

// The first few worlds of each kind of land, with all their wild things.
const islands = new Map<Biome, { terrain: Terrain; wilds: Wild[] }[]>(BIOMES.map((b) => [b, []]));
for (let seed = 1; seed < 200; seed++) {
  const found = islands.get(biomeOf(worldOf(seed)))!;
  if (found.length >= 3) continue;
  const terrain = new Terrain(worldOf(seed), SIZE, SIZE);
  found.push({ terrain, wilds: wildsOf(terrain) });
}
const all = [...islands.values()].flat();

// How many of these kinds there are, over a biome's islands together.
function count(biome: Biome, ...kinds: WildKind[]): number {
  return islands.get(biome)!.flatMap((i) => i.wilds).filter((w) => kinds.includes(w.kind)).length;
}

test('there is an island of every biome to test', () => {
  for (const biome of BIOMES) assert.equal(islands.get(biome)!.length, 3, biome);
});

test('the same world gives the same wilds, every time', () => {
  const again = new Terrain(worldOf(7), SIZE, SIZE);
  assert.deepEqual(wildsOf(again), wildsOf(new Terrain(worldOf(7), SIZE, SIZE)));
  assert.notDeepEqual(wildsOf(again), wildsOf(new Terrain(worldOf(8), SIZE, SIZE)));
});

test('a map that grows right and down keeps its wilds', () => {
  for (const seed of [1, 7, 9]) {
    // Small enough that its edge cuts through the island.
    const small = new Terrain(worldOf(seed), 100, 90), large = new Terrain(worldOf(seed), 160, 150);
    const margin = 6; // the old edge counted as sea, which shows a few tiles in
    for (let y = 0; y < 90 - margin; y++) {
      for (let x = 0; x < 100 - margin; x++) assert.deepEqual(wildAt(large, x, y), wildAt(small, x, y), `${x},${y}`);
    }
  }
});

test('an island that moves on its map takes its wilds along', () => {
  const here = new Terrain(worldOf(7), SIZE, SIZE);
  const there = new Terrain({ ...worldOf(7), cx: 85, cy: 79 }, SIZE + 20, SIZE + 20);
  for (let y = 20; y < 130; y++) {
    for (let x = 20; x < 130; x++) assert.equal(wildAt(there, x + 10, y + 4)?.kind, wildAt(here, x, y)?.kind);
  }
});

test('one thing per tile at most, on the map, back to front', () => {
  for (const { terrain, wilds } of all) {
    assert.equal(new Set(wilds.map((w) => `${w.x},${w.y}`)).size, wilds.length);
    wilds.forEach((w, i) => {
      assert.ok(w.x >= 0 && w.y >= 0 && w.x < SIZE && w.y < SIZE);
      assert.ok(Number.isInteger(w.variant) && w.variant >= 0 && w.variant < 1000);
      if (i) assert.ok(wilds[i - 1]!.x + wilds[i - 1]!.y <= w.x + w.y);
    });
    assert.equal(wildAt(terrain, -1, 5), null);
    assert.equal(wildAt(terrain, 5, SIZE), null);
  }
});

test('only lilies and reeds in lakes, nothing in the sea, lilies only on water', () => {
  for (const { terrain, wilds } of all) {
    for (const w of wilds) {
      assert.ok(!terrain.isSea(w.x, w.y), `${w.kind} in the sea`);
      if (terrain.isWater(w.x, w.y)) assert.ok(w.kind === 'lily' || w.kind === 'reeds', `${w.kind} on water`);
      else assert.notEqual(w.kind, 'lily');
    }
  }
});

test('each biome grows its own trees', () => {
  assert.ok(count('meadow', 'tree') > 0 && count('meadow', 'pine') > 0);
  assert.ok(count('autumn', 'tree') > count('autumn', 'pine'));
  assert.ok(count('boreal', 'pine') > 3 * count('boreal', 'tree'));
  assert.ok(count('blossom', 'tree') > 3 * count('blossom', 'pine'));
  assert.ok(count('blossom', 'flower') > count('autumn', 'flower') * 2);
  assert.equal(count('desert', 'tree', 'pine', 'mushroom'), 0);
  assert.ok(count('desert', 'cactus') > count('desert', 'palm'));
  assert.ok(count('tropics', 'palm') > count('desert', 'palm'));
  for (const biome of BIOMES) {
    assert.equal(count(biome, 'palm') > 0, biome === 'desert' || biome === 'tropics', biome);
    assert.equal(count(biome, 'cactus') > 0, biome === 'desert', biome);
  }
});

test('woods are thick, open land is not, and peaks are nearly bare', () => {
  const trees: WildKind[] = ['tree', 'pine', 'palm'];
  const tally = { deep: [0, 0], open: [0, 0], foot: [0, 0], peak: [0, 0] }; // [trees, tiles]
  for (const { terrain } of all) {
    if (terrain.biome === 'desert') continue;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (terrain.isWater(x, y)) continue;
        const up = terrain.heightAt(x + 0.5, y + 0.5), forest = terrain.forestAt(x, y);
        const place = terrain.isHill(x, y) ? (up < 12 ? 'foot' : up > 45 ? 'peak' : null)
          : forest === 1 ? 'deep' : forest === 0 ? 'open' : null;
        if (!place) continue;
        tally[place][1]!++;
        const wild = wildAt(terrain, x, y);
        if (wild && trees.includes(wild.kind)) tally[place][0]!++;
      }
    }
  }
  const share = ([n, tiles]: number[]) => n! / tiles!;
  assert.ok(share(tally.deep) > 0.45, `deep forest ${share(tally.deep)}`);
  assert.ok(share(tally.open) < 0.1, `open land ${share(tally.open)}`);
  assert.ok(share(tally.foot) > 0.15, `lower slopes ${share(tally.foot)}`);
  assert.ok(share(tally.peak) < 0.02, `peaks ${share(tally.peak)}`);
});

test('flowers grow in drifts, not evenly', () => {
  // A flower's neighbour is a flower far more often than any open tile is.
  const { wilds } = islands.get('meadow')![0]!;
  const flowers = new Set(wilds.filter((w) => w.kind === 'flower').map((w) => `${w.x},${w.y}`));
  let beside = 0;
  for (const f of flowers) {
    const [x, y] = f.split(',').map(Number);
    if (flowers.has(`${x! + 1},${y}`)) beside++;
  }
  assert.ok(beside / flowers.size > 0.2, `${beside} of ${flowers.size}`);
});

test('enough to look wild, few enough to draw', () => {
  for (const [biome, found] of islands) {
    // Most islands are mainly dry now (terrain.ts, WETNESS), so more land, more trees.
    const least = biome === 'desert' ? 1200 : 2500, most = biome === 'desert' ? 3500 : 6400;
    for (const { terrain, wilds } of found) {
      assert.ok(wilds.length >= least && wilds.length <= most, `${biome} ${terrain.world.seed}: ${wilds.length}`);
    }
  }
});

test('you walk round trees and rocks, and through plants', () => {
  for (const kind of ['tree', 'pine', 'palm', 'cactus', 'rock', 'boulder', 'log', 'stump'] as const) assert.ok(BLOCKS_WALKING.has(kind));
  for (const kind of ['bush', 'grass', 'flower', 'mushroom', 'reeds', 'lily'] as const) assert.ok(!BLOCKS_WALKING.has(kind));
});
