import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTown } from '../server/town/layout.ts';
import { sketchOf, sortIslands } from './chart.ts';
import { buildingKind } from './kinds.ts';

test('sortIslands: by last use, by who needs you, by name', () => {
  const all = [
    { name: 'b', used: 3, workers: 0, asking: 0 },
    { name: 'c', used: 1, workers: 1, asking: 1 },
    { name: 'a', used: 2, workers: 4, asking: 0 },
  ];
  const names = (by: 'recent' | 'busy' | 'name') => sortIslands(all, by).map((i) => i.name).join('');
  assert.equal(names('recent'), 'bac');
  assert.equal(names('busy'), 'cab');
  assert.equal(names('name'), 'abc');
});

test('sketchOf: no files, but every building keeps its kind', () => {
  const town = buildTown('/p/demo', ['README.md', 'src/a.ts', 'docs/guide.md', 'tests/a.test.ts']);
  const sketch = sketchOf(town);
  assert.ok(sketch.buildings.every((b) => b.desks.length === 0));
  assert.deepEqual(sketch.buildings.map(buildingKind), town.buildings.map(buildingKind));
});
