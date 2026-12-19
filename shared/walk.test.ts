import assert from 'node:assert/strict';
import { test } from 'node:test';
import { smoothWay, wander, STEPS } from './curve.ts';
import { facingOf, walkLine, type Ground } from './walk.ts';

// Ground as text: # blocked, = a way, . grass.
function groundOf(rows: string[]): Ground {
  const at = (x: number, y: number) => rows[y]?.[x] ?? '#';
  return { isOpen: (x, y) => at(x, y) !== '#', isWay: (x, y) => at(x, y) === '=' };
}
const mid = (x: number, y: number) => ({ x: x + 0.5, y: y + 0.5 });

test('the line starts where the worker stands and ends in the middle of the last tile', () => {
  const tiles = [{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 1 }];
  const line = walkLine({ x: 0.5, y: 0.5 }, tiles, groundOf(['....', '....']));
  assert.equal(line.length, tiles.length * STEPS + 1);
  assert.deepEqual(line[0], { x: 0.5, y: 0.5 });
  assert.deepEqual(line.at(-1), mid(2, 1));
});

test('a staircase over grass becomes a straight diagonal', () => {
  const tiles = Array.from({ length: 16 }, (_, i) => ({ x: Math.floor(i / 2) + 1, y: Math.floor((i + 1) / 2) }));
  const line = walkLine(mid(0, 0), tiles, groundOf(Array.from({ length: 10 }, () => '.'.repeat(10))));
  // Distance from the staircase's own diagonal, x - y = 0.5; its tile middles are 0.35 off it.
  const off = (p: { x: number; y: number }) => Math.abs(p.x - p.y - 0.5) / Math.SQRT2;
  const middle = line.slice(STEPS * 4, -STEPS * 4);
  assert.ok(Math.max(...middle.map(off)) < 0.2, `${Math.max(...middle.map(off))}`);
});

test('rounding a corner never brings it close to something blocked', () => {
  const rows = [
    '....',
    '.##.',
    '.#..',
  ];
  // Round the wall's corner: down the left side, then along the bottom... no, round the top.
  const tiles = [{ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 1 }, { x: 3, y: 2 }, { x: 2, y: 2 }];
  const ground = groundOf(rows);
  const line = walkLine(mid(0, 2), tiles, ground);
  for (const p of line) {
    for (const [dx, dy] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]] as const) {
      assert.ok(ground.isOpen(Math.floor(p.x + dx!), Math.floor(p.y + dy!)), `too close at ${p.x.toFixed(2)},${p.y.toFixed(2)}`);
    }
  }
});

test('on a road it walks the curve the track is drawn with', () => {
  const tiles = Array.from({ length: 14 }, (_, i) => ({ x: i + 1, y: i < 7 ? 0 : 1 }));
  const rows = ['=' .repeat(16), '=' .repeat(16), '=' .repeat(16)];
  const line = walkLine(mid(0, 0), tiles, groundOf(rows));
  const all = [{ x: 0, y: 0 }, ...tiles];
  const track = wander(smoothWay(all), () => 1);
  // Away from the ends (where the worker eases on and off) they match closely.
  for (let i = STEPS * 3; i < line.length - STEPS * 3; i++) {
    assert.ok(Math.hypot(line[i]!.x - track[i]!.x, line[i]!.y - track[i]!.y) < 0.05, `point ${i}`);
  }
});

test('facing turns to 8 directions, and ignores small wobbles', () => {
  assert.equal(facingOf(1, 0, 0), 2, 'along x');
  assert.equal(facingOf(0, 1, 0), 4, 'down y');
  assert.equal(facingOf(1, 1, 0), 3, 'towards you');
  assert.equal(facingOf(-1, -1, 0), 7);
  // A heading well past half way between 2 and 3 doesn't flick a worker facing 2...
  assert.equal(facingOf(Math.cos(Math.PI / 8 + 0.3), Math.sin(Math.PI / 8 + 0.3), 2), 2);
  // ...but a clear turn does.
  assert.equal(facingOf(1, 1, 2), 3);
  assert.equal(facingOf(0, 0, 5), 5, 'standing still: as it was');
});
