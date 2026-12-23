import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGrid, closeTiles, findPath, isWalkable } from './grid.ts';
import { buildTown } from '../server/town/layout.ts';

const FILES = [
  'README.md', 'package.json',
  'src/main.ts', 'src/app.ts', 'src/utils/a.ts', 'src/utils/b.ts',
  ...Array.from({ length: 30 }, (_, i) => `src/components/c${i}.tsx`),
];
const town = buildTown('/p/demo', FILES);
const grid = buildGrid(town);

test('walls and desks are blocked, doors and roads are open', () => {
  const b = town.buildings[0]!;
  assert.equal(isWalkable(grid, b.rect.x, b.rect.y), false, 'wall corner');
  assert.equal(isWalkable(grid, b.door.x, b.door.y), true, 'door');
  assert.equal(isWalkable(grid, b.desks[0]!.x, b.desks[0]!.y), false, 'desk');
  assert.equal(isWalkable(grid, town.gate.x, town.gate.y), true, 'the pier');
  assert.equal(isWalkable(grid, 0, 0), false, 'the sea');
  assert.equal(isWalkable(grid, -1, 0), false, 'off the map');
});

test('closeTiles blocks tiles in a copy; a path goes round them, or there is none', () => {
  const open = { width: 5, height: 3, blocked: new Uint8Array(15) };
  // A wall down the middle column with one gap at y = 1: the "bridge".
  for (const y of [0, 2]) open.blocked[y * 5 + 2] = 1;
  const closed = closeTiles(open, [{ x: 2, y: 1 }]);
  assert.equal(isWalkable(open, 2, 1), true, 'the original is left as it is');
  assert.equal(isWalkable(closed, 2, 1), false);
  assert.equal(findPath(closed, { x: 0, y: 1 }, [{ x: 4, y: 1 }]), null, 'no way over while it is laid');
  assert.equal(findPath(open, { x: 0, y: 1 }, [{ x: 4, y: 1 }])!.length, 4);
  const wide = { width: 5, height: 3, blocked: new Uint8Array(15) };
  const round = findPath(closeTiles(wide, [{ x: 2, y: 1 }]), { x: 0, y: 1 }, [{ x: 4, y: 1 }])!;
  assert.ok(round.every((p) => !(p.x === 2 && p.y === 1)), 'goes round when it can');
});

// Grids as text: # blocked, = a way, . grass.
function gridOf(rows: string[]) {
  const width = rows[0]!.length, text = rows.join('');
  return {
    width, height: rows.length,
    blocked: Uint8Array.from([...text].map((c) => (c === '#' ? 1 : 0))),
    way: Uint8Array.from([...text].map((c) => (c === '=' ? 1 : 0))),
  };
}

test('open ground is crossed diagonally, not in a staircase', () => {
  const path = findPath(gridOf(['....', '....', '....', '....']), { x: 0, y: 0 }, [{ x: 3, y: 3 }])!;
  assert.deepEqual(path, [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }]);
});

test('no diagonal past the corner of something blocked', () => {
  const path = findPath(gridOf(['.#', '..']), { x: 0, y: 0 }, [{ x: 1, y: 1 }])!;
  assert.deepEqual(path, [{ x: 0, y: 1 }, { x: 1, y: 1 }]);
});

test('workers keep to the road unless the way round is much longer', () => {
  const g = gridOf([
    '.......',
    '.......',
    '=======',
  ]);
  const path = findPath(g, { x: 0, y: 2 }, [{ x: 6, y: 2 }])!;
  assert.ok(path.every((p) => p.y === 2), 'along the road');
  // Straight over the grass is 6 steps; down to a road and back would be longer.
  const far = gridOf(['.......', '.......', '.......', '.......', '=======']);
  assert.ok(findPath(far, { x: 0, y: 0 }, [{ x: 6, y: 0 }])!.every((p) => p.y === 0), 'not a long way round');
});
