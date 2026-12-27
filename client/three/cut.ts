// A shape cut off at planes: what is beyond them is gone, and what lies across them ends there. For what is only partly built.
import * as THREE from 'three';

type Numbers = Float32Array | Int8Array | Uint8Array | Uint16Array;

// Three corners to a triangle. planes: what is on their side stays. at: where the shape stands, first.
export function cut(g: THREE.BufferGeometry, planes: readonly THREE.Plane[], at?: THREE.Matrix4): THREE.BufferGeometry {
  const kinds = Object.entries(g.attributes).map(([name, a]) => ({ name, size: a.itemSize, normalized: a.normalized, from: a.array as Numbers })), wide = kinds.reduce((n, k) => n + k.size, 0), index = g.index?.array, many = index?.length ?? g.getAttribute('position').count;
  const first: Record<string, number> = {}; let next = 0; for (const k of kinds) { first[k.name] = next; next += k.size; }
  const P = first.position!, N = first.normal, out: number[] = [], v = new THREE.Vector3(), turn = at && new THREE.Matrix3().getNormalMatrix(at);
  const corner = (i: number): number[] => {
    const c: number[] = []; for (const k of kinds) for (let j = 0; j < k.size; j++) c.push(k.from[i * k.size + j]!);
    if (at) { v.set(c[P]!, c[P + 1]!, c[P + 2]!).applyMatrix4(at); c[P] = v.x; c[P + 1] = v.y; c[P + 2] = v.z; if (N !== undefined) { const l = v.set(c[N]!, c[N + 1]!, c[N + 2]!).length(); v.applyMatrix3(turn!).setLength(l); c[N] = v.x; c[N + 1] = v.y; c[N + 2] = v.z; } }
    return c;
  };
  const way = at && at.determinant() < 0 ? [0, 2, 1] : [0, 1, 2]; // what is mirrored has its corners the wrong way round
  for (let i = 0; i < many; i += 3) {
    let ring = way.map(k => corner(index ? index[i + k]! : i + k));
    for (const { normal: n, constant } of planes) {
      const far = ring.map(c => c[P]! * n.x + c[P + 1]! * n.y + c[P + 2]! * n.z + constant); if (far.every(d => d >= 0)) continue;
      const kept: number[][] = [];
      ring.forEach((c, k) => {
        const j = (k + 1) % ring.length, a = far[k]!, b = far[j]!, to = ring[j]!;
        if (a >= 0) kept.push(c);
        if (a >= 0 !== b >= 0) { const t = a / (a - b); kept.push(c.map((x, q) => x + (to[q]! - x) * t)); }
      });
      ring = kept; if (ring.length < 3) break;
    }
    for (let k = 1; k + 1 < ring.length; k++) for (const c of [ring[0]!, ring[k]!, ring[k + 1]!]) for (const x of c) out.push(x);
  }
  const n = out.length / wide, made = new THREE.BufferGeometry();
  for (const k of kinds) {
    const to = new (k.from.constructor as new (n: number) => Numbers)(n * k.size), o = first[k.name]!, whole = !(to instanceof Float32Array);
    for (let i = 0; i < n; i++) for (let j = 0; j < k.size; j++) { const x = out[i * wide + o + j]!; to[i * k.size + j] = whole ? Math.round(x) : x; }
    made.setAttribute(k.name, new THREE.BufferAttribute(to, k.size, k.normalized));
  }
  return made;
}
// Several of them, as one.
export function joined(all: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const made = new THREE.BufferGeometry(); if (!all.length) return made;
  for (const [name, a] of Object.entries(all[0]!.attributes)) {
    const parts = all.map(g => g.getAttribute(name).array as Numbers), to = new (parts[0]!.constructor as new (n: number) => Numbers)(parts.reduce((n, p) => n + p.length, 0)); let at = 0;
    for (const p of parts) { to.set(p, at); at += p.length; }
    made.setAttribute(name, new THREE.BufferAttribute(to, a.itemSize, a.normalized));
  }
  return made;
}
