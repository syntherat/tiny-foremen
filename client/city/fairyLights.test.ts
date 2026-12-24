import assert from 'node:assert/strict';
import { test } from 'node:test';
import { edgesOf } from '../../shared/city/stands.ts';
import { alongRim, bulbsOf, hanging, type Wall, thinned } from './fairyLights.ts';

test('bulbs hang along the outside of a roof, not round what stands on it or in it', () => {
  const w = 60, h = 40, on = new Uint8Array(w * h).fill(1);
  for (let y = 15; y < 22; y++) for (let x = 20; x < 32; x++) on[y * w + x] = 0; // a hole in the middle
  const { edge, walls } = bulbsOf({ w, h, on });
  assert.ok(edge.length > 25);
  for (const [x, y] of edge) assert.ok(x === 0 || y === 0 || x === w - 1 || y === h - 1, `${x},${y}`);
  assert.ok(walls.length > 5);
  for (const wall of walls) assert.equal(wall.y, h - 1);
});

test('what hangs ends above the ground and above the next roof, and is not on every building', () => {
  const ground = { originX: 200, originY: 300, height: 400 }, tall: Wall[] = Array.from({ length: 30 }, (_, i) => ({ x: 25 + i * 5, y: 20, room: i < 15 ? 25 : Infinity })), low = tall.map(w => ({ ...w, y: 140 }));
  for (const walls of [tall, low]) {
    assert.equal(hanging(walls, 0.99, ground).length, 0);
    for (let luck = 0; luck < 0.3; luck += 0.02) {
      const bulbs = hanging(walls, luck, ground);
      assert.ok(bulbs.length);
      for (const [x, y] of bulbs) { const wall = walls.find(w => w.x === x)!; assert.ok(y < wall.y + wall.room && y < 200 - Math.abs(x - 100) / 2); }
    }
  }
  assert.ok(hanging(tall, 0.1, ground).length < tall.length * 6, 'the wall can still be seen');
});

test('the open grounds have lights round their roof from every side, and curtains only on the walls in view', () => {
  for (const [design, ground] of [['football0', { originX: 915, originY: 610, height: 1071 }], ['ballpark0', { originX: 915, originY: 773, height: 1234 }]] as const) for (let turn = 0; turn < 4; turn++) {
    const { edge, walls } = alongRim(edgesOf(design), turn, ground);
    assert.ok(edge.length > 120, `${design} ${turn}: ${edge.length}`);
    assert.ok(walls.length > 20 && walls.length < edge.length);
    for (const [x, y] of edge) assert.ok(x > 0 && x < 916 && y > 0 && y < 540, `${design} ${turn}: ${x},${y}`);
  }
  assert.deepEqual(edgesOf('grounds0'), []);
});

test('from far away there are fewer bulbs, still in all colours', () => {
  const near = Array.from({ length: 100 }, (_, n): [number, number, number] => [n, 0, n % 5]), far = thinned(near);
  assert.equal(far.length, 20);
  assert.equal(new Set(far.map(([, , colour]) => colour)).size, 5);
  assert.ok(thinned(near.map(([x, y]) => [x, y, 6])).every(([, , colour]) => colour === 6), 'icy white stays icy white');
});
