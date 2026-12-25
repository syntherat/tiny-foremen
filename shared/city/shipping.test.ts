import assert from 'node:assert/strict';
import test from 'node:test';
import { bridged as town } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { terrainOf } from '../terrain.ts';
import { bridged, CALM, leaves, left, lies } from './ferryTimes.ts';
import { Lanes } from './lanes.ts';
import { Lifts, type Pass } from './lifts.ts';
import { CELL } from './planGrid.ts';
import { bridgePlaces, channelsOf, clearOfPiers, deckAt, FOOTWAY, liftOf, onBridge, placeOn, roadBridgesOf, type RoadBridge } from './roadBridges.ts';
import { sceneryOf } from './scenery.ts';
import { CLEARANCE, longOf, wideOf, type ShipKind } from './ships.ts';
import { fleetOf, Sea, type Fleet, type Hull } from './shipping.ts';
import { Strollers } from './strollers.ts';
import { Traffic } from './traffic.ts';
import { Walking } from './walking.ts';

// A city with a road bridge to its second island.
const data = town(), { plan, city } = rebuild(data), bare = viewOf(plan, city, data), terrain = terrainOf(bare);
const site = bridgePlaces(bare, terrain, sceneryOf(bare, terrain)).find(({ ends }) => clearOfPiers(sceneryOf({ ...bare, roadBridges: [{ ends }] }, terrain)))!;
const v = { ...bare, roadBridges: [{ ends: site.ends }] }, scenery = sceneryOf(v, terrain), bridge = scenery.roadBridges[0]!, fleet = fleetOf(v, terrain, scenery);
// The same with a bridge that opens.
const opening: RoadBridge = { ...bridge, kind: 'opening' }, opens = { ...scenery, roadBridges: [opening] };
const NOON = { hour: 14, weekend: false }, DAY = { hour: 14, storm: false };
const lines = (h: Hull) => h.trips.flat().flatMap(l => 'course' in l ? [l.course.line] : []);
const crosses = (b: RoadBridge, p: { x: number; y: number }) => { const at = onBridge(b, p); return at && Math.abs(at.beside) < 0.6 ? at.s : undefined; };

test('ships go out from the harbour and past the city, always on the water', () => {
  assert.ok(fleet.filter(h => h.home && h.trips.length).length >= 5 && fleet.some(h => !h.home));
  for (const h of fleet) for (const line of lines(h)) for (const p of line) if (p.x > 1 && p.y > 1 && p.x < v.width - 1 && p.y < v.height - 1) assert.ok(terrain.isWater(Math.floor(p.x), Math.floor(p.y)), `${h.id} on land at ${p.x.toFixed(0)},${p.y.toFixed(0)}`);
  assert.deepEqual(fleetOf(v, terrain, scenery), fleet, 'the same city has the same ships');
});

test('a ship passes a bridge only between two piers, and only under one that is high enough for it', () => {
  let under = 0;
  for (const [s, b] of [[scenery, bridge], [opens, opening]] as const) for (const h of fleetOf(v, terrain, s)) for (const line of lines(h)) for (const p of line) {
    const at = crosses(b, p); if (at === undefined) continue;
    under++;
    const gap = channelsOf(b).find(c => at > c.from && at < c.to);
    assert.ok(gap && gap.high > CLEARANCE[h.kind], `${h.id} at ${at.toFixed(1)}`);
    assert.ok(at - gap.from > wideOf(h.kind) / 2 && gap.to - at > wideOf(h.kind) / 2, `${h.id} touches a pier`);
  }
  assert.ok(under > 0, 'some do');
});

// How far two ships are from each other, hull to hull.
const ends = (kind: ShipKind, { at, way }: { at: { x: number; y: number }; way: { x: number; y: number } }) => [-1, -0.5, 0, 0.5, 1].map(k => ({ x: at.x + way.x * k * (longOf(kind) - wideOf(kind)) / 2, y: at.y + way.y * k * (longOf(kind) - wideOf(kind)) / 2 }));
const between = (a: ReturnType<Sea['all']>[number], b: ReturnType<Sea['all']>[number]) => Math.min(...ends(a.hull.kind, a.pose).flatMap(p => ends(b.hull.kind, b.pose).map(q => Math.hypot(p.x - q.x, p.y - q.y)))) - (wideOf(a.hull.kind) + wideOf(b.hull.kind)) / 2;

test('ships at sea never touch, never jump, and are fewer at night', () => {
  const sail = (hour: number) => {
    const sea = new Sea(1e6), was = new Map<string, { x: number; y: number }>(); let out = 0, close = Infinity, jump = 0;
    sea.set(fleet, { hour, storm: false });
    for (let i = 0; i < 1200 * 2; i++) {
      sea.update(0.5, { hour, storm: false });
      const all = sea.all().filter(s => !s.pose.away && s.pose.seen > 0.05);
      out += all.filter(s => s.pose.v > 0.05).length;
      if (i % 4 === 0) for (const [k, a] of all.entries()) for (const b of all.slice(k + 1)) if (a.pose.v > 0.05 || b.pose.v > 0.05) close = Math.min(close, between(a, b));
      for (const { hull, pose } of all) { const at = was.get(hull.id); if (at) jump = Math.max(jump, Math.hypot(pose.at.x - at.x, pose.at.y - at.y)); }
      was.clear(); for (const { hull, pose } of all) was.set(hull.id, pose.at);
    }
    return { out: out / 2400, close, jump };
  };
  const day = sail(14), night = sail(2);
  assert.ok(day.out > 1, `${day.out.toFixed(1)} under way by day`); assert.ok(night.out < day.out, `${night.out.toFixed(1)} at night`);
  assert.ok(Math.min(day.close, night.close) > 0, 'two ships touched'); assert.ok(Math.max(day.jump, night.jump) < 3, `one jumped ${day.jump.toFixed(1)} tiles`);
});

test('an install sends a boat out at once', () => {
  const sea = new Sea(1e6); sea.set(fleet, { hour: 2, storm: false });
  const small = new Set<ShipKind>(['tug', 'barge', 'fishing']), before = sea.voyages().filter(o => small.has(o.hull.kind)).length;
  sea.fetch(); sea.update(1, { hour: 2, storm: false });
  assert.ok(sea.voyages().filter(o => small.has(o.hull.kind)).length > before);
});

test('ferries leave their two ends by turns, less often at night and where there is a bridge', () => {
  const gap = 70, phase = 17;
  for (let t = 1000; t < 1300; t += 7) {
    const a = leaves(0, t, gap, phase), b = leaves(1, t, gap, phase), was = left(t, gap, phase);
    assert.ok(a >= t && b >= t && a - t < gap * 2 && b - t < gap * 2 && Math.abs(Math.abs(a - b) - gap) < 1e-6);
    assert.ok(was.ago >= 0 && was.ago <= gap && Math.min(a, b) === (was.end ? a : b), 'the other end is next');
  }
  assert.ok(lies(2, false) > lies(21, false) && lies(21, false) > lies(12, false) && lies(12, true) > lies(12, false));
  assert.ok(CALM.fast > CALM.foot);
  const [a, b] = bridge.ends;
  assert.ok(bridged(a.cell, b.cell, scenery.ways, [bridge]) && !bridged(a.cell, b.cell, scenery.ways, []) && !bridged(a.cell, b.cell, scenery.ways, [{ ...bridge, since: Date.now() }]), 'not before it is finished');
});

test('cars drive over a bridge on their own side, and on into the streets', () => {
  const lanes = new Lanes(v, scenery), over = [...lanes.paths.values()].filter(p => p.span);
  assert.equal(over.length, 2);
  for (const p of over) for (const q of p.line.slice(1, -1)) { const on = onBridge(bridge, q); if (on) assert.ok(Math.abs(on.beside) > 0.2 && Math.abs(on.beside) < 0.9 && on.beside > 0 !== p.span!.back === (onBridge(bridge, over[0]!.line[over[0]!.line.length >> 1]!)!.beside > 0 !== over[0]!.span!.back)); }
  assert.ok([...new Lanes(v, { ...scenery, roadBridges: [{ ...bridge, since: Date.now() }] }).paths.values()].every(p => !p.span), 'nobody over one that is being built');
});

test('people walk over it on its footway, as high as the road is', () => {
  const walking = new Walking(v, scenery), near = (cell: number) => v.sites.filter(s => v.isle[s.door] === v.isle[cell]).sort((a, b) => { const far = (d: number) => Math.hypot(d % v.cols - cell % v.cols, Math.floor(d / v.cols) - Math.floor(cell / v.cols)); return far(a.door) - far(b.door); })[0]!;
  const [a, b] = bridge.ends.map(e => near(e.cell)) as [ReturnType<typeof near>, ReturnType<typeof near>], legs = walking.route(walking.door(a, 0), walking.door(b, 0))!;
  const leg = legs[0]!; assert.equal(legs.length, 1); assert.ok('line' in leg);
  const on = leg.line.flatMap(p => { const at = walking.bridgeAt(p); return at && at.s > 2 && at.s < bridge.long - 2 ? [{ p, ...at }] : []; });
  assert.ok(on.length > 5);
  for (const { p, s, beside } of on) { assert.ok(Math.abs(Math.abs(beside) - FOOTWAY) < 0.2); assert.ok(Math.abs(walking.heightAt(p)! - deckAt(bridge, s)) < 0.15); }
});

test('a bridge is fully open before the ship is there, and nobody is on it when it moves', () => {
  let seed = 7; const luck = () => (seed = seed * 16807 % 2147483647) / 2147483647; // the same ships each time: one that comes along with those below makes one opening of two
  const sea = new Sea(1e6, luck), walking = new Walking(v, opens), traffic = new Traffic(v, opens, new Lanes(v, opens), 2, () => 1.3, 3, NOON), folk = new Strollers(v, walking, NOON, 2), lifts = new Lifts(), l = liftOf(opening)!;
  sea.set(fleetOf(v, terrain, opens), DAY); lifts.set([opening]);
  // Its own ships, and more, so that it has much to do.
  const extra: Pass[] = [80, 190, 215, 380, 540].map(t => ({ from: 1e6 + t, to: 1e6 + t + 14 }));
  lifts.next = (b, after) => [sea.pass(b.key, after), ...extra.filter(p => p.to > after)].filter(p => !!p).sort((p, q) => p.from - q.from)[0];
  lifts.users.push(x => traffic.onLift(x), x => folk.onLift(x)); traffic.lifts = folk.lifts = lifts;
  let was = 0, opened = 0; const over = new Set<object>();
  for (let i = 0; i < 700 * 10; i++) {
    traffic.update(0.1); folk.update(0.1); sea.update(0.1, DAY); lifts.update(sea.clock);
    const at = lifts.all[0]!, on = traffic.onLift(at) || folk.onLift(at);
    if (at.up > 0) { assert.ok(!on, `somebody is on it at ${i / 10} s`); assert.equal(at.bars, 1, 'the barriers are down'); }
    for (const p of extra) if (sea.clock > p.from && sea.clock < p.to) assert.equal(at.up, 1, `a ship is there at ${i / 10} s and it is ${at.up} open`);
    if (at.up && !was) opened++; was = at.up;
    for (const c of traffic.cars) if (c.path.span) { const s = c.path.span.back ? c.path.long - c.s : c.s; if (s > l.from + 2 && s < l.to - 2) over.add(c); }
  }
  assert.equal(lifts.late, 0); assert.ok(opened >= 4, `it opened ${opened} times`); assert.ok(over.size > 0, 'and cars go over it between');
});

test('big ships have a bridge opened for them', () => {
  // A strait between two shores, open to the sea at both ends.
  const cols = 140, water = { isWater: (x: number, _y: number) => x >= 30 * CELL && x < 60 * CELL }, view = { ...v, cols, rows: cols, width: cols * CELL, height: cols * CELL, roadBridges: [] };
  const at = (seed: number) => roadBridgesOf([{ ends: [{ cell: 70 * cols + 25, out: 'E', on: 27 }, { cell: 70 * cols + 64, out: 'W', on: 27 }] }], cols, water, seed)[0]!;
  const b = Array.from({ length: 60 }, (_, i) => at(i * 7919 + 3)).find(b => b.kind === 'opening')!;
  assert.ok(b, 'one of them opens');
  const ships: Fleet = fleetOf(view, water, { moored: [], harbour: undefined, landings: [], seaBridges: [], roadBridges: [b] }), sea = new Sea(1e6), seen = new Set<string>();
  sea.set(ships, DAY);
  for (let i = 0; i < 3000; i++) { sea.update(1, DAY); const p = sea.pass(b.key, sea.clock); if (p) { assert.ok(p.to > p.from && p.to - p.from < 60); seen.add(p.from.toFixed(0)); } }
  assert.ok(ships.some(h => CLEARANCE[h.kind] > 12), 'high ones too'); assert.ok(seen.size > 4, `${seen.size} ships in 50 minutes`);
  // Every one is known long enough before, so none has to wait.
  const middle = placeOn(b, liftOf(b)!.middle); assert.ok(ships.flatMap(lines).some(line => line.some(p => Math.hypot(p.x - middle.x, p.y - middle.y) < 1)));
});
