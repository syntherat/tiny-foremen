import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boxOutline, insidePolygon, iso, puffScale } from './iso.ts';

const r = { x: 0, y: 0, w: 4, h: 4 };
const outline = boxOutline(r, 40);

test('a box covers its centre and the space above it', () => {
  const centre = iso(2, 2);
  assert.ok(insidePolygon(centre, outline));
  assert.ok(insidePolygon({ x: centre.x, y: centre.y - 35 }, outline));
});

test('the empty corners beside a box are not covered', () => {
  const left = iso(0, 4); // the base's left corner
  assert.ok(!insidePolygon({ x: left.x + 2, y: left.y + 8 }, outline)); // below the left wall
  const bottom = iso(4, 4);
  assert.ok(!insidePolygon({ x: bottom.x, y: bottom.y + 2 }, outline)); // in front
  assert.ok(!insidePolygon({ x: 0, y: -45 }, outline)); // above the top
});

test('puffScale: 1 zoomed in, grows zoomed out, capped', () => {
  assert.equal(puffScale(2), 1);
  assert.equal(puffScale(1), 1);
  assert.equal(puffScale(0.5), 2);
  assert.equal(puffScale(0.1), 3);
});
