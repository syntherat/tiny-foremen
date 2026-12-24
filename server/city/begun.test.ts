import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { LONGEST } from '../../shared/city/bigWorks.ts';
import type { CityView } from '../../shared/city/view.ts';
import { begin, BEGUN, begunOf } from './begun.ts';
import { openStore, storeFile } from './persistence/store.ts';
import { claimWorld, recordEvent } from './persistence/worlds.ts';

test('when a large project began is read back from the history, until it is long done', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'begun-')), db = openStore(storeFile(dir));
  t.after(() => { db.close(); fs.rmSync(dir, { recursive: true }); });
  const { id } = claimWorld(db, { project: '/p', name: 'p', seed: 1, rules: 1 }), now = 1e12;
  recordEvent(db, id, BEGUN, { sites: ['old'] }, now - LONGEST * 1000);
  recordEvent(db, id, BEGUN, { sites: ['a', 'b'] }, now - 60e3);
  assert.deepEqual(begunOf(db, id, now), { a: now - 60e3, b: now - 60e3 });
});

test('no more than four large projects at once', () => {
  const view = (n: number) => ({ sites: Array.from({ length: n }, (_, i) => ({ id: 's' + i, design: 'tower' })) }) as unknown as CityView, now = 1e12;
  assert.equal(begin(view(0), view(9), {}, now).length, 4);
  assert.equal(begin(view(0), view(9), { x: now - 1000, y: now - 1000, z: 5 }, now).length, 2);
  assert.deepEqual(begin(view(3), view(3), {}, now), []);
});
