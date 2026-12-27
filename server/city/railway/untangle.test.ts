import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Point } from '../../../shared/town.ts';
import { crossingsOf, railsOver, untangled, type Loop } from './untangle.ts';

// Every cell along a closed way through these corners.
function cells(...corners: [number, number][]): Point[] {
  const out: Point[] = [];
  corners.forEach(([x, y], i) => {
    const [u, v] = corners[(i + 1) % corners.length]!, n = Math.max(Math.abs(u - x), Math.abs(v - y));
    for (let k = 0; k < n; k++) out.push({ x: x + Math.sign(u - x) * k, y: y + Math.sign(v - y) * k });
  });
  return out;
}
const at = (x: number, y: number) => ({ rect: { x, y, w: 1, h: 1 } });
const sites = [at(1, 1), at(20, 1), at(39, 10), at(20, 19), at(1, 15), at(29, 25), at(15, 25), at(20, 6)];
const loop = (stops: number[], path: Point[]): Loop => ({ name: 'L' + stops.join(''), colour: '', kind: 'loop', path, curve: path, radius: 3, tracks: 2, stops }) as unknown as Loop;
const wide = loop([0, 1, 2, 3, 4], cells([2, 2], [38, 2], [38, 18], [2, 18]));
const tall = loop([0, 7, 5, 6], cells([2, 2], [14, 2], [14, 7], [30, 7], [30, 24], [14, 24], [14, 12], [2, 12]));
const stops = (l: Loop[]) => [...new Set(l.flatMap(x => x.stops))].sort((a, b) => a - b);

test('lines that lie across each other trade stretches until none crosses, and every station keeps a line', () => {
  const was = crossingsOf([wide, tall]).length, now = untangled([wide, tall], sites, () => true);
  assert.ok(was >= 2);
  assert.equal(crossingsOf(now).length, 0);
  assert.deepEqual(stops(now), stops([wide, tall]));
  for (const l of now) l.path.forEach((p, i) => { const q = l.path[(i + 1) % l.path.length]!; assert.ok(Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) <= 1, 'no gap in a line'); });
});

test('nothing is traded where there is no land to turn on', () => {
  assert.deepEqual(untangled([wide, tall], sites, () => false).map(l => l.path), [wide.path, tall.path]);
});

test('rails over rails are found, and lines that join and part are not', () => {
  const line = (f: (t: number) => Point) => ({ curve: Array.from({ length: 201 }, (_, i) => f(i / 10)) });
  const level = line(t => ({ x: t, y: 5 }));
  assert.equal(railsOver([level, line(t => ({ x: 10.05, y: t }))]).length, 1);
  assert.equal(railsOver([level, line(t => ({ x: t, y: 5 + Math.max(0, t - 10) ** 2 / 40 }))]).length, 0);
});
