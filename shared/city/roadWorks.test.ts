import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Dir } from '../masterPlan.ts';
import type { Street } from '../modernRoads.ts';
import { junctionsOf } from './junctions.ts';
import { Lanes } from './lanes.ts';
import { touching } from './parking.ts';
import { pickWorks } from './roadWorks.ts';
import type { Scenery } from './scenery.ts';
import { Traffic } from './traffic.ts';
import type { CityView } from './view.ts';

// A ring road with a street across it.
const COLS = 30, ROWS = 18, at = (x: number, y: number) => y * COLS + x;
const has = (x: number, y: number) => (y === 4 || y === 13) && x >= 2 && x <= 27 || (x === 2 || x === 15 || x === 27) && y >= 4 && y <= 13;
function town(level = 2, share = 14) {
  const streets: Street[] = [], ways = new Map<number, number[]>();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (has(x, y)) {
    const near = ([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as [Dir, number, number][]).filter(([, dx, dy]) => has(x + dx, y + dy));
    ways.set(at(x, y), near.map(([, dx, dy]) => at(x + dx, y + dy)));
    streets.push({ cx: x, cy: y, links: new Set(near.map(n => n[0])), level, piece: { id: 'roads-road-straight', turn: near.some(n => n[0] === 'N') ? 0 : 1 }, props: [] } as unknown as Street);
  }
  const view = { cols: COLS, rows: ROWS, outside: [], sites: [], bays: [], zones: ['downtown'], district: new Int16Array(COLS * ROWS), world: { seed: 5 } } as unknown as CityView;
  const lanes = new Lanes(view, { streets, ways, bridges: [], flyovers: [], junctions: junctionsOf(COLS, streets, ways, new Set(), []) }), scenery = { streets, stations: [] } as Pick<Scenery, 'streets' | 'stations'>;
  return { view, lanes, scenery, traffic: () => new Traffic(view, scenery, lanes, share, () => 1.7, 5) };
}

test('picks straight stretches, with room to wait before each', () => {
  const { view, lanes, scenery } = town(), old = town(1).scenery, picked = pickWorks(view, old, scenery, lanes);
  assert.ok(picked.length > 1 && picked.length <= 4);
  for (const cells of picked) {
    assert.ok(cells.length >= 2 && cells.length <= 5);
    const d = cells[1]! - cells[0]!;
    for (const i of [cells[0]! - d, ...cells, cells.at(-1)! + d]) assert.ok(!lanes.junctions.has(i) && has(i % COLS, Math.floor(i / COLS)));
  }
  assert.deepEqual(pickWorks(view, scenery, scenery, lanes), [], 'nothing changed');
  assert.ok(pickWorks(view, old, scenery, lanes, picked).every(c => !picked.flat().some(i => c.includes(i))));
});

test('both lanes are done in turn, cars pass all the while and never meet', () => {
  const { traffic } = town(), t = traffic(), cells = [6, 7, 8, 9].map(x => at(x, 4));
  assert.ok(t.dig(cells));
  const [s] = t.works.all, shut = new Set<number>(), passed = [0, 0];
  let seen = new Set<unknown>(), now = s!.shut, steps = 0;
  for (; t.works.all.length && steps < 20 * 900; steps++) {
    const was = new Map(t.cars.map(c => [c, t.pose(c).at]));
    t.update(0.05);
    if (s!.shut !== undefined) shut.add(s!.shut);
    if (s!.shut !== now) { seen = new Set(); now = s!.shut; }
    for (const [c, p] of was) if (t.cars.includes(c) && !(c.away > 0)) { const q = t.pose(c).at; assert.ok(Math.hypot(q.x - p.x, q.y - p.y) < 0.6, 'nobody jumps'); }
    if (s!.shut === undefined) continue;
    const here = t.cars.filter(c => cells.includes(c.path.cell));
    const ways = new Set(here.filter(c => t.works.over(c.path, c.s) || s!.lanes[s!.shut ? 0 : 1].includes(c.path)).map(c => s!.lanes[0].includes(c.path) ? 0 : 1));
    assert.ok(ways.size < 2, 'one way at a time');
    for (const c of here) {
      if (!seen.has(c)) { seen.add(c); passed[s!.lanes[0].includes(c.path) ? 0 : 1]!++; }
      const { at: p } = t.pose(c), x = p.x - cells[0]! % COLS * 3;
      if (x > 2.3 && x < 9.7) assert.ok(s!.shut ? p.y > 13.5 : p.y < 13.5, 'on the open lane');
    }
  }
  assert.equal(t.works.all.length, 0, 'finished');
  assert.deepEqual([...shut], [0, 1]);
  assert.ok(steps * 0.05 < 260, `${steps * 0.05} s`);
  assert.ok(passed[0]! > 5 && passed[1]! > 5, String(passed));
});

test("an agent's car and one that comes the other way never touch at the works", () => {
  const { traffic } = town(), t = traffic(), cells = [6, 7, 8, 9].map(x => at(x, 4));
  t.dig(cells);
  let through = 0;
  for (let k = 0; k < 14; k++) {
    for (let i = 0; i < 100; i++) t.update(0.05);
    const d = t.drivers.call('a' + k, 0x3c78c8, k % 2 ? at(2, 8) : at(14, 4), k % 2 ? at(14, 4) : at(2, 8));
    if (!d) continue;
    for (let i = 0; i < 20 * 25 && d.stage !== 'gone'; i++) {
      t.update(0.05);
      if (d.stage === 'waiting') d.board();
      if (d.stage === 'there' || d.lost) d.out();
      if (!d.here || !cells.includes(d.lane.path.cell)) continue;
      through++;
      for (const c of t.cars) if (cells.includes(c.path.cell) && !c.spot) assert.ok(!touching(d.pose(), { long: d.long, wide: 0.6 }, t.pose(c), { long: 1.7, wide: 0.6 }), 'touches');
    }
  }
  assert.ok(through > 60, String(through));
});

test('works carry on when the city grows, and go with their street', () => {
  const { traffic, view, scenery, lanes } = town(), t = traffic();
  t.dig([6, 7, 8].map(x => at(x, 4)));
  for (let i = 0; i < 1200; i++) t.update(0.05);
  const { at: far, done } = t.works.all[0]!;
  assert.ok(far > 0);
  t.setCity(view, scenery, new Lanes(view, { streets: scenery.streets, ways: new Map(scenery.streets.map(s => [at(s.cx, s.cy), [[0, -1], [1, 0], [0, 1], [-1, 0]].filter(([x, y]) => has(s.cx + x!, s.cy + y!)).map(([x, y]) => at(s.cx + x!, s.cy + y!))])), bridges: [], flyovers: [], junctions: [...new Set(lanes.junctions.values())] }));
  assert.deepEqual([t.works.all[0]!.at, t.works.all[0]!.done], [far, done]);
  for (let i = 0; i < 600; i++) t.update(0.05);
  t.setCity(view, scenery, lanes, () => false);
  assert.equal(t.works.all.length, 0);
});
