import assert from 'node:assert/strict';
import test from 'node:test';
import type { Terrain } from '../terrain.ts';
import type { Run } from './laidTrack.ts';
import { BODY, bedOf, kindOf, sameCrossing, seaBridgeKey, seaBridgesOf, sideways, STEP, type SeaBridge } from './seaBridges.ts';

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

const through = (corners: [number, number][], double = false, line = 1): Run => ({ points: corners.slice(1).flatMap(([x, y], i) => {
  const [a, b] = corners[i]!, n = Math.round(Math.hypot(x - a, y - b) / 0.3);
  return Array.from({ length: n }, (_, k) => ({ x: a + (x - a) * k / n, y: b + (y - b) * k / n }));
}), double, junction: false, line });
const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

test('a line that joins another over the sea shares its bridge: both begin on the land or on the other, never in mid sea', () => {
  const main = straight(10), bridges = seaBridgesOf([main, through([[10, 40], [50, 10]])], land, 3, 7);
  assert.equal(bridges.length, 2);
  const [whole, arm] = bridges as [SeaBridge, SeaBridge];
  assert.ok(whole.long > 59 && whole.open!.every(o => !o), 'the first goes from shore to shore');
  assert.deepEqual(arm.open, [false, true]);
  assert.ok(near(arm.line.at(-1)!, { x: 50, y: 10 }) < 1, 'the second ends on the first');
  assert.equal(new Set(bridges.map(b => [b.kind, b.form, b.paint].join())).size, 1, 'one bridge, in one look');
  assert.ok(whole.mates!.some(m => m.arm) && arm.mates!.length === 1);
});

test('lines side by side share a bridge until they part, whichever way each runs, and then each goes on alone', () => {
  const one = through([[0, 10], [60, 10], [60, 60]], true, 0), two = through([[0, 12.6], [90, 12.6]], true, 1), other: Run = { ...two, points: [...two.points].reverse() };
  const bay = { isWater: (x: number, y: number) => x >= 20 && x < 80 && y < 50, isSea: (x: number, y: number) => x >= 20 && x < 80 && y < 50 } as unknown as Terrain;
  for (const second of [two, other]) {
    const bridges = seaBridgesOf([one, second], bay, 4, 7), wide = bridges.filter(b => b.tracks.length === 2), arms = bridges.filter(b => b.tracks.length === 1);
    assert.deepEqual([wide.length, arms.length], [1, 2]);
    const end = wide[0]!.line[wide[0]!.open![1] ? wide[0]!.line.length - 1 : 0]!;
    for (const a of arms) {
      const joint = a.line[a.open![1] ? a.line.length - 1 : 0]!;
      assert.equal(a.open!.filter(Boolean).length, 1);
      assert.ok(near(joint, end) < 3, 'it begins on the wide one');
    }
    assert.equal(new Set(bridges.map(b => b.kind)).size, 1);
    assert.ok(arms.every(a => a.kind !== 'cables' || a.body![1] - a.body![0] < BODY), 'only the wide one has towers');
  }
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
