import assert from 'node:assert/strict';
import test from 'node:test';
import type { Dir } from '../masterPlan.ts';
import { streetPiece, type Street } from '../modernRoads.ts';
import { junctionsOf } from './junctions.ts';
import { Lanes } from './lanes.ts';
import { BODY, DIRT, openGates, placesOf, poseOn, surfaceOf, touching } from './parking.ts';
import type { Scenery } from './scenery.ts';
import { Traffic } from './traffic.ts';
import type { CityView } from './view.ts';

// A ring road, with two kerb bays, a loading bay and a car park of each kind on its inside or outside.
const COLS = 24, ROWS = 16;
function town() {
  const has = (x: number, y: number) => (y === 5 || y === 10) && x >= 2 && x <= 21 || (x === 2 || x === 21) && y >= 5 && y <= 10, at = (x: number, y: number) => y * COLS + x;
  const streets: Street[] = [], ways = new Map<number, number[]>(), bays = [{ cell: at(6, 10), side: 'S', use: 'parking', for: [] }, { cell: at(7, 10), side: 'S', use: 'parking', for: [] }, { cell: at(10, 10), side: 'S', use: 'loading', for: [] }] as unknown as NonNullable<CityView['bays']>;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (has(x, y)) {
    const near = ([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as [Dir, number, number][]).filter(([, dx, dy]) => has(x + dx, y + dy)), bay = bays.some(b => b.cell === at(x, y));
    ways.set(at(x, y), near.map(([, dx, dy]) => at(x + dx, y + dy)));
    streets.push({ cx: x, cy: y, links: new Set(near.map(n => n[0])), level: 2, piece: { id: bay ? 'made-bay-2-park' : 'roads-road-straight', turn: bay ? 2 : 0 }, props: [] } as unknown as Street);
  }
  let x = 4;
  const sites = ([['parking-pocket', 1, 1], ['parking-lane', 1, 2], ['parking-solar', 2, 2], ['parking-side', 2, 1], ['parking-rear', 2, 2], ['lot0', 3, 2]] as const).map(([design, w, h]) => { const s = { id: design, design, front: 'S', rect: { x, y: 5 - h, w, h } }; x += w + 1; return s; });
  const view = { cols: COLS, rows: ROWS, outside: [], sites, bays, zones: ['downtown'], district: new Int16Array(COLS * ROWS), world: { seed: 5 } } as unknown as CityView;
  const lanes = new Lanes(view, { streets, ways, bridges: [], flyovers: [], junctions: junctionsOf(COLS, streets, ways, new Set(), []) });
  return { view, scenery: { streets, stations: [] } as Pick<Scenery, 'streets' | 'stations'>, lanes };
}

test('every space has a way in that ends in it and a way out that ends on the lane', () => {
  const { view, scenery, lanes } = town(), places = placesOf(view, scenery, lanes), spaces = places.flatMap(p => p.spaces);
  assert.equal(spaces.length, 2 + 2 + 1 + 2 + 3 + 3 + 1 + 2 + 10);
  for (const s of spaces) {
    assert.ok(s.in && s.out, s.id);
    const last = s.in.legs.at(-1)!, end = poseOn(last, last.long);
    assert.ok(Math.hypot(end.at.x - s.at.x, end.at.y - s.at.y) < 0.05 && end.way.x * s.way.x + end.way.y * s.way.y > 0.99, s.id);
    assert.ok(s.out.legs.some(l => l.waits), `${s.id} waits for a gap`);
  }
});

test('cars park, stay, leave again and never touch; trucks only use loading bays', () => {
  const { view, scenery, lanes } = town(), t = new Traffic(view, scenery, lanes, 4, kind => kind === 'delivery' ? 1.74 : 1.3), was = new Map<object, string>();
  let went = 0, left = 0;
  for (let k = 0; k < 20 * 400; k++) {
    t.update(0.05);
    for (const c of t.cars) {
      const now = c.spot?.doing ?? '', before = was.get(c);
      if (before === 'in' && now === 'parked') went++;
      if (before === 'out' && !now) left++;
      if (c.spot && c.big) assert.ok(c.spot.space.truck);
      was.set(c, now);
    }
    if (k % 4) continue;
    const all = t.cars.filter(c => !(c.away > 0)).map(c => ({ c, ...t.pose(c), size: { long: c.long, wide: BODY.car.wide } }));
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) if (all[i]!.c.spot || all[j]!.c.spot) assert.ok(!touching(all[i]!, all[i]!.size, all[j]!, all[j]!.size, 0.06), `${all[i]!.c.spot?.space.id} ${all[i]!.c.spot?.doing} and ${all[j]!.c.spot?.space.id} ${all[j]!.c.spot?.doing}`);
  }
  assert.ok(went > 5 && left > 5, `${went} parked, ${left} left`);
});

test('with a time of day cars drive to a space, as many as belong to the hour, the same every time', () => {
  const make = () => { const { view, scenery, lanes } = town(); return new Traffic(view, scenery, lanes, 6, () => 1.3, 5, { hour: 8, weekend: false }); }, t = make(), b = make(), about = () => t.cars.filter(c => !c.spot).length;
  let there = 0;
  const run = (seconds: number) => { for (let k = 0; k < 20 * seconds; k++) { const going = new Map(t.cars.map(c => [c, c.to?.place])); t.update(0.05); for (const c of t.cars) if (c.spot?.doing === 'in' && c.spot.s < 0.1 && going.get(c) === c.spot.space.place) there++; } };
  const rush = t.parkers.want;
  assert.ok(t.cars.some(c => !c.spot && c.to));
  run(200);
  for (let k = 0; k < 20 * 200; k++) b.update(0.05);
  assert.deepEqual(t.cars.map(c => [c.id, c.s, c.path.key]), b.cars.map(c => [c.id, c.s, c.path.key]));
  assert.ok(there > 3, `${there} got where they wanted`);
  t.when = { hour: 3, weekend: false };
  run(300);
  assert.ok(t.parkers.want <= Math.ceil(rush * 0.2) && about() <= t.parkers.want + 2, `${about()} of ${rush} at night`);
  t.when = { hour: 18, weekend: false };
  const known = new Set(t.cars);
  for (let k = 0; k < 20 * 100; k++) {
    t.update(0.05);
    for (const c of t.cars) if (!known.has(c)) { known.add(c); const at = t.pose(c).at; for (const o of t.cars) if (o !== c && !(o.away > 0)) assert.ok(Math.hypot(t.pose(o).at.x - at.x, t.pose(o).at.y - at.y) > 0.6, 'a new car comes where there is room'); }
  }
});

test('the streets fill again in the evening', () => { // how far depends on who has found a space: several towns together
  let share = 0;
  for (const seed of [1, 2, 3, 4, 5]) {
    const { view, scenery, lanes } = town(), t = new Traffic(view, scenery, lanes, 6, () => 1.3, seed, { hour: 3, weekend: false }), most = 19;
    for (let k = 0; k < 20 * 100; k++) t.update(0.05);
    t.when = { hour: 18, weekend: false };
    for (let k = 0; k < 20 * 300; k++) t.update(0.05);
    share += t.cars.filter(c => !c.spot).length / most / 5;
  }
  assert.ok(share > 0.5, `${Math.round(share * 100)}% of rush hour`);
});

test('nobody comes or goes where somebody looks', () => {
  const { view, scenery, lanes } = town(), t = new Traffic(view, scenery, lanes, 6, () => 1.3, 5, { hour: 8, weekend: false }), all = new Set(t.cars);
  t.unseen = () => false;
  for (const hour of [8, 3, 18]) { t.when = { hour, weekend: false }; for (let k = 0; k < 20 * 150; k++) t.update(0.05); }
  assert.ok(t.cars.length === all.size && t.cars.every(c => all.has(c)));
});

test('without traffic the spaces still have cars in them, and they stay', () => {
  const { view, scenery, lanes } = town(), t = new Traffic(view, scenery, lanes, 0, () => 1.3), n = t.cars.length;
  assert.ok(n > 5);
  t.update(0.25); for (let k = 0; k < 2000; k++) t.update(0.2);
  assert.ok(t.cars.length === n && t.cars.every(c => c.spot?.doing === 'parked'));
  t.setCity(view, scenery, lanes);
  assert.equal(t.cars.length, n);
});

// One car park, its front cell at 5,5, on streets that do something there.
function beside(design: string, w: number, h: number, cells: string[], bay?: string) {
  const at = (x: number, y: number) => y * COLS + x, on = new Set(cells), streets: Street[] = [], ways = new Map<number, number[]>();
  for (const cell of on) {
    const [x, y] = cell.split(',').map(Number) as [number, number], near = ([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as [Dir, number, number][]).filter(([, dx, dy]) => on.has(`${x + dx},${y + dy}`));
    ways.set(at(x, y), near.map(([, dx, dy]) => at(x + dx, y + dy)));
    streets.push({ cx: x, cy: y, links: new Set(near.map(n => n[0])), level: 1, piece: { id: cell === bay ? 'made-bay-1-park' : 'roads-road-straight', turn: 2 }, props: [] } as unknown as Street);
  }
  const view = { cols: COLS, rows: ROWS, outside: [], sites: [{ id: design, design, front: 'S', rect: { x: 5, y: 5 - h, w, h } }], bays: [], zones: ['downtown'], district: new Int16Array(COLS * ROWS), world: { seed: 5 } } as unknown as CityView;
  const lanes = new Lanes(view, { streets, ways, bridges: [], flyovers: [], junctions: junctionsOf(COLS, streets, ways, new Set(), []) });
  return { lanes, spaces: placesOf(view, { streets, stations: [] }, lanes)[0]!.spaces };
}
const row = (from: number, to: number, y = 5) => Array.from({ length: to - from + 1 }, (_, i) => `${from + i},${y}`);

test('a way in and out beside a junction, a kerb bay, a bend and a dead end', () => {
  for (const [name, design, w, h, cells, bay] of [
    ['a junction right behind the court', 'parking-rear', 2, 2, [...row(1, 12), '7,6', '7,7']],
    ['a bay across the street', 'parking-rear', 2, 2, row(1, 12), '6,5'],
    ['a bend in front', 'parking-lane', 1, 2, [...row(5, 12), '5,6', '5,7', '5,8']],
    ['a dead end in front', 'parking-pocket', 1, 1, ['5,5', '5,6', '5,7', '5,8', '5,9']],
    ['a street that ends there', 'lot0', 3, 2, row(6, 14)],
  ] as [string, string, number, number, string[], string?][]) {
    const { spaces, lanes } = beside(design, w, h, cells, bay);
    for (const s of spaces) {
      assert.ok(s.in && s.out, `${name}: ${s.id}`);
      for (const [way, l, end] of [[s.in, s.in.legs[0]!, 0], [s.out, s.out.legs.at(-1)!, 1]] as const) { // it leaves and joins the lane without a jump
        const on = way.lane, a = poseOn(l, end * l.long).at, i = on.path.at.findIndex(d => d >= on.s), b = on.path.line[i]!;
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.2, `${name}: ${s.id} jumps`);
        assert.ok(!lanes.junctions.has(on.path.cell), `${name}: not from inside a junction`);
      }
    }
  }
});

test('no way across the grass: a car park whose drive meets no street keeps its cars', () => {
  assert.ok(beside('lot0', 3, 2, row(1, 5)).spaces.every(s => !s.in && !s.out));
});

test('who waits for a gap stops nobody', () => {
  const { view, scenery, lanes } = town(), t = new Traffic(view, scenery, lanes, 4, () => 1.3), still = new Map<object, number>();
  for (let k = 0; k < 20 * 600; k++) {
    t.update(0.05);
    for (const c of t.cars) { const n = c.spot || c.v > 0.05 ? 0 : (still.get(c) ?? 0) + 0.05; still.set(c, n); assert.ok(n < 45, `${c.path.key} at ${t.clock.toFixed(0)}`); }
  }
});

test('nobody parks where a car park is still being built', () => {
  for (const share of [0, 4]) {
    const { view, scenery, lanes } = town(), before = { ...view, sites: view.sites.filter(s => s.id !== 'lot0') } as CityView, t = new Traffic(before, scenery, lanes, share, () => 1.3), there = () => t.cars.filter(c => (c.spot ?? c.goal)?.space.place.id === 'lot0').length;
    let building = true;
    t.parkers.closed = p => building && p.id === 'lot0';
    t.setCity(view, scenery, lanes);
    for (let k = 0; k < 20 * 60; k++) { t.update(0.05); assert.equal(there(), 0); }
    building = false;
    for (let k = 0; k < 20 * (share ? 200 : 1) && !there(); k++) t.update(0.05);
    assert.ok(there() > 0, share ? 'they come once it stands' : 'its cars stand there once it stands');
  }
});

test('on a dirt road everybody stands askew, nobody against another, and every way still ends in its space', () => {
  for (const [id, { d, stalls }] of Object.entries(DIRT)) {
    const cars = stalls.map(s => ({ at: { x: s.x, y: s.z }, way: s.way }));
    assert.ok(cars.every(c => Math.min(Math.abs(c.way.x), Math.abs(c.way.y)) > 0.02), `${id}: askew`);
    cars.forEach((a, i) => cars.slice(0, i).forEach(b => assert.ok(!touching(a, BODY.car, b, BODY.car), id)));
    for (const s of stalls) {
      const last = s.in({ at: { x: s.drive - (s.court ? 1.2 : -1.6), y: d * 1.5 + 0.95 }, way: { x: 1, y: 0 } }).done().at(-1)!, end = poseOn(last, last.long);
      assert.ok(Math.hypot(end.at.x - s.x, end.at.y - s.z) < 0.05 && end.way.x * s.way.x + end.way.y * s.way.y > 0.99, id);
    }
  }
});

const cellOf = (cx: number, cy: number, links: Dir[], surface: Street['surface']): Street => { const s: Street = { cx, cy, links: new Set(links), level: 0, surface, wet: false, piece: { id: '', turn: 0 }, props: [] }; s.piece = streetPiece(s); return s; };

test('a car park is dirt while the road at its drive is, and paved with it', () => {
  const lot = { x: 6, y: 3, w: 9, h: 6 }; // its drive comes out at cell (3, 3)
  const look = (road: Street['surface'], other: Street['surface'] = road) => surfaceOf([cellOf(2, 3, ['E', 'W'], other), cellOf(3, 3, ['E', 'W'], road), cellOf(4, 3, ['E', 'W'], other)], 24);
  assert.equal(look('gravel')('lot0', lot, 0), 'dirt-lot0');
  assert.equal(look('gravel', 'asphalt')('lot0', lot, 0), 'dirt-lot0');
  assert.equal(look('asphalt')('lot0', lot, 0), 'lot0');
  assert.equal(look('gravel')('parking-rear', { x: 6, y: 3, w: 6, h: 6 }, 0), 'parking-rear'); // no dirt one
  assert.equal(surfaceOf([cellOf(2, 3, ['E', 'W'], 'asphalt')], 24)('lot0', lot, 0), 'lot0'); // no road at its drive
});

test('a bend or a dead end opens towards the drive that comes out there, and its links stay', () => {
  const lot = { design: 'lot0', rect: { x: 6, y: 3, w: 9, h: 6 }, turn: 0 };
  for (const [links, surface, id] of [[['S', 'W'], 'asphalt', 'roads-road-intersection'], [['S', 'W'], 'gravel', 'made-gravel-intersection'], [['S'], 'asphalt', 'roads-road-straight'], [['W'], 'gravel', 'made-gravel-bend'], [['E', 'W'], 'asphalt', 'roads-road-straight']] as const) {
    const s = cellOf(3, 3, [...links], surface);
    openGates([lot], [s], 24);
    assert.equal(s.piece.id, id);
    assert.deepEqual([...s.links], [...links]);
  }
});
