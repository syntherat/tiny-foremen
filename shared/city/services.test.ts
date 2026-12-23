import assert from 'node:assert/strict';
import test from 'node:test';
import { capacityOf } from './capacity.ts';
import { reached, servicesOf, stateOf } from './services.ts';
import type { ViewSite } from './view.ts';

// One long street through three districts of 80 cells each, with houses along it; the third district's street hangs loose.
const cols = 240, rows = 6, district = Int16Array.from({ length: cols * rows }, (_, i) => Math.floor(i % cols / 80)), road = new Uint8Array(cols * rows).fill(1, 3 * cols, 4 * cols);
const built = Array.from({ length: cols }, (_, x) => 3 * cols + x).filter((_, x) => x !== 160);
const site = (kind: string, x: number, extra: Partial<ViewSite> = {}): ViewSite => {
  const { residents, jobs, serves } = capacityOf(kind, 6, 2);
  return { id: kind + x, use: 'support', design: '', name: kind, kind, rect: { x, y: 0, w: 2, h: 3 }, front: 'S', door: 3 * cols + x, level: 2, people: { residents, jobs, serves }, ...extra };
};
const homes = [10, 20, 30, 90, 100, 110, 170, 180, 190].map(x => site('Apartments', x)), hall = site('City hall', 2, { folders: [{ path: '', level: 1, edits: 1, files: 1 }] });
const view = (more: ViewSite[] = []) => ({ cols, district, levels: [0, 0, 0], road, streets: { built, upgrades: {} }, townLevel: 2, sites: [hall, ...homes, ...more] });

test('without a station nothing is said about it; with one, how long the drive takes, and where no street leads', () => {
  assert.equal(stateOf(servicesOf(view()).districts.get(0)!, 'fire'), undefined);
  const s = servicesOf(view([site('Fire station', 5)])), [a, b, c] = [0, 1, 2].map(d => s.districts.get(d)!);
  assert.equal(stateOf(a!, 'fire'), 'good');
  assert.equal(stateOf(b!, 'fire'), 'part');
  assert.equal(c!.fire, Infinity);
  assert.equal(stateOf(c!, 'fire'), 'none');
  assert.equal(a!.police, undefined);
  const share = reached(s, 'fire', 'good', 'part');
  assert.ok(share > 0.6 && share < 0.7, String(share));
});

test('works fill the districts near them first, and end the need', () => {
  const people = homes.reduce((n, h) => n + h.people!.residents, 0), before = servicesOf(view()), after = servicesOf(view([site('Water works', 40)]));
  assert.equal([...before.districts.values()].reduce((n, d) => n + d.residents, 0), people);
  assert.ok(before.totals.water.gets < before.totals.water.uses);
  assert.ok(before.needs.some(n => n.need === 'water') && !after.needs.some(n => n.need === 'water'));
  assert.ok([...after.districts.values()].every(d => stateOf(d, 'water') === 'good'));
});

test('an empty city has no districts to colour', () => {
  assert.equal(servicesOf({ ...view(), sites: [] }).districts.size, 0);
});
