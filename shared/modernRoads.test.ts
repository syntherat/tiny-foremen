import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CELL, type Dir } from './masterPlan.ts';
import { pieceFor, roadCells } from './modernRoads.ts';

const links = (...d: Dir[]) => new Set(d);

test('each set of links gets the piece that fits it, turned to match', () => {
  assert.deepEqual(pieceFor(links('E', 'W')), { id: 'roads-road-straight', turn: 0 });
  assert.deepEqual(pieceFor(links('N', 'S')), { id: 'roads-road-straight', turn: 1 });
  assert.deepEqual(pieceFor(links('S', 'W')), { id: 'roads-road-bend', turn: 0 });
  assert.deepEqual(pieceFor(links('S', 'E')), { id: 'roads-road-bend', turn: 1 });
  assert.deepEqual(pieceFor(links('N', 'E')), { id: 'roads-road-bend', turn: 2 });
  assert.deepEqual(pieceFor(links('N', 'W')), { id: 'roads-road-bend', turn: 3 });
  assert.deepEqual(pieceFor(links('W', 'S', 'E')), { id: 'roads-road-intersection', turn: 0 });
  assert.deepEqual(pieceFor(links('N', 'S', 'E')), { id: 'roads-road-intersection', turn: 1 });
  assert.deepEqual(pieceFor(links('E')), { id: 'roads-road-end-round', turn: 0 });
  assert.deepEqual(pieceFor(links('N')), { id: 'roads-road-end-round', turn: 1 });
  assert.equal(pieceFor(links('N', 'E', 'S', 'W')).id, 'roads-road-crossroad');
});

test('road cells are linked where a road steps from one into the next', () => {
  const mid = (cx: number, cy: number) => ({ x: cx * CELL + 1, y: cy * CELL + 1 });
  const way = { points: [mid(0, 0), { x: 2, y: 1 }, { x: 3, y: 1 }, mid(1, 0), { x: 4, y: 2 }, { x: 4, y: 3 }, mid(1, 1)] };
  const cells = roadCells([way]);
  assert.deepEqual([...cells.get('0,0')!].sort(), ['E']);
  assert.deepEqual([...cells.get('1,0')!].sort(), ['S', 'W']);
  assert.deepEqual([...cells.get('1,1')!].sort(), ['N']);
});
