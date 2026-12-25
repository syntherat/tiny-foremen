import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { alike, mark, Pulled, pulledFile } from './pulled.ts';

// Made-up people, each with a clone of one repository. `time`: git's clock, so that rebased commits keep theirs.
const ME = { name: 'Robin Reed', email: 'robin@here.test' }, ALEX = { name: 'Alex Poe', email: 'alex@there.test' }, SAM = { name: 'Sam Orr', email: 'sam@there.test' };
type Who = typeof ME;
const root = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pulled-'));
let clock = 1_800_000_000;
function git(dir: string, ...args: string[]): string {
  const when = `${clock += 60} +0000`;
  return execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'protocol.file.allow=always', '-c', 'init.defaultBranch=main', '-c', 'advice.detachedHead=false', ...args],
    { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_AUTHOR_DATE: args.includes('commit') ? when : '', GIT_COMMITTER_DATE: when, GIT_CONFIG_GLOBAL: '/dev/null', GIT_EDITOR: 'true' } }).trim();
}
const be = (dir: string, who: Who) => { git(dir, 'config', 'user.name', who.name); git(dir, 'config', 'user.email', who.email); git(dir, 'config', 'pull.rebase', 'false'); };
function put(dir: string, files: Record<string, string>): void { for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); } }
function commit(dir: string, files: Record<string, string>, ...more: string[]): string { put(dir, files); git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'x', ...more); return git(dir, 'rev-parse', 'HEAD'); }
function team() {
  const dir = root(), hub = path.join(dir, 'hub.git'), mine = path.join(dir, 'mine'), alex = path.join(dir, 'alex');
  git(dir, 'init', '-q', '--bare', hub);
  git(dir, 'clone', '-q', hub, mine); be(mine, ME);
  commit(mine, { 'src/a.ts': 'a', 'src/b.ts': 'b', 'web/c.ts': 'c' });
  git(mine, 'push', '-q', 'origin', 'main');
  git(dir, 'clone', '-q', hub, alex); be(alex, ALEX);
  return { dir, hub, mine, alex, saves: path.join(dir, 'saves') };
}
function filesOf(dir: string, at = ''): string[] { return fs.readdirSync(path.join(dir, at), { withFileTypes: true }).flatMap(e => e.name === '.git' ? [] : e.isDirectory() ? filesOf(dir, path.posix.join(at, e.name)) : [path.posix.join(at, e.name)]); }
const looker = (dir: string, saves: string, afresh = false) => { const p = new Pulled(dir, afresh, saves); return { p, look: () => p.look(() => filesOf(dir)) }; };

test('the first look counts nothing, a pull counts each file of each commit, once', async () => {
  const { mine, alex, saves } = team();
  commit(alex, { 'src/a.ts': 'a0' }); git(alex, 'push', '-q');
  git(mine, 'pull', '-q');
  const { p, look } = looker(mine, saves);
  assert.equal(await look(), undefined);
  commit(alex, { 'src/a.ts': 'a1', 'src/b.ts': 'b1' }); commit(alex, { 'src/a.ts': 'a2', 'new/d.ts': 'd' }); git(alex, 'push', '-q');
  git(mine, 'fetch', '-q');
  assert.equal(await look(), undefined, 'fetched is not pulled');
  git(mine, 'pull', '-q');
  const found = (await look())!;
  assert.deepEqual([found.commits, found.files, found.folders], [2, 4, { src: 3, new: 1 }]);
  assert.equal(await look(), undefined);
  assert.equal(await looker(mine, saves).look(), undefined, 'nor after a restart');
  p.counted(found, { src: 1 });
  const news = await looker(mine, saves).p.news();
  assert.deepEqual([news.last?.commits, news.last?.names, news.last?.raised, news.crews, news.ask], [2, ['Alex Poe'], ['src'], { src: { level: 1, name: 'Alex Poe' } }, []]);
  const kept = fs.readFileSync(pulledFile(mine, saves), 'utf8');
  for (const secret of ['Alex', 'alex@', 'Robin', 'robin@']) assert.ok(!kept.includes(secret), 'nobody is named in the file');
});

test('commits of the same files in the same second are not one', async () => {
  const { mine, alex, saves } = team(), { look } = looker(mine, saves);
  await look();
  for (let i = 0; i < 4; i++) { put(alex, { 'src/a.ts': 'a' + i }); git(alex, 'add', '-A'); clock -= 180; git(alex, 'commit', '-q', '-m', 'part ' + i, '--date=1800000000 +0000'); }
  git(alex, 'push', '-q'); git(mine, 'pull', '-q');
  assert.deepEqual((await look())!.folders, { src: 4 });
});

test('what came while nobody looked counts at the next look; a town counted afresh begins anew', async () => {
  const { mine, alex, saves } = team();
  await looker(mine, saves).look();
  commit(alex, { 'src/a.ts': 'a1' }); git(alex, 'push', '-q'); git(mine, 'pull', '-q');
  assert.equal(await looker(mine, saves, true).look(), undefined);
  commit(alex, { 'src/a.ts': 'a2' }); git(alex, 'push', '-q'); git(mine, 'pull', '-q');
  assert.deepEqual((await looker(mine, saves).look())!.folders, { src: 1 });
});

test("the user's own commits and merges don't count, whatever address they were made with here", async () => {
  const { mine, alex, saves } = team(), { look } = looker(mine, saves);
  await look();
  commit(mine, { 'web/c.ts': 'c1' });
  assert.equal(await look(), undefined);
  commit(mine, { 'web/c.ts': 'c2' }, '--author=Old Me <old@work.test>');
  commit(alex, { 'src/a.ts': 'a1' }); git(alex, 'push', '-q');
  git(mine, 'pull', '-q', '--no-edit');
  const found = (await look())!;
  assert.deepEqual([found.commits, found.folders], [1, { src: 1 }]);
});

test('rebased, picked and squashed commits, and taking one back, count once', async () => {
  const { mine, alex, saves } = team(), { look } = looker(mine, saves);
  await look();
  git(alex, 'checkout', '-q', '-b', 'work');
  commit(alex, { 'src/a.ts': 'a1' }); commit(alex, { 'src/a.ts': 'a2', 'src/b.ts': 'b1' }); git(alex, 'push', '-q', '-u', 'origin', 'work');
  git(mine, 'fetch', '-q'); git(mine, 'checkout', '-q', 'work');
  assert.deepEqual((await look())!.folders, { src: 3 });
  git(mine, 'checkout', '-q', 'main');
  assert.equal(await look(), undefined);
  // The same commits on top of another one of theirs.
  git(alex, 'checkout', '-q', 'main'); commit(alex, { 'web/c.ts': 'c1' }); git(alex, 'push', '-q');
  git(alex, 'checkout', '-q', 'work'); git(alex, 'rebase', '-q', 'main'); git(alex, 'push', '-q', '-f');
  git(mine, 'fetch', '-q'); git(mine, 'checkout', '-q', 'work'); git(mine, 'reset', '-q', '--hard', 'origin/work');
  assert.deepEqual((await look())!.folders, { web: 1 });
  // Squashed into the main branch.
  git(alex, 'checkout', '-q', 'main'); git(alex, 'merge', '-q', '--squash', 'work'); git(alex, 'commit', '-q', '-m', 'all of it'); git(alex, 'push', '-q');
  git(mine, 'checkout', '-q', 'main'); git(mine, 'pull', '-q');
  assert.equal(await look(), undefined);
  // Taken back: the file is as it was before.
  git(alex, 'revert', '--no-edit', 'HEAD'); git(alex, 'push', '-q'); git(mine, 'pull', '-q');
  assert.equal(await look(), undefined);
});

test("rebasing one's own work on theirs counts theirs", async () => {
  const { mine, alex, saves } = team(), { look } = looker(mine, saves);
  await look();
  commit(alex, { 'src/a.ts': 'a1' }); git(alex, 'push', '-q');
  commit(mine, { 'web/c.ts': 'c1' }); git(mine, 'pull', '-q', '--rebase');
  assert.deepEqual((await look())!.folders, { src: 1 });
});

test('repositories inside the folder, a folder inside a repository, and one that is put in later', async () => {
  const { dir, mine, alex, hub, saves } = team(), all = path.join(dir, 'all');
  fs.mkdirSync(all); fs.renameSync(mine, path.join(all, 'app'));
  const outer = looker(all, saves), inner = looker(path.join(all, 'app/src'), saves);
  await outer.look(); await inner.look();
  assert.equal(inner.p.elsewhere, true); assert.equal(outer.p.elsewhere, false);
  commit(alex, { 'src/a.ts': 'a1', 'web/c.ts': 'c1' }); git(alex, 'push', '-q'); git(path.join(all, 'app'), 'pull', '-q');
  assert.deepEqual((await outer.look())!.folders, { 'app/src': 1, 'app/web': 1 });
  assert.deepEqual((await inner.look())!.folders, { '': 1 });
  git(all, 'clone', '-q', hub, 'second');
  assert.equal(await outer.look(), undefined);
});

test('an address that may be the user waits for their word', async () => {
  const { dir, hub, mine, saves } = team(), other = path.join(dir, 'other'), { p, look } = looker(mine, saves);
  await look();
  git(dir, 'clone', '-q', hub, other); be(other, { name: 'Robin Reed', email: '1234+rreed@users.noreply.test' });
  commit(other, { 'src/a.ts': 'a1' }); git(other, 'push', '-q'); git(mine, 'pull', '-q');
  assert.equal(await look(), undefined);
  const [asked] = (await p.news()).ask;
  assert.deepEqual([asked?.name, asked?.address, asked?.commits, asked?.who], ['Robin Reed', '1234+rreed@users.noreply.test', 1, mark('1234+rreed@users.noreply.test')]);
  const again = looker(mine, saves);
  assert.deepEqual((await again.p.answer(asked!.who, false))!.folders, { src: 1 });
  assert.equal(await again.p.answer(asked!.who, false), undefined, 'once');
  commit(other, { 'src/a.ts': 'a2' }); git(other, 'push', '-q'); git(mine, 'pull', '-q');
  assert.deepEqual((await again.look())!.folders, { src: 1 }, 'not asked twice');
  be(other, { name: 'R', email: 'robin@work.test' });
  commit(other, { 'src/a.ts': 'a3' }); git(other, 'push', '-q'); git(mine, 'pull', '-q');
  assert.equal(await again.look(), undefined);
  assert.equal(await again.p.answer(mark('robin@work.test'), true), undefined);
  commit(other, { 'src/a.ts': 'a4' }); git(other, 'push', '-q'); git(mine, 'pull', '-q');
  assert.equal(await again.look(), undefined);
  assert.deepEqual((await again.p.news()).ask, []);
});

test('several people: who did most in a folder builds it', async () => {
  const { dir, hub, mine, alex, saves } = team(), sam = path.join(dir, 'sam'), { p, look } = looker(mine, saves);
  await look();
  commit(alex, { 'src/a.ts': 'a1', 'src/b.ts': 'b1' }); commit(alex, { 'web/c.ts': 'c1' }); git(alex, 'push', '-q');
  git(dir, 'clone', '-q', hub, sam); be(sam, SAM);
  for (let i = 0; i < 3; i++) commit(sam, { 'web/c.ts': 's' + i }); git(sam, 'push', '-q'); git(mine, 'pull', '-q');
  const found = (await look())!;
  p.counted(found, { src: 1, web: 2 });
  const { last, crews } = await p.news();
  assert.deepEqual([last?.commits, last?.names, crews.src?.name, crews.web?.name], [5, ['Sam Orr', 'Alex Poe'], 'Alex Poe', 'Sam Orr']);
  assert.deepEqual((await p.news(Date.now() + 25 * 3600e3)), { crews: {}, ask: [] });
});

test('no git, no commits, and a repository begun again are no problem', async () => {
  const { mine, saves } = team(), bare = root();
  put(bare, { 'src/a.ts': 'a' });
  assert.equal(await looker(bare, saves).look(), undefined);
  git(bare, 'init', '-q');
  assert.equal(await looker(bare, saves).look(), undefined);
  const { look } = looker(mine, saves);
  await look();
  fs.rmSync(path.join(mine, '.git'), { recursive: true });
  git(mine, 'init', '-q'); be(mine, ALEX); commit(mine, { 'src/a.ts': 'z' }); be(mine, ME); fs.rmSync(path.join(mine, '.git/logs'), { recursive: true });
  assert.equal(await look(), undefined);
});

test('who may be the user', () => {
  const c = (name: string, address: string) => ({ name, address });
  assert.ok(alike('robin@here.test', 'Robin Reed', c('robin reed', 'x@y.test')));
  assert.ok(alike('robin@here.test', 'Robin Reed', c('rr', '99+robin@users.noreply.test')));
  assert.ok(!alike('robin@here.test', 'Robin Reed', c('Alex Poe', 'alex@here.test')));
  assert.ok(!alike('me@here.test', '', c('', 'info@there.test')));
});
