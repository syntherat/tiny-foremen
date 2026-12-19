import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WorldEvent, WorldEventKind } from './events.ts';
import { FAILS_IN_A_ROW, SLOW_MS, StuckWatch } from './stuck.ts';

const ev = (kind: WorldEventKind, time = 0, extra: Partial<WorldEvent> = {}): WorldEvent => ({
  kind, project: '/p', sessionId: 's', agentId: 'main', agentType: 'main', time, ...extra,
});
const fail = (time = 0) => ev('done', time, { ok: false });

test('an unknown worker is not stuck', () => {
  assert.equal(new StuckWatch().reason('nobody', 1e12), null);
});

test('constants', () => {
  assert.equal(FAILS_IN_A_ROW, 3);
  assert.equal(SLOW_MS, 180_000);
});

test('three failures in a row: failing', () => {
  const w = new StuckWatch();
  w.record('a', ev('enter'));
  for (let i = 0; i < FAILS_IN_A_ROW - 1; i++) {
    w.record('a', ev('run'));
    w.record('a', fail());
    assert.equal(w.reason('a', 0), null);
  }
  w.record('a', ev('test'));
  w.record('a', fail());
  assert.equal(w.reason('a', 0), 'failing');
});

test('a success resets the run of failures', () => {
  const w = new StuckWatch();
  w.record('a', fail());
  w.record('a', fail());
  w.record('a', ev('done', 0, { ok: true }));
  w.record('a', fail());
  w.record('a', fail());
  assert.equal(w.reason('a', 0), null);
  w.record('a', fail());
  assert.equal(w.reason('a', 0), 'failing');
});

test('a done with no ok counts as a success', () => {
  const w = new StuckWatch();
  for (let i = 0; i < 3; i++) w.record('a', fail());
  w.record('a', ev('done'));
  assert.equal(w.reason('a', 0), null);
});

test('every action kind starts a tool call that can go slow', () => {
  for (const kind of ['read', 'edit', 'test', 'build', 'research', 'run'] as const) {
    const w = new StuckWatch();
    w.record('a', ev(kind, 1000));
    assert.equal(w.reason('a', 1000 + SLOW_MS - 1), null, kind);
    assert.equal(w.reason('a', 1000 + SLOW_MS), 'slow', kind);
  }
});

test('done ends the slow call', () => {
  const w = new StuckWatch();
  w.record('a', ev('run', 0));
  w.record('a', ev('done', 10));
  assert.equal(w.reason('a', SLOW_MS * 10), null);
});

test('a new action restarts the clock', () => {
  const w = new StuckWatch();
  w.record('a', ev('read', 0));
  w.record('a', ev('edit', SLOW_MS - 1));
  assert.equal(w.reason('a', SLOW_MS), null);
  assert.equal(w.reason('a', 2 * SLOW_MS - 1), 'slow');
});

test('ask and idle are not slow, but keep the failures', () => {
  for (const kind of ['ask', 'idle'] as const) {
    const w = new StuckWatch();
    w.record('a', ev('run', 0));
    w.record('a', ev(kind, 5));
    assert.equal(w.reason('a', SLOW_MS * 10), null, kind);

    for (let i = 0; i < 3; i++) w.record('a', fail());
    w.record('a', ev(kind, 5));
    assert.equal(w.reason('a', 0), 'failing', kind);
  }
});

test('failing wins over slow', () => {
  const w = new StuckWatch();
  for (let i = 0; i < 3; i++) w.record('a', fail());
  w.record('a', ev('run', 0));
  assert.equal(w.reason('a', SLOW_MS), 'failing');
});

test('enter resets everything', () => {
  const w = new StuckWatch();
  for (let i = 0; i < 3; i++) w.record('a', fail());
  w.record('a', ev('run', 0));
  w.record('a', ev('enter', 1));
  assert.equal(w.reason('a', SLOW_MS * 10), null);
});

test('leave and forget drop the worker', () => {
  const w = new StuckWatch();
  for (let i = 0; i < 3; i++) w.record('a', fail());
  w.record('a', ev('leave'));
  assert.equal(w.reason('a', 0), null);

  for (let i = 0; i < 3; i++) w.record('b', fail());
  w.forget('b');
  assert.equal(w.reason('b', 0), null);
  w.forget('never-seen'); // no throw
});

test('workers are tracked separately', () => {
  const w = new StuckWatch();
  for (let i = 0; i < 3; i++) w.record('a', fail());
  w.record('b', ev('run', 0));
  assert.equal(w.reason('a', 0), 'failing');
  assert.equal(w.reason('b', 0), null);
  assert.equal(w.reason('b', SLOW_MS), 'slow');
});
