import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { claudeToWorldEvent } from '../server/adapters/claude.ts';
import { loadCity } from '../server/city/persistence/cities.ts';
import { openStore, storeFile } from '../server/city/persistence/store.ts';
import { allWorlds, loadPlan } from '../server/city/persistence/worlds.ts';
import { Registry } from '../server/registry.ts';
import { loadTown } from '../server/town/saved.ts';
import { scanProject } from '../server/town/scan.ts';
import type { WorldEvent } from '../shared/events.ts';
import { layDemo } from './demo.ts';
import { play } from './demoCrew.ts';

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'demo-test-'));
const drop = (dir: string) => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });

test('the packed city says nothing of the computer it was made on', () => {
  for (const name of ['city.db.gz', 'town.json.gz']) {
    const bytes = gunzipSync(fs.readFileSync(new URL('../demo/' + name, import.meta.url)));
    for (const word of ['/private/', '/Users/', '/home/', 'scratchpad']) assert.ok(!bytes.includes(word), `${name} holds "${word}"`);
  }
});

test('the demo is laid out whole: its files, its town and its city are of one project', () => {
  const dir = folder();
  try {
    const { project, saves, files } = layDemo(dir);
    assert.deepEqual(scanProject(project).files.sort(), [...files].sort());
    assert.equal(loadTown(project, saves)?.project, project);
    assert.equal(new Registry(saves).cityOf(project), 'Corner Shop');
    const db = openStore(storeFile(saves));
    try {
      const [world, ...more] = allWorlds(db);
      assert.deepEqual([world!.project, more], [project, []]);
      assert.ok(loadPlan(db, world!.id));
      assert.ok(loadCity(db, world!.id)!.sites.length > 600);
    } finally { db.close(); }
  } finally { drop(dir); }
});

test('the crew does everything a crew can, in the order hooks come', async () => {
  const dir = folder();
  try {
    const { files } = layDemo(dir), events: WorldEvent[] = [], written: string[] = [], there = new Set<string>(), busy = new Set<string>();
    let hooks = 0;
    await play({
      files, wait: () => new Promise(r => setImmediate(r)), seen: async () => {}, over: () => hooks > 1500, at: f => '/shop/' + f, write: f => { written.push(f); },
      hook: async body => {
        hooks++;
        const e = claudeToWorldEvent({ cwd: '/shop', ...body });
        assert.ok(e, 'the server knows it: ' + JSON.stringify(body).slice(0, 200));
        const who = `${e.sessionId}:${e.agentId}`;
        if (e.kind === 'enter') there.add(who); else assert.ok(there.has(who), `${who} came in before it does something`);
        if (e.kind === 'leave') there.delete(who);
        if (e.file) assert.ok(files.includes(e.file) || written.includes(e.file), e.file + ' is a file of the project');
        if (body.hook_event_name === 'PreToolUse') { assert.ok(!busy.has(who), `${who} does one thing at a time`); busy.add(who); }
        if (String(body.hook_event_name).startsWith('PostToolUse')) busy.delete(who);
        events.push(e);
      },
    });
    const kinds = new Set(events.map(e => e.kind));
    for (const kind of ['enter', 'read', 'edit', 'test', 'build', 'install', 'research', 'flight', 'plan', 'run', 'ask', 'idle', 'done', 'leave'] as const) assert.ok(kinds.has(kind), kind);
    assert.ok(events.some(e => e.ok === false), 'tests fail now and then');
    assert.deepEqual(written, ['src/giftcards/cards.ts', 'src/giftcards/balance.ts', 'src/giftcards/redeem.ts'], 'one new folder, once');
    assert.equal(new Set(events.map(e => e.sessionId)).size, 4);
  } finally { drop(dir); }
});

// The whole command, with a home of its own, and somebody else on its port.
test('the command shows the demo, starts no Claude Code, and leaves nothing behind', { timeout: 90e3 }, async () => {
  const home = folder(), temp = path.join(home, 'temp'), other = net.createServer();
  fs.mkdirSync(temp);
  const taken = await new Promise<number>(done => other.listen(0, '127.0.0.1', () => done((other.address() as net.AddressInfo).port)));
  const p = spawn(process.execPath, [fileURLToPath(new URL('./main.ts', import.meta.url)), 'demo'], { env: { ...process.env, HOME: home, USERPROFILE: home, TMPDIR: temp, TEMP: temp, TMP: temp, PORT: String(taken), NO_OPEN: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', d => { said += d; });
  const over = new Promise<number | null>(done => p.on('exit', done));
  try {
    while (!/key=\S+\s/.test(said) && p.exitCode === null) await new Promise(r => setTimeout(r, 100));
    const page = new URL(/http:\S+/.exec(said)?.[0] ?? assert.fail(said)), key = page.hash.slice(5), project = encodeURIComponent(page.searchParams.get('project')!);
    assert.notEqual(Number(page.port), taken);
    const terminals = `${page.origin}/api/terminals?project=${project}`, headers = { 'x-tiny-foremen-key': key };
    assert.equal((await (await fetch(terminals, { headers })).json() as { problem?: string }).problem, 'demo');
    const start = await fetch(terminals, { method: 'POST', headers, body: '{}' });
    assert.deepEqual([start.status, await start.json()], [400, { error: 'this is the demo' }]);
    assert.deepEqual((await (await fetch(page.origin + '/api/projects')).json() as { city?: string }[]).map(c => c.city), ['Corner Shop']);
    assert.equal(fs.readdirSync(temp).filter(f => f.startsWith('tiny-foremen-demo-')).length, 1);
  } finally { p.kill('SIGINT'); await over; other.close(); }
  try {
    if (process.platform === 'win32') return; // there a signal ends it at once
    assert.equal(await over, 0, said);
    assert.deepEqual(fs.readdirSync(temp).filter(f => f.startsWith('tiny-foremen-demo-')), []);
    assert.deepEqual(fs.readdirSync(home), ['temp'], 'nothing in the home');
  } finally { drop(home); }
});
