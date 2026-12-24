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
  const was = { design: 'market', rect: { x: 1, y: 2, w: 2, h: 2 }, front: 'S' };
  recordEvent(db, id, BEGUN, { sites: ['a'] }, now - 60e3); // as they were written before
  recordEvent(db, id, BEGUN, { sites: ['b', 'c'], was: { b: was } }, now - 50e3);
  assert.deepEqual(begunOf(db, id, now), { a: { at: now - 60e3 }, b: { at: now - 50e3, was }, c: { at: now - 50e3 } });
});

test('no more than four large projects at once', () => {
  const view = (n: number) => ({ sites: Array.from({ length: n }, (_, i) => ({ id: 's' + i, design: 'tower' })) }) as unknown as CityView, now = 1e12;
  assert.equal(begin(view(0), view(9), {}, now).sites.length, 4);
  assert.equal(begin(view(0), view(9), { x: { at: now - 1000 }, y: { at: now - 1000 }, z: { at: 5 } }, now).sites.length, 2);
  assert.deepEqual(begin(view(3), view(3), {}, now).sites, []);
  const small = { sites: [{ id: 's0', design: 'market', rect: 'here', front: 'S' }] } as unknown as CityView;
  assert.deepEqual(begin(small, view(2), {}, now), { sites: ['s0', 's1'], was: { s0: { design: 'market', rect: 'here', front: 'S' } } }, 'what stood there is kept');
});
