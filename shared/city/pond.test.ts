import assert from 'node:assert/strict';
import test from 'node:test';
import { Terrain } from '../terrain.ts';
import { modernWorld } from '../worldShape.ts';
import { CITY_GROW } from './cityPlan.ts';
import { filled } from './pond.ts';

const { world, width, height } = modernWorld(7, CITY_GROW), land = new Terrain(world, width, height), cols = Math.floor(width / 3);

// Every body of water in the land, with its tiles.
function waters(): number[][] {
  const seen = new Set<number>(), out: number[][] = [];
  for (let s = 0; s < width * height; s++) {
    if (seen.has(s) || !land.isWater(s % width, Math.floor(s / width))) continue;
    const all = [s]; seen.add(s);
    for (const i of all) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = i % width + dx, y = Math.floor(i / width) + dy, j = y * width + x;
      if (x >= 0 && y >= 0 && x < width && y < height && !seen.has(j) && land.isWater(x, y)) { seen.add(j); all.push(j); }
    }
    out.push(all);
  }
  return out;
}

// A station with this tile right in front of its middle.
const before = (i: number, built: number[] = []) => ({
  cols, lines: [{ curve: [{ x: 0, y: 0 }, { x: 0, y: 1 }], tracks: 1 as const, path: [], laid: true }], streets: { built, upgrades: {} },
  stations: [{ name: 'Central', rect: { x: Math.floor(i % width / 3) - 5, y: Math.floor(Math.floor(i / width) / 3) - 7, w: 11, h: 6 } }],
});

test('a small pond in front of Central is filled in; a lake, the sea and one with a bridge stay', () => {
  const all = waters().sort((a, b) => a.length - b.length), wet = (t: Terrain, tiles: number[]) => tiles.filter(i => t.isWater(i % width, Math.floor(i / width))).length;
  const pond = all.find(w => w.length > 30 && w.length < 200)!, lake = all.at(-1)!, i = pond[Math.floor(pond.length / 2)]!;
  assert.ok(pond && lake.length > 200);
  assert.equal(wet(filled(land, before(i)), pond), 0);
  assert.equal(wet(filled(land, before(i)), lake), lake.length);
  assert.equal(wet(land, pond), pond.length, 'the land given is not touched');
  const j = lake[Math.floor(lake.length / 2)]!;
  assert.equal(wet(filled(land, before(j)), lake), lake.length);
  assert.equal(filled(land, before(i, [Math.floor(Math.floor(i / width) / 3) * cols + Math.floor(i % width / 3)])), land);
});
