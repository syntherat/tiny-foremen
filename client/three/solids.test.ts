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

test('from afar asphalt stays above the paving under it', () => {
  const slab = (w: number, top: number, color: number) => ({ geometry: new THREE.BoxGeometry(w, top, w).translate(0, top / 2, 0).toNonIndexed(), material: new THREE.MeshStandardMaterial({ color }) });
  for (const g of solidOf([slab(2, 0.01, 0xffffff), slab(1.98, 0.022, 0x000000)], false).levels) {
    const at = g.getAttribute('position'), paint = g.getAttribute('paint'), order = g.index!; let dark = -1, pale = -1;
    for (let i = 0; i < order.count; i += 3) { const k = [0, 1, 2].map(j => order.getX(i + j)), low = Math.min(...k.map(n => at.getY(n))); if (paint.getX(k[0]!) > 0.5) pale = Math.max(pale, low); else dark = Math.max(dark, low); }
    assert.ok(dark > 0.015 && dark > pale, `${dark} over ${pale}`);
  }
});
