import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Dir } from '../masterPlan.ts';
import type { Street } from '../modernRoads.ts';
import { junctionsOf } from './junctions.ts';
import { Lanes } from './lanes.ts';
import { BODY, placesOf, touching } from './parking.ts';
import type { Scenery } from './scenery.ts';
import { Traffic } from './traffic.ts';
import type { CityView } from './view.ts';

// A ring road with a police station, a fire station and a hospital along it.
const COLS = 30, ROWS = 18;
function town() {
  const has = (x: number, y: number) => (y === 6 || y === 13) && x >= 2 && x <= 27 || (x === 2 || x === 27) && y >= 6 && y <= 13, at = (x: number, y: number) => y * COLS + x;
  const streets: Street[] = [], ways = new Map<number, number[]>();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (has(x, y)) {
    const near = ([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as [Dir, number, number][]).filter(([, dx, dy]) => has(x + dx, y + dy));
    ways.set(at(x, y), near.map(([, dx, dy]) => at(x + dx, y + dy)));
    streets.push({ cx: x, cy: y, links: new Set(near.map(n => n[0])), level: 2, piece: { id: 'roads-road-straight', turn: 0 }, props: [] } as unknown as Street);
  }
  const site = (design: string, kind: string, x: number, y: number, w: number, h: number, front: Dir) => ({ id: design, design, kind, front, rect: { x, y, w, h }, door: at(x + 1, front === 'S' ? y + h : y - 1) });
  const sites = [site('police0', 'Police station', 8, 4, 2, 2, 'S'), site('fire0', 'Fire station', 14, 4, 3, 2, 'S'), site('hospital0', 'Hospital', 12, 14, 4, 3, 'N')];
  const view = { cols: COLS, rows: ROWS, outside: [], sites, bays: [], zones: ['downtown'], district: new Int16Array(COLS * ROWS), world: { seed: 5 } } as unknown as CityView;
  const lanes = new Lanes(view, { streets, ways, bridges: [], flyovers: [], junctions: junctionsOf(COLS, streets, ways, new Set(), []) });
  return { view, scenery: { streets, stations: [] } as Pick<Scenery, 'streets' | 'stations'>, lanes };
}
const long = (kind: string) => ({ 'fire-engine': 2.08, ambulance: 1.53, police: 1.32 })[kind] ?? 1.3;
const make = (share = 5) => { const { view, scenery, lanes } = town(); return { view, scenery, lanes, t: new Traffic(view, scenery, lanes, share, long, 5, { hour: 11, weekend: false }) }; };

test('in front of each station stands its own car, with a way in and out', () => {
  const { view, scenery, lanes } = town(), own = placesOf(view, scenery, lanes).filter(p => p.own);
  assert.deepEqual(own.map(p => p.own!.kind), ['police', 'fire-engine', 'ambulance']);
  for (const p of own) for (const s of p.spaces) {
    const { plot } = p.own!;
    assert.ok(s.in && s.out, s.id);
    assert.ok(s.at.x > plot.x && s.at.x < plot.x + plot.w && s.at.y > plot.y && s.at.y < plot.y + plot.h, 'on its own land');
  }
  const { t } = make();
  for (const p of own) for (const s of p.spaces) assert.equal(t.cars.find(c => c.home === s.id)?.kind.id, p.own!.kind);
});

test('police cars drive a round and come home; the others stand ready, and nobody else takes their place', () => {
  const { t } = make(), was = new Map<object, string>(), service = t.cars.filter(c => c.home);
  let out = 0, home = 0;
  for (let k = 0; k < 20 * 1500; k++) {
    t.update(0.05);
    for (const c of t.cars) {
      const now = c.spot?.doing ?? '', before = was.get(c);
      if (c.spot?.space.place.own) assert.equal(c.home, c.spot.space.id);
      if (c.home && c.kind.id !== 'police') assert.equal(now, 'parked');
      if (c.home && before === 'parked' && now === 'out') out++;
      if (c.home && before === 'in' && now === 'parked') home++;
      was.set(c, now);
    }
    if (k % 4) continue;
    const all = t.cars.filter(c => !(c.away > 0)).map(c => ({ c, ...t.pose(c), size: { long: c.long, wide: BODY.car.wide } }));
    for (const a of all) if (a.c.home) for (const b of all) if (a !== b) assert.ok(!touching(a, a.size, b, b.size, 0.06), `${a.c.home} ${a.c.spot?.doing} and ${b.c.id}`);
  }
  assert.ok(out >= 3 && home >= 2, `${out} set out, ${home} came home`);
  assert.ok(service.every(c => t.cars.includes(c)), 'none is lost');
});

test('without traffic they only stand there, and a station that goes takes its cars along', () => {
  const { t, view, scenery, lanes } = make(0);
  for (let k = 0; k < 20 * 400; k++) t.update(0.05);
  assert.ok(t.cars.filter(c => c.home).length === 3 && t.cars.every(c => !c.home || c.spot?.doing === 'parked'));
  t.setCity({ ...view, sites: view.sites.slice(1) }, scenery, lanes);
  assert.deepEqual(t.cars.filter(c => c.home).map(c => c.kind.id), ['fire-engine', 'ambulance']);
  t.setCity(view, scenery, lanes);
  assert.equal(t.cars.filter(c => c.kind.id === 'police').length, 1, 'and brings one when it is built');
});
