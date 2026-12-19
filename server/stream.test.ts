import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forProject, projectOf } from './stream.ts';
import type { WorldEvent } from '../shared/events.ts';

const ev = (project: string, file?: string): WorldEvent =>
  ({ kind: 'read', project, sessionId: 's', agentId: 'main', agentType: 'main', time: 0, file });

test('same project: file unchanged', () => {
  assert.equal(forProject(ev('/no/such/repo', 'src/a.ts'), '/no/such/repo')?.file, 'src/a.ts');
});

test('session started in a subfolder: file gets the subfolder prefix', () => {
  const e = forProject(ev('/no/such/repo/server', 'main.ts'), '/no/such/repo');
  assert.equal(e?.file, 'server/main.ts');
  assert.equal(e?.project, '/no/such/repo');
});

test('another project: dropped', () => {
  assert.equal(forProject(ev('/no/such/other', 'a.ts'), '/no/such/repo'), null);
  assert.equal(forProject(ev('/no/such/repo-two', 'a.ts'), '/no/such/repo'), null);
});

test('no file stays no file', () => {
  assert.equal(forProject(ev('/no/such/repo/server'), '/no/such/repo')?.file, undefined);
});

test('projectOf: the deepest known project that holds the folder', () => {
  const known = ['/no/such/repo', '/no/such/repo/packages/app', '/no/such/other'];
  assert.equal(projectOf(known, '/no/such/repo/server'), '/no/such/repo');
  assert.equal(projectOf(known, '/no/such/repo/packages/app/src'), '/no/such/repo/packages/app');
  assert.equal(projectOf(known, '/no/such/other'), '/no/such/other');
  assert.equal(projectOf(known, '/no/such/repo-two'), null);
});
