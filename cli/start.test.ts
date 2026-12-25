import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { VERSION } from '../server/version.ts';
import type { Health } from '../shared/version.ts';

const freePort = () => new Promise<number>(done => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as net.AddressInfo; s.close(() => done(port)); }); });

// The whole command, with a home of its own: nothing of the user's is read or changed.
test('the command starts, says its version, and stays up; a second one finds it', { timeout: 60e3 }, async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'start-')), project = path.join(home, 'project'), PORT = String(await freePort());
  fs.mkdirSync(project);
  const env = { ...process.env, HOME: home, USERPROFILE: home, TINY_FOREMEN_DIR: path.join(home, 'data'), PORT, NO_OPEN: '1' };
  const start = () => { const p = spawn(process.execPath, [fileURLToPath(new URL('./main.ts', import.meta.url)), project], { env, stdio: ['ignore', 'pipe', 'pipe'] }); let said = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { said += d; }); return { p, said: () => said, over: new Promise<number | null>(done => p.on('exit', done)) }; };
  const first = start();
  try {
    let health: Health | undefined;
    while (!health && first.p.exitCode === null) { await new Promise(r => setTimeout(r, 200)); health = await fetch(`http://127.0.0.1:${PORT}/health`).then(r => r.json() as Promise<Health>, () => undefined); }
    assert.deepEqual(health, { ok: true, version: VERSION, agents: 0 }, first.said());
    await new Promise(r => setTimeout(r, 1000)); // it looks at itself once it is up
    assert.equal(first.p.exitCode, null, first.said());
    const second = start();
    assert.equal(await second.over, 0, second.said());
    assert.match(second.said(), /already running/);
    assert.doesNotMatch(second.said(), /older version/);
  } finally { first.p.kill(); await first.over; fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }); }
});
