import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { inView } from './inView.ts';

// Seen as the city is: from above at a slant, without perspective, from any side.
const looks = (angle: number, half: number) => {
  const c = new THREE.OrthographicCamera(-half, half, half * 0.6, -half * 0.6, 0.1, 400), y = 100 * Math.sin(Math.PI / 6), r = 100 * Math.cos(Math.PI / 6);
  c.position.set(Math.sin(angle) * r, y, Math.cos(angle) * r); c.lookAt(0, 0, 0); c.updateMatrixWorld(); c.updateProjectionMatrix();
  return c.projectionMatrix.clone().multiply(c.matrixWorldInverse);
};
const SUN = new THREE.Vector3(-3, 8, 5); // as in city.ts, from the picture's side

test('nothing is left out that shows, nor whose shadow does', () => {
  const reach = 2, all = new Float32Array(41 * 41 * 16), list = new Int32Array(41 * 41), m = new THREE.Matrix4();
  for (let i = 0; i < 41 * 41; i++) m.makeTranslation(i % 41 - 20, i % 3 === 0 ? 0.5 : 0, Math.floor(i / 41) - 20).toArray(all, i * 16);
  for (const angle of [0, 0.7, Math.PI / 4, 2, 4.4]) {
    const sees = looks(angle, 6), has = new Set(list.subarray(0, inView(sees.elements, all, reach, list))), sun = SUN.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    assert.ok(has.size < 41 * 41 * 0.6, `${has.size} of ${41 * 41} at ${angle}`);
    for (let i = 0; i < 41 * 41; i++) if (!has.has(i)) for (let k = 0; k < 60; k++) {
      const up = (k % 6) / 5, turn = k * 0.7, p = new THREE.Vector3(Math.cos(turn) * Math.sqrt(1 - up * up), up, Math.sin(turn) * Math.sqrt(1 - up * up)).multiplyScalar(reach).add(new THREE.Vector3(all[i * 16 + 12]!, all[i * 16 + 13]!, all[i * 16 + 14]!));
      const falls = p.clone().addScaledVector(sun, -p.y / sun.y);
      for (const q of [p, falls]) { q.applyMatrix4(sees); assert.ok(Math.abs(q.x) > 1 || Math.abs(q.y) > 1, `thing ${i} at ${angle}`); }
    }
  }
});

test('a larger one is seen from further off', () => {
  const sees = looks(0, 6).elements, one = (size: number) => { const all = new Float32Array(16); new THREE.Matrix4().makeScale(size, size, size).setPosition(12, 0, 0).toArray(all); return inView(sees, all, 1, new Int32Array(1)); };
  assert.equal(one(1), 0); assert.equal(one(4), 1);
});
