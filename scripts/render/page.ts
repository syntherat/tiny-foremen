// The render page: draws Kenney's 3D models as isometric pictures in the town's own
// projection (2 to 1 diamonds, seen from the bottom of the screen), with a clear background.
// scripts/render-models.ts opens it in a headless browser and calls window.renderJob().

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MADE } from './made.ts';
import { MOVE_BASE, pose, setFace } from './people.ts';
import { findWindows } from './windows.ts';
import type { CastInfo } from '../../shared/cast.ts';
import { KITS, SHARP, TILES_PER_UNIT, TILE_W, type Job, type Piece, type Rendered } from './scene.ts';

// Pixels per road unit: a tile's side is 1 / TILES_PER_UNIT road units, and its diamond
// is TILE_W across, which is the side times the square root of 2.
const PX = (TILE_W * TILES_PER_UNIT * SHARP) / Math.SQRT2;
const PAD = 4; // pixels round the edge
const LOW = 0.8; // road units: what's under this counts as the ground a thing stands on (not a wind turbine's blades)

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 0);
document.body.appendChild(renderer.domElement);

// Seen from the bottom of the screen, 30 degrees up: that makes the ground's diamonds 2 to 1.
// Tile x (three's X) runs down to the right, tile y (three's Z) down to the left.
const UP = Math.PI / 6, ROUND = Math.PI / 4;
const VIEW = new THREE.Vector3(Math.cos(UP) * Math.sin(ROUND), Math.sin(UP), Math.cos(UP) * Math.cos(ROUND));

const loader = new GLTFLoader();
const loaded = new Map<string, Promise<GLTF>>();
const textures = new Map<string, Promise<THREE.Texture>>();

function urlOf(piece: Piece): string {
  return `/assets/${KITS[piece.kit].folder}/Models/GLB%20format/${piece.model}.glb`;
}

function load(url: string): Promise<GLTF> {
  let got = loaded.get(url);
  if (!got) loaded.set(url, (got = loader.loadAsync(url)));
  return got;
}

function skinOf(piece: Piece): Promise<THREE.Texture> {
  const url = `/assets/${KITS[piece.kit].folder}/Models/Textures/${piece.skin}.png`;
  let got = textures.get(url);
  if (!got) {
    got = new THREE.TextureLoader().loadAsync(url).then((t) => {
      t.flipY = false; // as glTF has it
      t.colorSpace = THREE.SRGBColorSpace;
      t.magFilter = THREE.NearestFilter;
      return t;
    });
    textures.set(url, got);
  }
  return got;
}

async function place(piece: Piece, scene: THREE.Scene): Promise<void> {
  if (piece.kit === 'made') {
    const make = MADE[piece.model];
    if (!make) throw new Error(`nothing made called ${piece.model}`);
    const made = make();
    made.scale.setScalar(piece.size ?? 1);
    made.position.set(piece.x ?? 0, piece.y ?? 0, piece.z ?? 0);
    made.rotation.y = ((piece.turn ?? 0) * Math.PI) / 2;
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

function light(scene: THREE.Scene): void {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6));
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
  sun.position.set(-3, 8, 5); // from the upper left, as the town's art is lit
  scene.add(sun);
}

async function renderJob(job: Job): Promise<Rendered> {
  const scene = new THREE.Scene();
  light(scene);
  const group = new THREE.Group();
  for (const piece of job.pieces) await place(piece, group as unknown as THREE.Scene);
  group.rotation.y = ((job.turn ?? 0) * Math.PI) / 2 + ((job.eighth ?? 0) * Math.PI) / 4;
  scene.add(group);
  scene.updateMatrixWorld(true);

  // Fit the camera to what's there, exactly, in camera space.
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
  camera.position.copy(VIEW).multiplyScalar(100);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const toCamera = camera.matrixWorldInverse;
  const box = new THREE.Box3(), ground = new THREE.Box3();
  const p = new THREE.Vector3();
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.attributes.position!;
    const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : undefined;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      if (skinned) skinned.applyBoneTransform(i, p);
      p.applyMatrix4(mesh.matrixWorld);
      if (p.y < LOW) ground.expandByPoint(p);
      p.applyMatrix4(toCamera);
      box.expandByPoint(p);
    }
  });
  const pad = PAD / PX;
  camera.left = box.min.x - pad;
  camera.right = box.max.x + pad;
  camera.bottom = box.min.y - pad;
  camera.top = box.max.y + pad;
  camera.updateProjectionMatrix();

  const width = Math.ceil((camera.right - camera.left) * PX);
  const height = Math.ceil((camera.top - camera.bottom) * PX);
  renderer.setSize(width, height, false);
  renderer.render(scene, camera);

  const png = renderer.domElement.toDataURL('image/png');

  const origin = new THREE.Vector3(0, 0, 0).applyMatrix4(toCamera);
  const tiles = (n: number) => Math.round(n * TILES_PER_UNIT * 100) / 100;
  return {
    id: job.id,
    png,
    width,
    height,
    originX: Math.round((origin.x - camera.left) * PX),
    originY: Math.round((camera.top - origin.y) * PX),
    base: [tiles(ground.min.x), tiles(ground.min.z), tiles(ground.max.x), tiles(ground.max.z)],
    windows: windowsIn(scene, camera),
  };
}

// The windows (windows.ts), from the same view drawn in plain texture colours. In the kit's
// own colours, whatever the skin: some skins have walls or roofs as blue as the glass.
function windowsIn(scene: THREE.Scene, camera: THREE.Camera): number[][] {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const plain = (m: THREE.Material) => {
      const { map, color } = m as THREE.MeshStandardMaterial;
      return new THREE.MeshBasicMaterial({ map: (m.userData.kitMap as THREE.Texture | undefined) ?? map, color, side: m.side });
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(plain) : plain(mesh.material);
  });
  renderer.render(scene, camera);
  const { width, height } = renderer.domElement;
  const flat = document.createElement('canvas');
  flat.width = width;
  flat.height = height;
  const pen = flat.getContext('2d', { willReadFrequently: true })!;
  pen.drawImage(renderer.domElement, 0, 0);
  return findWindows(pen.getImageData(0, 0, width, height));
}

// A sheet of frames of one character (scripts/render-cast.ts): each in a cell of the same size,
// its feet at the same place in it. Returns the sheet and the top of the head in each frame.
type SheetJob = { frames: { piece: Piece; eighth: number }[]; columns: number } & Omit<CastInfo, 'heads'>;
async function renderSheet(job: SheetJob): Promise<{ png: string; heads: [number, number][] }> {
  const { width, height, feetX, feetY, columns } = job;
  const sheet = document.createElement('canvas');
  sheet.width = columns * width;
  sheet.height = Math.ceil(job.frames.length / columns) * height;
  const pen = sheet.getContext('2d')!;
  const heads: [number, number][] = [];
  const camera = new THREE.OrthographicCamera(-feetX / PX, (width - feetX) / PX, feetY / PX, (feetY - height) / PX, 0.1, 1000);
  camera.position.copy(VIEW).multiplyScalar(100);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  renderer.setSize(width, height, false);
  for (const [i, { piece, eighth }] of job.frames.entries()) {
    const scene = new THREE.Scene();
    light(scene);
    const group = new THREE.Group();
    await place(piece, group as unknown as THREE.Scene);
    group.rotation.y = (eighth * Math.PI) / 4;
    scene.add(group);
    scene.updateMatrixWorld(true);
    renderer.render(scene, camera);
    pen.drawImage(renderer.domElement, (i % columns) * width, Math.floor(i / columns) * height);
    heads.push(topOfHead(group, camera));
  }
  return { png: sheet.toDataURL('image/png'), heads };
}

// From the feet, in pixels: over the middle of the head, as high as it goes.
function topOfHead(group: THREE.Object3D, camera: THREE.Camera): [number, number] {
  const mesh = group.getObjectByName('head-mesh') as THREE.SkinnedMesh;
  const pos = mesh.geometry.attributes.position!, p = new THREE.Vector3(), box = new THREE.Box3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    if (mesh.isSkinnedMesh) mesh.applyBoneTransform(i, p);
    box.expandByPoint(p.applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse));
  }
  const round = (n: number) => Math.round(n * PX * 10) / 10;
  return [round((box.min.x + box.max.x) / 2), round(-box.max.y)];
}

async function animationsOf(kit: keyof typeof KITS, model: string): Promise<string[]> {
  const gltf = await load(urlOf({ kit, model }));
  return gltf.animations.map((a) => a.name);
}

Object.assign(window, { renderJob, renderSheet, animationsOf, renderReady: true });
