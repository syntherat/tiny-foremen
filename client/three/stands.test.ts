import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { Solid } from './solids.ts';
import { Stands } from './stands.ts';

// A hall one cell high under a glass roof: walls only to the left and right of its middle, clear glass over all of it.
const box = (w: number, h: number, d: number, x: number, y: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, 0);
const walls = (() => { const a = box(0.4, 1, 2, -1, 0.5), b = box(0.4, 1, 2, 1, 0.5), g = new THREE.BufferGeometry(), n = a.getAttribute('position').count; g.setAttribute('position', new THREE.Float32BufferAttribute([...a.getAttribute('position').array, ...b.getAttribute('position').array], 3)); return g.setIndex([...a.index!.array, ...Array.from(b.index!.array, i => i + n)]); })();
const hall: Solid = { levels: [walls], clear: box(2.4, 0.1, 2, 0, 1.2).toNonIndexed(), reach: 2 }, shed: Solid = { levels: [box(1, 0.2, 1, 0, 0.1)], reach: 1 };
const down = (x: number, z: number) => ({ from: new THREE.Vector3(x, 10, z), way: new THREE.Vector3(0, -1, 0) });

test('a building is picked by its clear glass too, but the glass hides nothing', () => {
  const stands = new Stands();
  stands.set([{ p: { model: 'hall', x: 5, z: 5, turn: 1, id: 'station' }, solid: hall }, { p: { model: 'shed', x: 5, z: 5, turn: 0, id: 'shed' }, solid: shed }]);
  assert.equal(stands.at(down(5, 5)), 'station', 'the middle of the roof');
  assert.equal(stands.at(down(5, 6)), 'station', 'over a wall');
  assert.equal(stands.at(down(5, 8)), undefined, 'beside it');
  assert.deepEqual(stands.hits(down(5, 5)).map(h => h.id), ['shed'], 'what is under the glass is seen');
});
