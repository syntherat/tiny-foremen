import assert from 'node:assert/strict';
import { test } from 'node:test';
import { districtOf, looksOf, quarterOf } from './looks.ts';
import type { Building } from '../shared/town.ts';
import type { World } from '../shared/terrain.ts';

const world: World = { seed: 4242, cx: 100, cy: 100, radius: 90 };

// A building of code files in `folder`, at (x, y).
function building(folder: string, x: number, y: number, ext = 'ts'): Building {
  return {
    folder, label: folder, rect: { x, y, w: 6, h: 5 }, door: { x: x + 3, y: y + 4 },
    desks: Array.from({ length: 8 }, (_, i) => ({ x: x + 1 + (i % 4), y: y + 1 + Math.floor(i / 4), file: `${folder}/f${i}.${ext}` })),
    hiddenFiles: 0,
  } as Building;
}

// 220 code folders whose names say nothing, all over the town: the screenshot's case.
const town = Array.from({ length: 220 }, (_, i) => building(`area${i % 11}/mod${i}`, 10 + (i % 15) * 12, 10 + Math.floor(i / 15) * 12));

test('the same building always looks the same', () => {
  for (const b of town.slice(0, 20)) assert.deepEqual(looksOf(b, 'meadow', world), looksOf(b, 'meadow', world));
});

test('a big town of workshops has many looks, not two', () => {
  const looks = town.map((b) => looksOf(b, 'meadow', world));
  const combos = new Set(looks.map((l) => `${l.roof} ${l.roofColor} ${l.walls} ${l.dormers} ${l.tower} ${l.awning}`));
  assert.ok(combos.size > 100, `${combos.size} different looks`);
  assert.ok(new Set(looks.map((l) => l.roof)).size >= 4, 'several roof shapes');
  assert.ok(new Set(looks.map((l) => l.roofColor)).size >= 30, 'many roof colours');
  assert.ok(looks.some((l) => l.tower) && looks.some((l) => l.dormers > 0) && looks.some((l) => l.awning), 'extras');
});

test('buildings in one quarter share its colours; quarters differ', () => {
  const quarters = new Map<string, Set<string>>();
  for (const b of town) {
    const q = quarterOf(b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2, world);
    const d = districtOf(b, 'meadow', world);
    const set = quarters.get(q) ?? new Set();
    set.add(d.roofs.join());
    quarters.set(q, set);
  }
  assert.ok(quarters.size >= 10, `${quarters.size} quarters`);
  for (const [q, palettes] of quarters) assert.equal(palettes.size, 1, `quarter ${q} has one look`);
  assert.ok(new Set([...quarters.values()].map((s) => [...s][0])).size >= 5, 'quarters look different');
});

test('every kind keeps what tells it apart', () => {
  const kindOf = (folder: string, ext = 'ts') => looksOf(building(folder, 50, 50, ext), 'desert', world);
  assert.equal(kindOf('server').topper, 'battlements');
  assert.equal(kindOf('server').roof, 'flat');
  assert.equal(kindOf('docs', 'md').topper, 'bellTurret');
  assert.equal(kindOf('tests').topper, 'dome');
  assert.equal(kindOf('data', 'json').roof, 'barn');
  assert.equal(kindOf('scripts').roof, 'leanTo');
  assert.equal(kindOf('ui').topper, 'banners');
  assert.equal(kindOf('lib').topper, 'twinChimneys');
});

test('the land shows: desert towns build flatter and in stone, snowy ones steeper', () => {
  const desert = town.map((b) => looksOf(b, 'desert', world));
  const boreal = town.map((b) => looksOf(b, 'boreal', world));
  assert.ok(desert.filter((l) => l.walls === 'stone').length > town.length * 0.6, 'mostly stone (adobe) in the desert');
  assert.ok(desert.some((l) => l.roof === 'flat'), 'flat roofs in the desert');
  assert.ok(boreal.every((l) => l.pitch > 1.2), 'steep roofs in the snow');
});
