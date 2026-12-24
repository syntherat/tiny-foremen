import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chanceNow, clockAt, playing, scoreAt, type Show } from './audience.ts';
import { drawOf } from './crowds.ts';
import { eventsOn } from './events.ts';
import { gridBallAt, griddersAt, gridironOf, playAt, thrillAt } from './gridiron.ts';
import { BOWLS, YARD } from './stands.ts';
import type { CityView } from './view.ts';

const game = (t: number, seed: number): Show => ({ kind: 'match', sport: 'gridiron', minute: t / 60, length: 120, crowd: 3000, here: 1, seed, name: '', home: 'Here', away: 'There' });
const seeds = Array.from({ length: 100 }, (_, i) => i * 41), { pitch } = BOWLS.scaleStadium!;
const yards = ({ x, z }: { x: number; z: number }) => ({ x: x * pitch.w / 2 / YARD, z: z * pitch.d / 2 / YARD });

test('a game by the rules: four downs for ten yards, points that add up, a winner, and over in time', () => {
  for (const seed of seeds) {
    const g = gridironOf(seed), score = [0, 0];
    assert.ok(g.end <= 115 * 60 + 1 && g.pace > 30 && g.score[0] !== g.score[1]);
    g.plays.forEach((p, i) => {
      assert.deepEqual(p.score, score);
      score[p.home ? 0 : 1]! += p.points;
      const next = g.plays[i + 1], way = p.home ? 1 : -1;
      assert.ok(p.spot > 0 && p.spot < 100 && p.down <= 4);
      if (next?.half !== p.half) return;
      if (p.points === 6) assert.equal(next.kind, 'extra');
      else if (p.points === 3 || p.kind === 'extra') assert.ok(next.kind === 'kickoff' && next.home === p.home, 'who scored kicks off');
      else if (p.kind !== 'goal' && p.kind !== 'kickoff') assert.equal(next.spot, Math.max(1, Math.min(99, p.to)), 'it goes on where the ball ended up');
      if (!p.down || p.points || p.kind === 'punt' || p.kind === 'goal' || p.kind === 'interception') return;
      const made = (p.to - p.spot) * way >= p.togo;
      assert.equal(next.home === p.home, made || p.down < 4, 'the ball changes sides after four downs');
      if (!made && p.down < 4) assert.equal(next.down, p.down + 1); else assert.equal(next.down, 1);
    });
    assert.deepEqual(g.score, score);
  }
  const mean = seeds.reduce((sum, s) => sum + gridironOf(s).score[0] + gridironOf(s).score[1], 0) / seeds.length;
  assert.ok(mean > 33 && mean < 55, `${mean} points a game`);
});

test('the board, the crowd and the ball go by the same points', () => {
  let touchdowns = 0;
  for (const seed of seeds.slice(0, 20)) {
    const g = gridironOf(seed);
    assert.deepEqual([-60, 20, g.halves[0]!.to + 60, g.end + 30].map(t => clockAt(game(t, seed))), ['SOON', 'Q1 15:00', 'HALF TIME', 'FINAL']);
    assert.deepEqual([-60, 60, g.end - 1, g.end + 60].map(t => playing(game(t, seed))), [false, true, true, false]);
    for (const p of g.plays.filter(q => q.points > 1)) {
      let t = p.at + 20;
      while (scoreAt(t, game(t, seed))[p.home ? 0 : 1] === p.score[p.home ? 0 : 1] && t < p.at + g.pace) t += 0.1;
      const c = chanceNow(t, game(t, seed));
      assert.ok(t < p.at + g.pace && c?.goal && c.home === p.home, 'those whose points they are cheer');
      const { x } = yards(gridBallAt(t, seed)), way = p.home ? 1 : -1;
      assert.ok(x * way > 49.9, p.points === 6 ? 'in the end zone' : 'through the posts');
      if (p.points === 6) { touchdowns++; assert.equal(thrillAt(t, seed)!.what, 'touchdown'); }
    }
  }
  assert.ok(touchdowns > 40);
});

test('eleven a side, nobody jumps or leaves the grass, and the ball never leaps', () => {
  const STEP = 0.1;
  for (const seed of [3, 11]) for (let t = 0, a = griddersAt(0, seed).map(yards), was = gridBallAt(0, seed); t < 1500; t += STEP) {
    const all = griddersAt(t + STEP, seed), b = all.map(yards), ball = gridBallAt(t + STEP, seed);
    for (const [i, q] of b.entries()) {
      assert.ok(Math.abs(all[i]!.x) < 1 && Math.abs(all[i]!.z) < 1);
      assert.ok(Math.abs(q.z) > 30 || a.some(o => Math.hypot(o.x - q.x, o.z - q.z) < 3), `${all[i]!.who} at ${t.toFixed(1)}, seed ${seed}`);
    }
    const from = yards(was), to = yards(ball);
    if (!was.hidden && !ball.hidden) assert.ok(Math.hypot(from.x - to.x, from.z - to.z) < 6, `the ball at ${t.toFixed(1)}, seed ${seed}`);
    const p = playAt(t, seed);
    if (p && t < gridironOf(seed).halves[0]!.to - 1) assert.equal(all.length, 22 + 16 + 3, 'both teams, their benches and three judges');
    a = b; was = ball;
  }
});

test('its stadium has American football from September to February', () => {
  const v = { name: 'Orchard', world: { seed: 7 }, sites: [{ id: 'homes', kind: 'Apartments', design: '', people: { residents: 20000, jobs: 0, serves: 0 } }, { id: 'bowl', kind: 'Stadium', design: 'scaleStadium', rect: { x: 0, y: 0, w: 8, h: 6 }, people: { residents: 0, jobs: 9, serves: 3000 } }] } as unknown as CityView;
  const games = Array.from({ length: 365 }, (_, d) => eventsOn(v, 'meadow', new Date(2026, 0, 1 + d))).flat().filter(e => e.kind === 'match');
  assert.ok(games.length > 10 && games.every(e => /American football/.test(e.name) && [8, 9, 10, 11, 0, 1].includes(new Date(e.starts).getMonth())));
  assert.equal(drawOf(games[0]!, v.sites[1]!, games[0]!.starts).show.sport, 'gridiron');
});
