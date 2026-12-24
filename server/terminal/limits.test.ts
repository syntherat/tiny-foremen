import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { statusLine } from './claude.ts';
import type { Limits } from '../../shared/terminal.ts';
import { PlanLimits } from './limits.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foremen-limits-')), file = path.join(dir, 'saves', 'limits.json');
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const NOW = Date.parse('2026-05-01T10:00:00Z'), told = (id: string, hours?: number, week?: number) => ({ session_id: id, ...(hours === undefined ? {} : { five_hour: { used_percentage: hours, resets_at: NOW / 1000 + 3600 } }), ...(week === undefined ? {} : { seven_day: { used_percentage: week, resets_at: NOW / 1000 + 86400 } }) });

test('the newest numbers count, not what an idle session says again', () => {
  const l = new PlanLimits(file);
  assert.ok(!l.now);
  assert.ok(l.take(told('a', 20, 40), NOW));
  assert.ok(l.take(told('b', 30.5, 41), NOW + 1));
  assert.ok(!l.take(told('a', 20, 40), NOW + 2), 'a is only drawn again');
  assert.deepEqual(l.now as unknown, { hours: { used: 30.5, until: NOW + 3600e3 }, week: { used: 41, until: NOW + 86400e3 }, at: NOW + 1 });
  assert.ok(l.take(told('a', undefined, 42), NOW + 3));
  assert.equal((l.now as Limits | undefined)?.hours?.used, 30.5, 'kept: its time tells when it is full');
  assert.deepEqual(new PlanLimits(file).now, l.now, 'after a restart');
});

test('nonsense is not taken', () => {
  const l = new PlanLimits(path.join(dir, 'none.json'));
  for (const bad of [null, 'x', {}, { session_id: 'a' }, { session_id: 'a', five_hour: { used_percentage: 'many', resets_at: 1 } }, { session_id: 'a', five_hour: { used_percentage: 5 } }, { session_id: 'a', five_hour: { used_percentage: 5, resets_at: 1e15 } }, { five_hour: { used_percentage: 5, resets_at: NOW / 1000 } }]) assert.ok(!l.take(bad, NOW), JSON.stringify(bad));
  assert.ok(l.take({ session_id: 'a', five_hour: { used_percentage: 130, resets_at: NOW / 1000 } }, NOW));
  assert.equal(l.now!.hours!.used, 100);
});

test("the status line passes on the limits and nothing else, and shows the user's own", async () => {
  const got: string[] = [], server = http.createServer((req, res) => { let b = ''; req.on('data', d => { b += d; }); req.on('end', () => { got.push(req.url + ' ' + b); res.writeHead(204).end(); }); });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  try {
    const project = path.join(dir, 'project'), home = path.join(dir, 'home'), command = statusLine((server.address() as AddressInfo).port).command;
    fs.mkdirSync(path.join(project, '.claude'), { recursive: true }); fs.mkdirSync(home);
    const run = (more: object) => new Promise<string>(done => {
      const p = spawn(command, { shell: true, env: { ...process.env, CLAUDE_CONFIG_DIR: home }, stdio: ['pipe', 'pipe', 'inherit'] });
      let out = ''; p.stdout.on('data', d => { out += d; }); p.on('close', () => done(out));
      p.stdin.end(JSON.stringify({ session_id: 's', cwd: project, transcript_path: '/secret', ...more }));
    });
    const rate_limits = { five_hour: { used_percentage: 12, resets_at: 1 } };
    assert.equal(await run({ rate_limits }), '');
    assert.deepEqual(got, ['/hooks/limits ' + JSON.stringify({ session_id: 's', ...rate_limits })]);
    const mine = (at: string, words: string) => fs.writeFileSync(path.join(at, 'settings.json'), JSON.stringify({ statusLine: { type: 'command', command: `echo ${words}` } }));
    mine(home, 'mine');
    assert.equal((await run({})).trim(), 'mine');
    mine(path.join(project, '.claude'), 'ours');
    assert.equal((await run({})).trim(), 'ours', "the project's is nearer");
    assert.equal(got.length, 1, 'nothing to say: nothing sent');
  } finally { server.close(); }
});
