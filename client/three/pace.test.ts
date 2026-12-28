import assert from 'node:assert/strict';
import test from 'node:test';
import { fills, Pace } from './pace.ts';

const pace = (beat: number, anew: number, late: number[] = []) => { const p = new Pace(); let t = 0; for (let i = 0; i < 40; i++) p.add(beat, false, t += beat); for (let i = 0; i < 20; i++) { const gap = late.includes(i) ? beat * 2 : anew; p.add(gap, true, t += gap); } return { p, t }; };

test('a card is slow only if its pictures come later while the whole city is drawn anew', () => {
  const quick = pace(16.7, 16.7), once = pace(16.7, 16.7, [8]), slow = pace(6.9, 13.8), busy = pace(33, 34);
  assert.equal(quick.p.slow(quick.t), false); assert.equal(once.p.slow(once.t), false, 'one late picture says nothing');
  assert.equal(slow.p.slow(slow.t), true); assert.equal(slow.p.slow(slow.t + 31_000), false, 'then it is tried again');
  assert.equal(busy.p.slow(busy.t), false, 'the page itself is slow: stretching would not help');
});

// A mouse wheel: one drawn anew, then some at rest.
test('a slow card is seen by its late pictures too when some at rest lie between', () => {
  const wheel = (late: number) => { const p = new Pace(); let t = 0; for (let i = 0; i < 40; i++) p.add(6.9, false, t += 6.9); for (let n = 0; n < 8; n++) for (const [gap, anew] of [[6.9, true], [late, false], ...Array.from({ length: 10 }, () => [6.9, false])] as [number, boolean][]) p.add(gap, anew, t += gap); return p.slow(t); };
  assert.equal(wheel(27.6), true); assert.equal(wheel(6.9), false);
  const weary = (n: number, gap = 20) => { const p = new Pace(); let t = 0; for (let i = 0; i < 40; i++) p.add(6.9, false, t += 6.9); for (let i = 0; i < n; i++) p.add(gap, true, t += gap); return p.weary; };
  assert.deepEqual([weary(12), weary(30)], [false, true], 'shadows go only if it goes on');
  assert.equal(weary(60, 13.9), false, 'a fast screen that gets every other picture is still smooth: they stay');
});

test('a stretched picture is shown only while it fills the screen and is sharp enough', () => {
  const none = { x: 0, y: 0 };
  assert.ok(fills(1400, 800, 1.2, none, 0) && !fills(1400, 800, 1.3, none, 0), 'nearer');
  assert.ok(!fills(1400, 800, 0.95, none, 0) && fills(1400, 800, 0.95, none, 256) && fills(1400, 800, 0.75, none, 256) && !fills(1400, 800, 0.72, none, 256), 'farther: only with a margin');
  assert.ok(fills(1400, 800, 1.2, { x: 130, y: 0 }, 0) && !fills(1400, 800, 1.2, { x: 150, y: 0 }, 0), 'about a place beside the middle');
});
