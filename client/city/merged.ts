// The models of what stands in the city, by the name of their picture, each put together from its pieces as the picture
// maker does. Also off the page's own thread (client/three/siteWorker.ts).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import '../../scripts/render/scale.ts'; // registers the made models, as the scripts that draw them do
import '../../scripts/render/districts.ts';
import '../../scripts/render/cityBuildings.ts';
import '../../scripts/render/stationModels.ts';
import '../../scripts/render/signalModels.ts';
import '../../scripts/render/starterModels.ts';
import '../../scripts/render/towerModels.ts';
import '../../scripts/render/oldStationModels.ts';
import '../../scripts/render/airportModels.ts';
import { place } from '../../scripts/render/build.ts';
import { cityModels } from '../../scripts/render/cityModels.ts';
import type { Kit, Piece } from '../../scripts/render/scene.ts';
import { isAirPicture } from '../../shared/city/airportWorks.ts';

const ofAirport = (id: string): Piece[] => { const [model, tilt] = id.split('~'); return [{ kit: 'made', model: model!, turn: Number(tilt ?? 0) / 90 }]; };
const piecesOf = (id: string): Piece[] => isAirPicture(id) ? ofAirport(id) : cityModels[id] ?? [{ kit: id.slice(0, id.indexOf('-')) as Kit, model: id.slice(id.indexOf('-') + 1) }];

// What is mirrored has its corners the wrong way round: seen from behind, and dark.
function reversed(g: THREE.BufferGeometry): void {
  for (const { array, itemSize: n } of Object.values(g.attributes)) for (let i = 0; i + n * 3 <= array.length; i += n * 3) for (let k = i + n; k < i + n * 2; k++) { const was = array[k]!; array[k] = array[k + n]!; array[k + n] = was; }
}

// Between two pieces of a long job: the page gets its turn when this one has had a few milliseconds.
let since = 0;
export async function breathe(): Promise<void> {
  if (typeof document === 'undefined' || performance.now() - since < 5) return; // off its thread nobody waits
  await new Promise(done => setTimeout(done));
  since = performance.now();
}

// A model as few meshes as it has materials.
const built = new Map<string, Promise<{ geometry: THREE.BufferGeometry; material: THREE.Material }[]>>();
const shared = new Map<string, THREE.Material>();
export const forget = (id: string): void => { built.delete(id); }; // for who has made something else of it
// dress: how its materials are to look, once for each.
export function merged(id: string, dress: (m: THREE.Material) => THREE.Material = m => m) {
  let got = built.get(id);
  if (!got) built.set(id, got = (async () => {
    const group = new THREE.Group(), parts = new Map<string, { material: THREE.Material; list: THREE.BufferGeometry[] }>();
    for (const piece of piecesOf(id)) { await place(piece, group as unknown as THREE.Scene); await breathe(); }
    group.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    group.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    for (const mesh of meshes) {
      const whole = mesh.geometry, many = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      many.forEach((material, n) => {
        const m = material as THREE.MeshStandardMaterial;
        const key = [m.type, m.color?.getHex(), m.map?.uuid, m.flatShading, m.side, m.transparent, m.opacity, m.emissive?.getHex(), m.emissiveIntensity, m.roughness, m.metalness, m.vertexColors].join();
        let g = whole.index ? whole.toNonIndexed() : whole.clone();
        if (many.length > 1) {
          const spans = whole.groups.filter(s => s.materialIndex === n), keep = new THREE.BufferGeometry();
          for (const name of Object.keys(g.attributes)) {
            const a = g.getAttribute(name);
            keep.setAttribute(name, new THREE.Float32BufferAttribute(spans.flatMap(s => Array.from(a.array.slice(s.start * a.itemSize, (s.start + s.count) * a.itemSize))), a.itemSize));
          }
          g = keep;
        }
        if (!g.getAttribute('position')?.count) return;
        const clean = new THREE.BufferGeometry(), count = g.getAttribute('position').count;
        if (!g.getAttribute('normal')) g.computeVertexNormals();
        for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ...(m.vertexColors ? [['color', 3] as const] : [])] as const) {
          const a = g.getAttribute(name), out = new Float32Array(count * size);
          if (a) for (let i = 0; i < count; i++) for (let c = 0; c < size; c++) out[i * size + c] = a.getComponent(i, c);
          clean.setAttribute(name, new THREE.BufferAttribute(out, size));
        }
        clean.applyMatrix4(mesh.matrixWorld); if (mesh.matrixWorld.determinant() < 0) reversed(clean);
        let part = parts.get(key);
        if (!part) { let mat = shared.get(key); if (!mat) shared.set(key, mat = dress(m) as THREE.MeshStandardMaterial); parts.set(key, part = { material: mat, list: [] }); }
        part.list.push(clean);
      });
      await breathe();
    }
    return [...parts.values()].map(({ material, list }) => ({ material, geometry: mergeGeometries(list)! }));
  })());
  return got;
}
