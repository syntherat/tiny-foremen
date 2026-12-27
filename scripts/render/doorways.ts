// Measures the way in to every building (scripts/render-doorways.ts), in the render page.
import * as THREE from 'three';
import { catalogue } from '../../shared/city/catalogue.ts';
import { STARTERS } from '../../shared/city/starters.ts';
import { TOWERS } from '../../shared/city/towers.ts';
import { place } from './build.ts';
import { cityModels } from './cityModels.ts';

const STEP = 0.25, HEIGHTS = [0.07, 0.16, 0.24]; // tiles between two tries; road units up: a fence or a car isn't as high as a wall
const size = (id: string): [number, number] | undefined => {
  const d = [...catalogue, ...STARTERS, ...TOWERS].find(d => d.id === id) as { width?: number; depth?: number; w?: number; d?: number } | undefined, w = d?.width ?? d?.w, h = d?.depth ?? d?.d;
  return w && h ? [w, h] : undefined;
};
async function doorways() {
  const out: Record<string, ([number, number] | 0)[]> = {}, ray = new THREE.Raycaster();
  for (const [id, pieces] of Object.entries(cityModels)) {
    const plot = size(id);
    if (!plot) continue;
    const [w, d] = plot, scene = new THREE.Scene();
    for (const p of pieces) await place(p, scene);
    scene.updateMatrixWorld(true);
    // The front looks to +z. How deep the first thing in the way is, and whether that is a wall.
    const tries = Array.from({ length: Math.round(w * 3 / STEP) }, (_, i) => {
      const x = -w / 2 + (i + 0.5) * STEP / 3, hits = HEIGHTS.map(y => { ray.set(new THREE.Vector3(x, y, d / 2 + 0.05), new THREE.Vector3(0, 0, -1)); return ray.intersectObjects(scene.children, true)[0]?.distance ?? Infinity; });
      return [hits, hits.slice(1)].map(h => ({ gap: Math.max(...h) - Math.min(...h), deep: Math.max(0, Math.min(...h) - 0.05) * 3 }));
    });
    // A wall is straight up. Where there is none, a porch with a step will do, and then a wall behind a hedge.
    for (const [slack, over] of [[0.08, 0], [0.3, 0], [0.3, 1]] as const) {
    const deep = tries.map(t => t[over]!.gap < slack ? t[over]!.deep : undefined);
    const wall = (i: number) => { const a = deep[i]; return a !== undefined && [i - 1, i + 1].every(k => deep[k] !== undefined && Math.abs(deep[k]! - a) < slack * 2.5) ? a : undefined; };
    out[id] = Array.from({ length: w }, (_, c) => {
      if (out[id]?.[c]) return out[id]![c]!;
      let best: [number, number] | 0 = 0, least = Infinity;
      for (let k = 0; k < 3 / STEP; k++) { const a = wall(c * 3 / STEP + k), along = (k + 0.5) * STEP; if (a !== undefined && a + Math.abs(along - 1.5) * 0.5 < least) { least = a + Math.abs(along - 1.5) * 0.5; best = [Number(((c + 0.5) * 3 + along - 1.5 - w * 1.5).toFixed(2)), Number((d * 1.5 - a).toFixed(2))]; } }
      return best;
    });
    if (over || out[id]!.some(Boolean) && !/Plot-/.test(id)) break; // a home is looked at in every way
    }
    scene.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  }
  return out;
}
Object.assign(window, { doorways });
