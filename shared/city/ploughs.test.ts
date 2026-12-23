import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Dir } from '../masterPlan.ts';
import type { Street } from '../modernRoads.ts';
import { junctionsOf } from './junctions.ts';
import { Lanes } from './lanes.ts';
import type { Scenery } from './scenery.ts';
import { sampleSky } from './sky.ts';
import { Traffic } from './traffic.ts';
import type { CityView } from './view.ts';

// A ring road with a depot along it.
const COLS = 30, ROWS = 18;
function town() {
  const has = (x: number, y: number) => (y === 6 || y === 13) && x >= 2 && x <= 27 || (x === 2 || x === 27) && y >= 6 && y <= 13, at = (x: number, y: number) => y * COLS + x;
  const streets: Street[] = [], ways = new Map<number, number[]>();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (has(x, y)) {
    const near = ([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as [Dir, number, number][]).filter(([, dx, dy]) => has(x + dx, y + dy));
    ways.set(at(x, y), near.map(([, dx, dy]) => at(x + dx, y + dy)));
    streets.push({ cx: x, cy: y, links: new Set(near.map(n => n[0])), level: 2, piece: { id: 'roads-road-straight', turn: 0 }, props: [] } as unknown as Street);
  }
  const sites = [{ id: 'depot', design: '', kind: 'Depot', use: 'depot', front: 'S', rect: { x: 8, y: 4, w: 3, h: 2 }, door: at(9, 6) }];
  const view = { cols: COLS, rows: ROWS, outside: [], sites, bays: [], zones: ['downtown'], district: new Int16Array(COLS * ROWS), world: { seed: 5 } } as unknown as CityView;
  const lanes = new Lanes(view, { streets, ways, bridges: [], flyovers: [], junctions: junctionsOf(COLS, streets, ways, new Set(), []) });
  return { view, scenery: { streets, stations: [] } as Pick<Scenery, 'streets' | 'stations'>, lanes };
}
const make = (share = 5) => { const { view, scenery, lanes } = town(); return new Traffic(view, scenery, lanes, share, () => 1.4, 5, { hour: 11, weekend: false }); };
const after = sampleSky('clear')!, falling = sampleSky('snowstorm')!;
const run = (t: Traffic, seconds: number, amount: number, sky = { ...after, warm: -5 }, each = () => {}) => { for (let k = 0; k < seconds * 20; k++) { t.ploughs.weather(amount, sky, 0.05); t.update(0.05); each(); } };

test('no plough without enough snow, and none where there is no traffic', () => {
  const t = make();
  run(t, 60, 0.2);
  assert.equal(t.ploughs.all.length, 0);
  const still = make(0);
  run(still, 60, 1);
  assert.equal(still.ploughs.all.length, 0);
});

test('a plough comes out of the depot, clears every street and is gone again', () => {
  const t = make();
  run(t, 4, 1);
  assert.equal(t.ploughs.all.length, 1);
  assert.equal(t.ploughs.all[0]!.kind.id, 'snowplough');
  assert.ok(Math.hypot(t.pose(t.ploughs.all[0]!).at.x - 28, t.pose(t.ploughs.all[0]!).at.y - 19) < 12, 'near the depot');
  let seen = 0;
  run(t, 400, 1, undefined, () => { seen = Math.max(seen, t.ploughs.all.length); assert.ok(t.ploughs.all.every(c => !c.spot && !c.goal)); });
  assert.equal(seen, 1);
  assert.ok(t.ploughs.mean < 0.13, `${t.ploughs.mean} left`);
  assert.equal(t.ploughs.all.length, 0);
});

test('while it goes on snowing it gathers again where a plough has been', () => {
  const t = make();
  run(t, 60, 1, falling);
  const [cell] = [...t.lanes.paths.values()].filter(p => t.ploughs.on(p.cell) < 0.3).map(p => p.cell);
  assert.ok(cell !== undefined, 'some street is clear');
  for (const c of t.ploughs.all) t.remove(c);
  for (let k = 0; k < 400; k++) t.ploughs.weather(1, falling, 0.5);
  assert.ok(t.ploughs.on(cell) > 0.8);
});
