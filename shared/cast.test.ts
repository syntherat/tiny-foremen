import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { allFrames, BUILDER, CAST, castFor, frameOf, type CastInfo } from './cast.ts';

test('every frame has its own place on the sheet', () => {
  allFrames().forEach(({ name, dir, n }, i) => assert.equal(frameOf(name, dir, n), i, `${name} ${dir} ${n}`));
});

test('an agent always gets the same character, and they all get a part', () => {
  assert.equal(castFor('abc:main'), castFor('abc:main'));
  const seen = new Set(Array.from({ length: 400 }, (_, i) => castFor(`session-${i}:main`)));
  assert.equal(seen.size, CAST.length);
});

test('every character has a sheet in the page art, with a head in every frame', () => {
  const art = new URL('../client/public/art/kenney/people/', import.meta.url);
  const info = JSON.parse(fs.readFileSync(new URL('cast.json', art), 'utf8')) as CastInfo;
  for (const id of [...CAST, BUILDER]) {
    assert.ok(fs.existsSync(new URL(`${id}.png`, art)), `${id}.png: run node scripts/render-cast.ts`);
    assert.equal(info.heads[id]?.length, allFrames().length, id);
  }
});
