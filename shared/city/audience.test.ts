import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ballAt, chanceNow, chanceOf, clockAt, doing, moodAt, playersAt, playing, scoreAt, taken, type Show } from './audience.ts';
import { ahead, LAMPS } from './crowds.ts';
import { APART, BOWLS, grassAt, grassOf, packSeen, rimOf, seatsOf, seenAt } from './stands.ts';

const match = (minute: number, seed = 7): Show => ({ kind: 'match', minute, length: 120, crowd: 2600, here: 1, seed, name: 'Low Tide', home: 'Here', away: 'There' });

test('the stands: thousands of seats, no two in one place, and the pitch inside the first row', () => {
  for (const [design, least] of [['grounds0', 5000], ['ballpark0', 4800], ['football0', 5000], ['scaleStadium', 3000], ['oval', 2000], ['stands', 1400]] as const) {
    const b = BOWLS[design]!, seats = seatsOf(design);
    assert.ok(seats.length >= least, `${design}: ${seats.length}`);
    const at = new Map<string, typeof seats>(), key = (x: number, z: number) => Math.floor(x / 0.2) + ',' + Math.floor(z / 0.2);
    for (const s of seats) (at.get(key(s.x, s.z)) ?? at.set(key(s.x, s.z), []).get(key(s.x, s.z))!).push(s);
    for (const s of seats) for (const dx of [-0.2, 0, 0.2]) for (const dz of [-0.2, 0, 0.2]) for (const o of at.get(key(s.x + dx, s.z + dz)) ?? [])
      assert.ok(o === s || Math.hypot(o.x - s.x, o.z - s.z, o.up - s.up) > APART * 0.9, `${design}: two seats at ${s.x.toFixed(2)},${s.z.toFixed(2)}`);
    // Every corner of the pitch is on the grass, not under the seats.
    if (b.shape === 'park') continue; // its corner is under the bleachers: baseball.test.ts
    const { w, d } = b.pitch, corner = b.shape === 'oval' ? Math.hypot(w / 2 / b.wide, d / 2) / b.inner : Math.max(w / 2 / b.x, d / 2 / b.z);
    assert.ok(corner < 1, `${design}: ${corner}`);
  }
  const { pitch } = BOWLS.oval!;
  for (const design of ['grounds0', 'football0', 'scaleStadium']) assert.deepEqual([BOWLS[design]!.pitch.w, BOWLS[design]!.pitch.d], [pitch.w, pitch.d], 'every full pitch is the same size');
});

test('the roof of the big round one goes up and down, more than the small one, and never into the top row', () => {
  const waves = ['oval', 'grounds0'].map(d => { const b = BOWLS[d]!; assert.ok(b.shape === 'oval'); const { high } = rimOf(b), all = Array.from({ length: 64 }, (_, i) => high(i * Math.PI / 32)); assert.ok(Math.min(...all) > Math.max(...seatsOf(d).map(s => s.up)) + 0.2); return Math.max(...all) - Math.min(...all); });
  assert.ok(waves[1]! > waves[0]! * 1.5);
});

test('what can be seen survives its packing', () => {
  const seen = Array.from({ length: 1001 }, (_, i) => i % 3 === 0 || i % 7 === 0), packed = packSeen(seen);
  assert.ok(seen.every((s, i) => seenAt(packed, i) === s) && !seenAt(packed, 5000));
  grassOf('grounds0').forEach((g, i) => assert.equal(grassAt('grounds0', g.x, g.z), i));
});

test('every lamp points at the pitch', () => {
  for (const lamps of Object.values(LAMPS)) for (const at of lamps.at) {
    const to = ahead(lamps, at, 0.5), out = ([x, , z]: readonly number[]) => Math.hypot(Math.max(0, Math.abs(x!) - lamps.pitch.w / 2), Math.max(0, Math.abs(z!) - lamps.pitch.d / 2));
    assert.ok(out(to) < out(at) || out(at) === 0);
  }
});

test('a match: two halves, a few goals, and the board, the crowd and the players go by the same ones', () => {
  assert.deepEqual([-5, 10, 50, 70, 112].map(m => playing(match(m))), [false, true, false, true, false]);
  assert.deepEqual([-5, 0, 46, 50, 62, 108, 112].map(m => clockAt(match(m))), ['SOON', "1'", "45'", 'HALF TIME', "46'", "90'", 'FULL TIME']);
  const totals = Array.from({ length: 200 }, (_, seed) => scoreAt(7200, match(119, seed)).reduce((a, b) => a + b));
  const mean = totals.reduce((a, b) => a + b) / totals.length;
  assert.ok(mean > 2.5 && mean < 5.5 && Math.max(...totals) < 14, `${mean} goals a match`);
  let goals = 0;
  for (let k = 0; k < 90; k++) {
    const t = k * 75 + 52, s = match(t / 60), c = chanceOf(k, s.seed);
    if (!c.goal) continue;
    goals++;
    assert.ok(chanceNow(t, s)?.goal);
    const before = scoreAt(t - 5, s), after = scoreAt(t, s), side = c.home ? 0 : 1;
    assert.equal(after[side], before[side]! + 1);
    assert.ok(Math.abs(ballAt(k * 75 + 50, s.seed).x) > 0.98, 'the ball is in the goal');
    const mood = moodAt(t, s), up = (away: boolean) => { const all = seatsOf('grounds0').map((q, i) => ({ q, i })).filter(({ q }) => q.away === away); return all.filter(({ q, i }) => ['cheer', 'dance'].includes(doing(i, q, mood).show)).length / all.length; };
    assert.ok(up(!c.home) > 0.8 && up(c.home) === 0, 'those whose goal it is jump up, the others sit');
    assert.equal(playersAt(t, s).filter(p => p.doing === 'cheer').length, 10);
  }
  assert.ok(goals > 0);
});

test('players stay on the pitch and never jump from one place to another', () => {
  for (let t = 0; t < 400; t += 0.1) {
    const s = match(t / 60), a = playersAt(t, s), b = playersAt(t + 0.1, s);
    assert.equal(a.length, 23);
    a.forEach((p, i) => { assert.ok(Math.abs(p.x) <= 1 && Math.abs(p.z) <= 1); assert.ok(Math.hypot(b[i]!.x - p.x, b[i]!.z - p.z) < 0.16, `player ${i} at ${t.toFixed(1)}`); });
  }
});

test('the stands fill as people come and look full, and everybody dances at a concert', () => {
  const n = seatsOf('grounds0').length, filled = (here: number) => seatsOf('grounds0').filter((_, i) => taken(i, n, { ...match(10), here })).length / n;
  assert.equal(filled(0), 0);
  assert.ok(filled(0.5) < filled(1) && filled(1) > 0.8);
  const mood = moodAt(1800, { ...match(30), kind: 'concert', length: 180 }), moving = seatsOf('grounds0').filter((s, i) => doing(i, s, mood).show !== 'sit').length / n;
  assert.ok(moving > 0.95);
});
