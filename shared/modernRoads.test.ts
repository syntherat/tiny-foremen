import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CELL, type Dir } from './masterPlan.ts';
import { pieceFor, roadCells } from './modernRoads.ts';

const links = (...d: Dir[]) => new Set(d);

test('each set of links gets the piece that fits it, turned to match', () => {
  assert.deepEqual(pieceFor(links('E', 'W')), { id: 'roads-road-straight', turn: 0 });
  assert.deepEqual(pieceFor(links('N', 'S')), { id: 'roads-road-straight', turn: 1 });
  assert.deepEqual(pieceFor(links('S', 'W')), { id: 'roads-road-bend', turn: 0 });
  assert.deepEqual(pieceFor(links('S', 'E')), { id: 'roads-road-bend', turn: 1 });
  assert.deepEqual(pieceFor(links('N', 'E')), { id: 'roads-road-bend', turn: 2 });
  assert.deepEqual(pieceFor(links('N', 'W')), { id: 'roads-road-bend', turn: 3 });
  assert.deepEqual(pieceFor(links('W', 'S', 'E')), { id: 'roads-road-intersection', turn: 0 });
  assert.deepEqual(pieceFor(links('N', 'S', 'E')), { id: 'roads-road-intersection', turn: 1 });
  assert.deepEqual(pieceFor(links('E')), { id: 'roads-road-end-round', turn: 0 });
  assert.deepEqual(pieceFor(links('N')), { id: 'roads-road-end-round', turn: 1 });
  assert.equal(pieceFor(links('N', 'E', 'S', 'W')).id, 'roads-road-crossroad');
});

test('road cells are linked where a road steps from one into the next', () => {
  const mid = (cx: number, cy: number) => ({ x: cx * CELL + 1, y: cy * CELL + 1 });
  const way = { points: [mid(0, 0), { x: 2, y: 1 }, { x: 3, y: 1 }, mid(1, 0), { x: 4, y: 2 }, { x: 4, y: 3 }, mid(1, 1)] };
  const cells = roadCells([way]);
  assert.deepEqual([...cells.get('0,0')!].sort(), ['E']);
  assert.deepEqual([...cells.get('1,0')!].sort(), ['S', 'W']);
  assert.deepEqual([...cells.get('1,1')!].sort(), ['N']);
});

// ---------- streets that upgrade (step 8) ----------

import { buildModernTown } from '../server/town/planned.ts';
import { planOf } from './masterPlan.ts';
import { terrainOf } from './terrain.ts';
import { streetsOf, type Street } from './modernRoads.ts';

const FOLDERS = ['README.md', ...Array.from({ length: 60 }, (_, k) => `d${k % 7}/s${k}/a.ts`)];

// Never a hard cut: wherever gravel and asphalt cells are linked, one of them is a join with its asphalt
// towards the asphalt and its gravel towards the gravel.
function assertJoined(streets: Map<string, Street>): void {
  const STEPS = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] } as const;
  const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' } as const;
  const face = (s: Street, d: keyof typeof STEPS) => (s.join ? (s.join === d ? 'asphalt' : 'gravel') : s.surface);
  for (const s of streets.values()) {
    for (const d of s.links) {
      const n = streets.get(`${s.cx + STEPS[d][0]},${s.cy + STEPS[d][1]}`);
      if (!n) continue;
      assert.equal(face(s, d), face(n, OPP[d]), `${s.cx},${s.cy} ${d}: ${face(s, d)} meets ${face(n, OPP[d])}`);
    }
    if (s.join) assert.ok(s.links.size === 2 && s.links.has(s.join), 'a join is a straight piece');
  }
}

test('a new town\'s streets are gravel, the outside road and bridges paved, joined without a hard cut', () => {
  for (const project of ['/p/demo', '/x/p8', '/a/app']) {
    const town = buildModernTown(project, FOLDERS);
    const terrain = terrainOf(town), plan = planOf(town, terrain);
    const streets = streetsOf(town, plan, (x, y) => terrain.isWater(x, y), {});
    const land = [...streets.values()].filter((s) => !s.wet);
    assert.ok(land.filter((s) => s.surface === 'gravel').length > land.length / 2, `${project}: mostly gravel`);
    for (const c of plan.outside) {
      const s = streets.get(`${c.x},${c.y}`);
      if (s && !s.join) assert.equal(s.surface, 'asphalt', `${project}: the outside road is paved`);
    }
    assert.ok(land.some((s) => s.join), `${project}: a join where the town meets the outside road`);
    assertJoined(streets);
    for (const s of streets.values()) {
      if (s.surface === 'gravel' && !s.join) assert.match(s.piece.id, /^made-gravel-/);
      assert.equal(s.props.length === 0 || s.surface === 'asphalt', true, 'nothing stands by a gravel street');
    }
  }
});

test('streets upgrade with their district: paved, junctions marked, lights; farms and villages stop early', () => {
  const town = buildModernTown('/p/demo', FOLDERS);
  const terrain = terrainOf(town), plan = planOf(town, terrain);
  const all = (level: number) => Object.fromEntries(plan.districts.map((_, i) => [i, level]));
  const wet = (x: number, y: number) => terrain.isWater(x, y);
  const top = streetsOf(town, plan, wet, all(4));
  assertJoined(top);
  for (const s of top.values()) {
    const d = plan.district[s.cy * plan.cols + s.cx]!;
    if (d < 0 || s.wet) continue;
    const character = plan.districts[d]!.character;
    if (character === 'farmland') assert.ok(s.level <= 1);
    if (character === 'village') assert.ok(s.level <= 2);
    assert.equal(s.surface, 'asphalt', 'all paved at level 4');
  }
  const props = [...top.values()].flatMap((s) => s.props.map((p) => p.id));
  assert.ok(props.includes('roads-light-square') || props.includes('roads-light-curved'), 'street lights');
  const one = streetsOf(town, plan, wet, all(1));
  assertJoined(one);
  assert.ok([...one.values()].every((s) => s.props.every((p) => p.id === 'roads-road-sign-stop')), 'level 1: stop signs only');
  assert.ok([...one.values()].some((s) => /-line$/.test(s.piece.id)), 'level 1: stop lines at junctions');
  // A mix: some districts up, the rest gravel, still joined everywhere.
  const mixed = Object.fromEntries(plan.districts.map((_, i) => [i, i % 3 === 0 ? 2 : 0]));
  assertJoined(streetsOf(town, plan, wet, mixed));
});
