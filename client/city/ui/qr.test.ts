import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { qr } from './qr.ts';

// These codes, one of each kind of size, were read back right by the reader in macOS. A change to them has to be tried with a reader again.
test('a QR code says its text', () => {
  const made = (n: number) => { const rows = qr(('http://computer.example.ts.net:4000/#key=' + 'abcDEF012-_'.repeat(90)).slice(0, n)); return [rows.length, createHash('sha256').update(rows.map(r => r.map(Number).join('')).join()).digest('hex').slice(0, 12)]; };
  assert.deepEqual([17, 40, 154, 230, 271, 458, 858].map(made), [[21, '5a17477298a3'], [29, 'e113d4029a27'], [45, '25c32bcf7508'], [53, '8d8f826a078d'], [57, '1226d1c8d296'], [73, 'a2f5ad89e982'], [97, 'ec5dcf8a6880']]);
  assert.throws(() => qr('x'.repeat(900)), /too long/);
});
