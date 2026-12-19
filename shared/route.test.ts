import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BRIDGE, RouteFinder, wander } from './route.ts';

// Maps as text: S start, G goal, # wall, ~ water, : rough ground, . easy ground.
const PRICES: Record<string, number> = { '#': 0, '~': BRIDGE, ':': 3 };
function route(rows: string[]): string[] {
  const width = rows[0]!.length, text = rows.join('');
  const chain = new RouteFinder(width, rows.length).find(text.indexOf('S'), (i) => PRICES[text[i]!] ?? 1, (i) => text[i] === 'G');
  chain.slice(1).forEach((tile, i) => {
    const step = [Math.abs((tile % width) - (chain[i]! % width)), Math.abs(Math.floor(tile / width) - Math.floor(chain[i]! / width))];
    assert.equal(step[0]! + step[1]!, 1, 'one step at a time, never diagonal');
  });
  // The map again, with the route drawn on it.
  return rows.map((row, y) => [...row].map((c, x) => (chain.includes(y * width + x) ? (c === '~' ? '=' : 'o') : c)).join(''));
}

test('a diagonal comes out as an even staircase', () => {
  assert.deepEqual(route(['S...', '....', '....', '...G']), ['oo..', '.oo.', '..oo', '...o']);
});

test('goes round a pond, but over a river, square on', () => {
  assert.ok(!route(['......', 'S.~~.G', '......']).join('').includes('='));
  const bridges = route(['..~~..', 'S.~~..', '..~~..', '..~~.G']).map((row) => row.split('=').length - 1);
  assert.deepEqual(bridges.filter((n) => n > 0), [2], 'all of the bridge is in one row');
});

test('never goes through a wall, or between two that touch at the corner', () => {
  assert.deepEqual(route(['S#G', '...']), ['o#o', 'ooo']);
  assert.deepEqual(route(['S#.', '#.G']), ['S#.', '#.G']); // no way
});

test('bends round rough ground', () => {
  assert.deepEqual(route(['.....', 'S:::G', ':::::'])[0], 'ooooo');
});

test('stops at the first goal tile it meets, even halfway a diagonal step', () => {
  const chain = new RouteFinder(3, 3).find(0, () => 1, (i) => i === 1 || i === 4);
  assert.deepEqual(chain, [0, 1]);
});

test('starting on the goal is the whole route', () => {
  assert.deepEqual(new RouteFinder(3, 3).find(4, () => 1, (i) => i === 4), [4]);
});

test('a second search is not confused by the first', () => {
  const finder = new RouteFinder(5, 1);
  const search = () => finder.find(0, () => 1, (i) => i === 4);
  assert.deepEqual(search(), [0, 1, 2, 3, 4]);
  assert.deepEqual(search(), [0, 1, 2, 3, 4]);
});

test('the ground is uneven, but changes little from tile to tile', () => {
  const row = Array.from({ length: 300 }, (_, x) => wander(7, x, 3));
  assert.ok(Math.min(...row) >= 0.7 && Math.max(...row) <= 1.9);
  assert.ok(Math.max(...row) - Math.min(...row) > 0.7);
  row.slice(1).forEach((n, i) => assert.ok(Math.abs(n - row[i]!) < 0.6));
});
