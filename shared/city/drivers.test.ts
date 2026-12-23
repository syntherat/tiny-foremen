import assert from 'node:assert/strict';
import test from 'node:test';
import type { Dir } from '../masterPlan.ts';
import type { Street } from '../modernRoads.ts';
import { carFor, type Drive } from './drivers.ts';
import { junctionsOf } from './junctions.ts';
import { Lanes } from './lanes.ts';
import { touching } from './parking.ts';
import type { Scenery } from './scenery.ts';
import { Traffic } from './traffic.ts';
import type { CityView } from './view.ts';

// Two long streets with three between them, and a dead end.
const COLS = 40, ROWS = 14, at = (x: number, y: number) => y * COLS + x;
function town() {
  const has = (x: number, y: number) => ((y === 3 || y === 10) && x >= 2 && x <= 35) || ([2, 16, 35].includes(x) && y >= 3 && y <= 10) || (x === 25 && y > 10 && y < 13);
  const streets: Street[] = [], ways = new Map<number, number[]>();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (has(x, y)) {
    const near = ([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as [Dir, number, number][]).filter(([, dx, dy]) => has(x + dx, y + dy));
    ways.set(at(x, y), near.map(([, dx, dy]) => at(x + dx, y + dy)));
    streets.push({ cx: x, cy: y, links: new Set(near.map(n => n[0])), level: 1, piece: { id: 'roads-road-straight', turn: 0 }, props: [] } as unknown as Street);
  }
  const view = { cols: COLS, rows: ROWS, outside: [], sites: [], bays: [], zones: ['downtown'], district: new Int16Array(COLS * ROWS), world: { seed: 5 } } as unknown as CityView;
  return { view, scenery: { streets, stations: [] } as Pick<Scenery, 'streets' | 'stations'>, lanes: new Lanes(view, { streets, ways, bridges: [], flyovers: [], junctions: junctionsOf(COLS, streets, ways, new Set(), []) }) };
}
const make = (share: number) => { const { view, scenery, lanes } = town(); return new Traffic(view, scenery, lanes, share, () => 1.3); };
// Drives till it's there; how many seconds that took.
function go(t: Traffic, d: Drive, each: (seconds: number) => void = () => {}): number {
  for (let k = 0; k < 20 * 40; k++) { t.update(0.05); if (d.stage === 'waiting') d.board(); each(k / 20); if (d.stage === 'there' || d.lost) return k / 20; }
  return 99;
}

test('an agent is driven to its place fast, and the car goes away after', () => {
  const t = make(0), d = t.drivers.call('a', 0xcc3333, at(4, 3), at(30, 10))!;
  assert.ok(go(t, d) < 7);
  assert.equal(d.stage, 'there');
  const { x, y } = d.pose().at;
  assert.equal(at(Math.floor(x / 3), Math.floor(y / 3)), at(30, 10));
  d.out();
  for (let k = 0; k < 40; k++) t.update(0.05);
  assert.equal(t.drivers.all.length, 0);
});

test('in traffic it touches nobody, others pull over, and go back into their lane', () => {
  const t = make(6);
  let over = 0, there = 0;
  assert.ok(t.cars.length > 8);
  for (let trip = 0; trip < 12; trip++) {
    const d = t.drivers.call('a' + trip, 0x3366cc, at(trip % 2 ? 4 : 33, 3), at(trip % 2 ? 30 : 6, 10))!;
    go(t, d, () => {
      if (!d.here) return;
      for (const c of t.cars) { if (c.aside > 0.9) over++; if (!(c.away > 0)) assert.ok(!touching(d.pose(), { long: d.long, wide: 0.6 }, t.pose(c), { long: c.long, wide: 0.6 }, 0.05), `trip ${trip}`); }
    });
    if (d.stage === 'there') there++;
    d.out();
    for (let k = 0; k < 20 * 6; k++) t.update(0.05);
    assert.ok(t.cars.every(c => c.aside === 0));
  }
  assert.ok(over > 0 && there >= 9, `${there} of 12`);
});

test('new work on the way: it goes there instead without a jump; where no street goes it stops', () => {
  const t = make(0), d = t.drivers.call('a', 0, at(4, 3), at(30, 10))!;
  let was = d.pose().at, turned = false;
  assert.ok(go(t, d, s => {
    if (s > 2 && !turned) { turned = true; assert.ok(d.divert(at(33, 5)) || d.divert(at(35, 6))); }
    const now = d.pose().at;
    assert.ok(Math.hypot(now.x - was.x, now.y - was.y) < Math.max(0.3, d.v * 0.05 + 0.3));
    was = now;
  }) < 9);
  assert.equal(Math.floor(d.pose().at.x / 3), 35);
  const e = t.drivers.call('b', 0, at(4, 3), at(30, 10))!;
  let stopped = false;
  go(t, e, s => { if (s > 2 && !stopped) { stopped = true; assert.ok(!e.divert(at(0, 0))); } });
  assert.equal(e.stage, 'there');
  assert.ok(e.pose().at.x < 90);
});

test('the city grows: the car carries on, or is gone where its street is', () => {
  const t = make(0), d = t.drivers.call('a', 0, at(4, 3), at(30, 10))!, { view, scenery, lanes } = town();
  for (let k = 0; k < 40; k++) { t.update(0.05); d.board(); }
  const before = d.pose().at;
  t.setCity(view, scenery, lanes);
  assert.ok(Math.hypot(d.pose().at.x - before.x, d.pose().at.y - before.y) < 0.01 && d.stage === 'going');
  assert.ok(go(t, d) < 7);
  lanes.paths.clear();
  t.drivers.set(lanes, (t as unknown as { trips: never }).trips);
  assert.equal(d.stage, 'gone');
});

test('nowhere to go: no car; and a car in about the agent\'s colour', () => {
  const t = make(0);
  assert.equal(t.drivers.call('a', 0, at(4, 3), at(0, 0)), undefined);
  assert.equal(carFor('x', 0xdd3322).paint, 'red');
  assert.equal(carFor('x', 0x3377cc).paint, 'blue');
  assert.deepEqual(carFor('y', 0x3377cc), carFor('y', 0x3377cc));
});
