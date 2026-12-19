import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_RUINS, ruinCovered, ruinsBetween } from './ruins.ts';
import type { Building, TownMap } from './town.ts';

// Small hand-made towns: only buildings matter to ruins.
function town(buildings: Building[]): TownMap {
  const rect = { x: 0, y: 0, w: 0, h: 0 };
  return {
    project: '/p', name: 'p', width: 40, height: 40, buildings,
    testingGround: rect, farmland: rect, pasture: rect, roads: [], paths: [], structures: [], cleared: [],
    world: { seed: 1, cx: 20, cy: 20, radius: 20 }, gate: { x: 39, y: 39 }, fileCount: 0, truncated: false,
  };
}

function building(folder: string, x: number, y: number, w: number, h: number, files: [string, number, number][]): Building {
  return {
    folder, label: folder, rect: { x, y, w, h }, door: { x: x + 1, y: y + h - 1 },
    desks: files.map(([file, dx, dy]) => ({ file, x: dx, y: dy })), hiddenFiles: 0,
  };
}

const src = (files: [string, number, number][]) => building('src', 2, 2, 5, 5, files);
const ALL: [string, number, number][] = [['src/a.ts', 3, 3], ['src/b.ts', 4, 3], ['src/c.ts', 5, 3]];

test('nothing deleted, no ruins', () => {
  assert.deepEqual(ruinsBetween(town([src(ALL)]), town([src(ALL)])), []);
});

test('a deleted file leaves rubble at its desk, inside the building that still stands', () => {
  const spots = ruinsBetween(town([src(ALL)]), town([src(ALL.filter(([f]) => f !== 'src/b.ts'))]));
  assert.deepEqual(spots.map(({ x, y, label }) => ({ x, y, label })), [{ x: 4, y: 3, label: 'src/b.ts' }]);
});

test('no rubble where another desk now stands', () => {
  // b.ts deleted, c.ts moved onto its desk.
  const spots = ruinsBetween(town([src(ALL)]), town([src([['src/a.ts', 3, 3], ['src/c.ts', 4, 3]])]));
  assert.deepEqual(spots, []);
});

test('a deleted folder leaves a checker of rubble over its floor, labelled with the folder', () => {
  const old = building('src/legacy', 10, 2, 5, 4, [['src/legacy/x.ts', 11, 3]]);
  const spots = ruinsBetween(town([src(ALL), old]), town([src(ALL)]));
  // Floor is x 11..13, y 3..4: tiles with even x + y.
  assert.deepEqual(spots.map(({ x, y }) => `${x},${y}`).sort(), ['11,3', '12,4', '13,3']);
  assert.ok(spots.every((s) => s.label === 'src/legacy/ (folder)'));
});

test('a tiny deleted building still leaves one spot', () => {
  const tiny = building('t', 20, 20, 2, 2, [['t/a', 20, 20]]);
  const spots = ruinsBetween(town([tiny]), town([]));
  assert.equal(spots.length, 1);
});

test('rubble on land a new building now covers is dropped', () => {
  const old = building('old', 10, 2, 5, 5, []);
  const added = building('new', 11, 1, 3, 3, []); // covers floor tiles 11..13, 2..3
  const spots = ruinsBetween(town([old]), town([added]));
  assert.ok(spots.length > 0);
  assert.ok(spots.every((s) => !(s.x >= 11 && s.x < 14 && s.y >= 1 && s.y < 4)));
});

test('too many ruins means a branch switch: none at all', () => {
  const big = building('big', 0, 0, 20, 20, []); // 18 x 18 floor: 162 spots
  assert.equal(ruinsBetween(town([big]), town([])).length, 0);
  const files: [string, number, number][] = Array.from({ length: MAX_RUINS + 1 }, (_, i) => [`f${i}`, 1 + (i % 9), 1 + Math.floor(i / 9)]);
  assert.deepEqual(ruinsBetween(town([building('', 0, 0, 12, 12, files)]), town([building('', 0, 0, 12, 12, [])])), []);
});

test('ruinCovered: a later map with a desk or another building on the tile', () => {
  const spot = { x: 4, y: 3, label: 'src/b.ts', home: 'src' };
  assert.equal(ruinCovered(spot, town([src([])])), false);
  assert.equal(ruinCovered(spot, town([src([['src/d.ts', 4, 3]])])), true);
  assert.equal(ruinCovered(spot, town([building('other', 2, 2, 5, 5, [])])), true);
  assert.equal(ruinCovered({ x: 30, y: 30, label: 'x' }, town([src([])])), false);
});
