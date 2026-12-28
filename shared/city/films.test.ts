import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOARD, BULBS, bulbOn, FRONTS, showing } from './films.ts';
import { catalogue } from './catalogue.ts';

test('every cinema has a front for a film, on its own plot', () => {
  const all = catalogue.filter(d => d.kind === 'Theatre'); assert.equal(all.length, 3);
  for (const d of all) {
    const f = FRONTS[d.id]; assert.ok(f, d.id);
    assert.ok(f.carpet[1] < f.carpet[2] && f.carpet[2] <= d.depth / 2, d.id + ': the carpet ends at the street');
    assert.ok(Math.abs(f.board[0]) + BOARD.w / 2 < d.width / 2 && f.board[2] < d.depth / 2, d.id + ': the board is over its own land');
    if (f.posts) assert.ok(f.board[1] > 0.4, d.id + ': people walk under it');
  }
});

test('it is lit from half an hour before a film till its end, and for nothing else', () => {
  const starts = 1e12, ends = starts + 2 * 36e5, film = { kind: 'film' as const, starts, ends }, min = 6e4;
  assert.equal(showing(film, starts - 31 * min), 0); assert.equal(showing(film, starts - 20 * min), 1);
  assert.equal(showing(film, starts + 60 * min), 1); assert.equal(showing(film, ends), 0); assert.equal(showing(film, ends + min), 0);
  assert.equal(showing({ ...film, kind: 'match' }, starts), 0);
});

test('the lamps go once round the board, and a third of them is out', () => {
  assert.equal(BULBS.length % 3, 0, 'no two dark ones meet');
  for (const [x, y] of BULBS) assert.ok(Math.abs(Math.abs(x) - BOARD.w / 2) < 1e-9 || Math.abs(Math.abs(y) - BOARD.h / 2) < 1e-9);
  for (const t of [0, 0.3, 7.7]) assert.equal(BULBS.filter((_, i) => !bulbOn(i, t)).length, BULBS.length / 3);
  assert.notEqual(bulbOn(0, 0), bulbOn(0, 0.2));
});
