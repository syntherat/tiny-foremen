import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bendRound, fromRoad, HALF_ROAD } from './roadSurface.ts';

test('the road of a street runs down its middle, and round the corner of a bend', () => {
  assert.equal(fromRoad(['E', 'W'], 1.4, 0.5), 0.5);
  assert.equal(fromRoad(['N', 'S'], 0.5, -1.4), 0.5);
  assert.equal(fromRoad(['E'], -1, 0), 1, 'a dead end stops in the middle');
  assert.deepEqual(bendRound(['S', 'W']), { x: -1.5, y: 1.5 });
  assert.equal(bendRound(['E', 'W']), undefined);
  assert.ok(fromRoad(['S', 'W'], -1.5, 0) < 0.01 && fromRoad(['S', 'W'], 0, 1.5) < 0.01, 'it joins both sides');
  assert.ok(fromRoad(['S', 'W'], 1.4, -1.4) > HALF_ROAD, 'the far corner of a bend is free');
});
