import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Registry } from './registry.ts';
import { openTown } from './town/saved.ts';

function tempDir(t: { after: (fn: () => void) => void }): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiny-foremen-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('started projects are still there after a restart, in order, with their last visit', (t) => {
  const dir = tempDir(t);
  const before = new Registry(dir);
  before.set('/p/b', 'started');
  before.set('/p/a', 'started');
  before.visit('/p/a', 123);
  const after = new Registry(dir);
  assert.deepEqual(after.folders(), ['/p/b', '/p/a']);
  assert.equal(after.visitedAt('/p/a'), 123);
  assert.equal(after.has('/p/c'), false);
});

test('a project can go back into the fog, be hidden, and be started again', (t) => {
  const dir = tempDir(t);
  const registry = new Registry(dir);
  registry.set('/p/a', 'started');
  registry.set('/p/a', 'hidden');
  assert.equal(registry.has('/p/a'), false);
  assert.equal(new Registry(dir).isHidden('/p/a'), true);
  registry.set('/p/a', 'fog');
  assert.equal(registry.isHidden('/p/a'), false);
  registry.set('/p/a', 'hidden');
  registry.set('/p/a', 'started');
  assert.equal(registry.isHidden('/p/a'), false);
  assert.equal(registry.has('/p/a'), true);
});

test('starting a project twice keeps its last visit', (t) => {
  const registry = new Registry(tempDir(t));
  registry.set('/p/a', 'started');
  registry.visit('/p/a', 5);
  registry.set('/p/a', 'started');
  assert.equal(registry.visitedAt('/p/a'), 5);
});

test('with no list yet, the towns saved before there was one count as started, if their folder is there', (t) => {
  const dir = tempDir(t), project = tempDir(t);
  const scan = () => ({ files: ['a.ts'], truncated: false });
  openTown(project, scan, dir);
  openTown('/no/such/folder', scan, dir);
  assert.deepEqual(new Registry(dir).folders(), [project]);
});

test('a city keeps the name it was given: after a restart, and after it was put away', (t) => {
  const dir = tempDir(t), registry = new Registry(dir);
  registry.set('/p/a', 'started'); registry.set('/p/b', 'started');
  registry.call('/p/a', '  River  town ');
  assert.equal(new Registry(dir).cityOf('/p/a'), 'River town');
  assert.equal(new Registry(dir).cityOf('/p/b'), undefined);
  registry.visit('/p/b', 5);
  registry.set('/p/a', 'fog');
  registry.set('/p/a', 'started');
  assert.equal(new Registry(dir).cityOf('/p/a'), 'River town');
});

test("an empty name, or the project's own, gives a city its project's name again", (t) => {
  const dir = tempDir(t), registry = new Registry(dir);
  registry.set('/p/a', 'started');
  for (const back of ['', '  ', 'a']) {
    registry.call('/p/a', 'Rivertown');
    registry.call('/p/a', back);
    assert.equal(new Registry(dir).cityOf('/p/a'), undefined);
  }
});

test('a page can write the name of a project in other ways; what is no project of ours is never looked up', (t) => {
  const dir = tempDir(t), project = tempDir(t), registry = new Registry(dir);
  registry.set(project, 'started');
  const ways = [project, project + path.sep, path.join(project, 'src') + path.sep + '..', ...process.platform === 'win32' ? [project.toUpperCase(), project.replaceAll('\\', '/')] : []];
  for (const way of ways) assert.equal(registry.named(way), project, way);
  t.mock.method(fs.realpathSync, 'native', () => assert.fail('looked up'));
  t.mock.method(fs, 'realpathSync', () => assert.fail('looked up'));
  for (const other of ['\\\\elsewhere.example\\share', path.dirname(project), 'relative']) assert.equal(registry.named(other), other);
});
