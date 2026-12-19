import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextMode, titleFor } from './bell.ts';

test('the bell cycles off, sound, notify, then off again', () => {
  assert.equal(nextMode('off'), 'sound');
  assert.equal(nextMode('sound'), 'notify');
  assert.equal(nextMode('notify'), 'off');
});

test('with no hands up the title is left alone', () => {
  assert.equal(titleFor('Agent World', 0, true), 'Agent World');
  assert.equal(titleFor('Agent World', 0, false), 'Agent World');
});

test('with hands up the title blinks between two forms of the count', () => {
  assert.equal(titleFor('Agent World', 2, true), '✋ 2 waiting · Agent World');
  assert.equal(titleFor('Agent World', 2, false), '(2) Agent World');
});
