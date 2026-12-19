import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileFor } from './page.ts';

test('the built page: its own files, and nothing outside its folder', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tiny-foremen-page-'));
  const dir = path.join(root, 'client');
  try {
    fs.mkdirSync(path.join(dir, 'art'), { recursive: true });
    fs.mkdirSync(path.join(root, 'client-private'));
    for (const file of ['client/index.html', 'client/art/a b.png', 'private.txt', 'client-private/x.txt']) fs.writeFileSync(path.join(root, file), '');

    assert.equal(fileFor(dir, '/'), path.join(dir, 'index.html'));
    assert.equal(fileFor(dir, '/?project=%2Fa%2Fb'), path.join(dir, 'index.html'));
    assert.equal(fileFor(dir, '/art/a%20b.png'), path.join(dir, 'art', 'a b.png'));
    for (const url of ['/art', '/nope.js', '/../private.txt', '/%2e%2e/private.txt', '/..%2fclient-private/x.txt', '/%', '/%00']) {
      assert.equal(fileFor(dir, url), undefined, url);
    }
  } finally {
    fs.rmSync(root, { recursive: true });
  }
});
