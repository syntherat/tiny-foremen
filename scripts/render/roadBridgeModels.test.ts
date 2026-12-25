import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { deckAt, LEAF, type RoadBridgeKind } from '../../shared/city/roadBridges.ts';
import { longOf, SHIP_SIZES, wideOf } from '../../shared/city/ships.ts';
import { roadBridge } from './roadBridgeModels.ts';

const LONG = 90, WET: [number, number] = [9, 81], of = (kind: RoadBridgeKind, open = 0) => ({ kind, long: LONG, wet: WET, body: WET, rise: 2.1, climb: 21, paint: 0x35618e, open });
const triangles = (g: THREE.Object3D) => {
  const out: THREE.Triangle[] = []; g.updateMatrixWorld(true);
  g.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const { index, attributes: { position } } = m.geometry, n = index?.count ?? position!.count, at = (k: number) => new THREE.Vector3().fromBufferAttribute(position!, index ? index.getX(k) : k).applyMatrix4(m.matrixWorld); for (let k = 0; k < n; k += 3) out.push(new THREE.Triangle(at(k), at(k + 1), at(k + 2))); });
  return out;
};

test('every kind of road bridge has a clear road from end to end', () => {
  for (const kind of ['beam', 'girder', 'arch', 'truss', 'stayed', 'suspension', 'opening'] as const) {
    const ray = new THREE.Raycaster(), g = roadBridge(of(kind)); g.updateMatrixWorld(true); g.traverse(o => { if ((o as THREE.Mesh).isMesh) ((o as THREE.Mesh).material as THREE.Material).side = THREE.DoubleSide; });
    for (const z of [-0.45, 0.45]) for (let s = 1; s < LONG; s += 4.3) {
      const y = deckAt(of(kind), s); ray.set(new THREE.Vector3(s, y + 1.4, z), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(g, true)[0];
      assert.ok(hit && Math.abs(hit.point.y - y) < 0.15, `${kind} at ${s.toFixed(0)}: ${hit ? (hit.point.y - y).toFixed(2) + ' over the road' : 'no road'}`);
    }
  }
});

test('open, an opening bridge lets the biggest ship through; shut, it does not', () => {
  const middle = LONG / 2, room = new THREE.Box3(new THREE.Vector3(middle - wideOf('container') / 2 - 0.4, 0.05, -longOf('container')), new THREE.Vector3(middle + wideOf('container') / 2 + 0.4, 12, longOf('container')));
  assert.equal(Math.max(...Object.values(SHIP_SIZES).map(s => s.wide)), SHIP_SIZES.container.wide);
  assert.ok(triangles(roadBridge(of('opening', 1))).every(t => !room.intersectsTriangle(t)), 'nothing is left in its way');
  assert.ok(triangles(roadBridge(of('opening'))).some(t => room.intersectsTriangle(t)));
  assert.ok(LEAF * 2 > wideOf('container') + 1);
});

test('drawn in two parts, what moves and what stands still, nothing of an opening bridge is lost', () => {
  const count = (part?: { from: number; to: number; moves: boolean }) => triangles(roadBridge({ ...of('opening'), ...part && { part } })).length, whole = { from: 0, to: LONG };
  const moves = count({ ...whole, moves: true }), still = count({ ...whole, moves: false });
  assert.ok(moves > 0 && still > moves); assert.equal(moves + still, count());
});
