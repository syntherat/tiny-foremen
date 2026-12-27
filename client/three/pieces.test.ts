import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { fine, piecesOf } from './pieces.ts';

test('the pieces have every triangle once, and only small ones go from afar', () => {
  const at: number[] = []; for (let i = 0; i < 300; i++) { const x = i * 1.5, z = i % 7 * 18, size = i % 3 ? 0.02 : 2; at.push(x, 0, z, x + size, 0, z, x, size, z); }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)), pieces = piecesOf(g);
  const drawn = () => pieces.flatMap(({ geometry: p }) => Array.from(p.index!.array.slice(p.drawRange.start, p.drawRange.start + p.drawRange.count)).filter((_, i) => i % 3 === 0).map(i => i / 3)).sort((a, b) => a - b);
  assert.ok(pieces.length > 5); assert.deepEqual(drawn(), [...Array(300).keys()]);
  fine(pieces, 10); assert.deepEqual(drawn(), [...Array(300).keys()].filter(i => i % 3 === 0));
  fine(pieces, 100); assert.equal(drawn().length, 300);
  for (const { geometry: p } of pieces) for (let i = p.drawRange.start; i < p.drawRange.start + p.drawRange.count; i++) assert.ok(p.boundingSphere!.distanceToPoint(new THREE.Vector3().fromArray(at, p.index!.getX(i) * 3)) < 1e-4);
});
