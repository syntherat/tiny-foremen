// One large shape, all over the city, in square pieces: only those in view are drawn, or whose shadow is. They share its numbers.
import * as THREE from 'three';

const SIDE = 48; // cells: smaller ones are more calls, which the whole city in view pays for
const SIZES = [0.03, 0.06, 0.12, 0.25]; // cells: triangles smaller than this come last, so they can be left out from afar

// ends: where in the order what is larger than each of SIZES stops; the last is all of it.
type Piece = { geometry: THREE.BufferGeometry; ends: number[] };
export function piecesOf(g: THREE.BufferGeometry): Piece[] {
  const at = g.getAttribute('position').array, from = g.index?.array, many = from?.length ?? at.length / 3, by = new Map<string, number[][]>(), order = new Uint32Array(many);
  for (let i = 0; i < many; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => (from ? from[i + k]! : i + k) * 3) as [number, number, number], d = (p: number, q: number) => Math.hypot(at[p]! - at[q]!, at[p + 1]! - at[q + 1]!, at[p + 2]! - at[q + 2]!);
    const key = Math.floor((at[a]! + at[b]! + at[c]!) / 3 / SIDE) + ':' + Math.floor((at[a + 2]! + at[b + 2]! + at[c + 2]!) / 3 / SIDE), long = Math.max(d(a, b), d(b, c), d(c, a)), small = SIZES.findIndex(s => long < s);
    let list = by.get(key); if (!list) by.set(key, list = [...SIZES, 0].map(() => []));
    list[small < 0 ? 0 : SIZES.length - small]!.push(i);
  }
  const index = new THREE.BufferAttribute(order, 1); let n = 0;
  return [...by.values()].map(lists => {
    const own = new THREE.BufferGeometry(), start = n, box = new THREE.Box3(), p = new THREE.Vector3();
    for (const [name, a] of Object.entries(g.attributes)) own.setAttribute(name, a);
    const ends = lists.map(list => { for (const i of list) for (let k = 0; k < 3; k++) { const q = order[n++] = from ? from[i + k]! : i + k; box.expandByPoint(p.set(at[q * 3]!, at[q * 3 + 1]!, at[q * 3 + 2]!)); } return n - start; });
    own.setIndex(index); own.setDrawRange(start, n - start); own.boundingBox = box; own.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return { geometry: own, ends };
  });
}
// So far away that a cell is so many of the screen's points wide: without what is smaller than one of them.
export function fine(pieces: readonly Piece[], cell: number): void {
  const out = SIZES.filter(s => s * cell < 1).length;
  for (const { geometry: g, ends } of pieces) g.setDrawRange(g.drawRange.start, ends[SIZES.length - out]!);
}
