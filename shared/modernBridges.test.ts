import assert from 'node:assert/strict';
import { test } from 'node:test';
import { design, roundBends, type Crossing } from './modernBridges.ts';

const straight = (x: number, y: number, dx: number, dy: number, n: number) => Array.from({ length: n }, (_, k) => ({ x: x + dx * k, y: y + dy * k }));
const river = (line: { x: number; y: number }[], wet: [number, number]): Crossing => design(line, wet, false, line.length - 1);

test('where a street turns over water, both crossings stop at the edge of the round corner and are of one kind', () => {
  // From the west to the corner at (12, 0), then south. Water from the third tile on.
  const west = river(straight(0, 0, 1, 0, 13), [3, 12]), south = river(straight(12, 0, 0, 1, 13), [0, 9]), other = river(straight(40, 0, 1, 0, 13), [3, 9]);
  const { crossings, bends } = roundBends([west, south, other], [{ at: { x: 12, y: 0 }, arms: [{ x: -1, y: 0 }, { x: 0, y: 1 }] }]);
  assert.deepEqual(bends, [{ x: 12.5, y: 0.5, arms: [{ x: -1, y: 0 }, { x: 0, y: 1 }], wide: false }]);
  assert.deepEqual(crossings.slice(0, 2).map(c => c.stretches.map(s => s.kind)), [['beam'], ['beam']]);
  assert.equal(crossings[0]!.stretches[0]!.to, 11, 'a tile and a half before the middle of the corner');
  assert.equal(crossings[1]!.stretches[0]!.from, 2);
  assert.equal(crossings[2], other, 'a straight one is left alone');
});

test('two corners side by side need no straight deck between them, and one narrow part makes all of it narrow', () => {
  const between = { ...river(straight(0, 0, 0, 1, 4), [0, 3]), wide: true }, on = river(straight(0, 3, 1, 0, 10), [0, 6]);
  const { crossings, bends } = roundBends([between, on], [{ at: { x: 0, y: 0 }, arms: [{ x: -1, y: 0 }, { x: 0, y: 1 }] }, { at: { x: 0, y: 3 }, arms: [{ x: 0, y: -1 }, { x: 1, y: 0 }] }]);
  assert.deepEqual(crossings[0]!.stretches, []);
  assert.deepEqual([crossings[0]!.wide, ...bends.map(b => b.wide)], [false, false, false]);
});
