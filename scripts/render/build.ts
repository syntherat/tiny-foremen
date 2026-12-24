// Placing models and lights: shared by the render page (page.ts) and the Harbour City
// preview's live quarter turn (scripts/showcase/turn.ts), so both draw the same city.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MADE } from './made.ts';
import { MOVE_BASE, pose, setFace } from './people.ts';
import './bayModels.ts';
import './ruleModels.ts';
import './crossingModels.ts';
import './busStopModels.ts';
import './hydrantModels.ts';
import './carModels.ts';
import './stadiumModels.ts';
import './eventModels.ts';
import { KITS, type Piece } from './scene.ts';

// Where a file is fetched from. The packaged preview maps these paths to embedded data.
export const files = { url: (path: string) => path };

const manager = new THREE.LoadingManager();
manager.setURLModifier((url) => files.url(url));
const loader = new GLTFLoader(manager);
const loaded = new Map<string, Promise<GLTF>>();
const textures = new Map<string, Promise<THREE.Texture>>();

export function urlOf(piece: Piece): string {
  return `/assets/${KITS[piece.kit].folder}/Models/GLB%20format/${piece.model}.glb`;
}

export function load(url: string): Promise<GLTF> {
  let got = loaded.get(url);
  if (!got) loaded.set(url, (got = loader.loadAsync(url)));
  return got;
}

function skinOf(piece: Piece): Promise<THREE.Texture> {
  const url = `/assets/${KITS[piece.kit].folder}/Models/Textures/${piece.skin}.png`;
  let got = textures.get(url);
  if (!got) {
    got = new THREE.TextureLoader(manager).loadAsync(url).then((t) => {
      t.flipY = false; // as glTF has it
      t.colorSpace = THREE.SRGBColorSpace;
      t.magFilter = THREE.NearestFilter;
      return t;
    });
    textures.set(url, got);
  }
  return got;
}

// Hide what lies beyond these planes.
function clip(o: THREE.Object3D, cut: NonNullable<Piece['cut']>): void {
  const clippingPlanes = cut.map(([x, y, z, keep]) => { const long = Math.hypot(x, y, z); return new THREE.Plane(new THREE.Vector3(-x, -y, -z).divideScalar(long), keep / long); });
  const cutting = (m: THREE.Material) => Object.assign(m.clone(), { clippingPlanes, side: THREE.DoubleSide });
  o.traverse(q => { const mesh = q as THREE.Mesh; if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(cutting) : cutting(mesh.material); });
}

export async function place(piece: Piece, scene: THREE.Scene): Promise<void> {
  if (piece.kit === 'made') {
    const make = MADE[piece.model];
    if (!make) throw new Error(`nothing made called ${piece.model}`);
    const made = make();
    made.scale.setScalar(piece.size ?? 1);
    made.position.set(piece.x ?? 0, piece.y ?? 0, piece.z ?? 0);
    made.rotation.y = ((piece.turn ?? 0) * Math.PI) / 2;
    if (piece.cut) clip(made, piece.cut);
    scene.add(made);
    return;
  }
  const gltf = await load(urlOf(piece));
  const model = SkeletonUtils.clone(gltf.scene);
  const scale = KITS[piece.kit].scale * (piece.size ?? 1);
  model.scale.setScalar(scale);
  model.position.set(piece.x ?? 0, piece.y ?? 0, piece.z ?? 0);
  model.rotation.y = ((piece.turn ?? 0) * Math.PI) / 2;
  if (piece.skin) {
    const map = await skinOf(piece);
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const reskin = (m: THREE.Material) => {
        const c = (m as THREE.MeshStandardMaterial).clone();
        c.userData.kitMap = c.map; // its own colours, for finding the windows
        c.map = map;
        return c;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(reskin) : reskin(mesh.material);
    });
  }
  const base = piece.move ? MOVE_BASE[piece.move] : piece.anim ? { anim: piece.anim, t: piece.t ?? 0 } : undefined;
  if (base) {
    const clip = gltf.animations.find((a) => a.name === base.anim);
    if (!clip) throw new Error(`${piece.model} has no animation ${base.anim}`);
    const mixer = new THREE.AnimationMixer(model);
    mixer.clipAction(clip).play();
    mixer.setTime((base.t ?? piece.t ?? 0) * clip.duration * 0.9999); // at its very end it would start again
  }
  if (piece.move) {
    for (const prop of pose(model, piece.move, piece.t ?? 0)) model.getObjectByName(prop.userData.joint as string)?.add(prop);
  }
  if (piece.face) setFace(model, piece.face);
  scene.add(model);
}

export function light(scene: THREE.Scene): void {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6));
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
  sun.position.set(-3, 8, 5); // from the upper left, as the town's art is lit
  scene.add(sun);
}

