// What shines on a festive model, for the light round it at night.
import * as THREE from 'three';

export type Shine = { x: number; y: number; z: number; wide: number; colour: number };

// What shines on a model: where, how wide the light round it is, and its colour; and one for all of it.
export function shinesOf(model: THREE.Object3D): { each: Shine[]; all?: Shine | undefined } {
  const each: Shine[] = [], box = new THREE.Box3(), ball = new THREE.Sphere(), c = new THREE.Color(0, 0, 0); model.updateMatrixWorld(true);
  model.traverse(o => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
    const m = [mesh.material].flat()[0] as THREE.MeshStandardMaterial; if (!m.emissive?.getHex() || !m.emissiveIntensity || m.userData.quiet || mesh.userData.quiet) return; // quiet: no light round it, the bulbs on it have that
    const own = new THREE.Box3().setFromObject(mesh); own.getBoundingSphere(ball); box.union(own); c.add(m.color);
    each.push({ ...ball.center, wide: Math.min(0.5, 0.05 + ball.radius * 5), colour: m.color.getHex() });
  });
  if (!each.length) return { each };
  box.getBoundingSphere(ball); c.multiplyScalar(1 / each.length);
  const most = 60, fewer = each.length > most ? each.filter((_, i) => i % Math.ceil(each.length / most) === 0) : each;
  return { each: fewer, all: { ...ball.center, wide: ball.radius * 2.6, colour: c.getHex() } };
}
