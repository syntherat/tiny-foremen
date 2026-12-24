import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { drawnAt, type VehicleSheet } from './vehicles.ts';

const read = (f: string) => fs.readFileSync(new URL('../client/' + f, import.meta.url), 'utf8');
const sheet = Object.entries(JSON.parse(read('public/art/kenney/vehicles/vehicles.json')) as VehicleSheet);

test('vehicles are drawn bigger than people, and still fit their half of the street', () => {
  const tall = Number(/UNIT = ([\d.]+)/.exec(read('city/foreman.ts'))![1]); // pixels to a person's height
  for (const [id, row] of sheet) {
    const k = drawnAt(row.wide);
    assert.ok(row.long * k * 32 > tall, `${id} is hardly longer than a person is tall`);
    if (!id.startsWith('harvester')) assert.ok(row.wide * k <= 0.801, `${id} is too wide: ${row.wide * k}`); // a harvester always was
  }
});
