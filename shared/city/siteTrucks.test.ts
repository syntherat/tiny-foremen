import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Dir } from '../masterPlan.ts';
import type { Street } from '../modernRoads.ts';
import { TOWER } from './bigWorks.ts';
import { junctionsOf } from './junctions.ts';
import { Lanes } from './lanes.ts';
import type { Scenery } from './scenery.ts';
import { loadsAt, lookOf } from './siteTrucks.ts';
import { Traffic } from './traffic.ts';
import type { CityView, ViewSite } from './view.ts';

// A ring road with a street across, a tower going up along it and the depot at the other end.
const COLS = 30, ROWS = 18, at = (x: number, y: number) => y * COLS + x;
function town(p: number) {
  const has = (x: number, y: number) => (y === 4 || y === 13) && x >= 2 && x <= 27 || (x === 2 || x === 15 || x === 27) && y >= 4 && y <= 13;
  const streets: Street[] = [], ways = new Map<number, number[]>();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (has(x, y)) {
    const near = ([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as [Dir, number, number][]).filter(([, dx, dy]) => has(x + dx, y + dy));
    ways.set(at(x, y), near.map(([, dx, dy]) => at(x + dx, y + dy)));
    streets.push({ cx: x, cy: y, links: new Set(near.map(n => n[0])), level: 2, piece: { id: 'roads-road-straight', turn: 0 }, props: [] } as unknown as Street);
  }
  const site = (id: string, kind: string, design: string, x: number, y: number, w: number, door: number) => ({ id, use: 'support', design, name: id, kind, rect: { x, y, w, h: 3 }, front: y > 9 ? 'N' : 'S', door, level: 1 }) as unknown as ViewSite;
  const sites = [site('Tower', 'Office', 'tower', 6, 1, 3, at(7, 4)), site('Depot', 'Depot', 'depot', 20, 14, 2, at(20, 13))];
  const view = { cols: COLS, rows: ROWS, outside: [], sites, bays: [], zones: ['downtown'], district: new Int16Array(COLS * ROWS), world: { seed: 5 } } as unknown as CityView;
  const lanes = new Lanes(view, { streets, ways, bridges: [], flyovers: [], junctions: junctionsOf(COLS, streets, ways, new Set(), []) }), scenery = { streets, stations: [] } as Pick<Scenery, 'streets' | 'stations'>;
  const traffic = new Traffic(view, scenery, lanes, 3, () => 1.7, 5, { hour: 11, weekend: false }), work = { p };
  traffic.trucks.works = () => work.p < 1 ? [{ id: 'Tower', design: 'tower', p: work.p }] : [];
  return { traffic, work, view, scenery, lanes };
}
const run = (t: Traffic, seconds: number, each = () => {}) => { for (let k = 0; k < seconds * 20; k++) { t.update(0.05); each(); } };

test('every step of the work has its lorries', () => {
  assert.deepEqual(loadsAt('tower', 0.05).map(l => l.by), ['tipper']);
  assert.deepEqual(loadsAt('tower', 0.2).map(l => l.by), ['mixer', 'flatbed']);
  assert.ok(loadsAt('tower', 0.5).some(l => l.by === 'delivery'));
  assert.ok(loadsAt('tower', 0.97)[0]!.sends);
  assert.deepEqual(loadsAt('tower', 0, 0.5).map(l => l.goods), ['Rubble']);
  for (let p = 0; p < 1; p += 0.01) assert.ok(loadsAt('tower', p).length);
});

test('tippers come empty, stand at the gate and leave with soil', () => {
  const { traffic } = town(0.05), looks = new Set<string>();
  let stood = 0;
  run(traffic, TOWER * 0.4, () => { for (const c of traffic.trucks.all) if (c.haul) {
    const at = traffic.pose(c).at, gate = c.haul.leg === 'get';
    if (c.haul.halt > 0 && gate) { stood++; assert.ok(Math.abs(at.x - 22.5) < 9 && Math.abs(at.y - 13.5) < 2, 'at the tower'); }
    looks.add(`${c.haul.leg}:${c.haul.halt > 0 || c.haul.done ? 'there' : lookOf(c)}`);
  } });
  assert.ok(stood > 40, 'somebody stood there');
  assert.ok(looks.has('get:tipper') && looks.has('bring:tipper-full') && !looks.has('get:tipper-full') && !looks.has('bring:tipper'));
});

test('what is no longer wanted drives away, and nobody is left once it stands', () => {
  const { traffic, work } = town(0.05);
  run(traffic, 60);
  assert.ok(traffic.trucks.all.length);
  work.p = 0.2;
  run(traffic, 3);
  assert.ok(traffic.trucks.all.every(c => c.haul?.job.goods !== 'Soil' || c.haul.leg === 'bring' || c.haul.halt > 0), 'nobody comes for soil any more');
  run(traffic, 240);
  assert.ok(traffic.trucks.all.every(c => c.kind.id !== 'tipper') && traffic.trucks.all.some(c => c.kind.id === 'mixer'));
  work.p = 1;
  run(traffic, 240);
  assert.equal(traffic.trucks.all.length, 0);
});

test('what is needed later comes too, though the site has its lorries already', () => {
  const { traffic, work } = town(0.3);
  run(traffic, 120);
  work.p = 0.6;
  run(traffic, 60);
  for (const by of ['mixer', 'flatbed', 'delivery']) assert.ok(traffic.trucks.all.some(c => c.kind.id === by), by);
});

test('they carry on when the city grows', () => {
  const { traffic, view, scenery, lanes } = town(0.5);
  run(traffic, 40);
  const had = traffic.trucks.all.filter(c => c.haul).map(c => c.haul!.job.goods);
  assert.ok(had.length);
  traffic.setCity(view, scenery, lanes);
  assert.deepEqual(traffic.trucks.all.filter(c => c.haul).map(c => c.haul!.job.goods), had);
});
