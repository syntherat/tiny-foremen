import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { CHARACTERS, type Character, type Dir } from './masterPlan.ts';
import { modernLook, type Use } from './modernLooks.ts';
import { layOutPlot, touches, type Base } from './plotLayout.ts';

const USES: Use[] = ['hall', 'code', 'docs', 'data', 'media', 'scripts', 'tests'];
// A plot's building land, by character (shared/masterPlan.ts, LAYOUT, less the ring of lawn).
const SIDE: Record<Character, number> = { farmland: 10, industrial: 7, village: 4, suburb: 4, city: 4 };

const origins: Record<string, { base: Base }> = {};
for (const kit of ['suburban', 'commercial', 'industrial', 'made', 'cars']) {
  Object.assign(origins, JSON.parse(fs.readFileSync(new URL(`../client/public/art/kenney/${kit}/origins.json`, import.meta.url), 'utf8')));
}
const baseOf = (key: string) => origins[key.split('/').pop()!]!.base;

function everyPlot(visit: (name: string, look: ReturnType<typeof modernLook>, spots: ReturnType<typeof layOutPlot>, side: number) => void): void {
  for (const character of CHARACTERS) for (const use of USES) for (let level = 0; level <= 4; level++) for (const front of ['N', 'E', 'S', 'W'] as Dir[]) {
    const side = SIDE[character], look = modernLook(use, character, level);
    visit(`${character} ${use} level ${level} facing ${front}`, look, layOutPlot(look, { x: 20, y: 30, w: side, h: side }, front, baseOf), side);
  }
}

test('nothing on a plot touches anything else, whatever its character, use, level and front', () => {
  everyPlot((name, _look, spots) => {
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => assert.ok(!touches(a.box, b.box, 0), `${name}: ${a.id} and ${b.id}`)));
  });
});

test('everything fits on its plot, and no extra has to be left out', () => {
  everyPlot((name, look, spots, side) => {
    assert.equal(spots.length, 1 + look.extras.length, name);
    for (const { id, box } of spots) {
      assert.ok(box.x0 > 20 - 0.01 && box.y0 > 30 - 0.01 && box.x1 < 20 + side + 0.01 && box.y1 < 30 + side + 0.01, `${name}: ${id}`);
    }
  });
});

test('main buildings keep a good size', () => {
  everyPlot((name, _look, spots) => assert.ok(spots.find((s) => s.main)!.scale > 0.5, `${name}: ${spots.find((s) => s.main)!.scale}`));
});

test('what is behind comes first', () => {
  everyPlot((name, _look, spots) => {
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => {
      const bBehind = b.box.x1 <= a.box.x0 || b.box.y1 <= a.box.y0, aBehind = a.box.x1 <= b.box.x0 || a.box.y1 <= b.box.y0;
      assert.ok(aBehind || !bBehind, `${name}: ${b.id} is behind ${a.id}`);
    }));
  });
});
