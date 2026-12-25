// The review sheets of the ferries, ships and boats (shipModels.ts), and with ?bridges of the road bridges
// (roadBridgeModels.ts): seen as in the cities, each sheet at one scale, but the smallest boats drawn larger. Made by scripts/render-sea.ts.
import * as THREE from 'three';
import { light } from './build.ts';
import { laidAlong, roadBridge, type RoadBridge } from './roadBridgeModels.ts';
import { ourCar } from './seaTraffic.ts';
import { METRES } from './planeModels.ts';
import { SHIP_SIZES, type ShipKind } from '../../shared/city/ships.ts';
import { ship } from './shipModels.ts';

const UP = Math.PI / 6, ROUND = Math.PI / 4, METRE = 9; // METRE: pixels, before the view is tilted
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
renderer.setClearColor(0, 0);
camera.position.set(Math.cos(UP) * Math.sin(ROUND), Math.sin(UP), Math.cos(UP) * Math.cos(ROUND)).multiplyScalar(100); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
const water = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.02 / METRES);
renderer.clippingPlanes = [water];

type Shown = { kind: ShipKind; name: string; note: string; color: number; at: [number, number]; turn?: number; larger?: number };
const FERRIES: Shown[] = [
  { kind: 'foot', name: 'Foot ferry', note: '14 m, people only', color: 0x2f7f86, at: [200, 330], larger: 2 },
  { kind: 'car', name: 'Car ferry', note: '46 m, cars drive on and off', color: 0x2f5d9b, at: [640, 330] },
  { kind: 'fast', name: 'Fast ferry', note: '36 m, long crossings', color: 0xd0523c, at: [1070, 330] },
  { kind: 'big', name: 'Big ferry', note: '84 m, large cities', color: 0x23456e, at: [1620, 300] },
];
const REST: Shown[] = [
  { kind: 'container', name: 'Container ship', note: '110 m', color: 0x2c6e63, at: [440, 890] },
  { kind: 'coaster', name: 'Coaster', note: '62 m, island to island', color: 0x9c3b34, at: [1080, 880] },
  { kind: 'barge', name: 'Barge and tug', note: '40 m and 22 m', color: 0x5b6470, at: [1700, 930] },
  { kind: 'tug', name: '', note: '', color: 0xb5402f, at: [1478, 819] },
  { kind: 'fishing', name: 'Fishing boat', note: '13 m', color: 0x3a78a8, at: [330, 1470], larger: 2 },
  { kind: 'sail', name: 'Sailing boat', note: '12 m', color: 0x2b4a6f, at: [960, 1480], larger: 2 },
  { kind: 'yacht', name: 'Motor yacht', note: '20 m', color: 0x22364f, at: [1600, 1460], larger: 2 },
];
const W = 2000, H = 1660, page = document.createElement('canvas'), pen = page.getContext('2d', { willReadFrequently: true })!;
page.width = W; page.height = H; document.body.append(page);
const sea = pen.createLinearGradient(0, 0, 0, H); sea.addColorStop(0, '#2d7f98'); sea.addColorStop(1, '#276f8b'); pen.fillStyle = sea; pen.fillRect(0, 0, W, H);

if (!location.search) for (const s of [...FERRIES, ...REST]) {
  const px = METRE * METRES * (s.larger ?? 1), size = Math.ceil((SHIP_SIZES[s.kind].long * METRE * (s.larger ?? 1)) * 1.15 + (s.kind === 'sail' ? 460 : 160)), scene = new THREE.Scene(), g = ship(s.kind, s.color);
  g.rotation.y = s.turn ?? Math.PI / 2; light(scene); scene.add(g);
  Object.assign(camera, { left: -size / 2 / px, right: size / 2 / px, top: size / 2 / px, bottom: -size / 2 / px }); camera.updateProjectionMatrix();
  renderer.setSize(size * 2, size * 2, false); renderer.render(scene, camera);
  // Its shadow on the water, foam along it and the wake behind.
  const long = SHIP_SIZES[s.kind].long * METRE * (s.larger ?? 1), wide = long * (s.kind === 'fast' ? 0.3 : 0.2), k = Math.cos(ROUND);
  pen.save(); pen.translate(...s.at); pen.transform(k, k / 2, -k, k / 2, 0, 0); // x along the ship, y across it
  pen.filter = `blur(${5 * (s.larger ?? 1)}px)`; pen.fillStyle = 'rgba(12,45,62,0.42)'; pen.beginPath(); pen.ellipse(-6, wide * 0.32, long * 0.5, wide * 0.62, 0, 0, 7); pen.fill();
  // Foam: many small dabs, thick at the stern and along the bow wave, thinner the further back.
  let n = 11; const next = () => (n = (n * 48271) % 2147483647) / 2147483647, u = s.larger ?? 1;
  pen.filter = 'none'; pen.fillStyle = '#fff';
  const dab = (x: number, y: number, r: number, a: number) => { for (const [k, b] of [[1.7, 0.35], [1, 0.65]] as const) { pen.globalAlpha = a * b; pen.beginPath(); pen.ellipse(x, y, r * 2.4 * k, r * k, 0, 0, 7); pen.fill(); } };
  if (s.kind !== 'barge') for (let i = 0; i < 320; i++) {
    const f = next() ** 1.6, back = -long * 0.47 - f * Math.min(long * 0.7, 230 * u); dab(back, (next() - 0.5) * wide * (0.5 + f * 0.9), (1 + next() * 2.2) * u, 0.42 * (1 - f));
    const g = next(), e = i % 2 ? 1 : -1; dab(long * (0.46 - g * 1.05), e * wide * (0.06 + 0.62 * Math.sqrt(g)) + (next() - 0.5) * 6 * u, (0.8 + next() * 1.6) * u, 0.5 * (1 - g * 0.9));
  }
  pen.restore();
  pen.drawImage(renderer.domElement, s.at[0] - size / 2, s.at[1] - size / 2, size, size);
  if (!s.name) continue;
  pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.font = '700 27px "Avenir Next", system-ui, sans-serif'; const y = s.at[1] + ({ container: 265, big: 190, coaster: 185, barge: 150, sail: 130, fishing: 130, yacht: 140 } as Record<string, number>)[s.kind]! || s.at[1] + 140;
  pen.fillText(s.name, s.at[0], y); pen.font = '500 20px "Avenir Next", system-ui, sans-serif'; pen.fillStyle = 'rgba(255,255,255,0.82)'; pen.fillText(s.note + (s.larger ? ' (2x)' : ''), s.at[0], y + 29);
}

// ---------- the road bridges ----------

const BRIDGES: { name: string; note: string; at: [number, number]; of: RoadBridge }[] = [
  { name: 'Beam', note: 'short', at: [430, 210], of: { kind: 'beam', long: 44, wet: [6, 38], rise: 1.3, paint: 0 } },
  { name: 'Deep girder', note: 'short to middle', at: [1450, 230], of: { kind: 'girder', long: 62, wet: [7, 55], rise: 2.7, paint: 0 } },
  { name: 'Arch', note: 'middle', at: [460, 730], of: { kind: 'arch', long: 58, wet: [8, 50], rise: 2.2, paint: 0xe7e4da } },
  { name: 'Truss', note: 'middle', at: [1470, 770], of: { kind: 'truss', long: 70, wet: [8, 62], rise: 2.8, paint: 0x4f7f6b } },
  { name: 'Cable-stayed', note: 'long', at: [520, 1330], of: { kind: 'stayed', long: 84, wet: [8, 76], rise: 3.4, paint: 0xc2492f } },
  { name: 'Suspension', note: 'the longest', at: [1500, 1330], of: { kind: 'suspension', long: 84, wet: [8, 76], rise: 3.4, paint: 0xb5482f } },
];
if (location.search === '?bridges') for (const { name, note, at, of } of BRIDGES) {
  const px = 15, size = 1000, scene = new THREE.Scene(), g = roadBridge({ ...of, car: ourCar }), k = Math.cos(ROUND) * px, on = (x: number, z: number): [number, number] => [at[0] + (x - of.long / 2 - z) * k, at[1] + (x - of.long / 2 + z) * k / 2];
  // Its shores.
  for (const [a, b] of [[-1, of.wet[0]], [of.wet[1], of.long + 1]] as const) { const m = (a + b) / 2; for (const [r, c] of [[1.35, 'rgba(120,196,200,0.35)'], [1.12, '#e3d2a4'], [0.96, '#8fae72']] as const) { pen.fillStyle = c; pen.beginPath(); for (let i = 0; i <= 40; i++) { const q = i / 40 * Math.PI * 2, w = 1 + 0.07 * Math.sin(q * 3 + a) + 0.04 * Math.sin(q * 5); pen.lineTo(...on(m + Math.cos(q) * ((b - a) / 2 + 0.6) * r * w, Math.sin(q) * 6 * r * w)); } pen.fill(); } }
  pen.save(); pen.filter = 'blur(4px)'; pen.fillStyle = 'rgba(12,45,62,0.36)'; pen.beginPath(); for (const [x, z] of [[of.wet[0], -0.6], [of.wet[1], -0.6], [of.wet[1], 2.6], [of.wet[0], 2.6]] as const) pen.lineTo(...on(x, z)); pen.fill(); pen.restore();
  g.position.set(-of.long / 2, 0, 0); light(scene); scene.add(g); renderer.clippingPlanes = [];
  Object.assign(camera, { left: -size / 2 / px, right: size / 2 / px, top: size / 2 / px, bottom: -size / 2 / px }); camera.updateProjectionMatrix();
  renderer.setSize(size * 2, size * 2, false); renderer.render(scene, camera); pen.drawImage(renderer.domElement, at[0] - size / 2, at[1] - size / 2, size, size);
  pen.textAlign = 'center'; pen.fillStyle = '#fff'; pen.font = '700 27px "Avenir Next", system-ui, sans-serif'; const [x, y] = [at[0] - 190, at[1] + of.long * 2.1 + 40]; pen.fillText(name, x, y); pen.font = '500 20px "Avenir Next", system-ui, sans-serif'; pen.fillStyle = 'rgba(255,255,255,0.82)'; pen.fillText(note, x, y + 28);
}
Object.assign(window, { done: true, tools: { THREE, light, ship, roadBridge, laidAlong } });
