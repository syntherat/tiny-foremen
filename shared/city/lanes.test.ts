import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Crossing } from '../modernBridges.ts';
import type { Dir } from '../masterPlan.ts';
import type { Street } from '../modernRoads.ts';
import type { Point } from '../town.ts';
import type { Flyover } from './flyover.ts';
import { junctionsOf, lampOf } from './junctions.ts';
import { Lanes, spotAt, type Path } from './lanes.ts';
import { Traffic } from './traffic.ts';
import type { CityView } from './view.ts';

const COLS = 12, at = (x: number, y: number) => y * COLS + x;

// A town of street cells ('#'), joined to their neighbours; `kinds` names the upgraded ones.
function town(rows: string[], kinds: Record<string, string> = {}, flyovers: Flyover[] = [], rail: number[] = [], level = 2) {
  const ways = new Map<number, number[]>(), streets: Street[] = [];
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c !== '#') return;
    const near = ([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as [Dir, number, number][]).filter(([, dx, dy]) => rows[y + dy]?.[x + dx] === '#');
    ways.set(at(x, y), near.map(([, dx, dy]) => at(x + dx, y + dy)));
    const kind = kinds[`${x},${y}`];
    streets.push({ cx: x, cy: y, links: new Set(near.map(n => n[0])), level, piece: { id: 'roads-road-straight', turn: 0 }, props: [], ...kind && { upgrade: { kind, turn: 0 } } } as unknown as Street);
  }));
  const view = { cols: COLS, rows: rows.length, outside: [], sites: [], zones: ['downtown'], district: new Int16Array(COLS * rows.length), world: { seed: 7 } } as unknown as CityView;
  const lanes = new Lanes(view, { streets, ways, bridges: [] as Crossing[], flyovers, junctions: junctionsOf(COLS, streets, ways, new Set(flyovers.flatMap(f => f.cells)), rail) });
  return { view, scenery: { streets, stations: [] }, lanes };
}

const LOOP = ['######', '#..#..', '######', '...#..', '...###'];
const heading = (p: Path, end: boolean) => { const [a, b] = end ? p.line.slice(-2) : p.line; return Math.atan2(b!.y - a!.y, b!.x - a!.x); };
const between = (a: number, b: number) => Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI);

function joined(lanes: Lanes): void {
  for (const [gate, list] of lanes.gates) assert.ok(list.length, `nothing leads on from ${gate}`);
  for (const p of lanes.paths.values()) {
    for (let i = 1; i + 1 < p.line.length; i++) assert.ok(between(Math.atan2(p.line[i]!.y - p.line[i - 1]!.y, p.line[i]!.x - p.line[i - 1]!.x), Math.atan2(p.line[i + 1]!.y - p.line[i]!.y, p.line[i + 1]!.x - p.line[i]!.x)) < 0.5, `a sharp corner on ${p.key}`);
    for (const q of lanes.gates.get(p.to) ?? []) {
      const a = p.line.at(-1)!, b = q.line[0]!;
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.01 && between(heading(p, true), heading(q, false)) < 0.2, `${p.key} doesn't meet ${q.key}`);
    }
  }
}

test('every lane joins the next, and they keep to the right', () => {
  const { lanes } = town(LOOP);
  joined(lanes);
  const east = lanes.paths.get(`${at(0, 0)}>${at(1, 0)}>${at(2, 0)}`)!, west = lanes.paths.get(`${at(2, 0)}>${at(1, 0)}>${at(0, 0)}`)!;
  assert.ok(east.line.every(p => p.y > 1.5 && p.y < 2.4), 'east: the south half');
  assert.ok(west.line.every(p => p.y < 1.5 && p.y > 0.6), 'west: the north half');
});

test('a dead end is a way round and back', () => {
  const { lanes } = town(LOOP), back = [...lanes.paths.values()].filter(p => p.kind === 'back');
  assert.deepEqual(back.map(p => p.cell).sort((a, b) => a - b), [at(5, 0), at(5, 2), at(5, 4)]);
  for (const p of back) assert.ok(p.line.every(q => Math.hypot(q.x - (p.cell % COLS * 3 + 1.5), q.y - (Math.floor(p.cell / COLS) * 3 + 1.5)) < 1.6));
  assert.ok(lanes.blind.has(`${at(3, 0)}>${at(4, 0)}`) && !lanes.blind.has(`${at(0, 0)}>${at(1, 0)}`));
});

test('round a mini roundabout, never over its middle', () => {
  const { lanes } = town(['..#..', '..#..', '#####', '..#..', '..#..'], { '2,2': 'mini' }), round = [...lanes.paths.values()].filter(p => p.kind === 'round');
  joined(lanes);
  assert.equal(round.length, 16);
  for (const p of round) for (const q of p.line) assert.ok(Math.hypot(q.x - 7.5, q.y - 7.5) > 0.85, p.key);
});

test('over a flyover in one go, up and down again', () => {
  const n = 12, line = Array.from({ length: n * 4 + 1 }, (_, i) => ({ x: 3 + i * 0.25, y: 1.5, z: Math.sin(i / (n * 4) * Math.PI) }));
  const { lanes } = town(['######'], {}, [{ cells: [1, 2, 3, 4], line, piers: [], paved: [true, true] }]), over = [...lanes.paths.values()].filter(p => p.kind === 'over');
  joined(lanes);
  assert.equal(over.length, 2);
  for (const p of over) { assert.ok(spotAt(p, p.long / 2).z > 0.95); assert.ok(spotAt(p, 0).z < 0.01 && spotAt(p, p.long).z < 0.01); }
});

test('the same start gives the same traffic, and nobody drives into the one in front', () => {
  const make = () => { const { view, scenery, lanes } = town(LOOP); return new Traffic(view, scenery, lanes, 5, () => 1.3); }, a = make(), b = make();
  assert.ok(a.cars.length > 4);
  for (let k = 0; k < 1200; k++) {
    a.update(0.05); b.update(0.05);
    const on = new Map<Path, number[]>();
    for (const c of a.cars) on.set(c.path, [...on.get(c.path) ?? [], c.s]);
    for (const [p, list] of on) { list.sort((x, y) => x - y); for (let i = 1; i < list.length; i++) assert.ok(list[i]! - list[i - 1]! > 1.29, `${p.key} after ${k} steps`); }
  }
  assert.deepEqual(a.cars.map(c => [c.path.key, c.s]), b.cars.map(c => [c.path.key, c.s]));
});

// Four streets meeting, at a level.
const CROSS = ['...#....', '...#....', '...#....', '########', '...#....', '...#....', '...#....', '...#....'];
const boxes = (t: Traffic) => t.cars.filter(c => !(c.away > 0)).map(c => ({ c, ...t.pose(c) }));
type Box = ReturnType<typeof boxes>[number];
function touch(a: Box, b: Box): boolean { // two turned rectangles
  const corners = ({ at, way, c }: Box) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([l, w]) => ({ x: at.x + way.x * l! * c.long / 2 - way.y * w! * 0.28, y: at.y + way.y * l! * c.long / 2 + way.x * w! * 0.28 }));
  const p = corners(a), q = corners(b);
  return [a.way, b.way].flatMap(w => [w, { x: -w.y, y: w.x }]).every(d => { const f = (l: Point[]) => l.map(o => o.x * d.x + o.y * d.y), u = f(p), v = f(q); return Math.min(Math.max(...u), Math.max(...v)) - Math.max(Math.min(...u), Math.min(...v)) > 0.05; });
}

for (const [name, rows, level, kinds] of [['lights', CROSS, 3, {}], ['stop signs', CROSS, 1, {}], ['a T', LOOP, 1, {}], ['a mini roundabout', CROSS, 4, { '3,3': 'mini' }]] as const) test(`${name}: nobody touches anybody, breaks a rule or waits for ever`, () => {
  const { view, scenery, lanes } = town([...rows], kinds, [], [], level), t = new Traffic(view, scenery, lanes, [0, 12, 0, 3, 3][level]!, () => 1.3), still = new Map<object, number>(), crossed = new Set<string>();
  assert.ok(t.cars.length > 3);
  for (let k = 0; k < 6000; k++) {
    const before = t.cars.map(c => ({ path: c.path, next: c.next[0], left: c.path.long - c.s - c.long / 2, v: c.v }));
    t.update(0.05);
    const all = boxes(t);
    all.forEach((a, i) => { for (const b of all.slice(i + 1)) assert.ok(!touch(a, b), `${a.c.path.key} and ${b.c.path.key} at ${t.clock.toFixed(1)}`); });
    t.cars.forEach((c, i) => {
      still.set(c, c.v < 0.05 ? (still.get(c) ?? 0) + 0.05 : 0);
      assert.ok(still.get(c)! < 60, `stuck on ${c.path.key}`);
      const { next, left, path } = before[i]!, j = next && lanes.junctions.get(next.cell), nose = c.path === path ? path.long - c.s - c.long / 2 : -1;
      if (!j || j === lanes.junctions.get(path.cell) || left < 0 || nose >= 0) return;
      const e = j.entries.find(e => e.gate === next.from)!;
      crossed.add(e.gate);
      if (j.kind === 'lights') assert.notEqual(lampOf(j, e.way, t.clock - 0.3), 'red', 'through a red light');
      if (e.stops) assert.ok(before[i]!.v < 2, 'past a stop sign without stopping');
    });
  }
  assert.ok(crossed.size >= 3, 'they come from several sides');
});

test('round a mini roundabout behind a slow tractor, which leaves by another exit', () => {
  const { view, scenery, lanes } = town([...CROSS], { '3,3': 'mini' }), centre = at(3, 3), from = at(3, 4), ways = lanes.gates.get(`${from}>${centre}`)!;
  for (const slow of ways) for (const quick of ways) if (slow !== quick) {
    const t = new Traffic(view, scenery, lanes, 12, () => 1.3), [a, b] = t.cars as [Traffic['cars'][number], Traffic['cars'][number]], drives = t as unknown as { enter(c: object, p: Path): void };
    for (const c of t.cars) if (!c.spot) t.quit(c);
    t.cars.length = 0; t.cars.push(a, b);
    a.pace = 0.4; b.pace = 1;
    const road = [...lanes.paths.values()].find(p => p.to === slow.from)!;
    for (const [c, s, on] of [[a, 2.2, slow], [b, 0.4, quick]] as const) { c.s = s; c.v = 0; delete c.spot; delete c.before; c.next = [on]; c.due = 1e9; drives.enter(c, road); }
    for (let k = 0; k < 400; k++) { t.update(0.05); const [p, q] = boxes(t); assert.ok(!touch(p!, q!), `${slow.key} and ${quick.key} at ${t.clock.toFixed(1)}`); }
  }
});

test('which junction has what: lights where it is busy, signs where a road ends, nothing on dirt', () => {
  const rule = (rows: string[], level: number, rail: number[] = []) => town(rows, {}, [], rail, level).lanes.junctions;
  const cross = rule(CROSS, 3).get(at(3, 3))!, sign = rule(CROSS, 1).get(at(3, 3))!, dirt = rule(CROSS, 0).get(at(3, 3))!, tee = rule(LOOP, 1).get(at(3, 4))!;
  assert.deepEqual([cross.kind, cross.big, cross.entries.length], ['lights', true, 4]);
  assert.deepEqual([sign.kind, sign.entries.every(e => e.stops)], ['stop', true]);
  assert.equal(dirt.kind, 'plain');
  assert.equal(tee, undefined);
  const t = rule(['###', '.#.', '.#.'], 1).get(at(1, 0))!;
  assert.deepEqual(t.entries.filter(e => e.stops).map(e => e.gate), [`${at(1, 1)}>${at(1, 0)}`], 'only the road that ends');
  assert.equal(rule(['#####'], 1, [at(2, 0)]).get(at(2, 0))!.kind, 'rail');
  for (let s = 0; s < 60; s += 0.1) assert.ok(lampOf(cross, { x: 1, y: 0 }, s) === 'red' || lampOf(cross, { x: 0, y: 1 }, s) === 'red', 'never both ways at once');
});

test('lanes come back from another thread as they were', () => {
  const { lanes } = town(LOOP), was = structuredClone([...lanes.paths.values()]);
  let points!: Float64Array, there!: Lanes;
  lanes.sent(p => { points = p; there = structuredClone(lanes); });
  assert.deepEqual([...lanes.paths.values()], was, 'here nothing changed');
  assert.ok([...there.paths.values()].every(p => !p.line.length && !p.at.length), 'their points go as numbers');
  const back = Lanes.back(there, points);
  assert.ok(back instanceof Lanes);
  assert.deepEqual([...back.paths.values()], was);
  assert.equal(back.gates.get(was[0]!.from)!.find(p => p.key === was[0]!.key), back.paths.get(was[0]!.key), 'and are the same ones everywhere');
});
