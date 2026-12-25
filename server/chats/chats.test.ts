import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { AccountLists, appFolder } from './accounts.ts';
import { recordName, Records } from './records.ts';
import { changed, hasWords, said, stepOf } from './words.ts';

// All of it is made up: no test reads real conversations.
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'foremen-chats-'))), root = path.join(dir, 'projects');
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const shop = path.join(dir, 'shop'), inner = path.join(shop, 'admin'), sister = path.join(dir, 'shop-old');
for (const f of [shop, inner, sister]) fs.mkdirSync(f, { recursive: true });

let clock = Date.parse('2026-05-01T10:00:00Z');
const row = (type: string, content: unknown, cwd: string, more: object = {}) => JSON.stringify({ parentUuid: null, isSidechain: false, type, message: { role: type, content }, timestamp: new Date(clock += 60e3).toISOString(), cwd, ...more });
const you = (text: string, cwd = shop, more: object = {}) => row('user', text, cwd, more), claude = (text: string, cwd = shop) => row('assistant', [{ type: 'text', text }], cwd);
const named = (customTitle: string) => JSON.stringify({ type: 'custom-title', customTitle, sessionId: 'x' });
function write(id: string, folder: string, ...lines: string[]): string {
  const file = path.join(root, recordName(folder), id + '.jsonl');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, lines.map(l => l + '\n').join(''));
  return file;
}

test('only what was said is taken: not what tools gave back, nor what programs added', () => {
  assert.ok(!hasWords(Buffer.from(row('user', [{ tool_use_id: 't', type: 'tool_result', content: 'secret file' }], shop))));
  assert.ok(!hasWords(Buffer.from('{"type":"api-request","sessionId":"x"}')));
  assert.ok(hasWords(Buffer.from(you('hello')))); assert.ok(hasWords(Buffer.from(named('x'))));
  assert.equal(said('<system-reminder>\nnot mine\n</system-reminder>\nPaint it blue'), 'Paint it blue');
  assert.equal(said('<command-name>/clear</command-name><command-message>clear</command-message><command-args>now</command-args>'), '/clear now');
  assert.equal(said('<pasted_content id="1">a log</pasted_content> what is this?'), 'a log what is this?');
  assert.equal(said('[Request interrupted by user]'), '');
});

test('a step says in a line what was done', () => {
  assert.deepEqual(changed('a\nb\nc', 'a\nx\ny\nc'), [1, 2]);
  assert.equal(stepOf('Edit', { file_path: '/p/src/a.ts', old_string: 'a\nb', new_string: 'a\nc' }, '/p'), 'Changed src/a.ts  +1 -1');
  assert.equal(stepOf('Write', { file_path: '/p/b.ts', content: '1\n2\n' }, '/p'), 'Wrote b.ts, 2 lines');
  assert.equal(stepOf('Write', { file_path: 'C:\\p\\src\\b.ts', content: '1\n2\n' }, 'C:\\p'), 'Wrote src/b.ts, 2 lines');
  assert.equal(stepOf('Bash', { command: 'npm test\nls' }, '/p'), 'Ran npm test');
  assert.equal(stepOf('PowerShell', { command: 'npm test' }, '/p'), 'Ran npm test');
  assert.equal(stepOf('mcp__maps__find_place', {}, '/p'), 'Used find place');
});

test("a project's chats: its own, its worktrees' and its folders', newest first; not a sister's, nor a folder's that is a project itself", () => {
  const r = new Records(root), tree = path.join(shop, '.claude', 'worktrees', 'blue');
  write('a', shop, you('Add a size picker to the product page'), claude('Done: **SizePicker** is in `Page.tsx`.'), named('Size picker'));
  write('b', tree, you('Paint the door', tree));
  write('c', inner, you('Fix the login', inner));
  write('d', sister, you('Another shop', sister));
  write('e', shop, row('user', 'from a program', shop, { isMeta: true }), claude('Nobody asked'));
  assert.deepEqual(r.list(shop, [shop], '', false, undefined).chats.map(c => [c.id, c.title, c.gone]), [['c', 'Fix the login', undefined], ['b', 'Paint the door', true], ['a', 'Size picker', undefined]]);
  assert.deepEqual(r.list(shop, [shop, inner], '', false, undefined).chats.map(c => c.id), ['b', 'a'], 'admin is a project of its own now');
  assert.deepEqual(r.where(shop, [shop], 'a'), { cwd: shop, title: 'Size picker' });
  assert.equal(r.where(shop, [shop], 'b'), undefined, 'its folder is gone');
  assert.equal(r.read(shop, [shop], 'd'), undefined, "another project's");
  assert.equal(r.read(shop, [shop], '../shop-old/d'), undefined);
});

test('the search finds every word, tells where, and puts titles first', () => {
  const r = new Records(root), ids = (find: string) => r.list(shop, [shop], find, false, undefined).chats.map(c => c.id);
  write('f', shop, you('Something else'), claude('The size picker\nwas a good idea, see the DOOR too'));
  assert.deepEqual(ids('SIZE picker'), ['a', 'f']);
  assert.deepEqual(ids('door idea'), ['f']);
  assert.deepEqual(ids('door elephants'), []);
  const hit = r.list(shop, [shop], 'good idea', false, undefined).chats[0]!.hit!;
  assert.equal(hit.text.slice(hit.from, hit.to), 'good idea');
});

test('a chat that goes on: only what is new is read, and never half a line', () => {
  const r = new Records(root), file = write('g', shop, you('One')), said = () => r.read(shop, [shop], 'g')!.items.map(i => i.text), next = claude('Two') + '\n';
  assert.deepEqual(said(), ['One']);
  fs.appendFileSync(file, next.slice(0, 40));
  assert.deepEqual(said(), ['One']);
  fs.appendFileSync(file, next.slice(40));
  assert.deepEqual(said(), ['One', 'Two']);
  fs.writeFileSync(file, you('Anew') + '\n');
  assert.deepEqual(said(), ['Anew'], 'written anew');
});

test('a long chat comes in parts, the end first', () => {
  const r = new Records(root);
  write('h', shop, ...Array.from({ length: 200 }, (_, i) => you(`Message ${i}`)));
  const end = r.read(shop, [shop], 'h')!, before = r.read(shop, [shop], 'h', end.from)!;
  assert.equal(end.items.at(-1)!.text, 'Message 199');
  assert.equal(before.from + before.items.length, end.from);
  assert.equal(before.items.at(-1)!.text, `Message ${end.from - 1}`);
});

test("chats of another account are left out, those in no account's list stay", () => {
  const home = path.join(dir, 'home'), app = appFolder(home, {}, 'darwin'), r = new Records(root), put = (account: string, id: string) => { const at = path.join(app, 'claude-code-sessions', account, 'org'); fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(path.join(at, `local_${id}.json`), JSON.stringify({ cliSessionId: id, title: 'x' })); };
  const lists = new AccountLists(home, app), seen = (all = false) => r.list(shop, [shop], '', all, lists.now()), config = (id: string) => fs.writeFileSync(path.join(app, 'config.json'), JSON.stringify({ lastKnownAccountUuid: id }));
  assert.equal(lists.now(), undefined, 'no app here');
  put('me', 'a'); put('them', 'c'); put('them', 'h');
  config('me');
  const mine = seen();
  assert.equal(mine.others, 2);
  assert.ok(mine.chats.some(c => c.id === 'a') && mine.chats.some(c => c.id === 'g') && !mine.chats.some(c => c.id === 'c'));
  assert.equal(seen(true).chats.length, mine.chats.length + 2);
  config('them');
  assert.ok(seen().chats.some(c => c.id === 'c') && !seen().chats.some(c => c.id === 'a'), 'after a change of account');
  fs.writeFileSync(path.join(app, 'config.json'), 'not json');
  assert.equal(seen().others, undefined, 'nothing can be told: all are shown');
});
