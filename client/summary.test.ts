import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SessionTracker, summaryLines, duration } from './summary.ts';
import type { WorldEvent } from '../shared/events.ts';

let clock = 0;
const ev = (kind: WorldEvent['kind'], extra: Partial<WorldEvent> = {}): WorldEvent =>
  ({ kind, project: '/p', sessionId: 's', agentId: 'main', agentType: 'main', time: (clock += 60_000), ...extra });

test('counts what a session did, and finishing forgets it', () => {
  const t = new SessionTracker();
  t.record(ev('enter'));
  t.record(ev('read', { file: 'a.ts' }));
  t.record(ev('read', { file: 'a.ts' })); // the same file twice: one file read
  t.record(ev('edit', { file: 'b.ts' }));
  t.record(ev('done'));
  t.record(ev('test', { command: 'npm test' }));
  t.record(ev('done', { ok: false }));
  t.record(ev('test', { command: 'npm test' }));
  t.record(ev('done', { ok: true }));
  t.record(ev('build', { command: 'npm install' }));
  t.record(ev('done'));
  t.record(ev('research', { command: 'q' }));
  t.record(ev('enter', { agentId: 'x1', agentType: 'Explore' }));
  t.record(ev('enter', { agentId: 'x2', agentType: 'Explore' }));
  t.record(ev('ask'));
  t.built(['b.ts', 'c.ts']);
  const s = t.finish('s')!;
  assert.equal(s.read.size, 1);
  assert.equal(s.edited.size, 1);
  assert.deepEqual(s.tests, { passed: 1, failed: 1 });
  assert.deepEqual(s.builds, { passed: 1, failed: 0 });
  assert.equal(s.failed, 1);
  assert.equal(s.buildingsBuilt, 1);
  assert.equal(s.partial, false);
  assert.equal(duration(s), '14 min');
  assert.deepEqual(summaryLines(s), [
    '📖 read 1 file', '🔨 edited 1 file', '🏗️ built 1 building', '🧪 test runs: 1 passed, 1 failed',
    '🐑 installs and builds: 1 passed', '⚓ 1 web search or fetch', '👥 helpers: Explore x2', '✋ asked your OK 1 time',
    '❌ 1 tool call failed',
  ]);
  assert.equal(t.finish('s'), undefined);
});

test('a session we only saw from partway is marked so', () => {
  const t = new SessionTracker();
  t.record(ev('read', { file: 'a.ts' })); // no enter first: the page opened mid-session
  assert.equal(t.finish('s')!.partial, true);
  t.record(ev('enter'), true); // caught up from a snapshot
  assert.equal(t.finish('s')!.partial, true);
});
