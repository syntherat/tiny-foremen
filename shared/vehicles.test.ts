import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { HEADINGS, rowId, VEHICLES, type Area, type VehicleSheet } from './vehicles.ts';

const ART = new URL('../client/public/art/kenney/vehicles/', import.meta.url);
const sheet = JSON.parse(fs.readFileSync(new URL('vehicles.json', ART), 'utf8')) as VehicleSheet, png = fs.readFileSync(new URL('vehicles.png', ART));

test('every vehicle in every colour is on the sheet, inside it, and no two overlap', () => {
  const wide = png.readUInt32BE(16), high = png.readUInt32BE(20), ids = VEHICLES.flatMap(v => v.paints.map(p => rowId(v.id, p)));
  assert.deepEqual(Object.keys(sheet).sort(), ids.sort());
  const taken = new Map<number, [number, number, number][]>(); // by line of the sheet: from, to, how high
  for (const [id, r] of Object.entries(sheet)) {
    assert.equal(r.at.length, HEADINGS, id);
    for (const [x, y] of r.at) {
      assert.ok(x >= 0 && y >= 0 && x + r.width <= wide && y + r.height <= high, id);
      taken.set(y, [...taken.get(y) ?? [], [x, x + r.width, r.height]]);
    }
  }
  const lines = [...taken].sort(([a], [b]) => a - b);
  lines.forEach(([y, list], n) => {
    list.sort((a, b) => a[0] - b[0]).forEach(([x], i) => assert.ok(i === 0 || x >= list[i - 1]![1]));
    assert.ok(y + Math.max(...list.map(l => l[2])) <= (lines[n + 1]?.[0] ?? high));
  });
  assert.ok(Math.max(wide, high) <= 4096, 'every graphics card can hold it');
});

test('a vehicle fits its lane, and its lamps are on its two ends', () => {
  for (const [id, r] of Object.entries(sheet)) {
    assert.ok(r.wide <= 0.9, `${id} is ${r.wide} tiles wide: a lane has 0.96 beside a bay`);
    assert.ok(r.head[2] > 0 && r.tail[2] < 0, id);
    for (const [side, up] of [r.head, r.tail]) assert.ok(side > 0.05 && side <= r.wide / 2 + 0.01 && up > 0.05 && up < 0.8, id);
  }
});

test('every part of a city has something to drive now', () => {
  for (const area of ['farm', 'village', 'homes', 'city', 'industry'] as Area[]) assert.ok(VEHICLES.some(v => !v.later && v.areas.includes(area)), area);
});
