// Checks every town must pass, used by the layout, grow and settle tests.
// They work from the map and the terrain alone, not from the code that placed things.

import assert from 'node:assert/strict';
import { terrainOf } from '../../shared/terrain.ts';
import { buildGrid, isWalkable, type Grid } from '../../shared/grid.ts';
import { depotStep, doorstepOf, lotOf, structureStep, yardGate, yardsOf, type Point, type Rect, type TownMap, type Way } from '../../shared/town.ts';

const inside = (x: number, y: number, r: Rect) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
const onEdge = (x: number, y: number, r: Rect) => x === r.x || y === r.y || x === r.x + r.w - 1 || y === r.y + r.h - 1;

function* tilesOf(rects: Rect[]): Generator<Point> {
  for (const r of rects) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) yield { x, y };
}

const tilesOn = (ways: Way[]): Point[] => ways.flatMap((way) => way.points);

function markTiles(town: TownMap, tiles: Point[]): Uint8Array {
  const marked = new Uint8Array(town.width * town.height);
  for (const { x, y } of tiles) marked[y * town.width + x] = 1;
  return marked;
}

function mark(town: TownMap, rects: Rect[]): Uint8Array {
  return markTiles(town, [...tilesOf(rects)]);
}

// Every tile you get to from these over tiles where `open` is true, in steps of one (no diagonals).
function flood(town: TownMap, starts: Point[], open: (i: number) => boolean): Uint8Array {
  const { width: W, height: H } = town;
  const seen = new Uint8Array(W * H);
  const stack = starts.map((p) => p.y * W + p.x).filter(open);
  for (const i of stack) seen[i] = 1;
  while (stack.length > 0) {
    const i = stack.pop()!, x = i % W;
    for (const n of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
      if (n < 0 || n >= W * H || seen[n] || !open(n)) continue;
      seen[n] = 1;
      stack.push(n);
    }
  }
  return seen;
}

function builtRects(town: TownMap): Rect[] {
  return [...town.buildings.map((b) => b.rect), ...yardsOf(town).map((y) => y.rect), ...town.structures.map((s) => s.rect), ...(town.depot ? [town.depot.rect] : [])];
}

// Where every road or path to a thing starts.
export function doorsteps(town: TownMap): Point[] {
  return [
    ...town.buildings.map((b) => doorstepOf(b)),
    ...yardsOf(town).map(({ rect }) => ({ x: yardGate(rect).x, y: yardGate(rect).y + 1 })),
    ...town.structures.map(structureStep), // the middle of the front
    ...(town.depot ? [depotStep(town.depot)] : []),
  ];
}

// Lots stay on the map and never overlap, so there's always a way round a thing.
export function assertNothingTouches(town: TownMap): void {
  const taken = new Uint8Array(town.width * town.height);
  for (const lot of builtRects(town).map(lotOf)) {
    assert.ok(lot.x >= 0 && lot.y >= 0 && lot.x + lot.w <= town.width && lot.y + lot.h <= town.height, 'the lot is on the map');
    for (const { x, y } of tilesOf([lot])) {
      assert.equal(taken[y * town.width + x], 0, `two lots on ${x},${y}`);
      taken[y * town.width + x] = 1;
    }
  }
}

// Nothing touches a hill, and no road or path runs through a wall.
export function assertOnGoodLand(town: TownMap): void {
  const terrain = terrainOf(town);
  const built = mark(town, builtRects(town));
  for (const { x, y } of tilesOf(builtRects(town).map(lotOf))) assert.ok(!terrain.isHill(x, y), `a lot on the hill at ${x},${y}`);
  for (const { x, y } of tilesOn([...town.roads, ...town.paths])) {
    assert.ok(x >= 0 && y >= 0 && x < town.width && y < town.height, 'ways stay on the map');
    assert.ok(!terrain.isHill(x, y), `a way on the hill at ${x},${y}`);
    assert.equal(built[y * town.width + x], 0, `a way through a wall at ${x},${y}`);
  }
}

// Every way is a chain of neighbouring tiles that never crosses itself and ends
// on an older way. (The first road ends at the gate.)
export function assertWaysAreChains(town: TownMap): void {
  const key = (p: Point) => `${p.x},${p.y}`;
  const check = (way: Way, older: Set<string>, isGateRoad: boolean) => {
    const { points } = way;
    assert.ok(points.length >= 2, 'a way goes somewhere');
    assert.equal(new Set(points.map(key)).size, points.length, 'a way never crosses itself');
    points.slice(1).forEach((p, i) => {
      assert.equal(Math.abs(p.x - points[i]!.x) + Math.abs(p.y - points[i]!.y), 1, `a gap in a way at ${key(p)}`);
    });
    const end = key(points.at(-1)!);
    if (isGateRoad && town.world.modern) return void points.forEach((p) => older.add(key(p))); // the first street: where the town starts
    if (isGateRoad) assert.equal(end, key(town.gate), 'the first road ends at the gate');
    else if (gates.has(end)) return void points.forEach((p) => older.add(key(p))); // a port's own pier
    else assert.ok(older.has(end), `a way to nowhere at ${end}`);
    for (const p of points) older.add(key(p));
  };
  const known = new Set<string>(), gates = new Set((town.ports ?? []).map((p) => key(p.gate)));
  town.roads.forEach((way, i) => check(way, known, i === 0));
  town.paths.forEach((way) => check(way, known, false));
}

// Every way starts at a doorstep. Only true of a new town: in a grown one an
// emptied building leaves its way behind.
export function assertWaysStartAtDoorsteps(town: TownMap): void {
  const starts = new Set(doorsteps(town).map((d) => `${d.x},${d.y}`));
  const hasHall = town.buildings.some((b) => b.folder === ''); // without one, the gate road starts below its spot
  for (const { points: [start] } of [...town.roads.slice(hasHall ? 0 : 1), ...town.paths]) {
    assert.ok(starts.has(`${start!.x},${start!.y}`), `a way from nowhere at ${start!.x},${start!.y}`);
  }
}

// The end of every harbour's pier: the town's gate, and one on each island without a bridge.
function gatesOf(town: TownMap): Point[] {
  return [town.gate, ...(town.ports ?? []).map((p) => p.gate)];
}

// Roads join up and reach the gate (or their island's); with the paths, they reach every doorstep.
export function assertNetworkSound(town: TownMap): void {
  const roads = markTiles(town, tilesOn(town.roads)), ways = markTiles(town, tilesOn([...town.roads, ...town.paths]));
  const gates = gatesOf(town);
  for (const gate of gates) {
    assert.ok(terrainOf(town).isSea(gate.x, gate.y), 'the gate is out at sea');
    assert.ok(roads[gate.y * town.width + gate.x], 'the gate is on a road');
  }
  assert.deepEqual(flood(town, gates, (i) => roads[i] === 1), roads, 'all roads are joined');
  assert.deepEqual(flood(town, gates, (i) => ways[i] === 1), ways, 'all paths are joined');
  for (const d of doorsteps(town)) assert.ok(ways[d.y * town.width + d.x], `no road or path at the doorstep ${d.x},${d.y}`);
}

// Desks are on a floor, one per tile, and a worker from the gate can walk to every one:
// over flat land, bridges and filled lots, not through walls, fences, desks, structures or hills.
export function assertDesksReachable(town: TownMap): void {
  const terrain = terrainOf(town);
  const { width: W } = town;
  const dry = mark(town, [...town.cleared, ...builtRects(town).map(lotOf)]);
  for (const { x, y } of tilesOn([...town.roads, ...town.paths])) dry[y * W + x] = 1;
  const blocked = mark(town, town.structures.map((s) => s.rect));
  for (const { rect, gap } of [
    ...town.buildings.map((b) => ({ rect: b.rect, gap: b.door })),
    ...yardsOf(town).map((y) => ({ rect: y.rect, gap: yardGate(y.rect) })),
  ]) {
    for (const { x, y } of tilesOf([rect])) if (onEdge(x, y, rect) && !(x === gap.x && y === gap.y)) blocked[y * W + x] = 1;
  }
  for (const b of town.buildings) for (const d of b.desks) blocked[d.y * W + d.x] = 1;
  const seen = flood(town, gatesOf(town), (i) => {
    const x = i % W, y = Math.floor(i / W);
    return !blocked[i] && !terrain.isHill(x, y) && (dry[i] === 1 || !terrain.isWater(x, y));
  });

  for (const { kind, rect } of yardsOf(town)) assert.ok(seen[yardGate(rect).y * W + yardGate(rect).x], `the ${kind} yard can be reached`);
  const used = new Set<string>();
  for (const b of town.buildings) {
    const floor = { x: b.rect.x + 1, y: b.rect.y + 1, w: b.rect.w - 2, h: b.rect.h - 2 };
    for (const d of b.desks) {
      assert.ok(inside(d.x, d.y, floor), `${d.file} is on the floor`);
      assert.ok(!used.has(`${d.x},${d.y}`), `${d.file} has a desk of its own`);
      used.add(`${d.x},${d.y}`);
      const i = d.y * W + d.x;
      assert.ok([i - 1, i + 1, i - W, i + W].some((n) => seen[n]), `${d.file} can be reached`);
    }
  }
}

// A modern town (planned.ts): the gate is the stop on the hall's street, buildings are solid,
// and a worker from the gate can walk to every doorstep and yard gate.
export function assertModernTownSound(town: TownMap): void {
  const roads = markTiles(town, tilesOn(town.roads)), ways = markTiles(town, tilesOn([...town.roads, ...town.paths]));
  const { width: W } = town;
  assert.ok(roads[town.gate.y * W + town.gate.x], 'the gate is on a road');
  assert.deepEqual(flood(town, [town.gate], (i) => roads[i] === 1), roads, 'all roads are joined');
  assert.deepEqual(flood(town, [town.gate], (i) => ways[i] === 1), ways, 'all paths are joined');
  for (const d of doorsteps(town)) assert.ok(ways[d.y * W + d.x], `no road or path at the doorstep ${d.x},${d.y}`);
  for (const b of town.buildings) assert.ok(b.solid && b.front, `${b.folder || 'the hall'} is a modern building`);
  const grid = buildGrid(town);
  const seen = flood(town, [town.gate], (i) => isWalkable(grid, i % W, Math.floor(i / W)));
  for (const d of doorsteps(town)) assert.ok(seen[d.y * W + d.x], `the doorstep ${d.x},${d.y} can be reached from the gate`);
}

export function assertSoundTown(town: TownMap): void {
  if (town.world.modern) {
    assertNothingTouches(town);
    assertOnGoodLand(town);
    assertWaysAreChains(town);
    return assertModernTownSound(town);
  }
  assertNothingTouches(town);
  assertOnGoodLand(town);
  assertWaysAreChains(town);
  assertNetworkSound(town);
  assertDesksReachable(town);
}

export function deskFiles(town: TownMap): string[] {
  return town.buildings.flatMap((b) => b.desks.map((d) => d.file)).sort();
}

// Every tile somebody on foot can get to from here, over the sea where a ferry goes. `ferries`: at each of
// a ferry's two ends, the tiles where you board and land. `crossed`: how many ferries it took to get everywhere.
export function reachedFrom(grid: Grid, from: Point, ferries: [Point[], Point[]][]): { has(p: Point): boolean; crossed: number } {
  const seen = new Set<number>(), queue: Point[] = [], at = (p: Point) => p.y * grid.width + p.x;
  const go = (p: Point) => { if (isWalkable(grid, p.x, p.y) && !seen.has(at(p))) { seen.add(at(p)); queue.push(p); } };
  const walk = () => { for (let p = queue.pop(); p; p = queue.pop()) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) go({ x: p.x + dx, y: p.y + dy }); };
  let crossed = 0;
  go(from);
  walk();
  for (let more = true; more;) {
    more = false;
    for (const [a, b] of ferries) for (const [board, land] of [[a, b], [b, a]] as const) {
      if (!board[0] || !land[0] || !seen.has(at(board[0])) || seen.has(at(land[0]))) continue;
      assert.ok(isWalkable(grid, land[0].x, land[0].y), 'a ferry lands where you can walk');
      go(land[0]);
      walk();
      crossed++;
      more = true;
    }
  }
  return { has: p => seen.has(at(p)), crossed };
}
