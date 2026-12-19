import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { workedIn } from './unexplored.ts';

test('workedIn: real folders from the sessions, newest first; no gone, temporary or double ones', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tiny-foremen-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const records = path.join(root, 'records'), temp = path.join(root, 'temp');
  const app = path.join(root, 'my app'), site = path.join(root, 'site');
  for (const dir of [app, site, path.join(temp, 'x')]) fs.mkdirSync(dir, { recursive: true });

  const session = (record: string, cwd: string | null, at: number) => {
    const file = path.join(records, record, 's.jsonl');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `{"type":"summary"}\n${JSON.stringify({ type: 'user', ...(cwd && { cwd }) })}\n`);
    fs.utimesSync(file, at, at);
  };
  session('app', app, 100);
  session('site', site, 200);
  session('app-tree', path.join(app, '.claude', 'worktrees', 'fix-1'), 300); // the same project
  session('gone', path.join(root, 'gone'), 400);
  session('temp', path.join(temp, 'x'), 500);
  session('home', os.homedir(), 600);
  session('empty', null, 700);

  assert.deepEqual(workedIn(records, [temp]), [{ folder: app, used: 300_000 }, { folder: site, used: 200_000 }]);
  assert.deepEqual(workedIn(path.join(root, 'nothing'), [temp]), []);
});
