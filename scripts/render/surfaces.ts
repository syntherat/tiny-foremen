// What a wall or a roof is made of. The page's shader draws it (client/three/solids.ts), so bricks and tiles take no triangles.
// The mark goes with the model where its metalness would: so little of it doesn't show.
import type * as THREE from 'three';

export const BRICK = 4, TILES = 6, FELT = 8, BOARDS = 10, SHEET = 12, LEAVES = 14, HULL = 16, PLANKS = 18, SKIN = 20, GRAVEL = 22, BARE = 24, PITCH = 26; // of 255. 2 is a street high up (Shape in solids.ts).
// GRAVEL: the stones under the track on a bridge over the sea (client/city/seaBridge.ts); BARE: what else no snow lies on, as the trains sweep it off; PITCH: a playing field, kept clear but for a storm. HULL (a ship's plates), PLANKS (a deck of wood) and SKIN (a plane's) are drawn on what moves
export function of<T extends THREE.Object3D>(kind: number, part: T): T {
  part.traverse(o => { const m = (o as unknown as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m) m.metalness = kind / 255; });
  return part;
}
