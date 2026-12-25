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
import type { PhoneState } from '../shared/phone.ts';
import { KEY_HEADER, type TerminalState, type ToPage } from '../shared/terminal.ts';
import { Phone, type Run } from './phone.ts';
import { readKey } from './terminal/key.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foremen-phone-')), project = path.join(dir, 'Orchard');
fs.mkdirSync(project); fs.writeFileSync(path.join(project, 'a.ts'), '\n');
let server: ChildProcess | undefined;
after(() => { server?.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

const NAME = 'computer.example.ts.net', LOGIN = 'me@example.com';
const STATUS = JSON.stringify({ BackendState: 'Running', Self: { DNSName: NAME + '.', UserID: 7 }, User: { 7: { LoginName: LOGIN }, 8: { LoginName: 'other@example.com' } } });

test('step by step: no Tailscale, not connected, off, on', async () => {
  const ran: string[] = [];
  let status: string | undefined, serves = '{}', works = true;
  const run: Run = async args => {
    ran.push(args.join(' '));
    return status === undefined ? undefined : args[0] === 'status' ? { ok: true, text: status } : args[1] === 'status' ? { ok: true, text: serves } : { ok: works, text: works ? '' : 'not allowed' };
  };
  const saves = path.join(dir, 'steps'), phone = new Phone(4000, saves, run);
  assert.deepEqual(await phone.turn(true, '/p'), { step: 'install' });
  status = JSON.stringify({ BackendState: 'NeedsLogin' });
  assert.deepEqual(await phone.turn(true, '/p'), { step: 'signed-out' });
  status = STATUS;
  assert.deepEqual(await phone.state('/p'), { step: 'off' });
  serves = JSON.stringify({ TCP: { 4000: { HTTP: true } }, Web: { [NAME + ':4000']: { Handlers: { '/': { Proxy: 'http://127.0.0.1:9999' } } } } });
  assert.match((await phone.turn(true, '/p')).problem!, /something else/, 'what the user passes on there already stays');
  serves = '{}'; works = false;
  assert.deepEqual(await phone.turn(true, '/p'), { step: 'off', problem: 'not allowed' });
  assert.equal(phone.key, undefined);
  works = true;
  const on = await phone.turn(true, '/p');
  assert.equal(on.link, `http://${NAME}:4000/?project=%2Fp#key=${phone.key}`);
  assert.ok(ran.includes('serve --bg --http=4000 http://127.0.0.1:4000'));
  assert.ok(!ran.some(r => r.includes('funnel')), 'never open to the internet');
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(saves, 'phone.json')).mode & 0o777, 0o600);
  assert.equal(new Phone(4000, saves, run).key, phone.key, 'still on after a restart');
  status = STATUS.replaceAll(LOGIN, 'new@example.com');
  assert.equal((await phone.state('/p')).step, 'off', 'another account is signed in now');
  status = STATUS;
  assert.deepEqual(await phone.turn(false, '/p'), { step: 'off' });
  assert.equal(ran.at(-2), 'serve --http=4000 off');
  assert.equal(new Phone(4000, saves, run).key, undefined);
});

test('only the user\'s own phone gets in, only to what is for it, and only while it is let in', { skip: process.platform === 'win32' }, async () => {
  const saves = path.join(dir, 'saves'), bin = path.join(dir, 'bin'), port = await new Promise<number>(done => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as net.AddressInfo; s.close(() => done(port)); }); });
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'tailscale'), `#!/bin/sh\ncase "$*" in "status --json") echo '${STATUS}';; "serve status --json") echo '{}';; esac\n`, { mode: 0o755 });
  server = spawn(process.execPath, [fileURLToPath(new URL('./main.ts', import.meta.url)), project], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, HOME: dir, CLAUDE_CONFIG_DIR: '', PORT: String(port), TINY_FOREMEN_DIR: saves, NO_OPEN: '1', TINY_FOREMEN_CLAUDE: fileURLToPath(new URL('../scripts/pretend-claude.mjs', import.meta.url)) }, stdio: 'ignore' });
  const here = `127.0.0.1:${port}`, there = `${NAME}:${port}`, from = { host: there, 'tailscale-user-login': LOGIN }, query = `?project=${encodeURIComponent(project)}`;
  // As Tailscale passes it on: fetch would not let us say another host.
  const call = (at: string, headers: http.OutgoingHttpHeaders = {}, body?: object) => new Promise<{ status: number; text: string }>((done, fail) => {
    const req = http.request({ host: '127.0.0.1', port, path: at, method: body ? 'POST' : 'GET', headers, agent: false }, res => { let text = ''; res.on('data', d => { text += d; }); res.on('end', () => done({ status: res.statusCode!, text })); });
    req.on('error', fail); req.end(body && JSON.stringify(body));
  });
  for (let i = 0; ; i++) { if (await call('/health').then(r => r.status === 200, () => false)) break; assert.ok(i < 400, 'the server starts'); await new Promise(r => setTimeout(r, 25)); }
  const mine = { [KEY_HEADER]: readKey(saves) }, phone = '/api/phone' + query, list = '/api/terminals' + query;

  assert.equal((await call('/api/projects', from)).status, 403, 'off to begin with');
  assert.equal((await call(phone)).status, 403, 'no key');
  assert.equal((await call(phone, { ...mine, origin: 'http://elsewhere.example' }, { on: true })).status, 403, 'another site');
  assert.equal((JSON.parse((await call(phone, mine)).text) as PhoneState).step, 'off');
  const { link } = JSON.parse((await call(phone, mine, { on: true })).text) as PhoneState, key = /#key=([\w-]{32,})$/.exec(link!)![1]!, its = { ...from, [KEY_HEADER]: key };
  assert.notEqual(key, mine[KEY_HEADER], 'a key of its own');

  assert.equal((await call('/', from)).status, 200);
  assert.match((await call('/', from)).text, /<canvas|id="game"/, 'the page itself');
  for (const [why, headers] of Object.entries({ 'no account': { host: there }, 'another account': { ...from, 'tailscale-user-login': 'other@example.com' }, 'the internet': { ...from, 'tailscale-funnel-request': '?1' }, 'another name': { ...from, host: `evil.example:${port}` }, 'another port': { ...from, host: `${NAME}:1` } })) assert.equal((await call('/', headers)).status, 403, why);
  assert.equal((await call('/hooks/limits', its, {})).status, 403, 'hooks are for this computer');
  assert.equal((await call(phone, its)).status, 403, 'it cannot let others in');
  assert.equal((await call('/api/terminals/key' + query, its, {})).status, 403, 'nor open links here');

  const state = async (headers: http.OutgoingHttpHeaders) => JSON.parse((await call(list, headers)).text) as TerminalState;
  assert.deepEqual([(await state(from)).open, (await state(from)).phone], [false, true], 'the name alone is not enough');
  assert.equal((await state({ ...from, ...mine })).open, false, 'the computer\'s key does not leave it');
  assert.equal((await state({ [KEY_HEADER]: key })).open, false, 'nor is the phone\'s for here');
  const { id } = JSON.parse((await call(list, { ...its, origin: `http://${there}` }, {})).text) as { id: string };
  assert.equal((await state(its)).terminals[0]!.id, id);

  const line = (headers: http.OutgoingHttpHeaders, hello = key) => { const ws = new WebSocket(`ws://${here}/terminal`, { headers }); return { ws, first: new Promise<string | number>(done => {
    ws.on('open', () => ws.send(JSON.stringify({ type: 'hello', key: hello, id }))); ws.on('message', raw => done((JSON.parse(String(raw)) as ToPage).type)); ws.on('close', done); ws.on('error', () => done('refused'));
  }) }; };
  const open = line({ ...from, origin: `http://${there}` });
  assert.equal(await open.first, 'screen');
  assert.equal(await line({ ...from, origin: `http://${there}` }, mine[KEY_HEADER]).first, 4003);
  assert.equal(await line({ host: there, origin: `http://${there}` }).first, 'refused');
  assert.equal(await line({ ...from, origin: 'http://evil.example' }).first, 'refused');

  assert.equal((await call('//')).status, 403, 'no address at all: refused, and the server goes on');

  // Locked out: at once, also where it was in already.
  const cut = new Promise(done => open.ws.on('close', done));
  assert.equal((JSON.parse((await call(phone, mine, { on: false })).text) as PhoneState).step, 'off');
  await cut;
  assert.equal((await call('/', its)).status, 403);
  await call('/api/terminals/close' + query, { ...mine, origin: `http://${here}` }, { id });
});
