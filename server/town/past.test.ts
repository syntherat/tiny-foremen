import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildTown } from './layout.ts';
import { pastWork, withPast } from './past.ts';

function project(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'past-'));
  for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); }
  return dir;
}
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, stdio: 'ignore' });
const commits = (dir: string, file: string, n: number) => { git(dir, 'init'); for (let i = 0; i < n; i++) { fs.writeFileSync(path.join(dir, file), 'v' + i); git(dir, 'add', '-A'); git(dir, 'commit', '-m', 'x'); } };

test('without git, the size of the files says how much work they were', () => {
  const dir = project({ 'src/long.ts': 'x'.repeat(6000), 'src/short.ts': 'x', 'art/big.png': 'x'.repeat(90000), 'package-lock.json': 'x'.repeat(90000) });
  assert.deepEqual(pastWork(dir, ['src/long.ts', 'src/short.ts', 'art/big.png', 'package-lock.json']), { folders: { src: 4, art: 1, '': 1 }, from: 'size', measured: { files: 4, folders: 3, kilobytes: 6, commits: 0, days: 1 } });
});

test('every file of every commit counts, for folders that are still there', () => {
  const dir = project({ 'src/é b.ts': '', 'old/gone.ts': '' });
  commits(dir, 'src/é b.ts', 6);
  assert.deepEqual(pastWork(dir, ['src/é b.ts']), { folders: { src: 6 }, from: 'history', measured: { files: 1, folders: 1, kilobytes: 0, commits: 6, days: 1 } });
});

test('a repository without commits, or a broken one, goes by size', () => {
  const empty = project({ 'a/x.ts': 'x' }), broken = project({ 'a/x.ts': 'x', '.git': 'nonsense' });
  git(empty, 'init');
  for (const dir of [empty, broken]) { const { folders, from, measured } = pastWork(dir, ['a/x.ts']); assert.deepEqual([folders, from, measured.commits], [{ a: 1 }, 'size', 0]); }
});

test('a repository inside the project counts, and a project inside a repository sees only its own', () => {
  const dir = project({ 'app/src/x.ts': '' });
  commits(path.join(dir, 'app'), 'src/x.ts', 5);
  assert.deepEqual(pastWork(dir, ['app/src/x.ts']).folders, { 'app/src': 5 });
  assert.deepEqual(pastWork(path.join(dir, 'app/src'), ['x.ts']).folders, { '': 5 });
});

test('no git on the computer is no problem, nor is a missing folder', () => {
  const dir = project({ 'a/x.ts': 'x' }), was = process.env.PATH;
  commits(dir, 'a/x.ts', 4);
  process.env.PATH = '/nowhere';
  try { assert.deepEqual(pastWork(dir, ['a/x.ts']).folders, { a: 1 }); } finally { process.env.PATH = was; }
  assert.deepEqual(pastWork('/no/such/folder', ['a/x.ts']).folders, { a: 1 });
});

test('edits already counted are not counted twice', () => {
  const town = { ...buildTown('/p/demo', ['a/x.ts', 'b/y.ts']), work: { folders: { a: 9, b: 1 }, total: 10, trips: 2 } };
  const now = withPast(town, { folders: { a: 4, b: 7 }, from: 'history', measured: { files: 2, folders: 2, kilobytes: 1, commits: 3, days: 1 } });
  assert.deepEqual(now.work, { folders: { a: 9, b: 7 }, total: 16, trips: 2 });
  assert.equal(now.past, 'history');
});

test('the days it was worked on make the whole city older, with git and without', () => {
  const dir = project({ 'a/x.ts': 'x', 'b/y.ts': 'y' }), files = ['a/x.ts', 'b/y.ts'];
  fs.utimesSync(path.join(dir, 'a/x.ts'), new Date('2026-01-05T12:00Z'), new Date('2026-01-05T12:00Z'));
  fs.utimesSync(path.join(dir, 'b/y.ts'), new Date('2026-03-09T12:00Z'), new Date('2026-03-09T12:00Z'));
  assert.equal(pastWork(dir, files).measured.days, 2);
  git(dir, 'init');
  for (const day of ['2026-01-01', '2026-01-01', '2026-02-01', '2026-06-01']) { fs.appendFileSync(path.join(dir, 'a/x.ts'), '.'); git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'x', `--date=${day}T12:00:00`); }
  const past = pastWork(dir, files), town = buildTown('/p/demo', files), now = withPast(town, past);
  assert.deepEqual([past.measured.commits, past.measured.days], [4, 3]);
  const sum = Object.values(past.folders).reduce((a, b) => a + b, 0);
  assert.equal(now.work!.total, sum + 20, 'months without work count for nothing');
  assert.deepEqual(now.measured, past.measured);
});
