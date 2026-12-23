import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Dir } from '../masterPlan.ts';
import type { Street } from '../modernRoads.ts';
import { figures, seen, TROUBLES, work, type Trouble } from './emergencies.ts';
import { junctionsOf } from './junctions.ts';
import { Lanes } from './lanes.ts';
import type { Scenery } from './scenery.ts';
import { Traffic } from './traffic.ts';
import type { CityView } from './view.ts';

// A ring road with the three stations along it, some of the city's own shops, and two projects' folders.
const COLS = 40, ROWS = 24, at = (x: number, y: number) => y * COLS + x;
function town(folders = true) {
  const has = (x: number, y: number) => (y === 6 || y === 18) && x >= 2 && x <= 37 || (x === 2 || x === 37) && y >= 6 && y <= 18;
  const streets: Street[] = [], ways = new Map<number, number[]>();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (has(x, y)) {
    const near = ([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as [Dir, number, number][]).filter(([, dx, dy]) => has(x + dx, y + dy));
    ways.set(at(x, y), near.map(([, dx, dy]) => at(x + dx, y + dy)));
    streets.push({ cx: x, cy: y, links: new Set(near.map(n => n[0])), level: 2, piece: { id: 'roads-road-straight', turn: 0 }, props: [] } as unknown as Street);
  }
  const site = (id: string, kind: string, x: number, y: number, w: number, h: number, front: Dir, more = {}) => ({ id, design: id, kind, use: 'support', front, rect: { x, y, w, h }, door: at(x + 1, front === 'S' ? y + h : y - 1), people: { residents: 0, jobs: 5, serves: 0 }, ...more });
  const sites = [
    site('police0', 'Police station', 8, 4, 2, 2, 'S'), site('fire0', 'Fire station', 14, 4, 3, 2, 'S'), site('hospital0', 'Hospital', 12, 19, 4, 3, 'N'),
    ...[20, 24, 28].map(x => site(`shop-${x}`, 'Shop', x, 19, 2, 2, 'N')), ...[22, 30].map(x => site(`house-${x}`, 'House', x, 4, 2, 2, 'S')),
    ...(folders ? [26, 33].map(x => site(`folder-${x}`, 'Office', x, 4, 2, 2, 'S', { use: 'office', folders: [{}] })) : []),
  ];
  const view = { cols: COLS, rows: ROWS, outside: [], sites, bays: [], zones: ['downtown'], district: new Int16Array(COLS * ROWS), world: { seed: 5 } } as unknown as CityView;
  const lanes = new Lanes(view, { streets, ways, bridges: [], flyovers: [], junctions: junctionsOf(COLS, streets, ways, new Set(), []) });
  return { view, scenery: { streets, stations: [] } as Pick<Scenery, 'streets' | 'stations'>, lanes };
}
const long = (kind: string) => ({ 'fire-engine': 2.08, ambulance: 1.53, police: 1.32 })[kind] ?? 1.3;
const make = (share = 5) => { const all = town(); return { ...all, t: new Traffic(all.view, all.scenery, all.lanes, share, long, 5, { hour: 11, weekend: false }) }; };
const run = (t: Traffic, seconds: number, until: () => boolean = () => false, each = () => {}) => { for (let k = 0; k < seconds * 20; k++) { t.update(0.05); each(); if (until()) return true; } return false; };
const HELPER: Record<Trouble, string> = { breakdown: 'police', ill: 'ambulance', fire: 'fire-engine' };

for (const kind of TROUBLES) test(`${kind}: the right vehicle leaves with its lights on, helps, and drives home`, () => {
  const { t, view } = make(), E = t.emergencies;
  run(t, 40);
  E.ask = kind; E.next = 0;
  assert.ok(run(t, 320, () => !!E.now), 'it happens');
  const e = E.now!, home = e.car.home, folders = view.sites.filter(s => s.folders?.length);
  assert.equal(e.kind, kind);
  assert.equal(e.car.kind.id, HELPER[kind]);
  const x = Math.floor(e.mid.x / 3), y = Math.floor(e.mid.y / 3);
  for (const { rect: r } of folders) assert.ok(x < r.x - 1 || x > r.x + r.w || y < r.y - 1 || y > r.y + r.h, 'not beside a folder');
  assert.ok(run(t, 60, () => e.stage === 'way') && e.car.lights && e.car.rush, 'on its way');
  assert.ok(run(t, 120, () => e.stage === 'help'), 'it gets there');
  assert.ok(run(t, 30, () => work(e, t.clock).busy) && figures(e, t.clock).length > 0, 'somebody helps');
  assert.ok(run(t, 30, () => e.stage === 'over') && e.helped, 'it is over');
  assert.ok(run(t, 30, () => !E.now) && !e.car.lights && seen(e, t.clock) === 0, 'nothing is left of it');
  assert.ok(run(t, 400, () => e.car.spot?.doing === 'parked' && e.car.spot.space.id === home), 'back in its own place');
  assert.ok(!e.broken || !e.broken.stand, 'the car drives on');
});

test('about one every half hour, never two at once, and no more cars than before', () => {
  const { t } = make(), E = t.emergencies, began: number[] = [];
  let last: unknown, most = 0;
  assert.ok(E.next >= 600 && E.next <= 1800, 'the first is not right away');
  run(t, 3600 * 3, undefined, () => { if (E.now && E.now !== last) { last = E.now; began.push(t.clock); } most = Math.max(most, t.cars.filter(c => c.lights).length); });
  assert.ok(began.length >= 3 && began.length <= 9, `${began.length} in three hours`);
  assert.ok(most <= 1, 'one vehicle at a time has its lights on');
  for (let i = 1; i < began.length; i++) assert.ok(began[i]! - began[i - 1]! > 1200, 'at least twenty minutes apart');
  assert.equal(t.cars.filter(c => c.home).length, 3);
});

test('nothing happens without traffic', () => {
  const { t } = make(0);
  t.emergencies.next = 0;
  assert.ok(!run(t, 120, () => !!t.emergencies.now));
});

test('rather where it can be seen', () => {
  const { t } = make(), E = t.emergencies;
  E.hidden = p => p.y > 12 * 3; // everything along the southern street
  run(t, 40);
  for (let n = 0; n < 6; n++) { assert.ok(E.start('fire')); assert.ok(E.now!.mid.y < 36, 'on the street that shows'); delete E.now; }
});

test('more of them in view, but others elsewhere too, and elsewhere if nothing suits there', () => {
  const where = (inView: (p: { x: number; y: number }) => boolean) => {
    const { t } = make(), E = t.emergencies;
    E.inView = inView;
    run(t, 40);
    let here = 0, all = 0;
    for (let n = 0; n < 30; n++) { E.ask = 'fire'; E.next = 0; if (!run(t, 90, () => !!E.now)) continue; all++; if (inView(E.now!.mid)) here++; const { car } = E.now!; assert.ok(run(t, 700, () => !E.now && car.spot?.doing === 'parked')); }
    return { here, all };
  };
  const some = where(p => p.x > 27 * 3 && p.y > 36); // the last of the shops
  assert.ok(some.all >= 27 && some.here / some.all > 0.55 && some.here < some.all, `${some.here} of ${some.all} in view`);
  const none = where(() => false);
  assert.ok(none.all >= 27, `${none.all} all the same`);
});

test('the city may grow while it goes on', () => {
  for (const stage of ['called', 'way', 'help'] as const) {
    const { t, view, scenery } = make(), E = t.emergencies;
    run(t, 40);
    assert.ok(E.start('ill'));
    const e = E.now!;
    assert.ok(run(t, 120, () => e.stage === stage));
    t.setCity({ ...view, sites: view.sites.slice() }, scenery, town().lanes);
    assert.ok(run(t, 200, () => !E.now), `${stage}: it ends`);
    assert.ok(run(t, 400, () => e.car.spot?.doing === 'parked'), `${stage}: and it is home again`);
    assert.equal(t.cars.filter(c => c.home).length, 3);
    // Its station goes in the middle of it: so does the vehicle, and nothing hangs.
    assert.ok(run(t, 5) || E.start('ill'));
    run(t, 6);
    t.setCity({ ...view, sites: view.sites.filter(s => s.id !== 'hospital0') }, scenery, town().lanes);
    run(t, 200);
    assert.ok(!E.now && !t.cars.some(c => c.kind.id === 'ambulance' || c.lights), `${stage}: nothing of it is left`);
  }
});
