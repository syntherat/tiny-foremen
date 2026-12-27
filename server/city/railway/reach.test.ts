import assert from 'node:assert/strict';
import test from 'node:test';
import type { CityPlan } from '../../../shared/city/cityPlan.ts';
import { dense } from '../../../shared/city/drawnTrack.ts';
import { railAge } from '../../../shared/city/railAge.ts';
import type { Point } from '../../../shared/town.ts';
import { joinedUp, reachOf } from './reach.ts';

// A round line along a rectangle, Central in the middle of its top side and six stops on the way.
const ring: Point[] = [[20, 2], [38, 2], [38, 20], [2, 20], [2, 2], [20, 2]].map(([x, y]) => ({ x: x! + 0.5, y: y! + 0.5 }));
const stop = (x: number, y: number) => ({ kind: 'station', name: 'S' + x + y, rect: { x, y, w: 2, h: 1 } });
const cols = 42, rows = 24;
const plan = (streets: number[] = []) => ({
  cols, rows, road: Uint8Array.from({ length: cols * rows }, (_, i) => streets.includes(i) ? 1 : 0),
  sites: [{ kind: 'station', name: 'Central', rect: { x: 18, y: 1, w: 5, h: 3 } }, stop(30, 3), stop(36, 10), stop(28, 21), stop(12, 21), stop(3, 12), stop(8, 3)],
  lines: [{ name: 'Red', colour: '', kind: 'loop', path: [], curve: ring, radius: 3, tracks: 2, stops: [0, 1, 2, 3, 4, 5, 6] }],
  laid: [{ curve: dense(ring), tracks: 2, line: 0 }],
}) as unknown as CityPlan;
const at = (level: number, p = plan()) => reachOf(p, railAge(p, level));
const points = (r: ReturnType<typeof reachOf>) => new Set(r.open.flatMap(o => o.curve.map(q => q.x.toFixed(2) + ',' + q.y.toFixed(2))));
const has = (r: ReturnType<typeof reachOf>, x: number, y: number) => r.open.some(o => o.curve.some(q => Math.hypot(q.x - x, q.y - y) < 0.2));

test('a line opens to a third of its stops, reaches further, then closes its loop', () => {
  const [a, b, c] = [at(0), at(1), at(3)];
  assert.ok(has(a, 31.5, 2.5) && has(a, 38.5, 10.5) && !has(a, 28.5, 20.5) && !has(a, 2.5, 12.5), 'as far as the second stop');
  assert.ok(has(b, 12.5, 20.5) && !has(b, 2.5, 12.5), 'as far as the fourth');
  assert.deepEqual([a.ends.length, b.ends.length, c.ends.length], [2, 2, 0]);
  assert.deepEqual([c.open.length, c.later.length, c.open[0]!.tracks], [1, 0, 2]);
});

test('what is there stays: each step has all the track of the one before', () => {
  const steps = [0, 1, 2, 3, 4].map(level => points(at(level)));
  for (let i = 1; i < steps.length; i++) for (const p of steps[i - 1]!) assert.ok(steps[i]!.has(p));
});

test('what is there and what is to come make up the whole railway', () => {
  const r = at(0), long = (list: typeof r.open) => list.reduce((s, o) => s + o.curve.length - 1, 0);
  assert.equal(long(r.open) + long(r.later), plan().laid![0]!.curve.length - 1);
});

test('a line never ends out on a street', () => {
  const street = 12 * cols + 38, end = (p: CityPlan) => at(0, p).ends[1]!.at;
  assert.ok(end(plan([street])).y < 12 && end(plan([street])).y <= end(plan()).y);
});

test('each open line has a way for its trains: there and back while it is young, then all the way round', () => {
  const young = at(0).ways[0]!, grown = at(3).ways[0]!, gaps = (points: Point[]) => points.slice(1).map((q, i) => Math.hypot(q.x - points[i]!.x, q.y - points[i]!.y));
  assert.deepEqual([young.closed, grown.closed], [false, true]);
  assert.ok(young.points.length < grown.points.length / 2);
  for (const w of [young, grown]) assert.ok(gaps(w.points).every(g => g > 0.3 && g < 0.6), 'half a cell between points');
  assert.ok(gaps([grown.points.at(-1)!, grown.points[0]!])[0]! < 0.6, 'and it joins up');
});

test('a branch ends exactly on the rails it joins and runs along them, and a gap where a loop comes round is closed', () => {
  const line = (f: (t: number) => Point, n = 200) => ({ curve: Array.from({ length: n + 1 }, (_, i) => f(i / 10)) });
  const main = line(t => ({ x: t, y: 5 })), branch = line(t => ({ x: t / 2, y: 5.1 + Math.max(0, 6 - t / 2) ** 2 / 9 }), 160), [same, out] = joinedUp([main, branch]);
  assert.equal(same, main, 'what it joins stays as it is');
  assert.ok(out!.curve.slice(-3).every(p => Math.abs(p.y - 5) < 0.01), 'on the very same rails');
  out!.curve.forEach((p, i, all) => { if (i) assert.ok(Math.hypot(p.x - all[i - 1]!.x, p.y - all[i - 1]!.y) < 0.2, 'in one piece'); });
  const loop = dense(ring), [shut] = joinedUp([{ curve: loop.slice(0, -10) }]), [a, b] = [shut!.curve[0]!, shut!.curve.at(-1)!];
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.02, JSON.stringify([a, b]));
});
