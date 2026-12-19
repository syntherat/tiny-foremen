import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Roster } from './roster.ts';
import type { WorldEvent } from '../shared/events.ts';

let clock = 1_000;
function ev(kind: WorldEvent['kind'], agentId = 'main', extra: Partial<WorldEvent> = {}): WorldEvent {
  return { kind, project: '/p', sessionId: 's1', agentId, agentType: agentId === 'main' ? 'main' : 'Explore', time: clock++, ...extra };
}
const kinds = (events: WorldEvent[]) => events.map((e) => `${e.agentId}:${e.kind}`);

test('keeps events from the last placing event on', () => {
  const r = new Roster();
  for (const e of [ev('enter'), ev('read', 'main', { file: 'a.ts' }), ev('done'), ev('run', 'main', { command: 'ls' }), ev('done'), ev('idle')]) r.record(e);
  assert.deepEqual(kinds(r.snapshot(clock)), ['main:read', 'main:done', 'main:run', 'main:done', 'main:idle']);
});

test('a lead comes before its helpers; a helper leaving is forgotten', () => {
  const r = new Roster();
  r.record(ev('enter'));
  r.record(ev('enter', 'x1'));
  r.record(ev('read', 'x1', { file: 'b.ts' }));
  r.record(ev('ask', 'main', { tool: 'Bash' }));
  assert.deepEqual(kinds(r.snapshot(clock)), ['main:enter', 'main:ask', 'x1:read']);
  r.record(ev('leave', 'x1'));
  assert.deepEqual(kinds(r.snapshot(clock)), ['main:enter', 'main:ask']);
});

test('the lead leaving takes the whole session', () => {
  const r = new Roster();
  r.record(ev('enter'));
  r.record(ev('enter', 'x1'));
  r.record(ev('leave'));
  assert.deepEqual(r.snapshot(clock), []);
});

test('a session quiet for over an hour is dropped', () => {
  const r = new Roster();
  r.record(ev('enter'));
  assert.equal(r.snapshot(clock + 59 * 60_000).length, 1);
  assert.equal(r.snapshot(clock + 61 * 60_000).length, 0);
});

test('a long run of commands stays short', () => {
  const r = new Roster();
  r.record(ev('read', 'main', { file: 'a.ts' }));
  for (let i = 0; i < 50; i++) r.record(ev('run', 'main', { command: `echo ${i}` }));
  const events = r.snapshot(clock);
  assert.equal(events.length, 12);
  assert.equal(events[0]!.kind, 'read');
  assert.equal(events.at(-1)!.command, 'echo 49');
});

test('count: leads and helpers in the town now', () => {
  const r = new Roster();
  assert.equal(r.count(clock), 0);
  r.record(ev('enter'));
  r.record(ev('enter', 'a1'));
  assert.equal(r.count(clock), 2);
  r.record(ev('leave'));
  assert.equal(r.count(clock), 0);
});

test('a session keeps its latest to-do list in the snapshot, after its worker moves on', () => {
  const roster = new Roster();
  const at = (kind: WorldEvent['kind'], extra: Partial<WorldEvent> = {}): WorldEvent =>
    ({ kind, project: '/p', sessionId: 's', agentId: 'main', agentType: 'main', time: 1, ...extra });
  const plan = at('plan', { todos: [{ text: 'a', status: 'pending' }] });
  roster.record(at('enter'));
  roster.record(plan);
  roster.record(at('read', { file: 'x.ts' }));
  const snapshot = roster.snapshot(1);
  assert.deepEqual(snapshot.map((e) => e.kind), ['plan', 'read']); // the plan first: the read puts the worker where it is
  roster.record(at('leave'));
  assert.deepEqual(roster.snapshot(1), []);
});

test('asking: counts raised hands, until the worker goes on', () => {
  const roster = new Roster();
  const event = (kind: WorldEvent['kind']): WorldEvent => ({ kind, project: '/p', sessionId: 's', agentId: 'main', agentType: 'main', time: Date.now() });
  roster.record(event('enter'));
  assert.equal(roster.asking(), 0);
  roster.record(event('ask'));
  assert.equal(roster.asking(), 1);
  roster.record(event('done'));
  assert.equal(roster.asking(), 0);
});
