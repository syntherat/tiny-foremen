import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromRoad, HALF_ROAD } from '../../../shared/city/roadSurface.ts';
import { SHARP, sharpest } from '../../../shared/city/smoothTrack.ts';
import type { Point } from '../../../shared/town.ts';
import { BED } from './gentle.ts';
import { offRoads } from './offRoads.ts';
import { gap } from './slide.ts';

const COLS = 50, at = (x: number, y: number) => y * COLS + x;
const street = [...Array.from({ length: 21 }, (_, i) => at(i, 10)), ...Array.from({ length: 10 }, (_, i) => at(20, 11 + i))]; // along y = 10, then down x = 20
// Two rails' worth of track from the west that part at a switch right above the bend: one goes on, one swings round the bend's far corner.
const START = 17.7;
const main = Array.from({ length: 401 }, (_, i) => ({ x: i / 10, y: 9.5 }));
const branch = Array.from({ length: 220 }, (_, i) => { const x = START + i / 10, t = (x - START) / 6; return { x, y: 9.5 + (t < 1 ? 3 * t * t : 3 + 6 * (t - 1)) }; });
const gravel = (points: Point[]) => Math.min(...points.map(p => ({ x: (p.x - 20.5) * 3, y: (p.y - 10.5) * 3 })).filter(p => Math.abs(p.x) < 2.2 && Math.abs(p.y) < 2.2).map(p => fromRoad(['W', 'S'], p.x, p.y))) - 0.5;

test('a track moves off the edge of a road it does not cross, and its switch stays joined', () => {
  const laid = [{ curve: main, tracks: 1 as const }, { curve: branch, tracks: 1 as const }], out = offRoads(laid, [], [], street, COLS);
  assert.ok(gravel(branch) < HALF_ROAD - 0.05, `it lay on it: ${gravel(branch).toFixed(2)}`);
  assert.ok(gravel(out[1]!.curve) >= HALF_ROAD, `${gravel(out[1]!.curve).toFixed(2)} tiles from the middle of the road`);
  const end = out[1]!.curve[0]!;
  assert.ok(Math.min(...out[0]!.curve.map(p => Math.hypot(p.x - end.x, p.y - end.y))) < 0.02, 'the switch is still one');
  assert.ok(out.every(l => sharpest(l.curve) <= SHARP));
  assert.deepEqual([out[0]!.curve[0], out[0]!.curve.at(-1)], [main[0], main.at(-1)], 'far away nothing moves');
});

test('it stays where a building is in the way, and where it does cross the road', () => {
  const laid = [{ curve: branch, tracks: 1 as const }], plot = { x: 20.7, y: 8, w: 3, h: 2.03 };
  const beside = (curve: Point[]) => Math.min(...curve.map(p => gap(plot, p.x, p.y))), [near] = offRoads(laid, [plot], [], street, COLS), [free] = offRoads(laid, [], [], street, COLS);
  assert.ok(beside(free!.curve) < BED[1] / 3 && beside(near!.curve) >= BED[1] / 3, 'it would lie on its land');
  const over = [{ curve: Array.from({ length: 301 }, (_, i) => ({ x: 10.5, y: i / 10 })), tracks: 1 as const }];
  assert.deepEqual(offRoads(over, [], [], street, COLS), over);
});
