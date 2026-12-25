import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { METRES, SHIP_SIZES, type ShipKind } from '../../shared/city/ships.ts';
import { ship } from './shipModels.ts';

test('every ship is as big as the city thinks it is, and stands in the water', () => {
  for (const [kind, { long, wide }] of Object.entries(SHIP_SIZES)) {
    const box = new THREE.Box3().setFromObject(ship(kind as ShipKind, 0x274b86)), size = box.getSize(new THREE.Vector3()).multiplyScalar(METRES);
    assert.ok(Math.abs(size.z - long) < Math.max(3, long * 0.2), `${kind} is ${size.z.toFixed(1)} m long`);
    assert.ok(Math.abs(size.x - wide) < Math.max(1.5, wide * 0.25), `${kind} is ${size.x.toFixed(1)} m wide`);
    assert.ok(box.min.y < 0 && box.max.y > 0);
  }
});
