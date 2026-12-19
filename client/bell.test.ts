import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextMode, titleFor } from './bell.ts';

test('the bell cycles off, sound, notify, then off again', () => {
  assert.equal(nextMode('off'), 'sound');
  assert.equal(nextMode('sound'), 'notify');
  assert.equal(nextMode('notify'), 'off');
});

test('with no hands up the title is left alone', () => {
  assert.equal(titleFor('Tiny Foremen', 0, true), 'Tiny Foremen');
  assert.equal(titleFor('Tiny Foremen', 0, false), 'Tiny Foremen');
});

test('with hands up the title blinks between two forms of the count', () => {
  assert.equal(titleFor('Tiny Foremen', 2, true), '✋ 2 waiting · Tiny Foremen');
  assert.equal(titleFor('Tiny Foremen', 2, false), '(2) Tiny Foremen');
});
