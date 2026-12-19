import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isIgnored, MAX_FILES, scanProject } from './scan.ts';

test('isIgnored: a folder ends in /, anything else is one file', () => {
  const ignored = ['client/public/art/', 'notes.md'];
  assert.equal(isIgnored('client/public/art/kenney/a.png', ignored), true);
  assert.equal(isIgnored('notes.md', ignored), true);
  assert.equal(isIgnored('client/public/artwork.png', ignored), false);
  assert.equal(isIgnored('docs/notes.md', ignored), false);
});

test('.tinyforemenignore leaves its paths out of the scan', () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'tiny-foremen-scan-'));
  try {
    for (const file of ['src/a.ts', 'art/x.png', 'art/deep/y.png', 'notes.md', 'README.md']) {
      fs.mkdirSync(path.dirname(path.join(project, file)), { recursive: true });
      fs.writeFileSync(path.join(project, file), 'x');
    }
    fs.writeFileSync(path.join(project, '.tinyforemenignore'), '# not part of the town\n./art/\nnotes.md   # old\n\n');
    assert.deepEqual(scanProject(project).files, ['.tinyforemenignore', 'README.md', 'src/a.ts']); // the ignore file is a project file too
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});

test('too many files: the town is marked truncated, and ignored folders never use up the limit', () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'tiny-foremen-scan-'));
  try {
    fs.mkdirSync(path.join(project, 'big'));
    for (let i = 0; i <= MAX_FILES; i++) fs.writeFileSync(path.join(project, 'big', `${i}.png`), '');
    fs.mkdirSync(path.join(project, 'src'));
    fs.writeFileSync(path.join(project, 'src', 'a.ts'), '');

    const full = scanProject(project);
    assert.equal(full.files.length, MAX_FILES);
    assert.equal(full.truncated, true);

    fs.writeFileSync(path.join(project, '.tinyforemenignore'), 'big/\n');
    assert.deepEqual(scanProject(project), { files: ['.tinyforemenignore', 'src/a.ts'], truncated: false });
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});

test('a folder we may not read is left out, and the rest still shows', () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'tiny-foremen-scan-'));
  const secret = path.join(project, 'secret');
  try {
    fs.writeFileSync(path.join(project, 'a.ts'), 'x');
    fs.mkdirSync(secret);
    fs.chmodSync(secret, 0o000);
    assert.deepEqual(scanProject(project).files, ['a.ts']);
  } finally {
    fs.chmodSync(secret, 0o700);
    fs.rmSync(project, { recursive: true, force: true });
  }
});
