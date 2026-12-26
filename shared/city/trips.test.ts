import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Lanes, Path } from './lanes.ts';
import { Trips } from './trips.ts';

// Pieces of lane from gate to gate, each so many tiles long, on the biggest streets (which cost no more than that).
const lanes = (list: [from: string, to: string, long: number, more?: Partial<Path>][]) => {
  const paths = new Map(list.map(([from, to, long, more]) => [from + to, { key: from + to, from, to, long, turn: 0, kind: 'street', level: 4, ...more } as Path]));
  return { of: { paths } as unknown as Lanes, at: (key: string) => paths.get(key)! };
};

test('how far it is: the shortest way, and nothing where none leads', () => {
  const { of, at } = lanes([['a', 'b', 3], ['b', 'c', 3], ['c', 'd', 3], ['a', 'c', 20], ['d', 'e', 3], ['x', 'y', 3]]), far = new Trips(of).to(at('de'), [at('de')]);
  assert.deepEqual(['de', 'cd', 'bc', 'ab', 'ac'].map(k => far.get(at(k))), [0, 3, 6, 9, 23]);
  assert.equal(far.get(at('xy')), undefined);
  assert.ok(!far.has(at('xy')) && far.has(at('ab')));
});

test('turns, dead ends and small streets cost more, and so does what somebody would rather avoid', () => {
  const { of, at } = lanes([['a', 'b', 3, { turn: 1 }], ['b', 'c', 3, { kind: 'back' }], ['c', 'd', 10, { level: 2 }], ['d', 'e', 3]]), far = new Trips(of).to(at('de'), [at('de')]);
  assert.deepEqual(['cd', 'bc', 'ab'].map(k => far.get(at(k))), [13, 30, 35]);
  assert.equal(new Trips(of, p => p.key === 'cd' ? 5 : 0).to(at('de'), [at('de')]).get(at('cd')), 18);
});

test('the nearest of several ends, and a piece of another city is nowhere', () => {
  const { of, at } = lanes([['a', 'b', 3], ['b', 'c', 3], ['c', 'd', 3]]), trips = new Trips(of), place = {}, far = trips.to(place, [at('cd'), at('bc')]);
  assert.equal(far.get(at('ab')), 3);
  assert.equal(trips.to(place, []), far, 'worked out once');
  assert.equal(far.get({ ...at('ab') }), undefined);
});
