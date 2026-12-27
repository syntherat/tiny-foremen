import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Point } from '../town.ts';
import { APART, coursesOf, railsOf } from './rails.ts';
import type { CityView } from './view.ts';

// A round line, half a cell between points: two tracks where `two` says so, one on the rest.
const round: Point[] = Array.from({ length: 240 }, (_, i) => ({ x: 40 + 19 * Math.cos(i / 240 * 2 * Math.PI), y: 40 + 19 * Math.sin(i / 240 * 2 * Math.PI) }));
function city(tracks: 1 | 2, two: (i: number) => boolean) {
  const lines: { curve: Point[]; tracks: 1 | 2 }[] = [];
  for (let i = 0; i < round.length;) { let j = i; while (j < round.length && two(j) === two(i)) j++; lines.push({ curve: [...round.slice(i, j), round[j % round.length]!], tracks: two(i) ? 2 : 1 }); i = j; }
  const view = { lines, routes: [{ way: { points: round, closed: true, tracks }, stops: [] }] } as unknown as Pick<CityView, 'lines' | 'routes'>;
  const track = lines.map(l => ({ points: l.curve.map(p => ({ x: p.x * 3, y: p.y * 3 })), double: l.tracks === 2, junction: false }));
  return { courses: coursesOf(view), track: track as unknown as Parameters<typeof railsOf>[0] };
}
const off = (p: Point, a: Point, b: Point) => { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y); };

test('on two tracks trains keep right, one way on each', () => {
  const { courses } = city(2, () => true), from = (p: Point) => Math.hypot(p.x - 120, p.y - 120) - 57;
  assert.equal(courses.length, 2);
  const [a, b] = courses.map(c => c.points.map(from));
  assert.ok(a!.every(d => Math.abs(Math.abs(d) - APART) < 0.02) && b!.every(d => Math.abs(Math.abs(d) - APART) < 0.02));
  assert.ok(a![0]! * b![0]! < 0, 'one on each side');
});

test('on a single track there is one way round, in the middle', () => {
  const { courses, track } = city(1, () => false);
  assert.equal(courses.length, 1);
  assert.ok(courses[0]!.side.every(s => s === 0));
  assert.deepEqual(railsOf(track, courses), track, 'nothing to paint but the track');
});

test('where one track becomes two a switch is painted, and the train is on it all the way', () => {
  const { courses, track } = city(1, i => i >= 60 && i < 180), rails = railsOf(track, courses), switches = rails.length - track.length;
  assert.equal(switches, 2, 'one at each end');
  const painted = rails.flatMap(r => (r.double ? [-APART, APART] : [0]).map(o => r.points.map((p, i) => {
    const a = r.points[Math.max(0, i - 1)]!, b = r.points[Math.min(r.points.length - 1, i + 1)]!, d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: p.x - (b.y - a.y) / d * o, y: p.y + (b.x - a.x) / d * o };
  })));
  for (const p of courses[0]!.points) assert.ok(painted.some(l => l.some((q, i) => i && off(p, l[i - 1]!, q) < 0.05)), `a train beside its rails at ${p.x.toFixed(1)},${p.y.toFixed(1)}`);
  // No jump from one point to the next, so no train ever steps sideways.
  courses[0]!.side.forEach((s, i, all) => assert.ok(Math.abs(s - all[(i + 1) % all.length]!) < 0.2));
});
