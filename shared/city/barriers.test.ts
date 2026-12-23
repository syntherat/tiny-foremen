import assert from 'node:assert/strict';
import test from 'node:test';
import type { Dir } from '../masterPlan.ts';
import type { Street } from '../modernRoads.ts';
import type { Point } from '../town.ts';
import { Barriers, crossingsOf, postCrossings, type Live } from './barriers.ts';
import { junctionsOf } from './junctions.ts';
import { Lanes } from './lanes.ts';
import type { Scenery } from './scenery.ts';
import { Traffic } from './traffic.ts';
import { Trains } from './trains.ts';
import type { CityView } from './view.ts';

// A long street along y = 10, and a round railway line that crosses it at x = 12 and at x = 40. `second`: another
// track beside the first, one cell further on, with a cell of street between them.
const COLS = 60, ROWS = 40, at = (x: number, y: number) => y * COLS + x;
function ring(x: number, y: number, w: number, h: number, r = 4): Point[] {
  const out: Point[] = [], side = (ax: number, ay: number, bx: number, by: number) => { const n = Math.round(Math.hypot(bx - ax, by - ay) * 4); for (let i = 0; i < n; i++) out.push({ x: ax + (bx - ax) * i / n, y: ay + (by - ay) * i / n }); };
  const bend = (cx: number, cy: number, from: number) => { for (let i = 0; i < 24; i++) { const a = from + i / 24 * Math.PI / 2; out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }); } };
  side(x + r, y, x + w - r, y); bend(x + w - r, y + r, -Math.PI / 2); side(x + w, y + r, x + w, y + h - r); bend(x + w - r, y + h - r, 0);
  side(x + w - r, y + h, x + r, y + h); bend(x + r, y + h - r, Math.PI / 2); side(x, y + h - r, x, y + r); bend(x + r, y + r, Math.PI);
  return out;
}
function town(piece = 'roads-road-straight', second = false) {
  const streets: Street[] = [], ways = new Map<number, number[]>(), on = (x: number) => x >= 2 && x <= 55;
  for (let x = 2; x <= 55; x++) {
    const near = ([['E', x + 1], ['W', x - 1]] as [Dir, number][]).filter(n => on(n[1]));
    ways.set(at(x, 10), near.map(n => at(n[1], 10)));
    streets.push({ cx: x, cy: 10, links: new Set(near.map(n => n[0])), level: 1, piece: { id: piece, turn: 1 }, props: [] } as unknown as Street);
  }
  const line = ring(12.5, 3.5, 28, 30), tiles = line.map(p => ({ x: p.x * 3, y: p.y * 3 })), track = [{ points: [...tiles, tiles[0]!], double: false }], railCells = [at(12, 10), at(40, 10)];
  if (second) { track.push({ points: Array.from({ length: 200 }, (_, i) => ({ x: 14.5 * 3, y: i * 0.6 })), double: false }); railCells.push(at(14, 10)); }
  const view = { cols: COLS, rows: ROWS, townLevel: 4, outside: [], sites: [], bays: [], crossings: [], zones: ['downtown'], district: new Int16Array(COLS * ROWS), world: { seed: 5 }, stations: [{ name: 'Central', rect: { x: 24, y: 4, w: 4, h: 1 }, routes: [0] }], routes: [{ name: 'A', colour: '#d7263d', stops: 3, way: { points: line, closed: true, tracks: 1 } }], lines: [{ curve: line, tracks: 1, path: [] }] } as unknown as CityView;
  const plans = crossingsOf(view, { streets, railCells, track, ways } as unknown as Scenery), bars = new Barriers(COLS, plans, track as unknown as Scenery['track']);
  const lanes = new Lanes(view, { streets, ways, bridges: [], flyovers: [], junctions: junctionsOf(COLS, streets, ways, new Set(), railCells) }), traffic = new Traffic(view, { streets, stations: [] }, lanes, 3, () => 1.3);
  traffic.bars = bars; bars.users.push(traffic);
  return { view, streets, plans, bars, traffic, trains: new Trains(view, [], { line: 12, goods: 15 }, { hour: 8, weekend: false }, bars) };
}

test('barriers stand on both sides of the track, clear of it, and near tracks share them', () => {
  const { plans, bars, streets } = town();
  assert.equal(plans.length, 2);
  for (const c of plans) {
    assert.equal(c.old, false);
    assert.deepEqual(c.gates.map(g => g.way.x).sort((a, b) => a - b), [-1, 1]);
    for (const g of c.gates) for (const { at: p, over, long } of g.arms) for (let d = 0; d <= long; d += 0.1) assert.ok(!bars.onTrack({ x: p.x + over.x * d, y: p.y + over.y * d }) || Math.abs(p.x - g.edge.x) < 1.2);
    for (const g of c.gates) assert.ok(Math.abs(g.arms[0].at.y - g.arms[1].at.y) > 2, 'one at each kerb');
  }
  postCrossings(plans, streets, COLS);
  assert.equal(streets.flatMap(s => s.props).filter(p => p.id === 'made-crossing-post').length, 8);
  assert.ok(town('made-gravel-straight').plans.every(c => c.old));
  const near = town('roads-road-straight', true).plans;
  assert.equal(near.length, 2);
  assert.deepEqual(near[0]!.cells.sort((a, b) => a - b), [at(12, 10), at(13, 10), at(14, 10)]);
});

test('the lights flash first; arms never come down on anybody, and an agent goes first', () => {
  const { bars } = town(), c = bars.all[0]!;
  bars.users.length = 0;
  let there = true, comes = false;
  bars.users.push({ holds: o => there && o === c, comes: o => comes && o === c });
  const go = (seconds: number, near = false) => { for (let k = 0; k < seconds * 20; k++) { bars.call(c, near); bars.update(0.05); } };
  go(1);
  assert.ok(c.closing && c.up === 1, 'only the lights');
  go(20, true);
  assert.ok(c.up === 1 && !c.shut, 'somebody is still there');
  there = false; go(1);
  assert.ok(!c.shut);
  there = true; go(1);
  assert.equal(c.up as number, 1, 'up again for whoever got in');
  there = false; go(3);
  assert.ok(c.shut);
  assert.equal<number>(c.up, 0);
  assert.equal(bars.bars(at(12, 10)), true);
  assert.equal(bars.bars(at(20, 10)), false);
  for (let k = 0; k < 40; k++) bars.update(0.05);
  assert.ok(c.up > 0.99 && !c.closing && !c.shut, 'open after the train');
  comes = true; go(5);
  assert.equal(c.closing, false, 'kept open for an agent');
  go(12);
  assert.equal(c.closing, true, 'but not for ever');
});

test('whoever is on foot waits at the arms, and walks off if already past them', () => {
  const { bars } = town(), c = bars.all[0]!, [g] = c.plan.gates.filter(g => g.way.x > 0), arm = g!.edge.x + g!.line, y = 32;
  bars.users.length = 0;
  for (let k = 0; k < 20; k++) { bars.call(c, true); bars.update(0.05); }
  assert.equal(bars.stops({ x: arm - 0.1, y }, { x: arm + 0.1, y }), true);
  assert.equal(bars.stops({ x: 37.5, y }, { x: 38, y }), false);
  assert.equal(bars.stops({ x: 41, y }, { x: 41.5, y }), false);
});

test('a train only ever goes over a crossing that is shut, and no car is on it then', () => {
  const { bars, traffic, trains } = town();
  let over = 0, shut = 0; const longest = new Map<Live, number>(); let worst = 0;
  for (let k = 0; k < 20 * 500; k++) {
    traffic.update(0.05); trains.update(0.05); bars.update(0.05);
    // An agent's car every ten seconds, right across both.
    if (k % 200 === 0) traffic.drivers.call('a' + k, 0xcc3333, at(6, 10), at(50, 10));
    for (const d of traffic.drivers.all) { if (d.stage === 'waiting') d.board(); if (d.stage === 'there' || d.lost) d.out(); }
    for (const c of bars.all) { const t = c.closing ? (longest.get(c) ?? 0) + 0.05 : 0; longest.set(c, t); worst = Math.max(worst, t); if (c.shut) shut++; }
    const cars = [...traffic.cars.filter(c => !(c.away > 0) && !c.spot).map(c => traffic.pose(c).at), ...traffic.drivers.all.filter(d => d.here).map(d => d.pose().at)];
    for (const c of bars.all) if (c.up < 0.7) assert.ok(cars.every(p => bars.at(p) !== c), `a car under the arms after ${k / 20} s`);
    for (const t of trains.all) for (let o = -t.long / 2; o <= t.long / 2; o += 1) { const c = bars.at(trains.car(t, o, 0.6).at); if (c) { over++; assert.ok(c.shut, `open for a train after ${k / 20} s`); } }
  }
  assert.ok(over > 100 && shut > 100, 'trains went over');
  assert.ok(worst < 45, `closed for ${worst} s`);
});
