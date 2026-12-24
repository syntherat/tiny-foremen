// The render page: draws Kenney's 3D models as isometric pictures in the town's own
// projection (2 to 1 diamonds, seen from the bottom of the screen), with a clear background.
// scripts/render-models.ts opens it in a headless browser and calls window.renderJob().

import * as THREE from 'three';
import { packRoof, roofOf } from '../../shared/city/roofs.ts';
import { findWindows, isPane } from './windows.ts';
import { grassOf, packSeen, seatsOf } from '../../shared/city/stands.ts';
import { light, load, place, urlOf } from './build.ts';
import type { CastInfo } from '../../shared/cast.ts';
import { HEADINGS, rowId, SHARP as SHARPER, vehicleModel, type Lamp, type VehicleKind, type VehicleRow, type VehicleSheet } from '../../shared/vehicles.ts';
import { KITS, SHARP, TILES_PER_UNIT, TILE_W, type Job, type Piece, type Rendered } from './scene.ts';

// Pixels per road unit: a tile's side is 1 / TILES_PER_UNIT road units, and its diamond
// is TILE_W across, which is the side times the square root of 2.
const PX = (TILE_W * TILES_PER_UNIT * SHARP) / Math.SQRT2;
const PAD = 4; // pixels round the edge
const LOW = 0.8; // road units: what's under this counts as the ground a thing stands on (not a wind turbine's blades)

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.localClippingEnabled = true; // a piece's `cut`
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
  if (job.hides) {
    const before = new THREE.Group();
    for (const piece of job.hides) await place(piece, before as unknown as THREE.Scene);
    const unseen = (m: THREE.Material) => { const c = m.clone(); c.colorWrite = false; c.transparent = false; if (job.seeThrough) c.depthWrite = false; return c; };
    before.traverse(o => { const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; mesh.renderOrder = -1; mesh.material = Array.isArray(mesh.material) ? mesh.material.map(unseen) : unseen(mesh.material); });
    group.add(before);
  }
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
  const roof = job.roofs ? roofIn(scene, camera, job.roofs) : undefined;
  if (!job.roofs) renderer.render(scene, camera);

  const png = job.roofs ? '' : renderer.domElement.toDataURL('image/png');

  const seen = job.stadium ? seenIn(group, job.stadium) : undefined;
  const origin = new THREE.Vector3(0, 0, 0).applyMatrix4(toCamera);
  return {
    id: job.id,
    png,
    width,
    height,
    originX: Math.round((origin.x - camera.left) * PX),
    originY: Math.round((camera.top - origin.y) * PX),
    base: [tiles(ground.min.x), tiles(ground.min.z), tiles(ground.max.x), tiles(ground.max.z)],
    windows: job.roofs ? [] : windowsIn(scene, camera, job.panes),
    ...(seen ? { seen } : {}),
    ...(roof ? { roof: packRoof(roof) } : {}),
  };
}

// Is there nothing between us and somebody at each of these places? The seats themselves don't count.
function seenIn(group: THREE.Group, design: string): string {
  const solid: THREE.Object3D[] = [], ray = new THREE.Raycaster(), from = new THREE.Vector3();
  const walk = (o: THREE.Object3D) => { if (o.name === 'seats') return; if ((o as THREE.Mesh).isMesh) solid.push(o); o.children.forEach(walk); };
  walk(group);
  const free = (p: { x: number; up: number; z: number }, high: number) => { ray.set(from.set(p.x, p.up + high, p.z).applyMatrix4(group.matrixWorld), VIEW); return !ray.intersectObjects(solid, false).length; };
  return packSeen([...seatsOf(design).map(p => free(p, 0.07) && free(p, 0.14)), ...grassOf(design).map(p => free(p, 0.04) && free(p, 0.18))]);
}

// Everything that faces up well above the ground, white. The slope comes from the surface itself: not every model's normals can be trusted.
const least = { value: 0.3 }, flat = { value: 0.5 };
const skyward = new THREE.ShaderMaterial({
  uniforms: { least, flat_: flat },
  side: THREE.DoubleSide,
  vertexShader: 'varying vec3 at; void main() { at = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform float least; uniform float flat_; varying vec3 at; void main() { float up = abs(normalize(cross(dFdx(at), dFdy(at))).y); gl_FragColor = vec4(vec3(up > flat_ && at.y > least ? 1.0 : 0.0), 1.0); }',
});
function roofIn(scene: THREE.Scene, camera: THREE.Camera, how: true | 'low' | 'steep') {
  least.value = how === 'low' ? -1 : how === 'steep' ? new THREE.Box3().setFromObject(scene).max.y * 0.62 : 0.3; // a tree: the top of its crown
  flat.value = how === 'steep' ? 0.12 : how === 'low' ? 0.35 : 0.5;
  scene.overrideMaterial = skyward;
  renderer.render(scene, camera);
  return roofOf(...pixels());
}
function pixels(): [Uint8ClampedArray, number, number] {
  const { width, height } = renderer.domElement, flat = document.createElement('canvas');
  flat.width = width; flat.height = height;
  const pen = flat.getContext('2d', { willReadFrequently: true })!;
  pen.drawImage(renderer.domElement, 0, 0);
  return [pen.getImageData(0, 0, width, height).data, width, height];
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

// Every vehicle in every colour and heading on one sheet (scripts/render-vehicles.ts), sharper than the
// rest. Each has a frame just big enough for all its headings; the frames flow along the sheet in lines.
const WIDE = 4096; // no graphics card's limit is under this
async function renderVehicles(kinds: VehicleKind[]): Promise<{ png: string; rows: VehicleSheet }> {
  const px = (PX * SHARPER) / SHARP, drawn: { id: string; frames: HTMLCanvasElement[]; row: VehicleRow }[] = [];
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000), p = new THREE.Vector3();
  camera.position.copy(VIEW).multiplyScalar(100);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  for (const kind of kinds) for (const paint of kind.paints) {
    const scene = new THREE.Scene(), group = new THREE.Group();
    light(scene);
    await place({ kit: 'made', model: vehicleModel(kind.id, paint) }, group as unknown as THREE.Scene);
    group.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(group), { head, tail } = group.children[0]!.userData.lamps as { head: Lamp; tail: Lamp };
    const extent = new THREE.Box2(), turn = (k: number) => (k * 2 * Math.PI) / HEADINGS, spin = new THREE.Matrix4(), flat = new THREE.Vector2();
    group.traverse((o) => {
      const pos = (o as THREE.Mesh).geometry?.attributes.position;
      if (pos) for (let k = 0; k < HEADINGS; k++) {
        spin.makeRotationY(turn(k)).premultiply(camera.matrixWorldInverse);
        for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i).applyMatrix4(spin); extent.expandByPoint(flat.set(p.x, p.y)); }
      }
    });
    const left = Math.ceil(-extent.min.x * px) + 1, top = Math.ceil(extent.max.y * px) + 1, width = left + Math.ceil(extent.max.x * px) + 1, height = top + Math.ceil(-extent.min.y * px) + 1;
    Object.assign(camera, { left: -left / px, right: (width - left) / px, top: top / px, bottom: (top - height) / px });
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    scene.add(group);
    const frames = Array.from({ length: HEADINGS }, (_, k) => {
      group.rotation.y = turn(k);
      renderer.render(scene, camera);
      const frame = document.createElement('canvas');
      frame.width = width; frame.height = height;
      frame.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
      return frame;
    });
    drawn.push({ id: rowId(kind.id, paint), frames, row: { at: [], width, height, midX: left, midY: top, long: tiles(size.max.z - size.min.z), wide: tiles(size.max.x - size.min.x), head: head.map(tiles) as Lamp, tail: tail.map(tiles) as Lamp } });
  }
  const spots: { frame: HTMLCanvasElement; x: number; y: number }[] = [];
  let x = 0, y = 0, line = 0;
  for (const { frames, row } of [...drawn].sort((a, b) => b.row.height - a.row.height)) for (const frame of frames) {
    if (x + row.width > WIDE) { x = 0; y += line; line = 0; }
    row.at.push([x, y]);
    spots.push({ frame, x, y });
    x += row.width; line = Math.max(line, row.height);
  }
  const sheet = document.createElement('canvas'), pen = sheet.getContext('2d')!;
  sheet.width = WIDE; sheet.height = y + line;
  for (const s of spots) pen.drawImage(s.frame, s.x, s.y);
  return { png: sheet.toDataURL('image/png'), rows: Object.fromEntries(drawn.map((d) => [d.id, d.row])) };
}
const tiles = (n: number) => Math.round(n * TILES_PER_UNIT * 100) / 100;

Object.assign(window, { renderJob, renderSheet, renderVehicles, animationsOf, renderReady: true });
