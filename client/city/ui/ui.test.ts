import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorldEvent } from '../../../shared/events.ts';
import type { ViewSite } from '../../../shared/city/view.ts';
import { AlertBook } from './alertBook.ts';
import { saying } from './money.ts';
import { search } from './search.ts';

const event = (kind: WorldEvent['kind'], more: Partial<WorldEvent> = {}): WorldEvent => ({ kind, project: '/p', sessionId: 's', agentId: 'main', agentType: 'main', time: 0, ...more });

test('an OK asked for shows until the agent goes on', () => {
  const book = new AlertBook();
  book.tell(event('test', { command: 'npm test' }), 1);
  book.tell(event('ask', { tool: 'Bash', command: 'npm  test' }), 2);
  assert.deepEqual(book.list.map(a => [a.kind, a.title, a.detail]), [['asks', 'Lead needs your OK', 'Wants to run npm test']]);
  book.tell(event('done', { ok: true }), 3);
  assert.deepEqual(book.list, []);
});

test('failed tests show until they pass, and a failed command that is neither tests nor a build does not', () => {
  const book = new AlertBook();
  book.tell(event('run', { command: 'ls' }), 1); book.tell(event('done', { ok: false }), 2);
  assert.equal(book.list.length, 0);
  book.tell(event('test', { command: 'npm test' }), 3); book.tell(event('done', { ok: false }), 4);
  assert.equal(book.list[0]!.title, "Lead's tests failed");
  book.tell(event('edit', { file: 'a.ts' }), 5); book.tell(event('done'), 6);
  assert.equal(book.list.length, 1, 'still failing while it is being fixed');
  book.tell(event('test', { command: 'npm test' }), 7); book.tell(event('done', { ok: true }), 8);
  assert.equal(book.list.length, 0);
});

test('a finished turn says what changed, and goes when work goes on; what waits for the user comes first', () => {
  const book = new AlertBook();
  for (const file of ['a.ts', 'b.ts', 'a.ts']) book.tell(event('edit', { file }), 1);
  book.tell(event('idle'), 2);
  assert.equal(book.list[0]!.detail, '2 files changed. Your turn');
  book.tell(event('ask', { sessionId: 't', tool: 'Edit', file: 'src/x.ts' }), 1);
  assert.deepEqual(book.list.map(a => a.kind), ['asks', 'done']);
  book.tell(event('read', { file: 'a.ts' }), 3);
  assert.deepEqual(book.list.map(a => a.kind), ['asks']);
  book.tell(event('leave', { sessionId: 't' }), 4);
  assert.equal(book.list.length, 0);
});

test('alerts call an agent by the name of who plays it', () => {
  const book = new AlertBook((agent, type) => agent.endsWith(':main') ? 'Juno' : type);
  book.tell(event('ask', { tool: 'Edit', file: 'a.ts' }), 1);
  assert.equal(book.list[0]!.title, 'Juno needs your OK');
});

test('search finds folders by name before path, stations and agents', () => {
  const site = (id: string, path: string) => ({ id, folders: [{ path, level: 1, edits: 1, files: 1 }] }) as unknown as ViewSite;
  const view = { name: 'demo', sites: [site('a', 'services/api'), site('b', 'server/src/services'), site('c', ''), site('d', 'src/other')], stations: [{ name: 'Central', rect: { x: 0, y: 0, w: 1, h: 1 } }] };
  assert.deepEqual(search(view, [], 'services').map(f => f.site), ['b', 'a']);
  assert.equal(search(view, [], 'server/src/services')[0]!.site, 'b');
  assert.equal(search(view, [], 'CENT')[0]!.station, 0);
  const juno = [{ key: 's:main', name: 'Juno', kind: 'Lead', text: 'reading' }];
  for (const q of ['ju', 'lead']) assert.equal(search(view, juno, q)[0]!.agent, 's:main');
  assert.equal(search(view, [], 'demo')[0]!.site, 'c');
  assert.deepEqual([search(view, [], '  '), search(view, [], 'zzz')], [[], []]);
});

test('the savings say what an edit adds, only while somebody works', () => {
  assert.deepEqual(saying(1670, false, false), ['+1,670', ' with every edit']);
  assert.match(saying(1670, true, false)[1], /savings wait/);
  assert.match(saying(1670, false, true)[1], /estimate/);
});
