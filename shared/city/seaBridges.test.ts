import assert from 'node:assert/strict';
import test from 'node:test';
import type { Terrain } from '../terrain.ts';
import type { Run } from './laidTrack.ts';
import { bedOf, kindOf, sameCrossing, seaBridgeKey, seaBridgesOf, sideways, STEP } from './seaBridges.ts';

// Sea from x 20 to 80, with a pond at x 100 to 112.
const inSea = (x: number) => x >= 20 && x < 80, land = { isWater: (x: number) => inSea(x) || (x >= 100 && x < 112), isSea: (x: number) => inSea(x) } as unknown as Terrain;
const straight = (y: number, line = 0, double = false, from = 0, to = 130): Run => ({ points: Array.from({ length: Math.round((to - from) / 0.3) + 1 }, (_, i) => ({ x: from + i * 0.3, y })), double, junction: false, line });

test('a line over the sea gets one bridge, shore to shore; a pond gets none', () => {
  const [b, ...rest] = seaBridgesOf([straight(10)], land, 0, 7);
  assert.equal(rest.length, 0);
  assert.equal(b!.kind, 'timber');
  assert.ok(!land.isWater(Math.floor(b!.line[0]!.x), 0) && !land.isWater(Math.floor(b!.line.at(-1)!.x), 0));
  for (let i = 1; i < b!.line.length; i++) assert.ok(Math.abs(Math.hypot(b!.line[i]!.x - b!.line[i - 1]!.x, b!.line[i]!.y - b!.line[i - 1]!.y) - STEP) < 0.05);
});

test('two lines side by side share a bridge, and each keeps its place on it', () => {
  const bridges = seaBridgesOf([straight(10, 0, true), straight(12.4, 1)], land, 2, 7), b = bridges[0]!, i = b.line.length >> 1, d = sideways(b.line, i);
  assert.equal(bridges.length, 1);
  assert.deepEqual(b.tracks.map(t => Math.round((b.line[i]!.y + d.y * t.off) * 10) / 10).sort((a, b) => a - b), [10, 12.4]);
  assert.ok(b.half >= 1.2 + bedOf(true) - 0.01);
  assert.equal(seaBridgesOf([straight(10), straight(20, 1)], land, 2, 7).length, 2);
});

test('where another line joins just off the shore, the bridge starts after it', () => {
  const joining: Run = { points: Array.from({ length: 60 }, (_, i) => ({ x: 10 + i * 0.3, y: 10 + Math.max(0, 6 - i * 0.12) })), double: false, junction: true, line: 1 };
  const b = seaBridgesOf([straight(10), joining], land, 0, 7).find(b => b.long > 50)!;
  assert.ok(b.line[0]!.x > 27, `starts at ${b.line[0]!.x}`);
});

test('each age brings its own kind, and a grown city has several', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(l => kindOf(80, 0, l)), ['timber', 'truss', 'arch', 'viaduct', 'cables']);
  assert.equal(new Set([80, 60, 50, 30].map((long, place) => kindOf(long, place, 4))).size, 3);
  assert.equal(kindOf(20, 0, 4), 'viaduct'); // too short to hang
});

test('a crossing is known again after the city grew', () => {
  const [old] = seaBridgesOf([straight(10)], land, 1, 7), now = seaBridgesOf([straight(10, 0, true), straight(12.4, 1, true)], land, 2, 7)[0]!;
  assert.ok(sameCrossing(old!, now));
  assert.equal(seaBridgeKey(old!), seaBridgeKey(seaBridgesOf([straight(10)], land, 3, 7)[0]!));
});
