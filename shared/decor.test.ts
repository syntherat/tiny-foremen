import { harbourOf } from './harbour.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decorate } from './decor.ts';
import { buildGrid, findPath, isWalkable } from './grid.ts';
import { buildingKind, fileKind } from './kinds.ts';
import { Targets } from './targets.ts';
import { buildTown } from '../server/town/layout.ts';
import { terrainOf } from './terrain.ts';
import type { WorldEvent } from './events.ts';
import { yardGate, yardsOf, type Rect } from './town.ts';

// Many folders of different sizes, so the town has gaps of open land.
const FILES = [
  'README.md', 'package.json',
  ...Array.from({ length: 30 }, (_, i) => `src/components/c${i}.tsx`),
  ...Array.from({ length: 9 }, (_, i) => `src/lib/l${i}.ts`),
  ...Array.from({ length: 12 }, (_, i) => `docs/guide${i}.md`),
  ...Array.from({ length: 7 }, (_, i) => `assets/img${i}.png`),
  ...Array.from({ length: 5 }, (_, i) => `config/c${i}.yaml`),
  'scripts/build.sh', 'tests/a.test.ts', 'tests/b.test.ts',
  ...Array.from({ length: 20 }, (_, i) => `packages/p${i % 5}/src/f${i}.ts`),
];
const town = buildTown('/p/demo', FILES);
const decor = decorate(town);
const grid = buildGrid(town, decor);
const filled = new Set(decor.filled.map((p) => `${p.x},${p.y}`));
const targets = new Targets(town, grid);
const ev = (kind: WorldEvent['kind'], extra: Partial<WorldEvent> = {}): WorldEvent =>
  ({ kind, project: '/p/demo', sessionId: 's', agentId: 'main', agentType: 'main', time: 0, ...extra });

test('every desk and the testing ground can be reached from the gate, around trees and props', () => {
  for (const b of town.buildings) for (const d of b.desks) {
    assert.ok(findPath(grid, targets.gate(), targets.spotsFor(ev('read', { file: d.file }))), d.file);
  }
  assert.ok(findPath(grid, targets.gate(), targets.spotsFor(ev('test'))), 'testing ground');
  assert.ok(findPath(grid, targets.gate(), targets.home()), 'home');
});

test('roads and paths stay clear; wild things and props keep off them and off buildings', () => {
  const inRect = (x: number, y: number) => (r: Rect) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  const builtAt = (x: number, y: number) => [...town.buildings, ...town.structures].map((b) => b.rect).some(inRect(x, y));
  const yardAt = (x: number, y: number) => yardsOf(town).map((yd) => yd.rect).some(inRect(x, y));
  for (const k of [...decor.road, ...decor.path]) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    assert.ok(isWalkable(grid, x, y), `way ${k} is walkable`);
  }
  for (const p of [...decor.wilds, ...decor.props]) {
    const k = `${p.x},${p.y}`;
    assert.ok(!decor.road.has(k) && !decor.path.has(k) && !builtAt(p.x, p.y), `${k} is on open land`);
  }
  for (const p of decor.wilds) assert.ok(!yardAt(p.x, p.y), `${p.x},${p.y} is not in a yard`);
  // In a yard, props stand only in its back corners, inside the fence.
  for (const { rect: r } of yardsOf(town)) {
    const inside = decor.props.filter((p) => inRect(p.x, p.y)(r));
    assert.deepEqual(inside.map((p) => `${p.x - r.x},${p.y - r.y}`).sort(), ['1,1', `${r.w - 2},1`].sort());
  }
  assert.ok(decor.wilds.some((w) => w.kind === 'tree' || w.kind === 'pine' || w.kind === 'palm' || w.kind === 'cactus'), 'there are trees');
  assert.ok(decor.road.size > 0);
});

test('water and hills stop you, but not on a bridge or the harbour\'s quays; the pier is a bridge', () => {
  const terrain = terrainOf(town);
  const quay = new Set((harbourOf(town)?.quay ?? []).map((p) => `${p.x},${p.y}`));
  assert.ok(decor.bridge.has(`${town.gate.x},${town.gate.y}`), 'the gate is out on the pier');
  for (let y = 0; y < town.height; y++) for (let x = 0; x < town.width; x++) {
    if (terrain.isHill(x, y)) assert.ok(!isWalkable(grid, x, y), `hill ${x},${y}`);
    const dry = decor.bridge.has(`${x},${y}`) || filled.has(`${x},${y}`) || quay.has(`${x},${y}`);
    if (terrain.isWater(x, y) && !dry) assert.ok(!isWalkable(grid, x, y), `water ${x},${y}`);
  }
});

test('every door has a footpath or road on its doorstep', () => {
  for (const b of town.buildings) {
    const k = `${b.door.x},${b.door.y + 1}`;
    assert.ok(decor.path.has(k) || decor.road.has(k), `${b.folder || 'root'} door`);
  }
});

test('every yard has a fence with one gate, and its gate has a path to a road', () => {
  for (const { kind, rect: t } of yardsOf(town)) {
    const gate = yardGate(t);
    assert.equal(isWalkable(grid, t.x, t.y), false, `${kind} fence corner`);
    assert.equal(isWalkable(grid, gate.x, gate.y), true, `${kind} gate`);
    assert.equal(isWalkable(grid, t.x + 2, t.y + 2), true, `${kind} inside`);
    const step = `${gate.x},${gate.y + 1}`;
    assert.ok(decor.path.has(step) || decor.road.has(step), `${kind} gate path`);
    assert.ok(findPath(grid, town.gate, [{ x: t.x + 2, y: t.y + 2 }]), `${kind} reachable`);
  }
});

test('same town, same decorations', () => {
  const again = decorate(buildTown('/p/demo', [...FILES].reverse()));
  assert.deepEqual(again.wilds, decor.wilds);
  assert.deepEqual(again.props, decor.props);
  assert.deepEqual([...again.path].sort(), [...decor.path].sort());
});

test('file and building kinds', () => {
  assert.equal(fileKind('src/a.tsx'), 'code');
  assert.equal(fileKind('README.md'), 'doc');
  assert.equal(fileKind('a/b.yaml'), 'data');
  assert.equal(fileKind('logo.PNG'), 'media');
  assert.equal(fileKind('Makefile'), 'other');
  const kindOf = (folder: string) => buildingKind(town.buildings.find((b) => b.folder === folder)!);
  assert.equal(kindOf(''), 'hall');
  assert.equal(kindOf('src/components'), 'market');
  assert.equal(kindOf('docs'), 'library');
  assert.equal(kindOf('assets'), 'gallery');
  assert.equal(kindOf('config'), 'barn');
  assert.equal(kindOf('scripts'), 'shed');
  assert.equal(kindOf('tests'), 'lab');
});
