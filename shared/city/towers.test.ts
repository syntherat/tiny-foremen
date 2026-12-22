import assert from 'node:assert/strict';
import { test } from 'node:test';
import { outFrom, towerOf, TOWERS } from './towers.ts';

const centres = [{ cell: { x: 50, y: 50 }, size: 1 }, { cell: { x: 150, y: 50 }, size: 0.3 }];
const at = (x: number, more = {}) => ({ kind: 'Office', w: 1, d: 1, level: 0, zone: 'downtown', x, y: 50, door: x * 7, ...more });
const rank = (t?: { id: string }) => !t ? 0 : t.id.includes('-mid-') ? 1 : 2;

test('buildings round a centre grow taller with work, the nearest first, and never shrink', () => {
  for (let x = 50; x < 75; x++) for (const level of [0, 2, 4]) {
    let had = 0;
    for (let edits = 0; edits <= 20000; edits += 100) {
      const now = rank(towerOf(at(x, { level }), centres, edits, 5));
      assert.ok(now >= had);
      had = now;
    }
    assert.equal(had > 0, outFrom(x, 50, centres) <= 1);
  }
  assert.equal(towerOf(at(50), centres, 500, 5), undefined, 'a young city has none');
  assert.ok(towerOf(at(52), centres, 900, 5) && !towerOf(at(66), centres, 900, 5));
});

test('villages, farms, works and big buildings keep their look', () => {
  for (const zone of ['village', 'farmland', 'industrial']) assert.equal(towerOf(at(50, { zone }), centres, 1e5, 5), undefined);
  assert.equal(towerOf(at(50, { w: 3, d: 3 }), centres, 1e5, 5), undefined);
  assert.equal(towerOf(at(50, { kind: 'School', w: 3, d: 2 }), centres, 1e5, 5), undefined);
});

test('every tower has its own name, and is as big as its plot', () => {
  assert.equal(new Set(TOWERS.map(t => t.id)).size, TOWERS.length);
  for (const t of TOWERS) {
    const got = towerOf(at(50, { kind: t.family === 'office' ? 'Office' : 'Apartments', w: t.w, d: t.d }), centres, 1e5, 5)!;
    assert.ok(TOWERS.some(q => q.id === got.id && q.w === t.w && q.d === t.d && q.family === t.family));
  }
});
