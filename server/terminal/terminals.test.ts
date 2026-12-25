import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { KEY_HEADER, type Recipe, type TerminalState, type ToPage } from '../../shared/terminal.ts';
import { claudeEnv, findClaude } from './claude.ts';
import { fits, readKey } from './key.ts';
import { Terminals } from './terminals.ts';

const PRETEND = fileURLToPath(new URL('../../scripts/pretend-claude.mjs', import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foremen-terminal-')), project = path.join(dir, 'Orchard');
fs.mkdirSync(project);
const until = async (so: () => boolean | Promise<boolean>, what: string) => { for (let i = 0; i < 400; i++) { if (await so()) return; await new Promise(r => setTimeout(r, 25)); } assert.fail(`waited too long: ${what}`); };
let server: ChildProcess | undefined;
after(() => { server?.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

test('claude is found where installers put it, and only if it can be run', () => {
  const bin = path.join(dir, 'bin'), file = path.join(bin, 'claude');
  fs.mkdirSync(bin);
  assert.equal(findClaude({ PATH: '' }, [bin]), undefined);
  fs.writeFileSync(file, '#!/bin/sh\n', { mode: 0o644 });
  assert.equal(findClaude({ PATH: '' }, [bin]), undefined, 'not a program');
  fs.chmodSync(file, 0o755);
  assert.equal(findClaude({ PATH: '' }, [bin]), file);
  assert.equal(findClaude({ PATH: `relative:${bin}` }, []), file);
});

test('agents take nothing over from a Claude session the server was started in', () => {
  const inside = claudeEnv({ PATH: '/bin', CLAUDECODE: '1', CLAUDE_CODE_SESSION: 'x', CLAUDE_CONFIG_DIR: '/c', ANTHROPIC_BASE_URL: 'http://x' });
  assert.deepEqual(Object.keys(inside).sort(), ['CLAUDE_CONFIG_DIR', 'COLORTERM', 'LANG', 'PATH', 'TERM']);
  assert.equal(claudeEnv({ ANTHROPIC_API_KEY: 'mine' }).ANTHROPIC_API_KEY, 'mine', "the user's own stays");
});

test('the key is made once, and only this user can read it', () => {
  const saves = path.join(dir, 'key'), key = readKey(saves);
  assert.ok(key.length >= 32);
  assert.equal(readKey(saves), key);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(saves, 'terminal-key')).mode & 0o777, 0o600);
  assert.ok(fits(key, key)); assert.ok(!fits(key, key + 'x')); assert.ok(!fits(key, '')); assert.ok(!fits(key, undefined));
});

test('an agent runs in a terminal: typing, its title, a page that comes later, its end', async () => {
  process.env.TINY_FOREMEN_CLAUDE = PRETEND;
  let told = 0;
  const over: string[] = [], all = new Terminals(() => { told++; }, (_, id) => over.push(id));
  try {
    const id = all.start(project), first: ToPage[] = [], second: ToPage[] = [];
    const words = (list: ToPage[]) => list.map(m => m.type === 'end' ? '' : m.data).join('');
    all.watch(id, m => first.push(m));
    await until(() => words(first).includes('> '), 'the first screen');
    assert.equal(first[0]!.type, 'screen');
    all.resize(id, 97, 31);
    all.input(id, 'size\r');
    await until(() => words(first).includes('97x31'), 'its size');
    all.input(id, 'paint the door\r');
    await until(() => all.list(project)[0]?.title === 'paint the door', 'its title');
    all.watch(id, m => second.push(m));
    await until(() => second.length > 0, 'the screen for the second page');
    const seen = second[0]!;
    assert.ok(seen.type === 'screen' && seen.cols === 97 && seen.data.includes('97x31') && seen.data.includes('SizePicker'), 'it gets all that was there');
    assert.deepEqual(all.list('/another/project'), []);
    all.input(id, 'crash\r');
    await until(() => all.list(project)[0]?.ended === 3, 'its end');
    assert.deepEqual(first.at(-1), { type: 'end', code: 3 });
    assert.deepEqual(over, [id]);
    const before = told;
    all.close(id);
    assert.deepEqual(all.list(project), []);
    assert.ok(told > before);
    assert.equal(all.watch(id, () => {}), undefined);
  } finally {
    all.closeAll();
    delete process.env.TINY_FOREMEN_CLAUDE;
  }
});

test('an old chat goes on under its own id, or in a copy under a new one', async () => {
  process.env.TINY_FOREMEN_CLAUDE = PRETEND;
  const all = new Terminals(), old = { id: '11111111-1111-4111-8111-111111111111', cwd: project, title: 'Paint the door' };
  const screen = async (id: string, words: string) => { let seen = ''; all.watch(id, m => { if (m.type !== 'end') seen += m.data; }); await until(() => seen.includes(words), words); };
  try {
    const id = all.start(project, { ...old, copy: false });
    assert.equal(id, old.id);
    assert.equal(all.start(project, { ...old, copy: false }), id, 'never twice at once');
    assert.equal(all.list(project)[0]!.title, 'Paint the door');
    await screen(id, 'goes on with 11111111');
    const copy = all.start(project, { ...old, copy: true });
    assert.notEqual(copy, id);
    await screen(copy, 'in a copy');
    all.input(id, 'crash\r');
    await until(() => all.list(project).find(t => t.id === id)?.ended === 3, 'its end');
    assert.equal(all.start(project, { ...old, copy: false }), id, 'again, after it ended');
    assert.deepEqual(all.list(project).map(t => t.ended), [undefined, undefined]);
  } finally {
    all.closeAll();
    delete process.env.TINY_FOREMEN_CLAUDE;
  }
});

test('only a page of ours with the key gets to a terminal', async () => {
  const saves = path.join(dir, 'saves'), port = await new Promise<number>(done => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as net.AddressInfo; s.close(() => done(port)); }); });
  const here = `http://127.0.0.1:${port}`, list = `${here}/api/terminals?project=${encodeURIComponent(project)}`;
  fs.writeFileSync(path.join(project, 'a.ts'), '\n');
  server = spawn(process.execPath, [fileURLToPath(new URL('../main.ts', import.meta.url)), project], { env: { ...process.env, HOME: dir, USERPROFILE: dir, CLAUDE_CONFIG_DIR: '', PORT: String(port), TINY_FOREMEN_DIR: saves, NO_OPEN: '1', TINY_FOREMEN_CLAUDE: PRETEND }, stdio: 'ignore' });
  await until(() => fetch(here + '/health').then(r => r.ok, () => false), 'the server');
  const key = readKey(saves), mine = { [KEY_HEADER]: key };

  assert.deepEqual(await (await fetch(list)).json(), { open: false, terminals: [] });
  assert.equal((await fetch(list, { method: 'POST' })).status, 403, 'no key');
  assert.equal((await fetch(list, { method: 'POST', headers: { ...mine, Origin: 'https://example.com' } })).status, 403, 'another site');
  assert.equal((await fetch(`${here}/api/terminals?project=/nowhere`, { method: 'POST', headers: mine })).status, 404, 'not a started project');
  const { id } = await (await fetch(list, { method: 'POST', headers: mine })).json() as { id: string };
  assert.equal((await (await fetch(list, { headers: mine })).json() as TerminalState).terminals[0]!.id, id);
  assert.deepEqual((await (await fetch(list)).json() as TerminalState).terminals, [], 'not told without the key');

  // In an editor's terminal: told what to run, and that it is over. Nothing runs here.
  const elsewhere = { method: 'POST', body: JSON.stringify({ elsewhere: true }) }, workers = async () => (await (await fetch(here + '/api/projects')).json() as { workers: number }[])[0]!.workers;
  assert.equal((await fetch(list, elsewhere)).status, 403, 'not told without the key');
  const recipe = await (await fetch(list, { ...elsewhere, headers: mine })).json() as Recipe;
  assert.deepEqual([recipe.file, recipe.cwd, recipe.args.slice(0, 2)], [PRETEND, project, ['--session-id', recipe.id]]);
  assert.equal((await (await fetch(list, { headers: mine })).json() as TerminalState).terminals.length, 1);
  await until(async () => await workers() === 1, 'the first one arrives');
  await fetch(`${here}/hooks/claude`, { method: 'POST', body: JSON.stringify({ session_id: recipe.id, cwd: project, hook_event_name: 'SessionStart' }) });
  await until(async () => await workers() === 2, 'the one in the editor arrives');
  const over = `${here}/api/terminals/ended?project=${encodeURIComponent(project)}`, which = { method: 'POST', body: JSON.stringify({ id: recipe.id }) };
  assert.equal((await fetch(over, which)).status, 403);
  assert.equal((await fetch(over, { ...which, headers: mine })).status, 200);
  await until(async () => await workers() === 1, 'it leaves');

  // The plan's limits: from the status line, to a page with the key only.
  const limits = (origin?: string) => fetch(`${here}/hooks/limits`, { method: 'POST', headers: origin ? { origin } : {}, body: JSON.stringify({ session_id: 'x', five_hour: { used_percentage: origin ? 99 : 38, resets_at: Date.now() / 1000 + 600 } }) });
  await limits(); await limits('http://elsewhere.example');
  const state = async (headers = {}) => (await (await fetch(`${here}/api/terminals?project=${encodeURIComponent(project)}`, { headers })).json()) as { limits?: { hours?: { used: number } } };
  assert.equal((await state(mine)).limits?.hours?.used, 38);
  assert.equal((await state()).limits, undefined);

  const chats = `${here}/api/chats?project=${encodeURIComponent(project)}`;
  assert.equal((await fetch(chats)).status, 403, 'no chats without the key');
  assert.deepEqual(await (await fetch(chats, { headers: mine })).json(), { chats: [], more: 0 });
  assert.equal((await fetch(chats.replace('/chats', '/chats/read') + '&id=x', { headers: mine })).status, 404);

  // How a line ends: a number is what the server said to end it, 'refused' that it was never opened.
  const call = (hello: object, headers: http.OutgoingHttpHeaders = { origin: here }) => new Promise<string | number>(done => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/terminal`, { headers });
    ws.on('open', () => ws.send(JSON.stringify(hello)));
    ws.on('message', raw => { done((JSON.parse(String(raw)) as ToPage).type); ws.close(); });
    ws.on('close', code => done(code)); ws.on('error', () => done('refused'));
  });
  assert.equal(await call({ type: 'hello', key, id }), 'screen');
  assert.equal(await call({ type: 'hello', key: 'wrong', id }), 4003);
  assert.equal(await call({ type: 'input', data: 'rm' }), 4003, 'the key comes first');
  assert.equal(await call({ type: 'hello', key, id: 'nobody' }), 4004);
  assert.equal(await call({ type: 'hello', key, id }, { origin: 'https://example.com' }), 'refused');
  assert.equal(await call({ type: 'hello', key, id }, {}), 'refused', 'not a browser');
  assert.equal(await call({ type: 'hello', key, id }, { origin: 'http://evil.test', host: 'evil.test' }), 'refused', 'a name pointed at this computer');

  assert.equal((await fetch(`${here}/api/terminals/close?project=${encodeURIComponent(project)}`, { method: 'POST', headers: mine, body: JSON.stringify({ id }) })).status, 200);
  assert.deepEqual((await (await fetch(list, { headers: mine })).json() as TerminalState).terminals, []);
});
