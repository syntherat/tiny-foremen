import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { buildModernTown } from '../server/town/planned.ts';
import { CHARACTERS, type Dir } from './masterPlan.ts';
import { allModernPictures, characterAt, chimneysOf, lookOfBuilding, modernLook, pictureKey, pictureTurn, placeOnPlot, type Use } from './modernLooks.ts';

const USES: Use[] = ['hall', 'code', 'docs', 'data', 'media', 'scripts', 'tests'];
const SMALL = { x: 10, y: 10, w: 4, h: 4 };

test('every kind, character and level has a look, and every picture of it is in the page art', () => {
  const art = new URL('../client/public/art/', import.meta.url);
  const origins = new Map<string, Record<string, unknown>>();
  for (const id of allModernPictures()) {
    const kit = id.split('-')[0]!;
    if (!origins.has(kit)) origins.set(kit, JSON.parse(fs.readFileSync(new URL(`kenney/${kit}/origins.json`, art), 'utf8')));
    for (let turn = 0; turn < 4; turn++) {
      const key = pictureKey(id, turn);
      assert.ok(origins.get(kit)![key.split('/').pop()!], `${key} has an origin: run node scripts/copy-rendered.ts`);
      assert.ok(fs.existsSync(new URL(`${key}.png`, art)), `${key}.png`);
    }
  }
  for (const character of CHARACTERS) {
    for (const use of USES) {
      for (let level = 0; level <= 4; level++) {
        const look = modernLook(use, character, level);
        assert.ok(allModernPictures().includes(look.main.id), `${character} ${use} ${level}`);
        assert.ok(!look.extras.some((e) => e.id === look.main.id), 'no second of the main building');
      }
    }
  }
});

test('a building grows with its level', () => {
  for (const character of CHARACTERS) {
    const looks = [0, 4].map((level) => modernLook('code', character, level));
    assert.ok(looks[1]!.extras.length >= looks[0]!.extras.length, character);
  }
  assert.notEqual(modernLook('code', 'city', 0).main.id, modernLook('code', 'city', 4).main.id);
});

test('pictures turn to face the street; the commercial and industrial kits face the other way', () => {
  const dirs: Dir[] = ['S', 'E', 'N', 'W'];
  assert.deepEqual(dirs.map((d) => pictureTurn('suburban-building-type-a', d)), [0, 1, 2, 3]);
  assert.deepEqual(dirs.map((d) => pictureTurn('commercial-building-a', d)), [2, 3, 0, 1]);
  assert.equal(pictureKey('made-barn', 0), 'kenney/made/made-barn');
  assert.equal(pictureKey('made-barn', 3), 'kenney/made/made-barn-t3');
});

test('(u, v) on a plot: v 0 is its front, whichever way it faces', () => {
  assert.deepEqual(placeOnPlot(SMALL, 'S', 0.5, 0), { x: 12, y: 14 });
  assert.deepEqual(placeOnPlot(SMALL, 'N', 0.5, 0), { x: 12, y: 10 });
  assert.deepEqual(placeOnPlot(SMALL, 'E', 0.5, 0), { x: 14, y: 12 });
  assert.deepEqual(placeOnPlot(SMALL, 'W', 0.5, 0), { x: 10, y: 12 });
});

test("a town's buildings take their district's character", () => {
  const town = buildModernTown('/p/demo', ['README.md', 'src/a.ts', 'docs/a.md', 'data/a.json', 'tests/a.test.ts']);
  for (const b of town.buildings) {
    assert.ok(CHARACTERS.includes(characterAt(town, b.rect)));
    assert.ok(lookOfBuilding(b, town).main.id);
  }
});

test('chimneys turn with their building', () => {
  const [a] = chimneysOf('industrial-building-f', 0), [b] = chimneysOf('industrial-building-f', 2);
  assert.ok(a!.up > 100 && a!.up === b!.up);
  assert.ok(Math.abs(a!.x + b!.x) < 1e-9 && Math.abs(a!.y + b!.y) < 1e-9, 'half a turn puts it opposite');
  assert.deepEqual(chimneysOf('suburban-building-type-a', 1), []);
});
