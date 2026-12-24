import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chanceNow, clockAt, playing, scoreAt, type Show } from './audience.ts';
import { ballplayersAt, baseballAt, gameOf, momentAt, pitchAt } from './baseball.ts';
import { drawOf } from './crowds.ts';
import { eventsOn } from './events.ts';
import { bendOf, BOWLS, DIAMOND, homeOf, seatsOf } from './stands.ts';
import type { CityView } from './view.ts';

const game = (t: number, seed: number): Show => ({ kind: 'match', sport: 'baseball', minute: t / 60, length: 120, crowd: 4000, here: 1, seed, name: '', home: 'Here', away: 'There' });
const park = BOWLS.ballpark0!, seeds = Array.from({ length: 100 }, (_, i) => i * 37);
assert.ok(park.shape === 'park');
const home = homeOf(park), bend = bendOf(park), cells = ({ x, z }: { x: number; z: number }) => ({ x: x * park.pitch.w / 2 - home.x, z: z * park.pitch.d / 2 - home.z });

test('nobody sits on the field, and every seat looks at it', () => {
  for (const s of seatsOf('ballpark0')) {
    const x = s.x - home.x, z = s.z - home.z, r = Math.hypot(x, z);
    assert.ok(x < -park.foul || z < -park.foul || r > park.fence || s.x < bend.x && s.z < bend.z && Math.hypot(s.x - bend.x, s.z - bend.z) > park.bend, `a seat at ${x.toFixed(2)},${z.toFixed(2)}`);
    const ahead = Math.hypot(x + Math.sin(s.face) - 1.5, z + Math.cos(s.face) - 1.5);
    assert.ok(ahead < Math.hypot(x - 1.5, z - 1.5), 'towards the field');
  }
});

test('nine innings by the rules: three outs, four balls, three strikes, a winner, and over in time', () => {
  for (const seed of seeds) {
    const g = gameOf(seed), runs = [0, 0];
    assert.ok(g.halves.length === 18 || g.halves.length === 17 && g.score[0] > g.score[1], 'the home team leaves out its last turn only when it is ahead');
    assert.notEqual(g.score[0], g.score[1]);
    assert.ok(g.end < 116 * 60 && g.pace >= 18);
    g.pitches.forEach((p, i) => {
      assert.ok(p.balls < 4 && p.strikes < 3 && p.outs < 3);
      assert.deepEqual(p.score, runs);
      const next = g.pitches[i + 1], out = p.struck || p.hit === 'out' || p.hit === 'ground' ? 1 : 0;
      runs[p.half % 2 ? 0 : 1]! += p.runs;
      if (next?.half === p.half) assert.equal(next.outs, p.outs + out); else if (next) assert.equal(p.outs + out, 3);
      const to = p.runners.filter(r => !r.out && r.to < 4).map(r => r.to);
      assert.equal(new Set(to).size, to.length, 'one on each base');
    });
    assert.deepEqual(g.score, runs);
  }
  const mean = seeds.reduce((sum, s) => sum + gameOf(s).score[0] + gameOf(s).score[1], 0) / seeds.length;
  assert.ok(mean > 5 && mean < 11, `${mean} runs a game`);
});

test('the board, the crowd and the ball go by the same runs', () => {
  let homers = 0;
  for (const seed of seeds.slice(0, 20)) {
    const g = gameOf(seed);
    assert.deepEqual([-60, 5, g.end + 30].map(t => clockAt(game(t, seed))), ['SOON', 'TOP 1ST', 'FINAL']);
    assert.deepEqual([-60, 60, g.end - 1, g.end + 60].map(t => playing(game(t, seed))), [false, true, true, false]);
    for (const p of g.pitches.filter(q => q.runs)) {
      let t = p.at;
      while (!momentAt(t, seed)?.goal && t < p.at + g.pace) t += 0.1;
      const side = p.half % 2 ? 0 : 1, c = chanceNow(t, game(t, seed));
      assert.ok(c?.goal && c.home === (side === 0), 'those whose runs they are cheer');
      assert.equal(scoreAt(t, game(t, seed))[side] - scoreAt(p.at, game(p.at, seed))[side], p.runs);
      if (p.hit !== 'homer') continue;
      homers++;
      const { x, z } = cells(baseballAt(p.at + 7.4, seed));
      assert.ok(Math.hypot(x, z) > park.fence, 'over the fence');
    }
  }
  assert.ok(homers > 5);
});

test('players walk on from their dugout, never jump, and stay inside the fence', () => {
  const benches = [{ x: -0.5, z: DIAMOND }, { x: DIAMOND, z: -0.5 }], STEP = 0.1;
  for (const seed of [3, 11]) for (let t = 0, a = ballplayersAt(0, seed).map(cells); t < 1500; t += STEP) {
    const all = ballplayersAt(t + STEP, seed), b = all.map(cells);
    for (const [i, q] of b.entries()) {
      assert.ok(q.x > -park.foul && q.z > -park.foul && Math.hypot(q.x, q.z) < park.fence);
      assert.ok([...a, ...benches].some(o => Math.hypot(o.x - q.x, o.z - q.z) < 0.16), `${all[i]!.who} at ${t.toFixed(1)}, seed ${seed}: ${q.x.toFixed(2)},${q.z.toFixed(2)}`);
    }
    const p = pitchAt(t, seed);
    if (p && t - p.at > 3 && t - p.at < 4) assert.ok(all.filter(o => o.who.startsWith(p.half % 2 ? 'away' : 'home')).length === 9 && all.length >= 12, 'nine in the field, a batter and two umpires');
    a = b;
  }
});

test('a ballpark has baseball from April to October, any other stadium football, and the football ground nothing else', () => {
  const view = (design: string) => ({ name: 'Orchard', world: { seed: 7 }, sites: [{ id: 'homes', kind: 'Apartments', design: '', people: { residents: 20000, jobs: 0, serves: 0 } }, { id: 'bowl', kind: 'Stadium', design, rect: { x: 0, y: 0, w: 10, h: 9 }, people: { residents: 0, jobs: 9, serves: 5000 } }] }) as unknown as CityView;
  for (const [design, name, from, to] of [['ballpark0', /baseball/i, 3, 9], ['grounds0', /^(Match|Evening match)$/, 7, 4], ['football0', /^(Match|Evening match)$/, 7, 4]] as const) {
    const v = view(design), days = Array.from({ length: 365 }, (_, d) => eventsOn(v, 'meadow', new Date(2026, 0, 1 + d))), games = days.flat().filter(e => e.kind === 'match');
    assert.ok(games.length > 15 && games.every(e => name.test(e.name)), design);
    for (const e of games) { const m = new Date(e.starts).getMonth(); assert.ok(from < to ? m >= from && m <= to : m >= from || m <= to); }
    assert.equal(days.flat().some(e => e.kind === 'concert'), design !== 'football0');
    for (const day of days) assert.ok(day.filter(e => e.kind === 'match' || e.kind === 'concert').length < 2, 'one thing at a time');
    assert.equal(drawOf(games[0]!, v.sites[1]!, games[0]!.starts).show.sport, design === 'ballpark0' ? 'baseball' : undefined);
  }
});
