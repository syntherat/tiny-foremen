// The files are listed in a thread of their own: the same list, and a folder that can't be read is only an error for who asked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { scanProject } from './scan.ts';
import { scanAside } from './scanner.ts';

test('lists the same files as on this thread, for several who ask at once', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiny-foremen-scan-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const f of ['a.ts', 'src/b.ts', 'src/deep/c.ts']) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), 'x'); }
  const here = scanProject(dir), [one, two] = await Promise.all([scanAside(dir), scanAside(dir)]);
  assert.equal(here.files.length, 3);
  assert.deepEqual(one, here);
  assert.deepEqual(two, here);
});
