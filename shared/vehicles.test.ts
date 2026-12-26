import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { rowId, VEHICLES, type Area, type VehicleSheet } from './vehicles.ts';

const ART = new URL('../client/public/art/kenney/vehicles/', import.meta.url);
const sheet = JSON.parse(fs.readFileSync(new URL('vehicles.json', ART), 'utf8')) as VehicleSheet;

test('every vehicle in every colour has its size', () => {
  assert.deepEqual(Object.keys(sheet).sort(), VEHICLES.flatMap(v => v.paints.map(p => rowId(v.id, p))).sort());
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
