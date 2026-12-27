import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { crowded, small, today } from '../../../scripts/migration/fixtures.ts';
import { dense, drawnTrack } from '../../../shared/city/drawnTrack.ts';
import { sceneryOf } from '../../../shared/city/scenery.ts';
import { HEAD } from '../../../shared/city/planGrid.ts';
import { cells } from '../../../shared/city/siteFit.ts';
import { SHARP, sharpest } from '../../../shared/city/smoothTrack.ts';
import { terrainOf } from '../../../shared/terrain.ts';
import { planWorld } from '../../../shared/city/planWorld.ts';
import { follow } from '../grow.ts';
import { loadCity, saveCity } from '../persistence/cities.ts';
import { openStore } from '../persistence/store.ts';
import { claimWorld, loadPlan, savePlan } from '../persistence/worlds.ts';
import { checkCity } from '../rebuild/check.ts';
import { rebuild } from '../rebuild/rebuild.ts';
import { support } from '../support.ts';
import { cuttings } from '../../../shared/city/cuttings.ts';
import { trackCells } from '../../../shared/city/scenery.ts';
import { isHouse } from '../../../shared/city/stations.ts';
import { viewOf } from '../view.ts';
import { faultsOf } from './faults.ts';
import { overlap } from './land.ts';
import { ringsOf } from './tracks.ts';
import { relay, RELAID_RULES } from './relay.ts';
import { slide } from './slide.ts';
import { apart, FURTHEST } from './stations.ts';
import { railsOver } from './untangle.ts';
import { APART, coursesOf } from '../../../shared/city/rails.ts';
import type { Point } from '../../../shared/town.ts';

// Two rounds of each, not all of them: enough to hold every rule.
function made(town: ReturnType<typeof small>) {
  const { plan, city: built } = rebuild(town), { city } = support(plan, built), was = structuredClone({ plan, city });
  const terrain = terrainOf(planWorld(plan)), old = faultsOf(viewOf(plan, city, town), plan.plots, terrain);
  const relaid = relay(plan, city, town, 2);
  assert.deepEqual({ plan, city }, was, 'the plan and city given are not touched');
  return { town, plan, city, old, faults: relaid.faults, stranded: relaid.stranded, plan2: relaid.plan, city2: relaid.city, files: town.buildings.flatMap(b => b.desks.map(d => d.file)) };
}
// This one's own folder has no files, so its hall is only land that is kept.
const bare = (town: ReturnType<typeof small>) => ({ ...town, buildings: town.buildings.filter(b => b.folder) });
const pine = made(small()), quarry = made(crowded());

test('nothing is laid over the land kept for a hall', () => {
  const { city2, plan2 } = made(bare(today(crowded()))), hall = city2.sites.find(s => s.reserved)!, track = new Set(drawnTrack(plan2));
  assert.equal(hall.id, 'hall');
  for (const i of cells(hall.rect, plan2.cols)) assert.ok(!plan2.road[i] && !plan2.rail[i] && !track.has(i));
  assert.ok(plan2.road[hall.door]);
});

for (const [name, c] of [['a small town', pine], ['a crowded city', quarry]] as const) {
  test(`${name}: the railway is laid round what stands`, () => {
    const { town, city, city2, plan2, old, faults } = c;
    assert.equal(plan2.rules, RELAID_RULES);
    assert.deepEqual(city2.sites, city.sites, 'no building moves');
    assert.deepEqual(city2.addresses, city.addresses);
    assert.deepEqual(city2.work, city.work);
    checkCity(plan2, city2, { folders: new Set(town.buildings.map(b => b.folder)), edits: town.work?.folders ?? {} });
    assert.equal(faults.loose, 0);
    for (const l of [...plan2.laid!, ...plan2.lines]) assert.ok(sharpest(dense(l.curve)) <= SHARP, `a bend of ${sharpest(dense(l.curve)).toFixed(0)} degrees`);
    assert.ok(faults.slanted.length <= 2 && faults.close.length <= 2);
    assert.ok(faults.places.length < old.places.length && faults.under.length <= old.under.length && faults.missed.length < old.missed.length);
    // Every door still reaches the hall along streets in use.
    const { cols } = plan2, on = new Set([...city2.streets.built, ...plan2.outside.map(p => p.y * cols + p.x)]);
    const hall = city2.sites.find(s => s.id === (city2.addresses.find(a => !a.folder)?.id ?? 'hall'))!.door, seen = new Set([hall]);
    for (const i of seen) for (const j of [i - cols, i + cols, i - 1, i + 1]) if (on.has(j)) seen.add(j);
    const far = city2.sites.filter(s => !seen.has(s.door)), islands = new Set(city2.ferries.map(f => f.island));
    assert.ok(far.every(s => islands.has(plan2.isle[s.door]!)), 'only islands with a ferry are apart');
  });

  test(`${name}: stations stand beside their own line, in the same order`, () => {
    const { plan, plan2, faults, old } = c, stations = plan2.sites.filter(s => s.kind === 'station');
    assert.ok(faults.missed.length * 2 < old.missed.length, faults.missed.join());
    assert.deepEqual(plan2.sites.map(s => [s.kind, s.name]), plan.sites.map(s => [s.kind, s.name]));
    assert.deepEqual(plan2.sites.filter(s => s.kind !== 'station'), plan.sites.filter(s => s.kind !== 'station'), 'nothing else moves');
    const central = (p: typeof plan) => p.sites.find(s => s.name === 'Central')!.rect;
    assert.deepEqual(central(plan2), central(plan));
    for (const s of stations) {
      const was = plan.sites[plan2.sites.indexOf(s)]!.rect;
      assert.ok(apart(s.rect, was) <= FURTHEST && Math.min(s.rect.w, s.rect.h) === Math.min(was.w, was.h));
    }
    let lost = 0;
    for (const l of plan2.lines) {
      if (l.kind !== 'loop') continue;
      // How far along its line each stop is: some place it passes, after the stop before.
      let k = 0;
      for (const i of l.stops.slice(1)) {
        const r = plan2.sites[i]!.rect, at = l.path.findIndex((p, q) => q >= k && Math.max(r.x - p.x, p.x - r.x - r.w + 1, r.y - p.y, p.y - r.y - r.h + 1) <= 3);
        if (at < 0) lost++; else k = at;
      }
    }
    assert.ok(lost <= c.stranded, `${lost} stops out of turn, ${c.stranded} reported`);
  });

  test(`${name}: its lines keep to one network, with few rails over other rails`, () => {
    const { plan, plan2 } = c, was = railsOver(plan.lines.map(l => ({ curve: dense(l.curve) }))).length, now = railsOver(plan2.laid!).length;
    assert.ok(now * 2 <= was, `${now} places, ${was} before`);
    for (const i of new Set(plan.lines.flatMap(l => l.stops))) assert.ok(plan2.lines.some(l => l.stops.includes(i)), `${plan.sites[i]!.name} keeps a line`);
  });

  test(`${name}: every train is on the rails, all the way and from the first line on`, () => {
    const { town, plan2, city2 } = c, terrain = terrainOf(planWorld(plan2)), key = (x: number, y: number) => y * 4096 + x;
    for (const level of [0, 1, 2, 4]) {
      const view = viewOf(plan2, city2, { ...town, levels: { town: level, districts: {}, harbour: 0 } }), bits = new Map<number, [Point, Point][]>();
      for (const { points, double } of sceneryOf(view, terrain).rails) for (const side of double ? [-APART, APART] : [0]) {
        const rail = points.map((p, i) => { const a = points[Math.max(0, i - 1)]!, b = points[Math.min(points.length - 1, i + 1)]!, d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: p.x - (b.y - a.y) / d * side, y: p.y + (b.x - a.x) / d * side }; });
        rail.forEach((p, i) => { if (!i) return; const k = key(p.x >> 2, p.y >> 2), at = bits.get(k); if (at) at.push([rail[i - 1]!, p]); else bits.set(k, [[rail[i - 1]!, p]]); });
      }
      for (const { points } of coursesOf(view)) for (const p of points) {
        let off = 9;
        for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) for (const [a, b] of bits.get(key((p.x >> 2) + x, (p.y >> 2) + y)) ?? []) {
          const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
          off = Math.min(off, Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y));
        }
        assert.ok(off < 0.15, `${off.toFixed(2)} tiles off its rails at ${p.x.toFixed(0)},${p.y.toFixed(0)}, level ${level}`);
      }
    }
  });

  test(`${name}: no rail ends in nothing: each goes on as another or stops at a buffer`, () => {
    const { town, plan2, city2 } = c;
    for (const level of [0, 1, 2, 4]) {
      const v = viewOf(plan2, city2, { ...town, levels: { town: level, districts: {}, harbour: 0 } });
      v.lines.forEach(({ curve }, n) => {
        for (const p of [curve[0]!, curve.at(-1)!]) {
          const near = (q: Point) => Math.hypot(p.x - q.x, p.y - q.y), from = (a: Point, b: Point) => { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return near({ x: a.x + dx * t, y: a.y + dy * t }); };
          const loops = curve.length > 40 && near(curve[0]!) + near(curve.at(-1)!) < 0.03;
          let off = Math.min(Infinity, ...(v.ends ?? []).map(e => near(e.at)));
          v.lines.forEach((l, m) => l.curve.forEach((q, i) => { if (i && (m !== n || Math.abs(i - (p === curve[0] ? 0 : curve.length - 1)) > 20)) off = Math.min(off, from(l.curve[i - 1]!, q)); }));
          assert.ok(loops || off < 0.035, `a rail ends ${(off * 3).toFixed(2)} tiles from any other at ${p.x.toFixed(1)},${p.y.toFixed(1)}, level ${level}`);
        }
      });
    }
  });

  test(`${name}: land for later is clear of track, streets and flyovers`, () => {
    const { plan2, city2 } = c, track = drawnTrack(plan2), raised = new Set(plan2.flyovers!.flatMap(f => f.way));
    for (const p of plan2.plots) {
      if (city2.sites.some(s => overlap(s.rect, p.rect) || overlap(s.lot, p.rect))) continue; // built on: a big building covers more plots than its own lot
      for (const i of cells(p.rect, plan2.cols)) assert.ok(!track.has(i) && !raised.has(i) && !plan2.rail[i] && !plan2.road[i]);
    }
  });

  test(`${name}: what the page draws keeps off the flyovers`, () => {
    const { town, plan2, city2 } = c, { cols } = plan2, scene = sceneryOf(viewOf(plan2, city2, town, true), terrainOf(planWorld(plan2)));
    assert.equal(scene.flyovers.length, plan2.flyovers!.length);
    for (const { way } of plan2.flyovers!) {
      for (const i of way) {
        assert.ok(!scene.stations.some(({ rect: r }) => (i % cols) * 3 + 1 >= r.x && (i % cols) * 3 + 1 < r.x + r.w && Math.floor(i / cols) * 3 + 1 >= r.y && Math.floor(i / cols) * 3 + 1 < r.y + r.h), 'no station ground under it');
        assert.equal(scene.ways.get(i)!.length, 2, 'no street joins it half way');
      }
    }
  });

  test(`${name}: its railway opens with the work done, and nothing moves when it does`, () => {
    const { town, plan2, city2 } = c, { cols } = plan2, terrain = terrainOf(planWorld(plan2));
    const ages = [0, 1, 2, 3, 4].map(level => {
      const view = viewOf(plan2, city2, { ...town, levels: { town: level, districts: {}, harbour: 0 } }), s = sceneryOf(view, terrain);
      return { level, view, s, track: trackCells(view), land: cuttings(terrain, view) };
    });
    assert.ok(ages[0]!.view.stations.length > 1 && ages[0]!.view.stations.length < ages[4]!.view.stations.length, 'some small stations from the start, more later');
    const all = ages[4]!, planned = plan2.sites.filter(s => s.kind === 'station').length;
    assert.ok(!all.view.later!.lines.length && !all.view.later!.stations.length && !all.view.later!.crossings.length, 'in the end, all of it');
    assert.equal(ages[0]!.view.lines.length < all.view.lines.length || plan2.lines.length < 2, true);
    assert.ok([...ages[0]!.view.lines, ...ages[1]!.view.lines].every(l => l.tracks === 1), 'single tracks at first');
    for (const [k, a] of ages.entries()) {
      const { later, stations, crossings } = a.view;
      assert.equal(stations.length + later!.stations.length, planned);
      assert.equal(crossings.length + later!.crossings.length, all.view.crossings.length);
      assert.equal(stations[0]!.name, 'Central');
      assert.equal(stations[0]!.stage, Math.min(4, a.level));
      // Nothing of what isn't there yet is drawn, and nothing stands on the track there is.
      assert.equal(a.s.flyovers.length, a.view.crossings.filter(x => 'way' in x).length);
      for (const p of a.s.stations) {
        const x = Math.floor(p.x / 3), y = Math.floor(p.y / 3);
        assert.ok(!later!.stations.some(({ rect: r }) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h), 'no platform before its line opens');
        if (a.level < 3 && /wood|brick|old-path/.test(p.id)) for (let cy = p.rect.y / 3; cy < (p.rect.y + p.rect.h) / 3; cy++) for (let cx = p.rect.x / 3; cx < (p.rect.x + p.rect.w) / 3; cx++) assert.ok(!a.track.has(cy * cols + cx), `${p.id} on the track`);
      }
      assert.equal(a.s.stations.filter(p => isHouse(p.id) && p.x / 3 >= stations[0]!.rect.x && p.x / 3 < stations[0]!.rect.x + stations[0]!.rect.w && p.y / 3 >= stations[0]!.rect.y && p.y / 3 < stations[0]!.rect.y + stations[0]!.rect.h).length, 1, 'Central has one house');
      if (!k) continue;
      const was = ages[k - 1]!;
      assert.ok([...was.track].every(i => a.track.has(i)), 'track only ever adds up');
      for (const s of was.view.stations) assert.deepEqual(stations.find(x => x.name === s.name)?.rect, s.rect);
      const spot = (of: typeof a, name: string) => { const h = [...of.s.houses].find(([s]) => s.name === name)?.[1]; return h && [h.at, h.long, h.side]; };
      for (const s of was.view.stations) if (spot(was, s.name)) assert.deepEqual(spot(a, s.name), spot(was, s.name), `${s.name}'s house stays where it is`);
      for (let y = 0; y < plan2.rows * 3; y += 2) for (let x = 0; x < cols * 3; x += 2) if (was.land.heightAt(x, y) !== a.land.heightAt(x, y)) assert.fail(`the land changed at ${x},${y}`);
    }
    // Under the great roof every two lines side by side have a platform between them, clear of both beds.
    const land = all.view.stations[0]!.rect, wide = land.w >= land.h, long = wide ? land.w : land.h, deep = wide ? land.h : land.w;
    const railed = (b: number) => Array.from({ length: long }, (_, a) => wide ? (land.y + b) * cols + land.x + a : (land.y + a) * cols + land.x + b).every(i => all.track.has(i));
    for (let b = 0; b + 1 < deep; b++) if (railed(b) && railed(b + 1)) {
      const edge = ((wide ? land.y : land.x) + b + 1) * 3, between = all.s.stations.filter(p => /-island/.test(p.id) && (wide ? p.y : p.x) === edge && (wide ? p.x > land.x * 3 && p.x < (land.x + long) * 3 : p.y > land.y * 3 && p.y < (land.y + long) * 3));
      assert.equal(between.length, long);
      assert.equal(between.filter(p => /-stairs$/.test(p.id)).length, 1);
    }
    for (const { s } of ages) for (const p of s.stations) if (/-island/.test(p.id)) for (const l of s.track) for (const q of l.points) {
      const rails = l.double ? 0.56 + 0.3 : 0.3, across = p.rect.w > p.rect.h ? Math.abs(q.y - p.y) : Math.abs(q.x - p.x), along = p.rect.w > p.rect.h ? Math.abs(q.x - p.x) : Math.abs(q.y - p.y);
      assert.ok(along > 1.5 || across > rails + 0.5, `${p.id} at ${p.x},${p.y} is on the rails`);
    }
    // The great station's house has its own platform inside: none stands loose beside it.
    const central = all.view.stations[0]!.rect, house = all.s.stations.find(p => isHouse(p.id) && p.x / 3 > central.x && p.x / 3 < central.x + central.w && p.y / 3 > central.y && p.y / 3 < central.y + central.h)!;
    const along = central.w >= central.h, row = (p: { x: number; y: number }) => along ? p.y : p.x;
    assert.ok(!all.s.stations.some(p => /-(open|roofed)$/.test(p.id) && row(p) === row(house) && Math.abs(along ? p.x - house.x : p.y - house.y) < Math.max(central.w, central.h) * 3));
    // The halt has a platform right by its track; signals wait for a second train.
    assert.ok(ages[0]!.s.stations.some(p => /-wood-hall$/.test(p.id)) && ages[0]!.s.stations.some(p => /-wood-(open|roofed)$/.test(p.id)));
    assert.equal(ages[0]!.s.signals.length, 0);
  });

  test(`${name}: it grows by the same rules`, () => {
    const { town, plan2, city2, files } = c, quiet = follow(plan2, city2, town, files);
    assert.deepEqual(quiet.changes, []);
    assert.deepEqual(quiet.city, city2);
    const more = Array.from({ length: 12 }, (_, i) => `later/part${i}/a.ts`), grown = follow(plan2, city2, town, [...files, ...more]).city; // checks itself
    assert.equal(grown.addresses.length, city2.addresses.length + 12);
    assert.ok(city2.streets.built.every(i => grown.streets.built.includes(i)));
    assert.ok(grown.crossings.length <= city2.crossings.length + 2, 'new streets seldom open a crossing');
  });
}

test('the same city always gets the same railway', () => {
  const { town, plan, city, plan2, city2 } = pine;
  const again = relay(plan, city, town, 2);
  assert.deepEqual(again.plan, plan2);
  assert.deepEqual(again.city, city2);
  assert.throws(() => relay(plan2, city2, town), /already/);
});

test('it is saved and read back whole', () => {
  const { town, plan2, city2 } = pine, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-relay-')), db = openStore(path.join(dir, 'city.db'));
  const world = claimWorld(db, { project: '/tmp/pine', name: 'pine', seed: plan2.seed, rules: plan2.rules });
  savePlan(db, world.id, plan2);
  saveCity(db, world.id, city2);
  const plan = loadPlan<typeof plan2>(db, world.id)!, city = loadCity(db, world.id)!;
  assert.deepEqual(plan, plan2);
  assert.deepEqual(viewOf(plan, city, town), viewOf(plan2, city2, town));
  db.close();
  fs.rmSync(dir, { recursive: true });
});

test('a track slides clear of a plot, and stays put where it is fixed', () => {
  const line = { curve: [{ x: 0, y: 5 }, { x: 40, y: 5 }], tracks: 1 as const };
  const [out] = slide([line], [{ x: 19, y: 5, w: 2, h: 2 }], [], [], 50); // the plot's edge is on the track's middle
  const at = (x: number) => out!.curve.reduce((a, b) => Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a).y;
  assert.ok(at(20) <= 5 - 0.5 / 3 - 0.05, 'clear of it');
  assert.ok(Math.abs(at(1) - 5) < 0.02 && Math.abs(at(39) - 5) < 0.02);
});

test('a ring is a line coming back to its own track all the way round, not a wide sweep or a way out and back', () => {
  // From (0, 0) heading east; each step: turn by so many eighths, then so many cells on.
  const walk = (steps: [number, number][]) => {
    const states: { p: { x: number; y: number }; h: number; run: number }[] = [{ p: { x: 200, y: 200 }, h: 0, run: 4 }];
    for (const [turn, n] of steps) for (let i = 0; i < n; i++) {
      const { p, h } = states.at(-1)!, nh = (h + (i ? 0 : turn) + 8) % 8, [dx, dy] = HEAD[nh]!;
      states.push({ p: { x: p.x + dx, y: p.y + dy }, h: nh, run: i + 1 });
    }
    return states;
  };
  const round = (way: 1 | -1, side: number): [number, number][] => [[0, side], ...Array.from({ length: 7 }, (): [number, number] => [way, side])];
  assert.equal(ringsOf(walk([...round(1, 5), [1, 12]])), 1);
  assert.equal(ringsOf(walk([...round(-1, 5), [-1, 12]])), 1);
  assert.equal(ringsOf(walk(round(1, 25))), 0, 'round the whole town');
  assert.equal(ringsOf(walk([[0, 20], [1, 5], [1, 5], [1, 5], [1, 20]])), 0, 'out and back');
});
