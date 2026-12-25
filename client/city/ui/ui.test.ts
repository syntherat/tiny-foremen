import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorldEvent } from '../../../shared/events.ts';
import type { ViewSite } from '../../../shared/city/view.ts';
import { AlertBook, newAlerts, pulledAlerts } from './alertBook.ts';
import { saying } from './money.ts';
import { search } from './search.ts';
import { minutes, remedy, verdict } from './services.ts';
import type { DistrictService, Services } from '../../../shared/city/services.ts';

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

test('a pull says whose work it was and what goes up, till it is put away; an address that may be the user is asked about', () => {
  const last = { id: (5000).toString(36), commits: 12, names: ['Alex'], files: 30, raised: [] }, news = { last, crews: {}, ask: [] }, said = (names: string[], going: number, all: number) => { const [a] = pulledAlerts({ ...news, last: { ...last, names } }, { going, all }, ''); return `${a!.title}: ${a!.detail}`; };
  assert.equal(said(['Alex'], 3, 4), '12 commits by Alex: 3 buildings go up');
  assert.equal(said(['Alex', 'Sam'], 1, 1), '12 commits by Alex and Sam: 1 building goes up');
  assert.equal(said(['Alex', 'Sam', 'Kim'], 0, 2), '12 commits by Alex and 2 others: 2 buildings went up');
  assert.equal(said(['Alex'], 0, 0), '12 commits by Alex: Work on 30 files counted');
  assert.equal(pulledAlerts(news, { going: 0, all: 0 }, '')[0]!.at, 5000);
  assert.deepEqual(pulledAlerts(news, { going: 0, all: 0 }, last.id), []);
  const book = new AlertBook();
  book.tell(event('ask', { tool: 'Edit', file: 'a.ts' }), 1);
  assert.deepEqual(book.with(pulledAlerts({ ...news, ask: [{ who: 'w', name: 'Robin', address: 'r@x.test', commits: 1 }] }, { going: 0, all: 0 }, '')).map(a => a.kind), ['asks', 'whose', 'pulled']);
});

test('an update is told once, and a first visit is none', () => {
  assert.deepEqual(newAlerts('0.2.0', '0.1.0').map(a => a.title), ['Updated to 0.2.0']);
  for (const [now, seen] of [['0.2.0', ''], ['0.2.0', '0.2.0'], ['0.1.0', '0.2.0'], ['', '']] as const) assert.deepEqual(newAlerts(now, seen), []);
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

test('the services card says what a district gets, how long help takes, and what would end a shortage', () => {
  const full = { uses: 100, gets: 100 }, d: DistrictService = { id: 1, at: { x: 0, y: 0 }, residents: 80, jobs: 20, power: { uses: 100, gets: 0 }, water: full, recycling: { uses: 100, gets: 40 }, health: 1.4 };
  const s = { needs: [{ need: 'substations', wanted: 100, have: 0, score: 1, reason: '' }] } as unknown as Services;
  assert.deepEqual([verdict(d, 'power')[0], verdict(d, 'water')[0], verdict(d, 'recycling')[0]], ['No power yet', 'Enough water', 'Not enough recycling']);
  assert.equal(verdict(d, 'health')[0], 'An ambulance needs 1 to 2 min');
  assert.equal(verdict(d, 'fire')[0], 'No fire station yet');
  assert.deepEqual([0.2, 2.5, Infinity].map(minutes), ['under 1 min', '2 to 3 min', 'no road there']);
  assert.match(remedy(s, d, 'power', true)!, /^A substation helps/);
  assert.match(remedy(s, d, 'recycling', true)!, /gives more as the city grows/);
  assert.match(remedy(s, d, 'power', false)!, /doesn't build/);
  assert.equal(remedy(s, d, 'water', true), undefined);
});
