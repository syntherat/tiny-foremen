import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGrid, closeTiles, findPath, isWalkable } from './grid.ts';
import { Targets } from './targets.ts';
import { harbourOf } from './harbour.ts';
import { buildTown } from '../server/town/layout.ts';
import type { WorldEvent } from './events.ts';

const FILES = [
  'README.md', 'package.json',
  'src/main.ts', 'src/app.ts', 'src/utils/a.ts', 'src/utils/b.ts',
  ...Array.from({ length: 30 }, (_, i) => `src/components/c${i}.tsx`),
];
const town = buildTown('/p/demo', FILES);
const grid = buildGrid(town);
const targets = new Targets(town, grid);

const ev = (kind: WorldEvent['kind'], extra: Partial<WorldEvent> = {}): WorldEvent =>
  ({ kind, project: '/p/demo', sessionId: 's', agentId: 'main', agentType: 'main', time: 0, ...extra });

test('walls and desks are blocked, doors and roads are open', () => {
  const b = town.buildings[0]!;
  assert.equal(isWalkable(grid, b.rect.x, b.rect.y), false, 'wall corner');
  assert.equal(isWalkable(grid, b.door.x, b.door.y), true, 'door');
  assert.equal(isWalkable(grid, b.desks[0]!.x, b.desks[0]!.y), false, 'desk');
  assert.equal(isWalkable(grid, town.gate.x, town.gate.y), true, 'the pier');
  assert.equal(isWalkable(grid, 0, 0), false, 'the sea');
  assert.equal(isWalkable(grid, -1, 0), false, 'off the map');
});

test('a path is a chain of single steps over walkable tiles', () => {
  const desk = town.buildings.find((b) => b.folder === 'src/components')!.desks[17]!;
  const path = findPath(grid, targets.gate(), targets.spotsFor(ev('edit', { file: desk.file })))!;
  assert.ok(path.length > 0);
  let prev = targets.gate();
  for (const p of path) {
    const dx = p.x - prev.x, dy = p.y - prev.y;
    assert.ok(Math.max(Math.abs(dx), Math.abs(dy)) === 1, 'one step at a time');
    assert.ok(isWalkable(grid, p.x, p.y), 'never through walls or desks');
    if (dx !== 0 && dy !== 0) {
      assert.ok(isWalkable(grid, prev.x + dx, prev.y) && isWalkable(grid, prev.x, prev.y + dy), 'no squeezing past a corner');
    }
    prev = p;
  }
  const end = path.at(-1)!;
  assert.equal(Math.abs(end.x - desk.x) + Math.abs(end.y - desk.y), 1, 'ends next to the desk');
});

test('every desk can be reached from the gate', () => {
  for (const b of town.buildings) for (const d of b.desks) {
    assert.ok(findPath(grid, targets.gate(), targets.spotsFor(ev('read', { file: d.file }))), d.file);
  }
});

test('test goes inside the testing ground fence; already there gives an empty path', () => {
  const spots = targets.spotsFor(ev('test', { command: 'npm test' }));
  const t = town.testingGround;
  assert.equal(spots.length, (t.w - 2) * (t.h - 2) - 2); // all but the two back corners (props)
  for (const s of spots) assert.ok(s.x > t.x && s.x < t.x + t.w - 1 && s.y > t.y && s.y < t.y + t.h - 1);
  assert.deepEqual(findPath(grid, spots[0]!, [spots[0]!]), []);
});

test('to-do lists go into the farmland, builds into the pasture', () => {
  for (const [kind, r] of [['plan', town.farmland], ['build', town.pasture]] as const) {
    const spots = targets.spotsFor(ev(kind, { command: 'x' }));
    assert.ok(spots.length > 0, kind);
    for (const s of spots) assert.ok(s.x > r.x && s.x < r.x + r.w - 1 && s.y > r.y && s.y < r.y + r.h - 1, kind);
    assert.ok(findPath(grid, targets.gate(), spots), `${kind} reachable`);
  }
});

test('research and installs go onto the pier, by where their ship ties up', () => {
  const pier = harbourOf(town)!.pier.slice(1);
  for (const cargo of ['small', 'medium', 'large'] as const) {
    const spots = targets.spotsFor(ev('install', { command: 'npm i', cargo }));
    assert.ok(spots.length > 0, cargo);
    for (const s of spots) assert.ok(pier.some((p) => p.x === s.x && p.y === s.y), `${cargo} on the pier`);
    assert.ok(findPath(grid, targets.gate(), spots), `${cargo} reachable`);
  }
  assert.ok(targets.spotsFor(ev('research', { command: 'q' })).length > 0);
});

test('any other command has no spots: the worker stays where it is', () => {
  assert.deepEqual(targets.spotsFor(ev('run', { command: 'git status' })), []);
});

test('home is just outside the root building, and reachable from the gate', () => {
  const root = town.buildings.find((b) => b.folder === '')!;
  const home = targets.home();
  assert.ok(home.some((p) => p.x === root.door.x && p.y === root.door.y + 1));
  assert.ok(findPath(grid, targets.gate(), home));
});

test('near() gives only walkable tiles around a point', () => {
  const desk = town.buildings[0]!.desks[0]!;
  const spots = targets.near(desk, 1);
  assert.ok(spots.length > 0 && spots.length < 9);
  for (const s of spots) assert.ok(isWalkable(grid, s.x, s.y));
});

test('a new file goes inside its folder building, or the nearest folder above it', () => {
  const utils = town.buildings.find((b) => b.folder === 'src/utils')!;
  assert.deepEqual(targets.spotsFor(ev('edit', { file: 'src/utils/new.ts' })), [{ x: utils.door.x, y: utils.door.y - 1 }]);
  const src = town.buildings.find((b) => b.folder === 'src')!;
  assert.deepEqual(targets.spotsFor(ev('edit', { file: 'src/brand/new/deep.ts' })), [{ x: src.door.x, y: src.door.y - 1 }]);
  assert.deepEqual(targets.spotsFor(ev('read')), [], 'no file: nowhere to go');
});

test('unreachable goal gives null', () => {
  const desk = town.buildings[0]!.desks[0]!;
  assert.equal(findPath(grid, targets.gate(), [desk]), null, 'a desk tile itself is blocked');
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
