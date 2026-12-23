import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridged, crowded, developed, small } from '../../scripts/migration/fixtures.ts';
import { rebuild } from '../../server/city/rebuild/rebuild.ts';
import { support } from '../../server/city/support.ts';
import { viewOf } from '../../server/city/view.ts';
import { booksOf, COSTS, dayOf, INCOME, opening, perEdit } from './money.ts';

const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

test('a city of any size has something left at the end of the day, and its day adds up', () => {
  for (const make of [small, developed, bridged, crowded]) {
    const town = make(), { plan, city } = rebuild(town), books = booksOf(viewOf(plan, support(plan, city).city, town)), day = dayOf(books, 24);
    assert.ok(sum(books.income) > sum(books.costs), make.name);
    assert.ok(perEdit(books) >= 10 && perEdit(books) % 10 === 0);
    assert.ok(Math.abs(day.income - sum(books.income)) < 5 && Math.abs(day.costs - sum(books.costs)) < 5, 'all of it by midnight');
    assert.deepEqual([dayOf(books, 0).income, dayOf(books, 0).costs], [0, 0]);
    let was = dayOf(books, 0);
    for (let h = 0.25; h <= 24; h += 0.25) {
      const now = dayOf(books, h);
      for (const k of [...INCOME, ...COSTS]) assert.ok(now.rows[k] >= was.rows[k], `${k} only goes up, ${h}`);
      assert.equal(now.income, INCOME.reduce((n, k) => n + now.rows[k], 0));
      assert.equal(now.costs, COSTS.reduce((n, k) => n + now.rows[k], 0));
      was = now;
    }
  }
});

test('an edit always adds something, and no edits means no savings', () => {
  const poor = { income: { homes: 0, shops: 0, industry: 0, trade: 0 }, costs: { transport: 900, care: 0, schools: 0, power: 0, upkeep: 0 } };
  assert.equal(perEdit(poor), 10);
  assert.equal(opening(poor, 0), 0);
  assert.equal(opening(poor, 7), 35);
});
