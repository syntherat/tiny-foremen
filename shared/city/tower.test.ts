import assert from 'node:assert/strict';
import { test } from 'node:test';
import { airportOf, GRANDS, KINDS, type AirportLevel } from './airport.ts';
import { BODIES, parkedAt, poseAt, STEP, Taxiways, touch, TUG, turnTo, type Body, type Track } from './taxiways.ts';
import { Tower } from './tower.ts';

const TRUCK: Body = [[0.26, 0, 0.09], [0.08, 0, 0.09], [-0.1, 0, 0.09], [-0.28, 0, 0.09]];
const LEVELS: AirportLevel[] = [1, 3, 6];

for (const kind of [...KINDS, ...GRANDS]) test(`${kind}: every stand has its way in and out, and nothing ever touches anything`, () => {
  for (const level of LEVELS) {
    const ways = new Taxiways(airportOf(kind, 'garden'), level), name = `${kind} ${level}`;
    for (const s of ways.stands) for (const k of s.takes(level)) for (const way of ['in', 'out'] as const) for (const wind of [1, -1] as const) assert.ok(ways.trips(s.id, k, way, wind).length, `${name}: ${k} ${way} at ${s.id}`);
    const tower = new Tower(ways, 12345 + level, 0, 9), seen = new Set<string>(); let left = 0, back = 0;
    for (let t = 0; t < 700; t += STEP) {
      if (t === 100) tower.call('agent', 0x112233, t);
      if (t === 130) tower.answer('agent');
      tower.update(t, 9);
      const mine = tower.planes.find(p => p.who === 'agent'); if (mine?.state === 'out') left ||= t; if (left && mine?.state === 'parked') back ||= t;
      const all: { body: Body; at: { x: number; y: number; up: number; head: number }; of: string; tug?: boolean }[] = [];
      for (const p of tower.planes) {
        if (p.state === 'away') continue; const of = `${p.kind} ${p.id} ${p.state} ${p.stand}`;
        if (!p.trip) { all.push({ body: BODIES[p.kind], at: { ...parkedAt(ways.stands.find(s => s.id === p.stand)!, p.kind), up: 0 }, of }); continue; }
        seen.add(of); const i = Math.floor((t - p.start) / STEP); if (i >= p.trip.n) continue;
        all.push({ body: BODIES[p.kind], at: poseAt(p.trip, i), of }); if (p.trip.tug) all.push({ body: TUG, at: poseAt(p.trip.tug, i), of, tug: true });
      }
      for (const c of tower.trucks) all.push({ body: TRUCK, at: c.track ? poseAt(c.track, Math.min(c.track.n - 1, Math.floor((t - c.start) / STEP))) : { ...c.at, up: 0 }, of: 'truck ' + c.id });
      for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) if (a.of !== b.of) assert.ok(!touch(a.body, a.at, b.body, b.at, 0), `${name}: ${a.of} and ${b.of} at ${t}`);
    }
    assert.ok(seen.size >= 8, `${name}: only ${seen.size} flights in twelve minutes`);
    assert.ok(left && left < 220, `${name}: the agent's plane left at ${left}`);
    assert.ok(back > left, `${name}: and came back`);
  }
});

test('when the old airport is taken down everybody leaves, and they come again to the new one', () => {
  const airport = airportOf('shore', 'sails'), small = new Taxiways(airport, 3), tower = new Tower(small, 7, 0, 9);
  tower.set(undefined);
  for (let t = 0; t < 900; t += STEP) tower.update(t, 9);
  assert.equal(tower.planes.filter(p => p.state !== 'away').length, 0);
  tower.set(new Taxiways(airport, 4));
  for (let t = 900; t < 1500; t += STEP) tower.update(t, 9);
  assert.ok(tower.planes.length > 0);
});

// Along its line, never sideways, and no jump from one place or one way to another.
test('planes, tugs and trucks roll the way they point', () => {
  const smooth = (t: Track, name: string, aside: number) => {
    for (let i = 1; i < t.n; i++) {
      const dx = t.x[i]! - t.x[i - 1]!, dy = t.y[i]! - t.y[i - 1]!, far = Math.hypot(dx, dy), turn = turnTo(t.head[i - 1]!, t.head[i]!), at = `${name} after ${i * STEP} s`;
      assert.ok(Math.abs(turn) < 0.55, `${at}: turns too fast`); assert.ok(far < 1.25, `${at}: jumps`);
      if (far > 0.03) assert.ok(Math.min(...[0, Math.PI].map(back => Math.abs(turnTo(Math.atan2(dx, dy), t.head[i - 1]! + turn / 2 + back)))) < aside, `${at}: slides`);
    }
  };
  for (const [kind, level] of [['shore', 1], ['cross', 3], ['satellite', 5], ['curve', 4], ['star', 6]] as const) {
    const ways = new Taxiways(airportOf(kind, 'garden'), level);
    for (const s of ways.stands) for (const k of s.takes(level)) for (const way of ['in', 'out'] as const) for (const wind of [1, -1] as const) for (const t of ways.trips(s.id, k, way, wind)) { const name = `${kind} ${level}: ${k} ${way} at ${s.id}`; smooth(t, name, 0.2); if (t.tug) smooth(t.tug, 'the tug of ' + name, 1.3); } // it swings the nose round
    const tower = new Tower(ways, 7, 0, 9), seen = new Set<Track>();
    for (let t = 0; t < 200; t += STEP) { tower.update(t, 9); for (const c of tower.trucks) if (c.track && !seen.has(c.track)) { seen.add(c.track); smooth(c.track, `${kind} ${level}: ${c.model}`, 0.3); } }
  }
});
