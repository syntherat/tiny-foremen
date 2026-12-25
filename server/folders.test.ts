import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { folderName, sameName, slashed, swapIn } from './folders.ts';

const WINDOWS = process.platform === 'win32', dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'folders-')));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('on Windows a folder has one name, however it is written', { skip: !WINDOWS }, () => {
  const shop = path.join(dir, 'My Shop é');
  fs.mkdirSync(shop);
  for (const name of [shop, shop.toUpperCase(), shop[0]!.toLowerCase() + shop.slice(1), shop.replaceAll('\\', '/'), shop + '\\']) assert.equal(folderName(name), shop, name);
  assert.equal(folderName('c:\\not\\There'), 'C:\\not\\There');
  const link = path.join(dir, 'link');
  fs.symlinkSync(shop, link, 'junction');
  assert.equal(folderName(link), link, 'as it was asked');
  assert.ok(sameName('C:\\a', 'c:\\A'));
});

test('elsewhere it stays as it is: there a and A are two folders', { skip: WINDOWS }, () => {
  assert.equal(folderName('/a/B'), '/a/B');
  assert.ok(!sameName('/a', '/A'));
});

test('a draft takes the place of a file that another program has open for a moment', async () => {
  const file = path.join(dir, 'town.json'), draft = file + '.tmp';
  fs.writeFileSync(file, 'old'); fs.writeFileSync(draft, 'new');
  const other = spawn(process.execPath, ['-e', 'const f = require("fs").openSync(process.argv[1]); console.log("open"); setTimeout(() => {}, 120)', file], { stdio: ['ignore', 'pipe', 'inherit'] });
  await once(other.stdout!, 'data');
  swapIn(draft, file);
  assert.equal(fs.readFileSync(file, 'utf8'), 'new');
  assert.throws(() => swapIn(draft, file), { code: 'ENOENT' });
  if (other.exitCode === null) await once(other, 'exit');
});

test('a path in a project has / in it', () => assert.equal(slashed(path.join('src', 'a', 'b.ts')), 'src/a/b.ts'));
