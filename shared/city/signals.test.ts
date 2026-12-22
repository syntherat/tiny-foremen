import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridged, crowded, small } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { viewOf } from '../../server/city/view.ts';
import { Terrain } from '../terrain.ts';
import type { Point } from '../town.ts';
import type { Run } from './laidTrack.ts';
import { CELL } from './planGrid.ts';
import { sceneryOf } from './scenery.ts';
import { signalPiece, SIGNALS, signalsOf } from './signals.ts';

const line = (x0: number, y0: number, x1: number, y1: number): Point[] => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 4); return Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + (x1 - x0) * i / n, y: y0 + (y1 - y0) * i / n })); };
const run = (points: Point[], more: Partial<Run> = {}): Run => ({ points, double: false, junction: false, line: 0, ...more });
const open = () => true;

test('a signal stands before a station from each side, on the right, facing the train', () => {
  const all = signalsOf([run(line(0, 10, 40, 10))], [{ x: 16, y: 11, w: 9, h: 3 }], open), red = all.filter(s => s.light === 'red');
  assert.equal(red.length, 2);
  const [east, west] = red.sort((a, b) => a.x - b.x);
  assert.ok(east!.x < 14 && east!.y > 10 && east!.facing.x === -1, 'trains going east meet theirs on their right');
  assert.ok(west!.x > 27 && west!.y < 10 && west!.facing.x === 1, 'and trains going west on theirs');
});

test('a junction has one on every track that leads to it', () => {
  const all = signalsOf([run(line(0, 20, 60, 20)), run(line(30, 20, 60, 50))], [], open).filter(s => s.light === 'red');
  assert.ok(all.some(s => s.x < 30 && s.facing.x < -0.9), 'from the west');
  assert.ok(all.some(s => s.x > 30 && s.facing.x > 0.9), 'from the east');
  assert.ok(all.some(s => s.facing.x > 0.6 && s.facing.y > 0.6), 'from the branch');
});

test('long open track has green ones, short track none', () => {
  assert.ok(signalsOf([run(line(0, 5, 120, 5))], [], open).filter(s => s.light === 'green').length >= 4);
  assert.deepEqual(signalsOf([run(line(0, 5, 40, 5))], [], open), []);
});

test('where the ground is taken it stands further back, or not at all', () => {
  const track = [run(line(0, 10, 40, 10))], stations = [{ x: 24, y: 11, w: 9, h: 3 }], usual = signalsOf(track, stations, open).find(s => s.facing.x === -1)!;
  const back = signalsOf(track, stations, x => Math.abs(x - usual.x) > 3).find(s => s.facing.x === -1)!;
  assert.ok(back.x < usual.x - 2);
  assert.deepEqual(signalsOf(track, stations, () => false), []);
});

test('its picture faces the way it does', () => {
  const at = (x: number, y: number) => signalPiece({ facing: { x, y }, light: 'red' });
  assert.deepEqual([at(0, 1), at(1, 0), at(0, -1), at(-1, 0)].map(p => p.turn), [0, 1, 2, 3]);
  assert.deepEqual(at(0.7, 0.7), { id: 'signal-red-slant', turn: 0 });
  assert.ok(SIGNALS.includes(at(-0.7, 0.7).id));
});

for (const [name, town] of [['island city', bridged()], ['crowded city', crowded()], ['small town', small()]] as const) test(`${name}: no signal on a street, a building, a platform, water or a track`, () => {
  const { plan, city } = rebuild(town), v = viewOf(plan, city, town), terrain = new Terrain(v.world, v.width, v.height), s = sceneryOf(v, terrain);
  assert.ok(s.signals.length > 4, `${s.signals.length} signals`);
  const streets = new Set(s.streets.map(q => q.cy * v.cols + q.cx));
  for (const g of s.signals) {
    const x = Math.floor(g.x / CELL), y = Math.floor(g.y / CELL), where = `${g.x.toFixed(1)},${g.y.toFixed(1)}`;
    assert.ok(!streets.has(y * v.cols + x), 'street at ' + where);
    assert.ok(![...v.sites, ...v.stations].some(q => x >= q.rect.x && y >= q.rect.y && x < q.rect.x + q.rect.w && y < q.rect.y + q.rect.h), 'building at ' + where);
    assert.ok(!s.stations.some(q => g.x > q.rect.x && g.y > q.rect.y && g.x < q.rect.x + q.rect.w && g.y < q.rect.y + q.rect.h), 'station at ' + where);
    assert.ok(!terrain.isWater(Math.floor(g.x), Math.floor(g.y)), 'water at ' + where);
    for (const r of s.track) for (const p of r.points) assert.ok(Math.hypot(p.x - g.x, p.y - g.y) > (r.double ? 1.25 : 0.75), 'track at ' + where);
  }
});
