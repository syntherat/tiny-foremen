import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardsOf, type Person } from './crewCards.ts';

const person = (key: string, more: Partial<Person> = {}): Person => ({ key, name: 'Nova', colour: '#e0452f', tone: 'plain', text: 'a.ts', ...more });

test('a card for each session, not for its helpers, those you can type to first', () => {
  const cards = cardsOf([person('one:main'), person('one:helper'), person('two:main')], [{ id: 'two', title: 'Paint the door' }]);
  assert.deepEqual(cards.map(c => [c.id, c.here, c.title]), [['two', true, 'Paint the door'], ['one', false, 'a.ts']]);
});

test('its card says how it is', () => {
  const state = (p: Partial<Person>, ended?: number) => cardsOf([person('one:main', p)], ended === undefined ? [] : [{ id: 'one', title: '', ended }])[0]!.state;
  assert.equal(state({}), 'works');
  assert.equal(state({ tone: 'hand' }), 'asks');
  assert.equal(state({ text: '💤 your turn' }), 'ready');
  assert.equal(state({ text: 'arrived' }), 'ready', 'it waits for its first job');
  assert.equal(state({ tone: 'hand' }, 0), 'ended');
});

test('a terminal has a card before its agent is in the city, and after it left', () => {
  assert.deepEqual(cardsOf([], [{ id: 'one', title: '' }, { id: 'two', title: 'x', ended: 1 }]).map(c => [c.id, c.name, c.state]), [['one', 'New agent', 'ready'], ['two', 'Agent', 'ended']]);
});
