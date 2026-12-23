import assert from 'node:assert/strict';
import test from 'node:test';
import type { Dir } from '../masterPlan.ts';
import type { Street } from '../modernRoads.ts';
import { planBuses, postStops, type BusPlan } from './buses.ts';
import type { When } from './day.ts';
import { junctionsOf } from './junctions.ts';
import { Lanes } from './lanes.ts';
import { touching } from './parking.ts';
import type { Scenery } from './scenery.ts';
import { Traffic } from './traffic.ts';
import type { CityView } from './view.ts';

// Three long streets and four across. Homes in the west, a school among them, work in the east, Central between.
const COLS = 60, ROWS = 26, at = (x: number, y: number) => y * COLS + x;
function town(right = 57) {
  const has = (x: number, y: number) => ([3, 12, 21].includes(y) && x >= 2 && x <= right) || (x <= right && [2, 20, 38, right].includes(x) && y >= 3 && y <= 21);
  const streets: Street[] = [], ways = new Map<number, number[]>();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (has(x, y)) {
    const near = ([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as [Dir, number, number][]).filter(([, dx, dy]) => has(x + dx, y + dy)), names = near.map(n => n[0]).join('');
    ways.set(at(x, y), near.map(([, dx, dy]) => at(x + dx, y + dy)));
    streets.push({ cx: x, cy: y, links: new Set(near.map(n => n[0])), level: 1, surface: 'asphalt', piece: { id: names === 'EW' || names === 'NS' ? 'roads-road-straight' : 'roads-road-bend', turn: 0 }, props: [] } as unknown as Street);
  }
  const site = (x: number, y: number, design: string, people: object) => ({ id: `${design}-${x}-${y}`, use: 'support', design, door: at(x, y), front: 'S', rect: { x, y: y - 1, w: 1, h: 1 }, people });
  const sites = [...[4, 6, 8, 10, 12, 14, 16].flatMap(x => [3, 12, 21].map(y => site(x, y, 'house0', { residents: 6, jobs: 0, serves: 0 }))), site(9, 12, 'school0', { residents: 0, jobs: 20, serves: 300 }), ...[42, 46, 50].flatMap(x => [3, 21].map(y => site(x, y, 'office0', { residents: 0, jobs: 60, serves: 0 })))];
  const view = { cols: COLS, rows: ROWS, outside: [], sites, bays: [], stations: [{ name: 'Central', rect: { x: 26, y: 8, w: 8, h: 3 } }], zones: ['downtown'], district: new Int16Array(COLS * ROWS), world: { seed: 5 } } as unknown as CityView;
  const lanes = new Lanes(view, { streets, ways, bridges: [], flyovers: [], junctions: junctionsOf(COLS, streets, ways, new Set(), []) }), buses = planBuses(view, { streets, railCells: [] }, lanes, i => Math.floor(i / COLS) !== 2);
  return { view, scenery: { streets, stations: [], buses } as unknown as Pick<Scenery, 'streets' | 'stations' | 'buses'>, lanes, buses };
}
const drive = (when: When | undefined, share = 1, t = town()) => ({ ...t, traffic: new Traffic(t.view, t.scenery, t.lanes, share, kind => kind.startsWith('bus') ? 2.12 : 1.3, 3, when) });
const run = (t: Traffic, seconds: number, each: () => void = () => {}) => { for (let k = 0; k < seconds * 20; k++) { t.update(0.05); each(); } };
const riding = (t: Traffic, school = false) => t.cars.filter(c => c.bus && c.bus.run.school === school);
const RUSH = { hour: 8, weekend: false };

test('every line is one round trip over real lanes, by Central, with homes and work on it', () => {
  const { buses, lanes } = town(), city = buses.lines.filter(l => !l.school);
  assert.ok(city.length >= 1 && buses.lines.some(l => l.school));
  for (const l of buses.lines) {
    const paths = l.keys.map(k => lanes.paths.get(k)!);
    paths.forEach((p, n) => assert.equal(p.to, paths[(n + 1) % paths.length]!.from));
    assert.equal(l.stops[0]!.n, 0);
    for (const { n, stop } of l.stops) assert.equal(l.keys[n], stop);
  }
  const xs = city[0]!.stops.map(s => buses.stops.find(q => q.id === s.stop)!.cell % COLS);
  assert.ok(Math.min(...xs) < 18 && Math.max(...xs) > 39, 'from homes to work');
  assert.ok(Math.abs(xs[0]! - 30) < 8, 'it starts at Central');
});

test('a stop is on a plain piece of street, on the right, and has a roof only where there is room', () => {
  const { buses, lanes, scenery } = town();
  assert.ok(buses.stops.length > 6);
  for (const s of buses.stops) {
    const p = lanes.paths.get(s.id)!, m = { x: s.cell % COLS * 3 + 1.5, y: Math.floor(s.cell / COLS) * 3 + 1.5 }, side = (q: { x: number; y: number }) => (q.y - m.y) * s.way.x - (q.x - m.x) * s.way.y;
    assert.equal(p.kind, 'street');
    assert.ok(!lanes.junctions.has(s.cell) && side(s.at) > 1 && side(s.wait) > side(s.at));
    assert.equal(!!s.shelter, !s.school && !(Math.floor(s.cell / COLS) === 3 && s.way.x < 0));
  }
  postStops(buses, scenery.streets, COLS);
  assert.equal(scenery.streets.flatMap(s => s.props).filter(p => p.id.startsWith('made-bus-sign')).length, buses.stops.length);
  assert.deepEqual(town().buses, buses, 'the same every time');
});

test('a small town has no buses', () => assert.deepEqual(town(4).buses.lines.filter(l => !l.school), []));

test('buses call at every stop of their line, stand at the kerb, and touch nobody', () => {
  const { traffic: t, buses } = drive(RUSH, 3), called = new Set<string>();
  assert.ok(riding(t).length && riding(t, true).length);
  run(t, 420, () => {
    const about = t.cars.filter(c => !(c.away > 0) && c.spot?.doing !== 'parked');
    for (const c of about) if (c.bus) {
      if (c.bus.halt > 0) { called.add(c.path.key); const stop = buses.stops.find(s => s.id === c.path.key)!, { at: p } = t.pose(c); assert.ok(c.v < 0.3 && Math.abs(c.s - c.path.long / 2) < 0.35, 'where the stop is'); assert.ok(Math.hypot(p.x - stop.at.x, p.y - stop.at.y) < 1.3); }
      for (const o of about) if (o !== c) assert.ok(!touching(t.pose(c), { long: c.long, wide: 0.6 }, t.pose(o), { long: o.long, wide: 0.6 }, 0), `${c.kind.id} and ${o.kind.id}`);
    }
  });
  assert.equal(called.size, buses.stops.length);
});

test('fewer at night, none in the small hours; school buses only when school starts and ends', () => {
  const { traffic: t } = drive(RUSH), rush = riding(t).length;
  assert.equal(riding(t, true).length, 1);
  t.when = { hour: 11, weekend: false };
  run(t, 400);
  assert.equal(riding(t, true).length, 0, 'school is on');
  t.when = { hour: 15, weekend: false };
  run(t, 30);
  assert.equal(riding(t, true).length, 1, 'and out again');
  t.when = { hour: 3, weekend: false };
  run(t, 400);
  assert.equal(t.cars.filter(c => c.bus).length, 0);
  t.when = RUSH;
  run(t, 120);
  assert.equal(riding(t).length, rush);
  assert.equal(riding(drive({ hour: 8, weekend: true }).traffic, true).length, 0, 'no school at the weekend');
});

test("an agent's car gets past a bus at its stop", () => {
  const { traffic: t } = drive(RUSH, 1);
  for (const c of [...t.cars]) if (!c.bus && !c.spot) t.remove(c);
  let bus: (typeof t.cars)[number] | undefined;
  for (let k = 0; !bus && k < 4000; k++) { t.update(0.05); bus = riding(t).find(c => c.bus!.halt > 4 && Math.abs(c.path.line.at(-1)!.x - c.path.line[0]!.x) > 2 && [9, 10, 11, 12, 13, 26, 27, 28, 29, 30, 31, 44, 45, 46, 47, 48].includes(c.path.cell % COLS)); }
  assert.ok(bus);
  bus.bus!.halt = 30;
  const way = Math.sign(bus.path.line.at(-1)!.x - bus.path.line[0]!.x), d = t.drivers.call('a', 0x3366cc, bus.path.cell - way * 5, bus.path.cell + way * 5)!;
  run(t, 8, () => { if (d.stage === 'waiting') d.board(); if (d.here) assert.ok(!touching(d.pose(), { long: d.long, wide: 0.6 }, t.pose(bus!), { long: bus!.long, wide: 0.6 }, 0)); });
  assert.equal(d.stage, 'there');
  assert.ok(bus.bus!.halt > 20);
});

test('when the city grows its buses are on their new lines at once; without traffic there are none', () => {
  const { traffic: t } = drive(RUSH, 1, town(45)), big = town();
  t.setCity(big.view, big.scenery, big.lanes);
  assert.ok(riding(t).length > 0);
  for (const c of t.cars) if (c.bus) assert.equal(big.lanes.paths.get(c.path.key), c.path);
  run(t, 60);
  assert.equal(drive(RUSH, 0).traffic.cars.filter(c => c.bus).length, 0);
  const none: BusPlan = { lines: [], stops: [] };
  t.setCity(big.view, { ...big.scenery, buses: none }, big.lanes);
  assert.equal(t.cars.filter(c => c.bus).length, 0);
});
