import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Dir } from '../masterPlan.ts';
import type { Street } from '../modernRoads.ts';
import { drawOf, type Draw } from './crowds.ts';
import type { When } from './day.ts';
import type { CityEvent } from './events.ts';
import { junctionsOf } from './junctions.ts';
import { Lanes } from './lanes.ts';
import type { Scenery } from './scenery.ts';
import { groundId } from './stadiumGround.ts';
import { Traffic } from './traffic.ts';
import type { CityView } from './view.ts';

// A ring road with two of a stadium's car parks beside it, and an ordinary one of the same size.
const COLS = 40, ROWS = 20, M = 60e3, START = new Date(2027, 0, 2, 15).getTime(), END = START + 120 * M;
const MATCH: CityEvent = { id: 'm', kind: 'match', name: 'Match', site: 'bowl', starts: START, ends: END, crowd: 5000 };
function town(at: When) {
  const has = (x: number, y: number) => (y === 7 || y === 14) && x >= 2 && x <= 37 || (x === 2 || x === 37) && y >= 7 && y <= 14, cell = (x: number, y: number) => y * COLS + x;
  const streets: Street[] = [], ways = new Map<number, number[]>();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (has(x, y)) {
    const near = ([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as [Dir, number, number][]).filter(([, dx, dy]) => has(x + dx, y + dy));
    ways.set(cell(x, y), near.map(([, dx, dy]) => cell(x + dx, y + dy)));
    streets.push({ cx: x, cy: y, links: new Set(near.map(n => n[0])), level: 2, piece: { id: 'roads-road-straight', turn: 0 }, props: [] } as unknown as Street);
  }
  const sites = [groundId('bowl', 0), groundId('bowl', 1), 'lot'].map((id, n) => ({ id, design: 'lot2', front: 'S', rect: { x: 5 + n * 9, y: 3, w: 7, h: 4 } }));
  const view = { cols: COLS, rows: ROWS, outside: [], sites, bays: [], zones: ['downtown'], district: new Int16Array(COLS * ROWS), world: { seed: 5 } } as unknown as CityView;
  const lanes = new Lanes(view, { streets, ways, bridges: [], flyovers: [], junctions: junctionsOf(COLS, streets, ways, new Set(), []) });
  const t = new Traffic(view, { streets, stations: [] } as Pick<Scenery, 'streets' | 'stations'>, lanes, 6, () => 1.3, 5, at);
  const share = (stadium: boolean) => { const all = t.parkers.places.filter(p => p.id.startsWith('bowl') === stadium).flatMap(p => p.spaces); return t.cars.filter(c => c.spot?.doing === 'parked' && all.includes(c.spot.space)).length / all.length; };
  return { t, share };
}
const plain: When = { hour: 15, weekend: true }, on = (time: number): When => ({ ...plain, draws: [drawOf(MATCH, { id: 'bowl', rect: { x: 5, y: 3, w: 7, h: 4 } }, time) as Draw] });
const run = (t: Traffic, seconds: number, each = () => {}) => { for (let k = 0; k < seconds * 20; k++) { t.update(0.05); each(); } };

test('with nothing on, a stadium\'s car park is nearly empty; others are not', () => {
  const { t, share } = town(plain);
  assert.ok(share(true) < 0.2 && share(false) > 0.3, `${share(true)} and ${share(false)}`);
  run(t, 300);
  assert.ok(share(true) < 0.15 && share(false) > 0.3, `${share(true)} and ${share(false)} later`);
});

test('it fills for a match, and empties when that is over', () => {
  const { t, share } = town(plain);
  t.when = on(START + 60 * M); run(t, 60);
  assert.ok(share(true) > 0.8, `${share(true)} during it`);
  t.when = on(END + 20 * M); run(t, 60);
  const leaving = share(true);
  t.when = plain; run(t, 60);
  assert.ok(leaving < 0.8 && share(true) < 0.15, `${leaving}, then ${share(true)}`);
});

test('where somebody looks they drive in and out: nobody appears or vanishes', () => {
  const { t, share } = town(on(START + 60 * M)), before = share(true), all = new Set(t.cars);
  t.unseen = () => false; t.when = plain;
  run(t, 400);
  assert.ok(t.cars.length === all.size && t.cars.every(c => all.has(c)));
  assert.ok(share(true) < before - 0.15, `from ${before} to ${share(true)}`);
});
