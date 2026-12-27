// The trees and bushes people planted: in streets, parks, gardens, car parks and on squares. The wild ones are pictures of
// finer shapes (client/greenery.ts); these look alike, with the leaves drawn by the shader (LEAVES, client/three/solids.ts).
// One unit is a road cell.
import * as THREE from 'three';
import { box, cylinder, group, MADE } from './made.ts';
import { LEAVES, of } from './surfaces.ts';

export const GREENS = [0x5f9c45, 0x79ae4e, 0x4d8a48, 0x8ab84f] as const;
const BARK = 0x7d5a40, SOIL = 0x6e4630, STONE = 0xcfcabd;
const lit = (of_: number, k: number) => { const part = (s: number) => Math.min(255, Math.round((of_ >> s & 255) * k)) << s; return part(16) | part(8) | part(0); };

// A round of leaves, a little uneven. blades: leaves that stick out of it, so its edge isn't smooth.
export function leaves(r: number, colour: number, x: number, y: number, z: number, high = 0.92, blades = 0, fine = 1): THREE.Mesh {
  const g = new THREE.IcosahedronGeometry(r, fine), p = g.getAttribute('position'), v = new THREE.Vector3(), s = x * 31 + z * 17 + y * 7, at: number[] = [];
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + 0.08 * Math.sin(v.x / r * 5 + s) * Math.cos(v.z / r * 4 + v.y / r * 5 + s); v.multiplyScalar(k); at.push(v.x, v.y * high, v.z); }
  for (let i = 0; i < blades; i++) {
    const h = 1 - 1.75 * ((i * 0.618 + s) % 1 + 1) % 1, a = i * 2.4 + s, w = Math.sqrt(Math.max(0, 1 - h * h)), n = new THREE.Vector3(Math.cos(a) * w, h, Math.sin(a) * w), side = new THREE.Vector3(-Math.sin(a), 0.35, Math.cos(a)).normalize(), up = new THREE.Vector3().crossVectors(n, side), size = r * 0.24;
    const mid = n.clone().multiplyScalar(r * 0.98), q = [mid.clone().addScaledVector(side, size * 0.5), mid.clone().addScaledVector(up, size * 0.55).addScaledVector(n, size * 0.5), mid.clone().addScaledVector(side, -size * 0.5), mid.clone().addScaledVector(up, -size * 0.55).addScaledVector(n, size * 0.35)];
    for (const k of [0, 1, 2, 0, 2, 3]) at.push(q[k]!.x, q[k]!.y * high, q[k]!.z);
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); out.computeVertexNormals();
  // Round to the light, not faceted.
  const n = out.getAttribute('normal'), q = out.getAttribute('position'); for (let i = 0; i < n.count; i++) { v.fromBufferAttribute(q, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  const m = of(LEAVES, new THREE.Mesh(out, new THREE.MeshStandardMaterial({ color: colour, roughness: 0.95, side: THREE.DoubleSide }))); m.position.set(x, y, z); return m;
}

type Kind = 'round' | 'slim' | 'broad';
const SHAPES: Record<Kind, readonly (readonly [number, number, number, number, number])[]> = { // x, y, z, how large and how high for that, of a tree 1 high
  round: [[0, 0.62, 0, 0.23, 1], [-0.14, 0.54, 0.07, 0.16, 0.9], [0.15, 0.56, -0.02, 0.16, 0.9], [0.03, 0.5, 0.15, 0.15, 0.85], [0.01, 0.82, 0.01, 0.16, 0.95]],
  slim: [[0, 0.58, 0, 0.15, 1.9], [0.03, 0.42, 0.04, 0.125, 1.3], [0, 0.82, 0, 0.095, 1.6]],
  broad: [[0, 0.68, 0, 0.26, 0.85], [-0.22, 0.6, 0.05, 0.17, 0.8], [0.23, 0.62, -0.03, 0.17, 0.8], [0.05, 0.57, 0.2, 0.17, 0.75], [-0.06, 0.84, -0.02, 0.17, 0.8]],
};
// A tree so high, standing at x, y, z. i: which one, so no two that stand together are the same.
export function planted(high: number, x = 0, z = 0, y = 0, i = 0, kind: Kind = 'round', colour: number = GREENS[i % 4]!): THREE.Group {
  const a = i * 2.1 + x * 5, c = Math.cos(a), s = Math.sin(a), g = group(cylinder(0.034 * high, 0.55 * high, BARK, 0, 0, 0, 7));
  SHAPES[kind].forEach(([u, v, w, r, tall], k) => g.add(leaves(r * high, lit(colour, 0.94 + 0.05 * k), (u * c - w * s) * high, v * high, (u * s + w * c) * high, tall, kind === 'slim' ? 20 : 14)));
  g.position.set(x, y, z); return g;
}

function tub(): THREE.Group {
  const g = group(box(0.4, 0.075, 0.3, STONE, 0, 0, 0, 0.012), box(0.35, 0.012, 0.25, SOIL, 0, 0.07, 0, 0.004));
  ([[-0.11, 0.05, 0.075, 0], [0.02, -0.05, 0.085, 1], [0.12, 0.04, 0.07, 2], [0, 0.07, 0.055, 3]] as const).forEach(([x, z, r, k]) => g.add(leaves(r, GREENS[k], x, 0.075 + r * 0.6, z, 0.85, 14)));
  for (let k = 0; k < 9; k++) g.add(leaves(0.013, [0xf2c14e, 0xe86a7c, 0xf7f2e6][k % 3]!, -0.15 + k * 0.038, 0.135 + (k * 0.37 % 1) * 0.045, 0.02 + (k * 0.618 % 1) * 0.1, 1, 0, 0));
  return g;
}
// In the place of the old kit's (build.ts).
Object.assign(MADE, { 'suburban-tree-large': () => planted(0.74, 0, 0, 0, 0), 'suburban-tree-small': () => planted(0.56, 0, 0, 0, 1), 'suburban-planter': tub });
