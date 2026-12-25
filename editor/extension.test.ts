// The extension itself, with a small stand-in for the editor and for the server.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { registerHooks } from 'node:module';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const STAND_IN = 'data:text/javascript,' + encodeURIComponent('export const { window, workspace, commands, env, Uri, ThemeIcon, StatusBarAlignment, ProgressLocation, ViewColumn } = globalThis.editorStandIn;');

test('the editor closes just as an agent starts: the server is told that it began, then that it ended', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'extension-')), told: string[] = [], asked: string[] = [];
  const server = http.createServer((req, res) => {
    const what = new URL(req.url!, 'http://localhost').pathname.split('/').at(-1)!;
    asked.push(what);
    // It comes to the beginning late, as a busy server may.
    setTimeout(() => { told.push(what); res.end(JSON.stringify(req.method === 'GET' ? what === 'health' ? { version: '1.0.0' } : [] : { id: 'one', file: 'claude', args: [], cwd: dir })); }, what === 'began' ? 200 : 0);
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  fs.writeFileSync(path.join(dir, 'terminal-key'), 'key');
  process.env.TINY_FOREMEN_DIR = dir;

  const commands = new Map<string, () => Promise<void>>(), nothing = () => ({ dispose() {} }), port = (server.address() as AddressInfo).port;
  Object.assign(globalThis, { editorStandIn: {
    window: { state: { focused: false }, createOutputChannel: () => ({ appendLine() {} }), createStatusBarItem: () => ({ show() {}, hide() {} }), onDidCloseTerminal: nothing, onDidChangeWindowState: nothing, createTerminal: () => ({ show() {}, processId: Promise.resolve(1) }) },
    workspace: { workspaceFolders: [{ uri: { scheme: 'file', fsPath: dir } }], onDidChangeWorkspaceFolders: nothing, getConfiguration: () => ({ get: () => port }) },
    commands: { registerCommand: (name: string, run: () => Promise<void>) => { commands.set(name, run); return nothing(); } },
    env: {}, Uri: {}, ThemeIcon: class {}, StatusBarAlignment: {}, ProgressLocation: {}, ViewColumn: {},
  } });
  const hooks = registerHooks({ resolve: (name, from, next) => name === 'vscode' ? { url: STAND_IN, shortCircuit: true } : next(name, from) });
  const extension = await import('./extension.ts').finally(() => hooks.deregister());

  extension.activate({ subscriptions: [], extension: { packageJSON: { version: '1.0.0' } }, globalState: { get: () => '1.0.0', update: async () => {} } } as never);
  await commands.get('tinyForemen.newAgent')!();
  for (let i = 0; i < 200 && !asked.includes('began'); i++) await new Promise(done => setTimeout(done, 5));
  await extension.deactivate();
  assert.deepEqual(told.filter(w => w === 'began' || w === 'ended'), ['began', 'ended']);
});
