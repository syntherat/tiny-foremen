import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import './airportModels.ts';
import { rowId, vehicleModel, VEHICLES, type VehicleSheet } from '../../shared/vehicles.ts';
import { SHIP_SIZES, type ShipKind } from '../../shared/city/ships.ts';
import './carModels.ts';
import { MADE } from './made.ts';
import { LONG, plane, type PlaneKind } from './planeModels.ts';
import { ship } from './shipModels.ts';
import { TRAINS } from './trainModels.ts';

const read = (f: string) => fs.readFileSync(new URL('../../client/' + f, import.meta.url), 'utf8');
const sizeOf = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
const person = Number(/UNIT = ([\d.]+)/.exec(read('city/moves.ts'))![1]) / 96; // cells: 96 pixels to one

test('trains, ships, boats and planes are bigger than people', () => {
  const all: [string, THREE.Object3D][] = [...TRAINS.flatMap(t => t.cars.map(c => [`${t.name} ${c.kind}`, c.make(0x2f6fb0)] as [string, THREE.Object3D])),
    ...Object.keys(SHIP_SIZES).map(k => ['ship ' + k, ship(k as ShipKind, 0x274b86)] as [string, THREE.Object3D]), ...Object.keys(LONG).map(k => ['plane ' + k, plane(k as PlaneKind, 0x24539c)] as [string, THREE.Object3D])];
  for (const [name, o] of all) { const s = sizeOf(o); assert.ok(s.z > person * 1.8, `${name} is ${(s.z / person).toFixed(1)} people long`); assert.ok(s.y > person * 0.9, `${name} is ${(s.y / person).toFixed(1)} people high`); }
});

// The traffic goes by the sheet: what is added to a model must not make it longer or wider than that says.
test('every vehicle is as big as its row says, with its lamps where the row has them', () => {
  const sheet = JSON.parse(read('public/art/kenney/vehicles/vehicles.json')) as VehicleSheet;
  for (const { id, paints } of VEHICLES) for (const paint of paints) {
    const row = sheet[rowId(id, paint)]!, o = MADE[vehicleModel(id, paint)]!(), s = sizeOf(o), { head, tail } = o.userData.lamps as { head: number[]; tail: number[] };
    assert.ok(Math.abs(s.x * 3 - row.wide) < 0.02 && Math.abs(s.z * 3 - row.long) < 0.02, `${id}/${paint} is ${(s.z * 3).toFixed(2)} by ${(s.x * 3).toFixed(2)}, not ${row.long} by ${row.wide}`);
    for (const k of [0, 1, 2]) { assert.ok(Math.abs(head[k]! * 3 - row.head[k]!) < 0.02, `${id}/${paint}: headlights`); assert.ok(Math.abs(tail[k]! * 3 - row.tail[k]!) < 0.02, `${id}/${paint}: tail lamps`); }
  }
});
