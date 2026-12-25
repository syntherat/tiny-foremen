import assert from 'node:assert/strict';
import test from 'node:test';
import { behind, older } from './version.ts';

test('which version came first', () => {
  for (const [a, b] of [['0.1.0', '0.2.0'], ['0.9.0', '0.10.0'], ['0.9.9', '1.0.0'], ['v1.2.3', '1.2.4']] as const) {
    assert.equal(older(a, b), true, `${a} ${b}`);
    assert.equal(older(b, a), false, `${b} ${a}`);
  }
  for (const [a, b] of [['1.0.0', '1.0.0'], ['', '1.0.0'], ['1.0.0', 'latest'], ['1.0', '2.0']] as const) assert.equal(older(a, b), false, `${a} ${b}`);
});

test('a server that does not say its version is from before', () => {
  assert.ok(behind({ ok: true }, '0.2.0'));
  assert.ok(behind({ ok: true, version: '0.1.0', agents: 0 }, '0.2.0'));
  assert.ok(!behind({ ok: true, version: '0.2.0' }, '0.2.0'));
  assert.ok(!behind({ ok: true, version: '0.3.0' }, '0.2.0')); // another editor has a newer one: never back
});
