// The render page: draws Kenney's 3D models as isometric pictures in the town's own
// projection (2 to 1 diamonds, seen from the bottom of the screen), with a clear background.
// scripts/render-models.ts opens it in a headless browser and calls window.renderJob().

import * as THREE from 'three';
import { findWindows, isPane } from './windows.ts';
import { light, load, place, urlOf } from './build.ts';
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
    windows: windowsIn(scene, camera, job.panes),
  };
}

// The windows (windows.ts), from the same view drawn in plain texture colours. In the kit's
// own colours, whatever the skin: some skins have walls or roofs as blue as the glass.
const upright = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: 'varying vec3 n; void main() { n = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec3 n; void main() { gl_FragColor = abs(normalize(n).y) < 0.5 ? vec4(abs(n.x) > abs(n.z) ? 0.0 : 0.3, 0.6, 0.9, 1.0) : vec4(0.0, 0.0, 0.0, 1.0); }',
});
const paneOr = (m: THREE.MeshStandardMaterial): THREE.Material => {
  if (m.transparent && m.opacity < 0.9) return new THREE.MeshBasicMaterial({ color: 0x4d99e6, side: m.side });
  return isPane(m.color.getHex()) ? upright : new THREE.MeshBasicMaterial({ color: 0, side: m.side });
};
function windowsIn(scene: THREE.Scene, camera: THREE.Camera, panes = false): number[][] {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const plain = (m: THREE.Material) => {
      const { map, color } = m as THREE.MeshStandardMaterial;
      if (panes && !map && !m.userData.kitMap && color) return paneOr(m as THREE.MeshStandardMaterial);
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
  return findWindows(pen.getImageData(0, 0, width, height), panes ? 0.5 : 0);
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
