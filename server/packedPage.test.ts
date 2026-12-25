import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { PackedPage, type Pack } from './packedPage.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'foremen-packed-')), at = (f: string) => path.join(root, f);
after(() => fs.rmSync(root, { recursive: true, force: true }));

test('the phone\'s page is packed once, and again when something in it changed', async () => {
  for (const f of ['client/main.ts', 'client/public/art/a.png', 'shared/b.ts']) { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), 'x'); }
  const packs: string[] = [], quiet = console.error;
  let works = true;
  const pack: Pack = async (_, art) => { packs.push(art); fs.mkdirSync(at('out'), { recursive: true }); if (!works) throw new Error('a mistake in the source'); };
  const page = () => new PackedPage(at('out'), root, pack);
  const one = page();
  assert.deepEqual(await Promise.all([one.ready(), one.ready()]), [true, true]);
  assert.equal(packs.length, 1, 'two that ask at once');
  await one.ready(); await page().ready();
  assert.equal(packs.length, 1, 'nothing changed, also after a restart');
  fs.writeFileSync(at('shared/b.ts'), 'xy'); await one.ready();
  assert.equal(packs.length, 2); assert.equal(packs[1], packs[0], 'the art is the same');
  fs.writeFileSync(at('client/a.test.ts'), 'x'); await one.ready();
  assert.equal(packs.length, 2, 'tests are not in the page');
  fs.writeFileSync(at('client/public/art/a.png'), 'xy'); await one.ready();
  assert.notEqual(packs[2], packs[0]);
  console.error = () => {};
  try {
    works = false; fs.rmSync(at('shared/b.ts'));
    assert.equal(await one.ready(), true, 'the page from before');
    fs.rmSync(at('out'), { recursive: true });
    assert.equal(await one.ready(), false, 'none at all');
  } finally { console.error = quiet; }
});
