import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { solidOf, topOf } from './solids.ts';

test('only what faces down is left out of a top, and the whole keeps it', () => {
  const [whole] = solidOf([{ geometry: new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), material: new THREE.MeshStandardMaterial({ color: 0x808080 }) }], false, 1).levels as [THREE.BufferGeometry], top = topOf(whole), at = whole.getAttribute('position'), order = whole.index!;
  assert.equal(order.count, 36); assert.equal(top.drawRange.count, 30); assert.equal(top.index, order);
  const low = (from: number, to: number) => { let n = 0; for (let i = from; i < to; i += 3) if ([0, 1, 2].every(k => at.getY(order.getX(i + k)) < 0)) n++; return n; };
  assert.equal(low(0, 30), 0); assert.equal(low(30, 36), 2);
});
