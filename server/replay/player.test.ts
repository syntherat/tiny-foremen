import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Player } from './player.ts';
import type { ReplayStatus } from '../../shared/replay.ts';
import type { TimedHook } from './transcript.ts';

// Five hooks, one second apart; the last is the SessionEnd.
const hooks: TimedHook[] = ['SessionStart', 'A', 'B', 'C', 'SessionEnd'].map((name, i) => ({ at: i * 1000, hook: { name } }));

function setUp() {
  mock.timers.enable({ apis: ['setTimeout'] });
  const played: string[] = [];
  const jumps: number[] = [];
  let status: ReplayStatus = null;
  const player = new Player({
    deliver: (hook) => played.push(String(hook.name)),
    onStatus: (s) => (status = s),
    onJump: (before) => jumps.push(before.length),
  });
  player.start('s', 'title', hooks, 1);
  return { player, played, jumps, status: () => status };
}

test('plays in order, a gap of up to 1.5 s apart, then ends', (t) => {
  t.after(() => mock.timers.reset());
  const { played, status } = setUp();
  mock.timers.tick(0);
  assert.deepEqual(played, ['SessionStart']);
  mock.timers.tick(1000);
  assert.deepEqual(played, ['SessionStart', 'A']);
  assert.equal(status()?.done, 2);
  for (let i = 0; i < 3; i++) mock.timers.tick(1000);
  assert.deepEqual(played, ['SessionStart', 'A', 'B', 'C', 'SessionEnd']);
  assert.equal(status(), null);
});

test('pause holds it; step plays one; resume carries on', (t) => {
  t.after(() => mock.timers.reset());
  const { player, played, status } = setUp();
  mock.timers.tick(0);
  player.pause();
  mock.timers.tick(5000);
  assert.deepEqual(played, ['SessionStart']);
  assert.equal(status()?.paused, true);
  player.step();
  assert.deepEqual(played, ['SessionStart', 'A']);
  player.resume();
  mock.timers.tick(1000);
  assert.deepEqual(played, ['SessionStart', 'A', 'B']);
});

test('jump skips playing: the caller gets what came before, and it carries on from there', (t) => {
  t.after(() => mock.timers.reset());
  const { player, played, jumps, status } = setUp();
  mock.timers.tick(0);
  player.jump(3);
  assert.deepEqual(jumps, [3]);
  assert.equal(status()?.done, 3);
  mock.timers.tick(1000);
  assert.deepEqual(played, ['SessionStart', 'C']); // A and B were jumped over
  player.jump(99); // never past the SessionEnd: it still plays
  assert.equal(status()?.done, 4);
});

test('speed shortens the gaps; stop sends the SessionEnd', (t) => {
  t.after(() => mock.timers.reset());
  const { player, played, status } = setUp();
  mock.timers.tick(0);
  player.setSpeed(4);
  mock.timers.tick(250);
  assert.deepEqual(played, ['SessionStart', 'A']);
  player.stop();
  assert.deepEqual(played.at(-1), 'SessionEnd');
  assert.equal(status(), null);
});
