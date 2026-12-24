import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inOrder } from './inOrder.ts';

let seed = 7;
const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
type One = { _depth: number; id: number };
const sorted = (list: One[]) => [...list].sort((a, b) => a._depth - b._depth);

test('a few moved ones end up where a stable sort would put them', () => {
  for (let round = 0; round < 400; round++) {
    const n = 1 + Math.floor(luck() * 300);
    const list: One[] = sorted(Array.from({ length: n }, (_, id) => ({ _depth: Math.floor(luck() * 40), id })));
    for (let moved = Math.floor(luck() * 12); moved > 0; moved--) list[Math.floor(luck() * n)]!._depth = Math.floor(luck() * 44) - 2;
    if (round % 5 === 0) list.push(...Array.from({ length: 20 }, (_, id) => ({ _depth: luck() * 40, id: 1000 + id })));
    const want = sorted(list).map(o => o.id);
    inOrder(list);
    assert.deepEqual(list.map(o => o.id), want);
  }
});

test('any order at all, an empty list and one in order already', () => {
  for (const n of [0, 1, 2, 50, 3000]) {
    const list: One[] = Array.from({ length: n }, (_, id) => ({ _depth: Math.floor(luck() * 100), id })), want = sorted(list).map(o => o.id);
    inOrder(list);
    assert.deepEqual(list.map(o => o.id), want);
    inOrder(list);
    assert.deepEqual(list.map(o => o.id), want);
  }
});
