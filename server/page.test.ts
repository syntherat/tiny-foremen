import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { fileFor, serveFiles } from './page.ts';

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

test('files go packed to the phone, and it may keep what has a version', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiny-foremen-page-')), code = 'x'.repeat(5000);
  for (const [f, text] of Object.entries({ 'one/index.html': code, 'one/assets/app-1.js': code, 'two/art/a.json': code, 'two/art/a.webp': code })) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); }
  const server = http.createServer(serveFiles([path.join(dir, 'one'), path.join(dir, 'two')])).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const get = (at: string, host = 'computer.example.ts.net') => new Promise<{ head: http.IncomingHttpHeaders; status: number; body: Buffer }>((done, fail) => {
    http.get({ host: '127.0.0.1', port: (server.address() as AddressInfo).port, path: at, headers: { host, 'accept-encoding': 'gzip, deflate' }, agent: false }, res => { const all: Buffer[] = []; res.on('data', d => all.push(d)); res.on('end', () => done({ head: res.headers, status: res.statusCode!, body: Buffer.concat(all) })); }).on('error', fail);
  });
  try {
    for (const [at, packed, stays] of [['/', true, false], ['/assets/app-1.js', true, true], ['/art/~abc123/a.json', true, true], ['/art/~abc123/a.webp', false, true], ['/art/a.json', true, false]] as const) {
      const { head, body } = await get(at);
      assert.equal(head['content-encoding'], packed ? 'gzip' : undefined, at);
      assert.equal(String(packed ? gunzipSync(body) : body), code, at);
      assert.equal(/immutable/.test(head['cache-control']!), stays, at);
      assert.equal((await get(at, 'localhost:4000')).head['content-encoding'], undefined, 'not on this computer');
    }
    assert.equal((await get('/art/~abc123/../../private')).status, 404);
    const both = await get('/art/~abc123/many?a.webp,a.json');
    assert.deepEqual([both.head['art-sizes'], String(both.body)], ['5000,5000', code + code]);
    for (const bad of ['a.webp,b.webp', '', '..%2F..%2F..%2Fx']) assert.equal((await get('/art/~abc123/many?' + bad)).status, 404, bad);
  } finally { server.close(); fs.rmSync(dir, { recursive: true }); }
});
