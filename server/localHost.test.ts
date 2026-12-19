import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isLocalHost } from './localHost.ts';

test('this computer, with or without a port', () => {
  for (const host of ['127.0.0.1:4000', 'localhost:5000', 'LOCALHOST', '127.0.0.1', '[::1]:4000']) assert.ok(isLocalHost(host), host);
});

test('any other name is refused', () => {
  for (const host of ['evil.example', 'evil.example:4000', '127.0.0.1.evil.example:4000', 'localhost.evil.example', '', undefined]) {
    assert.ok(!isLocalHost(host), String(host));
  }
});
