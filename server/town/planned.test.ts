import assert from 'node:assert/strict';
import { test } from 'node:test';
import { harboursOf } from '../../shared/harbour.ts';
import { buildGrid } from '../../shared/grid.ts';
import { cellOf, planOf } from '../../shared/masterPlan.ts';
import { Targets } from '../../shared/targets.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { depotStep, doorstepOf, type TownMap } from '../../shared/town.ts';
import { growTown } from './grow.ts';
import { buildModernTown, withOutside } from './planned.ts';
import { assertSoundTown, deskFiles } from './townChecks.ts';

// A project of a few kinds of folder, some big.
const FILES = [
  'README.md', 'package.json',
  ...Array.from({ length: 40 }, (_, i) => `src/core/f${i}.ts`),
  'src/index.ts', 'src/app.ts', 'src/utils/math.ts',
  'docs/guide.md', 'docs/api.md', 'tests/app.test.ts', 'scripts/build.sh', 'data/a.json', 'data/b.json',
];
const PROJECTS = ['/p/demo', '/p/land', '/a/app', '/b/app', '/x/y', '/work/tiny'];

test('a modern town is sound, every time', () => {
  for (const project of PROJECTS) {
    const town = buildModernTown(project, FILES);
    assert.ok(town.world.modern, project);
    assertSoundTown(town);
    assert.deepEqual(deskFiles(town), [...FILES].sort(), `${project}: every file is in a building`);
    assert.deepEqual(buildModernTown(project, FILES), town, `${project}: the same files, the same town`);
  }
});

test('the hall is on the plot nearest the start, and workers arrive on its street', () => {
  for (const project of PROJECTS) {
    const town = buildModernTown(project, FILES);
    const plan = planOf(town, terrainOf(town));
    const hall = town.buildings.find((b) => b.folder === '')!;
    const start = cellOf(hall.rect);
    assert.ok(Math.hypot(start.x - plan.start.x, start.y - plan.start.y) < 8, `${project}: the hall is near the start`);
    const step = doorstepOf(hall);
    assert.ok(Math.abs(step.x - town.gate.x) + Math.abs(step.y - town.gate.y) <= 4, `${project}: the stop is by the hall's door`);
  }
});

test('there is no harbour at the start: research and installs wait at the depot\'s gate', () => {
  for (const project of PROJECTS) {
    const town = buildModernTown(project, FILES);
    assert.equal(town.harbour, undefined);
    assert.equal(harboursOf(town).length, 0, project);
    const depot = town.depot!;
    assert.ok(depot, `${project}: a depot`);
    const step = depotStep(depot);
    for (const kind of ['research', 'install'] as const) {
      const spots = new Targets(town, buildGrid(town)).spotsFor({ kind } as never);
      assert.ok(spots.length > 0, project);
      for (const s of spots) assert.ok(Math.abs(s.x - step.x) <= 3 && Math.abs(s.y - step.y) <= 3, `${project}: ${kind} waits by the depot`);
      assert.ok(!spots.some((s) => s.x === step.x && s.y === step.y), `${project}: not in the gateway, where the truck comes out`);
    }
  }
});

test('the outside road runs from the streets, straight over the sea, to the map\'s edge', () => {
  for (const project of PROJECTS) {
    const town = buildModernTown(project, FILES);
    const terrain = terrainOf(town);
    const line = town.outside!;
    assert.ok(line && line.length > 3, project);
    const last = line.at(-1)!;
    assert.ok(last.x === 0 || last.y === 0 || last.x === town.width - 1 || last.y === town.height - 1, `${project}: it reaches the edge`);
    const dx = line[1]!.x - line[0]!.x, dy = line[1]!.y - line[0]!.y;
    line.forEach((p, i) => assert.deepEqual(p, { x: line[0]!.x + dx * i, y: line[0]!.y + dy * i }, `${project}: straight`));
    assert.ok(terrain.isSea(last.x, last.y), `${project}: it leaves over the sea`);
    assert.ok(!terrain.isWater(line[0]!.x, line[0]!.y), `${project}: it starts on land`);
    assert.ok(town.roads.some((w) => w.points.length === line.length && w.points.at(-1)!.x === line[0]!.x && w.points.at(-1)!.y === line[0]!.y), `${project}: it is a road`);
    // The depot is on a plot near where it leaves the island (the nearest there is can be some way off).
    const d = town.depot!;
    assert.ok(Math.hypot(d.rect.x - line[0]!.x, d.rect.y - line[0]!.y) < 80, `${project}: the depot is by the road`);
  }
});

test('a modern town saved before the outside road gets one, and nothing built moves', () => {
  const town = buildModernTown('/p/demo', FILES);
  const step = depotStep(town.depot!);
  const before: TownMap = { ...town, outside: undefined, depot: undefined, roads: town.roads.filter((w) => w.points.length !== town.outside!.length), paths: town.paths.filter((w) => !(w.points[0]!.x === step.x && w.points[0]!.y === step.y)) };
  const after = withOutside(before);
  assert.ok(after.outside && after.depot);
  assertSoundTown(after);
  assert.deepEqual(after.buildings, before.buildings);
  assert.deepEqual(after.roads.slice(0, before.roads.length), before.roads);
  assert.equal(withOutside(after), after, 'only once');
});

test('a worker on a file goes to its building\'s door', () => {
  const town = buildModernTown('/p/demo', FILES);
  const targets = new Targets(town, buildGrid(town));
  const docs = town.buildings.find((b) => b.folder === 'docs')!;
  const spots = targets.spotsFor({ kind: 'read', file: 'docs/guide.md' } as never);
  assert.deepEqual(spots[0], doorstepOf(docs));
});

test('only the home island is built on, and the islands are not joined yet', () => {
  for (const project of PROJECTS) {
    const town = buildModernTown(project, FILES);
    const plan = planOf(town, terrainOf(town));
    for (const b of town.buildings) {
      const c = cellOf(b.rect);
      assert.equal(plan.isle[c.y * plan.cols + c.x], 0, `${project}: ${b.folder} is on the home island`);
    }
    assert.equal(town.bridges, undefined);
  }
});

test('a big folder stands in the city or among industry, data among industry or farms', () => {
  const town = buildModernTown('/p/demo', FILES);
  const plan = planOf(town, terrainOf(town));
  const characterOf = (folder: string) => {
    const b = town.buildings.find((x) => x.folder === folder)!;
    const c = cellOf(b.rect);
    return plan.districts[plan.district[c.y * plan.cols + c.x]!]!.character;
  };
  assert.ok(['city', 'industrial'].includes(characterOf('src/core')), characterOf('src/core'));
  assert.ok(['industrial', 'farmland', 'city', 'suburb', 'village'].includes(characterOf('data')));
});

test('it grows in place: nothing built moves, new folders take new plots', () => {
  for (const project of PROJECTS.slice(0, 3)) {
    const before = buildModernTown(project, FILES);
    const files = [...FILES.filter((f) => f !== 'docs/guide.md' && f !== 'docs/api.md'), 'lib/x.ts', 'lib/deep/y.ts', 'src/core/new.ts'];
    const after: TownMap = growTown(before, files, false);
    assertSoundTown(after);
    assert.deepEqual(deskFiles(after), [...files].sort());
    for (const b of before.buildings.filter((b) => b.folder !== 'docs')) {
      assert.deepEqual(after.buildings.find((x) => x.folder === b.folder)?.rect, b.rect, `${project}: ${b.folder} stays put`);
    }
    assert.deepEqual(after.roads.slice(0, before.roads.length), before.roads, `${project}: streets stay`);
    assert.ok(after.cleared.length > before.cleared.length, `${project}: the emptied docs building leaves its lot`);
  }
});
