import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Grid } from './grid.ts';
import { endOf, planJourney, type FerryStops } from './journey.ts';

// Three islands in a row: '.' is land, '~' water.
const ROWS = ['...~~...~~...', '...~~...~~...'];
const grid: Grid = { width: 13, height: 2, blocked: Uint8Array.from(ROWS.join('').split('').map((c) => (c === '~' ? 1 : 0))) };
const stops: FerryStops[] = [
  { ferry: 0, ends: [[{ x: 2, y: 0 }], [{ x: 5, y: 0 }]] },
  { ferry: 1, ends: [[{ x: 10, y: 1 }], [{ x: 7, y: 1 }]] },
];

test('on the same land: just a walk', () => {
  const journey = planJourney(grid, grid, stops, { x: 0, y: 0 }, [{ x: 2, y: 1 }])!;
  assert.equal(journey.by, undefined);
  assert.deepEqual(journey.path.at(-1), { x: 2, y: 1 });
  assert.deepEqual(planJourney(grid, grid, stops, { x: 0, y: 0 }, [{ x: 0, y: 0 }]), { path: [] });
});

test('over two seas: two ferries, with a walk between, either way round', () => {
  const there = planJourney(grid, grid, stops, { x: 0, y: 0 }, [{ x: 12, y: 0 }])!;
  assert.deepEqual([there.by!.ferry, there.by!.from, there.by!.land], [0, 0, { x: 5, y: 0 }]);
  const then = there.by!.then;
  assert.deepEqual(then.path.at(-1), { x: 7, y: 1 });
  assert.deepEqual([then.by!.ferry, then.by!.from, then.by!.land], [1, 1, { x: 10, y: 1 }]);
  assert.deepEqual(endOf(there), { x: 12, y: 0 });

  const back = planJourney(grid, grid, stops, { x: 12, y: 0 }, [{ x: 0, y: 0 }])!;
  assert.deepEqual([back.by!.ferry, back.by!.from, back.by!.then.by!.ferry, back.by!.then.by!.from], [1, 0, 0, 1]);
});

test('a goal on this land is taken before one over the sea', () => {
  const journey = planJourney(grid, grid, stops, { x: 0, y: 0 }, [{ x: 12, y: 0 }, { x: 2, y: 1 }])!;
  assert.equal(journey.by, undefined);
});

test('ending right where the ferry lands', () => {
  const journey = planJourney(grid, grid, stops, { x: 0, y: 0 }, [{ x: 5, y: 0 }])!;
  assert.deepEqual(journey.by!.then, { path: [] });
  assert.deepEqual(endOf(journey), { x: 5, y: 0 });
});

test('no ferry there: no way', () => {
  assert.equal(planJourney(grid, grid, stops.slice(0, 1), { x: 0, y: 0 }, [{ x: 12, y: 0 }]), null);
  assert.equal(planJourney(grid, grid, [], { x: 0, y: 0 }, [{ x: 12, y: 0 }]), null);
});
