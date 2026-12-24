import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildModernTown } from '../server/town/planned.ts';
import type { WorldEvent } from './events.ts';
import {
  AIRPORT_STEPS, airportLevel, BUILDING_STEPS, countWork, DISTRICT_STEPS, FLIGHT_WORK, folderOf, levelFor, levelsChanged, MAX_LEVEL, noWork, TOWN_STEPS, TRIP_WORK, withLevels,
  workWithout, type Work,
} from './work.ts';

const FILES = ['README.md', 'src/app.ts', 'src/core/a.ts', 'src/core/b.ts', 'docs/guide.md'];

function event(kind: WorldEvent['kind'], file?: string): WorldEvent {
  return { kind, project: '/p/demo', sessionId: 's', agentId: 'main', agentType: 'main', file, time: 0 };
}

function edits(work: Work, file: string, n: number): Work {
  for (let i = 0; i < n; i++) work = countWork(work, event('edit', file))!;
  return work;
}

test('levels start at 0, go up at each step, and stop at the top', () => {
  for (const steps of [BUILDING_STEPS, DISTRICT_STEPS, TOWN_STEPS]) {
    assert.equal(steps.length, MAX_LEVEL + 1);
    assert.equal(levelFor(0, steps), 0);
    for (let level = 1; level <= MAX_LEVEL; level++) {
      assert.equal(levelFor(steps[level]! - 1, steps), level - 1);
      assert.equal(levelFor(steps[level]!, steps), level);
    }
    assert.equal(levelFor(1e9, steps), MAX_LEVEL);
  }
});

test('edits count for their folder and the total; research and installs are trips', () => {
  let work = noWork();
  work = countWork(work, event('edit', 'src/core/a.ts'))!;
  work = countWork(work, event('edit', 'README.md'))!;
  work = countWork(work, event('research'))!;
  work = countWork(work, event('install'))!;
  assert.deepEqual(work, { folders: { 'src/core': 1, '': 1 }, total: 2, trips: 2 });
  assert.equal(countWork(work, event('read', 'README.md')), undefined, 'reading is not work');
  assert.equal(countWork(work, event('edit')), undefined, 'an edit with no file in the project');
  assert.equal(folderOf('a/b/c.ts'), 'a/b');
});

test('a building takes the level of its folder, the town of the total', () => {
  const town = buildModernTown('/p/demo', FILES);
  const work = edits(edits(noWork(), 'src/core/a.ts', BUILDING_STEPS[2]!), 'README.md', 1);
  const levelled = withLevels(town, work);
  const level = (folder: string) => levelled.buildings.find((b) => b.folder === folder)!.level ?? 0;
  assert.equal(level('src/core'), 2);
  assert.equal(level(''), 0);
  assert.equal(level('docs'), 0);
  assert.equal(levelled.levels!.town, levelFor(work.total, TOWN_STEPS));
  assert.ok(Object.values(levelled.levels!.districts).some((l) => l >= 1), 'the busy building lifts its district');
  assert.deepEqual(levelled.work, work, 'the work is kept on the map, to be saved');
});

test('the harbour counts outside trips too', () => {
  const town = buildModernTown('/p/demo', FILES);
  let work = noWork();
  for (let i = 0; i < Math.ceil(TOWN_STEPS[1]! / TRIP_WORK); i++) work = countWork(work, event('research'))!;
  const levels = withLevels(town, work).levels!;
  assert.equal(levels.town, 0);
  assert.equal(levels.harbour, 1);
});

test('a young project has an airport once it has flown; a big one has a proper one anyway, and each step is a long way off', () => {
  let work = edits(noWork(), 'src/app.ts', 5);
  assert.equal(airportLevel(work), 0);
  work = countWork(work, event('flight'))!;
  assert.deepEqual([work.flights, work.total, work.trips], [1, 5, 0]);
  assert.equal(airportLevel(work), 1);
  const big = (total: number, flights = 0) => airportLevel({ total, flights });
  assert.equal(big(AIRPORT_STEPS[2]! - 1), 0, 'not big enough, and it never flew');
  assert.equal(big(AIRPORT_STEPS[2]!), 2);
  assert.equal(big(AIRPORT_STEPS[3]!), 3);
  assert.equal(big(0, Math.ceil(AIRPORT_STEPS[2]! / FLIGHT_WORK)), 2, 'flights alone get there too');
  assert.equal(big(1e6), 6);
  assert.ok(AIRPORT_STEPS[4]! > TOWN_STEPS[4]! * 3, 'later than everything else');
  assert.equal(workWithout(work, noWork()).flights, 1);
});

test('the same town back when nothing changed; levelsChanged only for levels', () => {
  const town = withLevels(buildModernTown('/p/demo', FILES), noWork());
  assert.equal(withLevels(town, noWork()), town);
  const one = withLevels(town, edits(noWork(), 'src/app.ts', 1));
  assert.notEqual(one, town, 'the work changed');
  assert.equal(levelsChanged(town, one), false, 'but no level did');
  const up = withLevels(town, edits(noWork(), 'src/app.ts', BUILDING_STEPS[1]!));
  assert.equal(levelsChanged(town, up), true);
});

test('a replay starts from the work before its session', () => {
  const all = edits(edits(noWork(), 'src/app.ts', 12), 'README.md', 3);
  const session = edits(noWork(), 'src/app.ts', 5);
  assert.deepEqual(workWithout(all, session), { folders: { src: 7, '': 3 }, total: 10, trips: 0 });
  assert.deepEqual(workWithout(session, all), noWork(), 'never below 0');
});

test('a cleared folder keeps its district streets, while a replay can still show earlier streets', () => {
  const town = buildModernTown('/p/demo', FILES);
  const work = edits(noWork(), 'src/core/a.ts', DISTRICT_STEPS[4]!);
  const built = withLevels(town, work);
  const cleared = { ...built, buildings: built.buildings.filter((b) => b.folder !== 'src/core') };
  assert.ok(Object.values(built.levels!.districts).includes(4));
  assert.deepEqual(withLevels(cleared, work).levels!.districts, built.levels!.districts);
  assert.deepEqual(withLevels(built, noWork(), true).levels!.districts, {});
});
