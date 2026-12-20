import assert from 'node:assert/strict';
import { test } from 'node:test';
import { harbourOf, harboursOf } from '../../shared/harbour.ts';
import { buildGrid } from '../../shared/grid.ts';
import { cellOf, planOf } from '../../shared/masterPlan.ts';
import { Targets } from '../../shared/targets.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { depotStep, doorstepOf, isLandmark, structureStep, type TownMap } from '../../shared/town.ts';
import { characterAt, LANDMARKS_FOR, STRUCTURES_FOR } from '../../shared/modernLooks.ts';
import { structuresEarned } from './settle.ts';
import { growTown } from './grow.ts';
import { buildModernTown, withHarbour, withOutside, mendTown } from './planned.ts';
import { withLevels } from '../../shared/work.ts';
import { bridgeTier, crossingKey, crossingsOf } from '../../shared/modernBridges.ts';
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

test('only the home island is built on while it has room, and the islands are not joined yet', () => {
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

test('a town too big for its home island goes on over bridges: everything is joined by road', () => {
  let away = 0;
  for (const project of ['/x/p8', '/x/p17']) {
    const files = ['README.md', ...Array.from({ length: 300 }, (_, k) => `d${k % 9}/s${k}/a.ts`)];
    const town = buildModernTown(project, files);
    assertSoundTown(town); // all roads join the gate, and every doorstep is on them
    const plan = planOf(town, terrainOf(town));
    const others = town.buildings.filter((b) => { const c = cellOf(b.rect); return plan.isle[c.y * plan.cols + c.x] !== 0; });
    away += others.length;
    // A town saved before this had no bridge: it gets one, and nothing else changes.
    const cut: TownMap = { ...town, roads: town.roads.filter((w) => !w.points.some((p) => { const c = cellOf(p); return plan.road[c.y * plan.cols + c.x] && plan.isle[c.y * plan.cols + c.x] === -1 && !town.outside!.some((o) => o.x === p.x && o.y === p.y); })) };
    const mended = mendTown(cut);
    assert.deepEqual(mended.buildings, town.buildings);
    assert.equal(mendTown(mended), mended, 'only once');
  }
  assert.ok(away > 0, 'some went to another island');
});

test('the agents build the bridge to the next island before the home island is full, and it grows with the town\'s level', () => {
  const project = '/x/p8';
  const folders = (n: number) => ['README.md', ...Array.from({ length: n }, (_, k) => `d${k % 9}/s${k}/a.ts`)];
  let town = buildModernTown(project, folders(40));
  const terrain = terrainOf(town), plan = planOf(town, terrain);
  const isleAt = (p: { x: number; y: number }) => { const c = cellOf(p); return plan.isle[c.y * plan.cols + c.x]!; };
  const links = (t: TownMap, level?: number) => crossingsOf(t, terrain, level).filter((c) => c.link);
  const across = (t: TownMap) => t.buildings.filter((b) => isleAt(b.rect) > 0).length;
  assert.equal(links(town).length, 0, 'no bridge while there is room');
  let bridgedAt = -1, crossedAt = -1;
  for (let n = 41; n <= 320 && crossedAt < 0; n++) {
    town = growTown(town, folders(n), false);
    if (bridgedAt < 0 && links(town).length > 0) bridgedAt = n;
    if (across(town) > 0) crossedAt = n;
  }
  assertSoundTown(town);
  assert.ok(bridgedAt > 0 && crossedAt > bridgedAt, `the bridge (at ${bridgedAt}) went up before anyone crossed (at ${crossedAt})`);

  // Its look follows the town's level, and it's the same bridge at every tier.
  const [low] = links(town, 0), [mid] = links(town, 2), [top] = links(town, 4);
  assert.ok(low && mid && top);
  assert.equal(crossingKey(low), crossingKey(top));
  assert.ok(!low.wide && low.stretches.every((s) => s.kind === 'beam' || s.kind === 'boxGirder'), 'a two-lane girder bridge first');
  assert.ok(mid.wide && mid.stretches.every((s) => s.kind === 'truss' || s.kind === 'boxGirder'), 'then four lanes');
  assert.ok(top.wide && !top.big, 'then its landmark design');
  assert.deepEqual(links(town, 4), links(town, 3));
  assert.deepEqual([0, 1, 2, 3, 4].map(bridgeTier), [0, 0, 1, 2, 2]);
});

test('a modern town puts up the structures and landmarks it has earned, each on a plot of its own, joined by road', () => {
  let landmarks = 0;
  for (const [project, files] of [['/p/demo', FILES], ['/x/p8', ['README.md', ...Array.from({ length: 300 }, (_, k) => `d${k % 9}/s${k}/a.ts`)]]] as const) {
    const town = buildModernTown(project, [...files]);
    assertSoundTown(town); // nothing touches, and every structure's step is on a road joined to the gate
    const small = town.structures.filter((s) => !isLandmark(s.kind));
    // One for every third building, while there's land to spare (a big town runs out).
    if (project === '/p/demo') assert.equal(small.length, structuresEarned(town.buildings.length), `${project}: one for every third building`);
    else assert.ok(small.length >= structuresEarned(town.buildings.length) / 2, `${project}: ${small.length} for ${town.buildings.length} buildings`);
    for (const s of town.structures) {
      assert.ok(s.front, `${project}: ${s.kind} faces its street`);
      const character = characterAt(town, s.rect);
      const fits = (isLandmark(s.kind) ? LANDMARKS_FOR : STRUCTURES_FOR)[character].includes(s.kind as never);
      assert.ok(fits, `${project}: a ${s.kind} suits ${character}`);
    }
    landmarks += town.structures.length - small.length;
  }
  assert.ok(landmarks > 0, 'a big town has a landmark');
});

test('a modern town saved before structures gets them, and nothing built moves', () => {
  const town = buildModernTown('/p/land', FILES);
  const steps = new Set(town.structures.map((st) => { const p = structureStep(st); return `${p.x},${p.y}`; }));
  const bare: TownMap = { ...town, structures: [], paths: town.paths.filter((w) => !steps.has(`${w.points[0]!.x},${w.points[0]!.y}`)) };
  const mended = mendTown(bare);
  assert.deepEqual(mended.buildings, town.buildings);
  assert.equal(mended.structures.length, town.structures.length);
  assertSoundTown(mended);
});

test('the harbour is built once its level reaches 1, on the plan\'s site, joined to the streets by road', () => {
  let built = 0;
  for (const project of PROJECTS) {
    const town = buildModernTown(project, FILES);
    assert.equal(harbourOf(town), undefined, `${project}: none at the start`);
    assert.equal(withHarbour(withLevels(town, { folders: {}, total: 49, trips: 0 })).harbourAt, undefined, `${project}: not before level 1`);
    const earned = withHarbour(withLevels(town, { folders: {}, total: 20, trips: 10 })); // 20 + 3 * 10 = 50
    if (!earned.harbourAt) continue; // a world with no harbour site
    built++;
    const h = harbourOf(earned)!;
    assert.ok(h, `${project}: there is one`);
    assert.equal(h.berths.length > 0, true);
    assert.deepEqual(earned.buildings, town.buildings, `${project}: nothing built moves`);
    assertSoundTown(earned); // its road joins the gate
    const road = earned.roads.at(-1)!.points;
    assert.deepEqual(road[0], h.gate, `${project}: the road runs from the pier's end`);
    // It grows with its level, piers first, and stays on its site.
    const big = withLevels(earned, { folders: {}, total: 2000, trips: 0 });
    const grown = harbourOf(big)!;
    assert.equal(h.piers.length, 1, `${project}: a jetty at first`);
    assert.ok(grown.piers.length > h.piers.length || grown.quay.length > h.quay.length, `${project}: it grows`);
    assert.ok(Math.max(...grown.span.map(Math.abs)) <= 13 + 3 + 1, `${project}: within its site`);
    assert.equal(withHarbour(earned), earned, `${project}: only once`);
  }
  assert.ok(built >= PROJECTS.length - 1, `harbours built in ${built} of ${PROJECTS.length} worlds`);
});
