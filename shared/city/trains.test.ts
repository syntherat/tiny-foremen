import assert from 'node:assert/strict';
import test from 'node:test';
import type { Point } from '../town.ts';
import type { When } from './day.ts';
import type { Signal } from './signals.ts';
import { Trains, type Train } from './trains.ts';
import type { CityView, Way } from './view.ts';

const LENGTHS = { line: 12, goods: 15.7 }, DAY: When = { hour: 8, weekend: false }, NIGHT: When = { hour: 4.5, weekend: false };
// A rounded rectangle in cells, half a cell between points, clockwise.
function ring(x: number, y: number, w: number, h: number, r = 4): Point[] {
  const out: Point[] = [], side = (ax: number, ay: number, bx: number, by: number) => { const n = Math.round(Math.hypot(bx - ax, by - ay) * 2); for (let i = 0; i < n; i++) out.push({ x: ax + (bx - ax) * i / n, y: ay + (by - ay) * i / n }); };
  const bend = (cx: number, cy: number, from: number) => { const n = Math.round(r * Math.PI); for (let i = 0; i < n; i++) { const a = from + i / n * Math.PI / 2; out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }); } };
  side(x + r, y, x + w - r, y); bend(x + w - r, y + r, -Math.PI / 2); side(x + w, y + r, x + w, y + h - r); bend(x + w - r, y + h - r, 0);
  side(x + w - r, y + h, x + r, y + h); bend(x + r, y + h - r, Math.PI / 2); side(x, y + h - r, x, y + r); bend(x + r, y + r, Math.PI);
  return out;
}
const station = (name: string, x: number, y: number, routes: number[]) => ({ name, rect: { x, y, w: 4, h: 1 }, routes });
function city(ways: Way[], stations: ReturnType<typeof station>[] = [], townLevel = 4): CityView {
  return { townLevel, world: { seed: 7 }, stations, routes: ways.map((way, i) => ({ name: 'L' + i, colour: '#d7263d', stops: 3, way })), lines: ways.map(w => ({ curve: w.points, tracks: w.tracks, path: [] })) } as unknown as CityView;
}
const loopOf = (points: Point[], tracks: 1 | 2): Way => ({ points, closed: true, tracks });
// Two lines that cross twice, on two tracks each; and a third along one side of the first.
const CROSS = () => city([loopOf(ring(5.5, 5.5, 60, 40), 2), loopOf(ring(30.5, 20.5, 130, 50), 2)], [station('Central', 20, 6, [0]), station('East', 40, 46, [0]), station('South', 60, 71, [1])]);
const SHARED = () => city([loopOf(ring(5.5, 5.5, 60, 40), 1), loopOf([...ring(5.5, 5.5, 60, 70)].reverse(), 1)], [station('Central', 20, 6, [0, 1])]);

const spots = (T: Trains, t: Train) => { const out: Point[] = []; for (let o = -t.long / 2 + 0.3; o <= t.long / 2 - 0.3; o += 0.7) out.push(T.car(t, o, 0.6).at); return out; };
function run(T: Trains, seconds: number, each?: (T: Trains) => void): { touched: number; went: Map<number, number>; waited: number } {
  const went = new Map<number, number>(), last = new Map<number, number>();
  let touched = 0, waited = 0;
  for (let k = 0; k < seconds * 10; k++) {
    T.update(0.1);
    each?.(T);
    for (const t of T.all) { const l = last.get(t.id); if (l !== undefined && t.at > l) went.set(t.id, (went.get(t.id) ?? 0) + t.at - l); last.set(t.id, t.at); waited = Math.max(waited, t.waited); }
    if (k % 5) continue;
    const at = T.all.map(t => spots(T, t));
    at.forEach((a, i) => at.slice(i + 1).forEach(b => { if (a.some(p => b.some(q => Math.hypot(p.x - q.x, p.y - q.y) < 0.8))) touched++; }));
  }
  return { touched, went, waited };
}

test('trains never touch and never lock each other in, where lines cross and where they share a track', () => {
  for (const view of [CROSS(), SHARED()]) {
    const T = new Trains(view, [], LENGTHS, DAY), { touched, went, waited } = run(T, 900);
    assert.ok(T.all.length >= 2, `${T.all.length} trains`);
    assert.equal(touched, 0);
    for (const t of T.all) assert.ok(went.get(t.id)! > 700, `train ${t.id} went ${went.get(t.id)} tiles`);
    assert.ok(waited < 240, `one waited ${waited} s`);
  }
});

test('on two tracks they keep right, half a track from the middle', () => {
  const T = new Trains(CROSS(), [], LENGTHS, DAY);
  assert.equal(T.ways.length, 4);
  // Along the top of the first ring, y = 5.5 cells: eastbound south of the middle, westbound north of it.
  const top = (w: Trains['ways'][number]) => w.points.find(p => Math.abs(p.x - 100) < 1 && p.y < 30)!.y;
  assert.ok(Math.abs(top(T.ways[0]!) - 16.5 - 0.56) < 0.02 && Math.abs(top(T.ways[1]!) - 16.5 + 0.56) < 0.02);
});

test('each stops with its middle at the platform, and a goods train goes right through', () => {
  const signals: Signal[] = [240, 300, 360, 420].flatMap(x => [1, -1].map(way => ({ x, y: 61.5 + way * 1.76, facing: { x: -way, y: 0 }, light: 'green' as const })));
  const T = new Trains(CROSS(), signals, LENGTHS, { hour: 13, weekend: false }), calls = new Set<string>();
  run(T, 400, () => { for (const t of T.all) if (t.halted > 1 && t.served >= 0) { const p = T.middle(t); calls.add(`${t.goods}:${[[66, 18], [126, 139.5], [186, 214.5]].some(([x, y]) => Math.hypot(p.x - x!, p.y - y!) < 5)}`); } });
  assert.deepEqual([...calls], ['false:true']);
  assert.equal(T.all.filter(t => t.goods).length, 1);
});

test('a line that is not finished has one train, there and back between its ends', () => {
  const line = Array.from({ length: 121 }, (_, i) => ({ x: 5.5 + i / 2, y: 5.5 })), T = new Trains(city([{ points: line, closed: false, tracks: 1 }], [station('Central', 6, 6, [0]), station('Far', 60, 6, [0])], 0), [], LENGTHS, DAY);
  let left = Infinity, right = 0, back = 0;
  run(T, 300, () => { const t = T.all[0]!, x = spots(T, t).map(p => p.x); left = Math.min(left, ...x); right = Math.max(right, ...x); if (T.backwards(t)) back++; assert.ok(T.car(t, 4, 2).way.x > 0.99, 'it never turns round'); });
  assert.equal(T.all.length, 1);
  assert.ok(left > 16.4 && left < 18 && right < 196.6 && right > 195, `${left} to ${right}`);
  assert.ok(back > 500);
});

test('fewer run at night, and they only come and go where nobody looks', () => {
  const T = new Trains(CROSS(), [], LENGTHS, DAY), day = T.all.length;
  T.when = NIGHT;
  run(T, 200);
  assert.equal(T.all.filter(t => !t.goods).length, day, 'somebody looks everywhere');
  T.unseen = () => true;
  run(T, 300);
  assert.equal(T.all.filter(t => !t.goods).length, 2, 'one a line');
  T.when = DAY;
  run(T, 60);
  assert.equal(T.all.length, day);
});

test('a signal is red while a train is behind it, and green for the one it lets through', () => {
  // Beside the first ring's top, for trains going east.
  const signals: Signal[] = [{ x: 100, y: 16.5 + 0.86 + 0.9, facing: { x: -1, y: 0 }, light: 'green' }], T = new Trains(city([loopOf(ring(5.5, 5.5, 60, 40), 2)]), signals, LENGTHS, DAY);
  let red = 0, green = 0, passed = 0;
  run(T, 600, () => {
    const past = T.all.filter(t => T.ways.indexOf(t.way) === 0).map(t => T.car(t, 0, 2).at).filter(p => Math.abs(p.y - 17.06) < 0.1 && p.x > 102 && p.x < 130).length;
    if (past) { passed++; if (T.lights[0] === 'red') red++; }
    if (T.lights[0] === 'green') green++;
  });
  assert.ok(passed > 50 && red > passed * 0.95, `${red} of ${passed}`);
  assert.ok(green > 1000);
});

test('a train that stands has only the track under it, so nobody waits for what is behind it', () => {
  let stood = 0;
  for (const view of [CROSS(), SHARED()]) {
    const T = new Trains(view, [], LENGTHS, DAY), inside = T as unknown as { under(w: Train['way'], a: number, b: number, half: number): number[] };
    run(T, 600, () => { for (const t of T.all) if (t.waited > 0) { stood++; assert.deepEqual(t.held, inside.under(t.way, t.at, t.till, t.way.half)); } });
  }
  assert.ok(stood > 0);
});
