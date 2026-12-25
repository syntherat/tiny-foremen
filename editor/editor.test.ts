import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { frame } from './frame.ts';
import { inside } from './inside.ts';

test('only what is in the project can be shown', () => {
  const top = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'editor-'))), project = path.join(top, 'project');
  try {
    fs.mkdirSync(path.join(project, 'src', '..odd'), { recursive: true });
    fs.writeFileSync(path.join(top, 'secret'), 'x');
    fs.symlinkSync(path.join(top, 'secret'), path.join(project, 'link'));
    assert.equal(inside(project, 'src'), path.join(project, 'src'));
    assert.equal(inside(project, '.'), project);
    assert.equal(inside(path.join(project, 'src'), '..odd'), path.join(project, 'src', '..odd'));
    for (const bad of ['..', '../secret', path.join(top, 'secret'), 'link', 'gone', 'src/../../secret']) assert.equal(inside(project, bad), undefined, bad);
  } finally { fs.rmSync(top, { recursive: true, force: true }); }
});

test('the tab shows the city and nothing else', () => {
  const page = frame('http://127.0.0.1:4000/?project=%2Fa&editor&x="><script>#key=k');
  assert.match(page, /frame-src http:\/\/127\.0\.0\.1:4000;/);
  assert.match(page, /default-src 'none'/);
  assert.ok(!page.includes('"><script>#'));
  assert.notEqual(/nonce-([^']+)/.exec(page)![1], /nonce-([^']+)/.exec(frame('http://127.0.0.1:4000/'))![1]);
});
