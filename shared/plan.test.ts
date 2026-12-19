import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PlanBook, planChangeOf, progressOf } from './plan.ts';

const UPDATE_PLAN = 'mcp__ccd_turn__update_plan';

test('TodoWrite replaces the list; items gone without being done are dropped', () => {
  const book = new PlanBook();
  book.apply('s', planChangeOf('TodoWrite', { todos: [{ content: 'a', status: 'completed' }, { content: 'b', status: 'pending' }] }));
  const after = book.apply('s', planChangeOf('TodoWrite', { todos: [{ content: 'c', status: 'in_progress' }] }));
  assert.deepEqual(after, [{ text: 'c', status: 'in_progress' }, { text: 'b', status: 'dropped' }]);
  // Dropped ones last only until the next new list.
  assert.deepEqual(book.apply('s', planChangeOf('TodoWrite', { todos: [{ content: 'c', status: 'completed' }] })), [{ text: 'c', status: 'completed' }]);
});

test('update_plan: a whole list, then steps on', () => {
  const book = new PlanBook();
  book.apply('s', planChangeOf(UPDATE_PLAN, { items: [
    { content: 'one', status: 'in_progress' }, { content: 'two', status: 'pending' }, { content: 'three', status: 'pending' },
  ] }));
  const advanced = book.apply('s', planChangeOf(UPDATE_PLAN, { advance: true }));
  assert.deepEqual(advanced.map((t) => t.status), ['completed', 'in_progress', 'pending']);
  const jumped = book.apply('s', planChangeOf(UPDATE_PLAN, { done: [2], start: 3 }));
  assert.deepEqual(jumped.map((t) => t.status), ['completed', 'completed', 'in_progress']);
  assert.deepEqual(progressOf(jumped), { done: 2, total: 3 });
});

test('update_plan: starting out of order puts the current one back', () => {
  const book = new PlanBook();
  book.apply('s', planChangeOf(UPDATE_PLAN, { items: [{ content: 'a', status: 'in_progress' }, { content: 'b', status: 'pending' }] }));
  assert.deepEqual(book.apply('s', planChangeOf(UPDATE_PLAN, { start: 2 })).map((t) => t.status), ['pending', 'in_progress']);
});

test('TaskCreate and TaskUpdate: one item at a time, by id', () => {
  const book = new PlanBook();
  book.apply('s', planChangeOf('TaskCreate', { subject: 'write it', description: 'd' }));
  book.apply('s', planChangeOf('TaskCreate', { subject: 'test it' }));
  book.apply('s', planChangeOf('TaskUpdate', { taskId: '1', status: 'completed' }));
  const after = book.apply('s', planChangeOf('TaskUpdate', { taskId: '2', status: 'deleted' }));
  assert.deepEqual(after, [{ text: 'write it', status: 'completed' }, { text: 'test it', status: 'dropped' }]);
  assert.deepEqual(progressOf(after), { done: 1, total: 1 });
});

test('sessions keep their own lists; unknown input changes nothing', () => {
  const book = new PlanBook();
  book.apply('a', planChangeOf('TodoWrite', { todos: [{ content: 'x', status: 'pending' }] }));
  assert.deepEqual(book.apply('b', planChangeOf('TodoWrite', {})), []);
  assert.equal(book.apply('a', undefined).length, 1);
  book.forget('a');
  assert.deepEqual(book.apply('a', undefined), []);
});
