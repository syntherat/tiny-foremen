import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LINGERS, smoking, STACKS } from './chimneys.ts';
import { AIR, landOf, step, VALUE, wellOff } from './land.ts';
import type { ViewSite } from './view.ts';

const COLS = 60, ROWS = 40, at = (x: number, y: number) => y * COLS + x;
const site = (kind: string, x: number, y: number, more: Partial<ViewSite> = {}): ViewSite => ({ id: `${kind}@${x},${y}`, use: 'support', design: kind, name: kind, kind, rect: { x, y, w: 2, h: 2 }, front: 'S', door: at(x, y + 2), level: 1, ...more });
// An island with the sea all round it, 5 cells wide.
const city = (sites: ViewSite[], more: { road?: number[]; rail?: number[]; stations?: { x: number; y: number }[] } = {}) => {
  const isle = new Int16Array(COLS * ROWS).fill(-1), road = new Uint8Array(COLS * ROWS), rail = new Uint8Array(COLS * ROWS);
  for (let y = 5; y < ROWS - 5; y++) for (let x = 5; x < COLS - 5; x++) isle[at(x, y)] = 0;
  for (const i of more.road ?? []) road[i] = 3;
  for (const i of more.rail ?? []) rail[i] = 1;
  return landOf({ cols: COLS, rows: ROWS, isle, road, rail, sites, streets: { built: more.road ?? [], upgrades: {} }, stations: (more.stations ?? []).map(p => ({ name: 's', rect: { ...p, w: 2, h: 2 } })) });
};
const MID = at(30, 20);

test('smoke is worst beside the chimney and gone further off; sun and wind make none', () => {
  const l = city([site('Power station', 29, 19, { design: 'power0' })]);
  assert.ok(l.air[MID]! < 25 && l.air[at(38, 20)]! > l.air[at(34, 20)]! && l.air[at(34, 20)]! > l.air[MID]!);
  assert.equal(l.air[at(50, 20)], 90);
  assert.equal(city([site('Power station', 29, 19, { design: 'power1' })]).air[MID], 90);
});

test('main streets make the air worse, gardens better', () => {
  const street = Array.from({ length: 40 }, (_, k) => at(10 + k, 20));
  assert.ok(city([], { road: street }).air[at(30, 21)]! < 80);
  assert.ok(city([site('Garden', 29, 19)]).air[MID]! > 90);
});

test('water, parks, stations and schools raise the value; works, tracks and smoke lower it', () => {
  const bare = city([]).value[MID]!, worth = (l: ReturnType<typeof city>) => l.value[at(33, 20)]!;
  assert.ok(city([]).value[at(6, 20)]! > bare);
  for (const kind of ['Garden', 'School', 'Shop', 'Monument']) assert.ok(worth(city([site(kind, 29, 19)])) > bare, kind);
  assert.ok(worth(city([], { stations: [{ x: 29, y: 19 }] })) > bare);
  for (const kind of ['Factory', 'Workshop or garage']) assert.ok(worth(city([site(kind, 29, 19)])) < bare, kind);
  assert.ok(city([], { rail: [MID] }).value[MID]! < bare);
});

test('every score is within 0 to 100, has a step, and its reasons add up to it', () => {
  const l = city([site('Factory', 20, 10), site('Garden', 24, 10), site('House', 27, 10), site('Hospital', 10, 28)], { road: [at(22, 14), at(23, 14)], stations: [{ x: 12, y: 12 }] });
  for (let i = 0; i < COLS * ROWS; i++) for (const [of, scale] of [[l.air, AIR], [l.value, VALUE]] as const) assert.ok(of[i]! >= 0 && of[i]! <= 100 && step(scale, of[i]!) >= 0);
  const i = at(33, 12), sum = (w: { by: number }[]) => w.reduce((a, b) => a + b.by, 0);
  assert.ok(Math.abs(l.air[i]! - 90 - sum(l.airWhy(i))) < 0.01 && Math.abs(l.value[i]! - 30 - sum(l.valueWhy(i))) < 0.01);
});

test('how many live well counts residents, not buildings', () => {
  const people = (residents: number) => ({ people: { residents, jobs: 0, serves: 0 } }), sites = [site('Power station', 20, 20, { design: 'power0' }), site('House', 21, 22, people(10)), site('Apartments', 45, 20, people(30))];
  assert.equal(wellOff(city(sites), sites, 'air'), 0.75);
  assert.equal(wellOff(city([]), [], 'air'), 1);
});

test('a workshop smokes while an agent works there, and now and then by itself, thinner', () => {
  const kiln = STACKS['compact-kiln']!, thick = Array.from({ length: 40 }, (_, seed) => Array.from({ length: 200 }, (_, k) => smoking(kiln, seed, Infinity, k * 30))).flat(), share = thick.filter(Boolean).length / thick.length;
  assert.ok(share > 0.08 && share < 0.16, `${share}`);
  assert.ok(Math.max(...thick) < 0.5);
  for (let k = 0; k < 50; k++) { assert.equal(smoking(kiln, k, LINGERS - 1, k * 50), 1); assert.equal(smoking(STACKS.power0!, k, Infinity, k * 50), 1); }
});
