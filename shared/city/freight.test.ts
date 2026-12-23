import assert from 'node:assert/strict';
import test from 'node:test';
import type { Dir } from '../masterPlan.ts';
import type { Street } from '../modernRoads.ts';
import { carries, doing, handOf, OUT, trade, tradeOf } from './freight.ts';
import { junctionsOf } from './junctions.ts';
import { Lanes } from './lanes.ts';
import { touching } from './parking.ts';
import type { Scenery } from './scenery.ts';
import { Traffic } from './traffic.ts';
import type { CityView, ViewSite } from './view.ts';

// A ring road with a street across, a farm at one end, the shops at the other, and a loading bay.
const COLS = 30, ROWS = 18, at = (x: number, y: number) => y * COLS + x;
const BUILT: [kind: string, name: string, x: number, y: number, door: number][] = [
  ['Silo', 'Grain bin', 5, 3, at(5, 4)], ['Barn', 'Red hayloft', 9, 3, at(9, 4)], ['Food plant', 'Flour mill', 20, 3, at(20, 4)], ['Food plant', 'Creamery', 24, 3, at(24, 4)],
  ['Warehouse', 'Freight shed', 24, 14, at(24, 13)], ['Shop', 'Brick bakery', 6, 14, at(6, 13)], ['Restaurant', 'Corner trattoria', 13, 14, at(13, 13)], ['House', 'Cottage', 17, 14, at(17, 13)], ['Workshop or garage', 'Kiln Works', 20, 14, at(20, 13)], ['Workshop or garage', 'Lane Garage', 10, 3, at(11, 4)],
];
function town(without: string[] = []) {
  const has = (x: number, y: number) => (y === 4 || y === 13) && x >= 2 && x <= 27 || (x === 2 || x === 15 || x === 27) && y >= 4 && y <= 13;
  const streets: Street[] = [], ways = new Map<number, number[]>(), bays = [{ cell: at(24, 13), side: 'S', use: 'loading', for: [] }] as unknown as NonNullable<CityView['bays']>;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (has(x, y)) {
    const near = ([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as [Dir, number, number][]).filter(([, dx, dy]) => has(x + dx, y + dy)), bay = bays.some(b => b.cell === at(x, y));
    ways.set(at(x, y), near.map(([, dx, dy]) => at(x + dx, y + dy)));
    streets.push({ cx: x, cy: y, links: new Set(near.map(n => n[0])), level: 2, piece: { id: bay ? 'made-bay-2-load' : 'roads-road-straight', turn: bay ? 2 : 0 }, props: [] } as unknown as Street);
  }
  const sites = BUILT.filter(b => !without.includes(b[0])).map(([kind, name, x, y, door]) => ({ id: name, use: 'support', design: name, name, kind, rect: { x, y, w: 1, h: 1 }, front: y > 9 ? 'N' : 'S', door, level: 1 })) as ViewSite[];
  const view = { cols: COLS, rows: ROWS, outside: [], sites, bays, zones: ['industrial'], district: new Int16Array(COLS * ROWS), world: { seed: 5 } } as unknown as CityView;
  const lanes = new Lanes(view, { streets, ways, bridges: [], flyovers: [], junctions: junctionsOf(COLS, streets, ways, new Set(), []) });
  return { view, scenery: { streets, stations: [] } as Pick<Scenery, 'streets' | 'stations'>, lanes };
}
const traffic = (share = 6, t = town()) => new Traffic(t.view, t.scenery, t.lanes, share, kind => kind === 'container' ? 2.4 : kind === 'delivery' ? 1.74 : 1.3, 5, { hour: 11, weekend: false });

test('from farm to food plant to warehouse to shop', () => {
  const jobs = trade(town().view), says = jobs.map(j => `${j.goods}: ${j.from.name} > ${j.to.name}`);
  for (const s of ['Grain: Grain bin > Flour mill', 'Milk: Red hayloft > Creamery', 'Flour: Flour mill > Freight shed', 'Groceries: Freight shed > Brick bakery', 'Food and drink: Freight shed > Corner trattoria']) assert.ok(says.includes(s), s);
  assert.ok(jobs.every(j => j.from.name !== 'Cottage' && j.to.name !== 'Cottage'));
});

test('what the city has not got comes from out of town, or goes there', () => {
  const none = trade(town(['Warehouse', 'Food plant']).view);
  assert.ok(none.some(j => j.goods === 'Grain' && j.to === OUT) && none.some(j => j.goods === 'Groceries' && j.from === OUT));
  const port = trade({ ...town().view, harbour: { landing: { x: 1, y: 1 } } as NonNullable<CityView['harbour']> });
  assert.ok(port.some(j => j.from.id === 'harbour' && j.to.name === 'Freight shed'));
});

test('nobody trades with an island that no road leads to', () => {
  const jobs = trade(town().view, e => e.name === 'Freight shed' ? 1 : 0);
  assert.ok(!jobs.some(j => j.from.name === 'Freight shed' || j.to.name === 'Freight shed'));
  assert.ok(jobs.some(j => j.goods === 'Groceries' && j.from === OUT));
  const ferry = trade({ ...town().view, ferries: [{ from: at(20, 4), to: at(6, 13) }] as CityView['ferries'] }, e => e.at.y > 30 ? 1 : 0); // the south is an island
  assert.ok(ferry.some(j => j.goods === 'Goods from the other islands' && j.from.name === 'The ferry landing' && j.to.name === 'Freight shed'));
  assert.ok(ferry.some(j => j.goods === 'Flour' && j.to === OUT));
});

test("a building's card says what it gets and sends; a home's says nothing", () => {
  const jobs = trade(town().view);
  assert.deepEqual(tradeOf('Flour mill', jobs), [['Gets', 'Grain from Grain bin'], ['Sends', 'Flour to Freight shed']]);
  assert.deepEqual(tradeOf('Cottage', jobs), []);
  assert.ok(tradeOf('Freight shed', jobs).some(([, s]) => s === 'Groceries to Brick bakery'));
});

test('lorries load at the sender, unload at the receiver, at the kerb or in the bay, and touch nobody', () => {
  let bay = 0;
  for (const share of [6, 3]) {
  const t = traffic(share), brought = new Map<string, number>(), was = new Map<object, { halt: number; leg: string; job: object }>();
  let whole = 0;
  const hands = new Map<object, { h: object; leg: string; at: { x: number; y: number } }>(), carried = new Set<string>();
  for (let k = 0; k < 20 * 500; k++) {
    t.update(0.05);
    for (const c of t.cars) {
      const h = c.haul, before = was.get(c);
      if (!h) { was.delete(c); continue; }
      assert.ok(carries(c) && (h.job.by.includes(c.kind.id)), `${c.kind.id} with ${h.job.goods}`);
      if (h.halt > 0 && !(before && before.halt > 0)) {
        const end = h.leg === 'get' ? h.job.from : h.job.to, p = t.pose(c), door = (Math.floor(end.door / COLS) + 0.5) * 3, building = Math.sign(end.at.y - door);
        assert.ok(Math.abs(p.at.x - end.at.x) <= 2 * 3 + 1 && Math.abs(p.at.y - end.at.y) < 5, `${doing(h).now} at the door of ${end.name}`);
        assert.ok(Math.sign(p.at.y - door) === building, 'on its side of the street');
        assert.ok(c.v < 0.3 && h.of > 3 && h.of < 18, `${h.of} s`);
        if (c.spot) bay++;
        if (h.leg === 'bring') brought.set(h.job.goods, (brought.get(h.job.goods) ?? 0) + 1);
      }
      // Whoever carries it: in one piece from door to lorry, never on the road.
      const hand = handOf(h);
      assert.equal(!!hand, h.halt > 0);
      if (hand) {
        const end = h.leg === 'get' ? h.job.from : h.job.to, street = (Math.floor(end.door / COLS) + 0.5) * 3, last = hands.get(c);
        assert.ok(Math.abs(hand.at.y - street) > 1.2, 'on the pavement');
        if (last && last.h === h && last.leg === h.leg && hand.seen > 0.1) assert.ok(Math.hypot(hand.at.x - last.at.x, hand.at.y - last.at.y) < 0.2, 'no jumps');
        if (hand.show === 'carry') { assert.notEqual(c.kind.id, 'tanker'); carried.add(h.job.goods); }
        hands.set(c, { h, leg: h.leg, at: hand.at });
      } else hands.delete(c);
      if (before && before.job === h.job && before.leg === 'get' && h.leg === 'bring') whole++;
      was.set(c, { halt: h.halt, leg: h.leg, job: h.job });
    }
    if (k % 5) continue;
    const all = t.cars.filter(c => !(c.away > 0)).map(c => ({ c, ...t.pose(c) }));
    for (const a of all) if (a.c.haul?.halt) for (const b of all) if (a !== b) assert.ok(!touching(a, { long: a.c.long, wide: 0.6 }, b, { long: b.c.long, wide: 0.6 }, 0.06), `${a.c.kind.id} ${b.c.kind.id}`);
  }
  assert.ok(carried.size >= 3 && !carried.has('Fuel'), [...carried].join());
  assert.ok(brought.size >= 3 && whole > 3, `${[...brought]}, ${whole} whole errands`);
  }
  assert.ok(bay > 0, `${bay} in the bay`);
});

test('the same seed brings the same goods; no time of day, no errands', () => {
  const a = traffic(), b = traffic();
  for (let k = 0; k < 20 * 100; k++) { a.update(0.05); b.update(0.05); }
  const say = (t: Traffic) => t.cars.map(c => [c.id, c.s, c.haul && doing(c.haul).now]);
  assert.deepEqual(say(a), say(b));
  const { view, scenery, lanes } = town(), still = new Traffic(view, scenery, lanes, 6, () => 1.3);
  still.update(1);
  assert.ok(still.cars.every(c => !c.haul));
});

test('when the city grows a lorry goes on with its errand; one whose shop is gone gets another', () => {
  const t = traffic();
  for (let k = 0; k < 20 * 30; k++) t.update(0.05);
  const had = t.cars.filter(c => c.haul && !c.spot).map(c => ({ c, goods: c.haul!.job.goods })), next = town(['Shop']);
  t.setCity(next.view, next.scenery, next.lanes);
  assert.ok(had.length > 0);
  for (const { c, goods } of had) if (goods !== 'Groceries' && c.haul && !c.gone) assert.equal(c.haul.job.goods, goods);
  assert.ok(t.cars.every(c => c.haul?.job.to.name !== 'Brick bakery'));
  for (let k = 0; k < 20 * 60; k++) t.update(0.05);
});

test('a rubbish truck calls at a few doors, then drives to the recycling centre', () => {
  assert.ok(!trade(town().view).some(j => j.step === 'round'), 'without a centre there is none');
  const t0 = town(), homes = [5, 8, 11, 19, 22].map(x => ({ id: 'Flats ' + x, use: 'support', design: 'flats', name: 'Flats ' + x, kind: 'Apartments', rect: { x, y: 14, w: 1, h: 1 }, front: 'N', door: at(x, 13), level: 1, people: { residents: 40, jobs: 2, serves: 0 } }));
  const centre = { id: 'Sorting hall', use: 'support', design: 'recycling1', name: 'Sorting hall', kind: 'Recycling centre', rect: { x: 11, y: 3, w: 1, h: 1 }, front: 'S', door: at(11, 4), level: 1 };
  const t1 = { ...t0, view: { ...t0.view, zones: ['residential'], sites: [...t0.view.sites, ...homes, centre] as ViewSite[] } as CityView };
  assert.ok(trade(t1.view).filter(j => j.step === 'round').every(j => j.to.name === 'Sorting hall'));
  const t = new Traffic(t1.view, t1.scenery, t1.lanes, 6, () => 1.74, 5, { hour: 7, weekend: false });
  let most = 0, brought = 0, was = '';
  for (let k = 0; k < 20 * 900; k++) {
    t.update(0.05);
    for (const c of t.cars) if (c.kind.id === 'rubbish' && c.haul) {
      const h = c.haul;
      assert.equal(h.job.step, 'round');
      most = Math.max(most, h.calls ?? 1);
      const now = c.id + h.leg + (h.halt > 0);
      if (h.leg === 'bring' && h.halt > 0 && now !== was) brought++;
      was = now;
    }
  }
  assert.ok(most > 1 && brought > 0, `${most} calls, ${brought} times to the centre`);
});
