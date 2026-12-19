import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffStat } from './diff.ts';

test('Edit: one line changed inside a 5-line snippet is +1 / -1', () => {
  const oldText = 'a\nb\nc\nd\ne';
  const newText = 'a\nb\nC\nd\ne';
  assert.deepEqual(diffStat('Edit', { old_string: oldText, new_string: newText }), { added: 1, removed: 1 });
});

test('Edit: inserted lines count only as added', () => {
  const stat = diffStat('Edit', { old_string: 'a\nb', new_string: 'a\nx\ny\nb' });
  assert.deepEqual(stat, { added: 2, removed: 0 });
});

test('Edit: deleted lines count only as removed', () => {
  const stat = diffStat('Edit', { old_string: 'a\nx\ny\nz\nb', new_string: 'a\nb' });
  assert.deepEqual(stat, { added: 0, removed: 3 });
});

test('Edit: replacing with empty text removes every line', () => {
  assert.deepEqual(diffStat('Edit', { old_string: 'a\nb\n', new_string: '' }), { added: 0, removed: 2 });
});

test('Edit: shared lines are not counted twice when prefix and suffix overlap', () => {
  // 'a' could match as both prefix and suffix; it must only be stripped once.
  assert.deepEqual(diffStat('Edit', { old_string: 'a', new_string: 'a\na' }), { added: 1, removed: 0 });
  assert.deepEqual(diffStat('Edit', { old_string: 'a\na\na', new_string: 'a' }), { added: 0, removed: 2 });
});

test('Edit: identical text is +0 / -0', () => {
  assert.deepEqual(diffStat('Edit', { old_string: 'a\nb', new_string: 'a\nb' }), { added: 0, removed: 0 });
});

test('Edit: replace_all still counts the change once', () => {
  const stat = diffStat('Edit', { old_string: 'foo', new_string: 'bar', replace_all: true });
  assert.deepEqual(stat, { added: 1, removed: 1 });
});

test('Edit: missing or non-string fields give undefined', () => {
  assert.equal(diffStat('Edit', { new_string: 'x' }), undefined);
  assert.equal(diffStat('Edit', { old_string: 'x' }), undefined);
  assert.equal(diffStat('Edit', { old_string: 1, new_string: 'x' }), undefined);
});

test('MultiEdit sums its edits', () => {
  const stat = diffStat('MultiEdit', {
    edits: [
      { old_string: 'a\nb\nc', new_string: 'a\nB\nc' },
      { old_string: 'x', new_string: 'x\ny\nz' },
    ],
  });
  assert.deepEqual(stat, { added: 3, removed: 1 });
});

test('MultiEdit with no edits is +0 / -0', () => {
  assert.deepEqual(diffStat('MultiEdit', { edits: [] }), { added: 0, removed: 0 });
});

test('MultiEdit with a bad edit or no edits array gives undefined', () => {
  assert.equal(diffStat('MultiEdit', {}), undefined);
  assert.equal(diffStat('MultiEdit', { edits: [{ old_string: 'a' }] }), undefined);
  assert.equal(diffStat('MultiEdit', { edits: [null] }), undefined);
});

test('Write counts every line as added', () => {
  assert.deepEqual(diffStat('Write', { content: 'a\nb\nc\n' }), { added: 3, removed: 0 });
  assert.deepEqual(diffStat('Write', { content: 'a\nb\nc' }), { added: 3, removed: 0 });
  assert.deepEqual(diffStat('Write', { content: '' }), { added: 0, removed: 0 });
  assert.deepEqual(diffStat('Write', { content: '\n' }), { added: 1, removed: 0 });
  assert.equal(diffStat('Write', {}), undefined);
});

test('NotebookEdit counts the new cell source; delete gives undefined', () => {
  assert.deepEqual(diffStat('NotebookEdit', { new_source: 'x = 1\nprint(x)' }), { added: 2, removed: 0 });
  assert.deepEqual(
    diffStat('NotebookEdit', { new_source: 'x', edit_mode: 'insert' }),
    { added: 1, removed: 0 },
  );
  assert.equal(diffStat('NotebookEdit', { new_source: '', edit_mode: 'delete' }), undefined);
  assert.equal(diffStat('NotebookEdit', {}), undefined);
});

test('other tools give undefined', () => {
  assert.equal(diffStat('Read', { file_path: '/a' }), undefined);
  assert.equal(diffStat('Bash', { command: 'ls' }), undefined);
});
