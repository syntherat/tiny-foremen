// Draws the sheets of the trains (trainModels.ts) for the page: every different car of a train, heading
// HEADINGS ways round. A line's colour is put on in the page, and its windows light up at night, so each sheet
// comes twice: `base` with what is painted left black, and `light`: how much light falls on the painted parts
// (its red), and on the windows (its green). The page adds colour x red to the base (client/city/trainArt.ts).
import * as THREE from 'three';
import { HEADINGS, SHARP, type CarRow, type TrainSheets } from '../../shared/trains.ts';
import { light } from './build.ts';
import { GLASS, SKY } from './carModels.ts';
import { TILES_PER_UNIT, TILE_W } from './scene.ts';
import { GAP, TRAINS } from './trainModels.ts';

const WIDE = 2048, PX = TILE_W * TILES_PER_UNIT * SHARP / Math.SQRT2, FINE = 2, UP = Math.PI / 6, ROUND = Math.PI / 4;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
renderer.setClearColor(0, 0);
camera.position.set(Math.cos(UP) * Math.sin(ROUND), Math.sin(UP), Math.cos(UP) * Math.cos(ROUND)).multiplyScalar(100); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
type Drawn = { row: CarRow; cut: [number, number][]; base: ImageData[]; light: ImageData[] }; // cut: where the used part of each frame starts

const turn = (k: number) => k * 2 * Math.PI / HEADINGS;
function draw(make: (color: number) => THREE.Group, long: number): Drawn {
  const extent = new THREE.Box2(), p = new THREE.Vector3(), flat = new THREE.Vector2(), spin = new THREE.Matrix4(), model = make(0xffffff);
  model.updateMatrixWorld(true);
  model.traverse(o => {
    const pos = (o as THREE.Mesh).geometry?.attributes.position;
    if (pos) for (let k = 0; k < HEADINGS; k++) {
      spin.makeRotationY(turn(k)).premultiply(camera.matrixWorldInverse).multiply(o.matrixWorld);
      for (let i = 0; i < pos.count; i += pos.count > 400 ? 3 : 1) { p.fromBufferAttribute(pos, i).applyMatrix4(spin); extent.expandByPoint(flat.set(p.x, p.y)); }
    }
  });
  const midX = Math.ceil(-extent.min.x * PX) + 2, midY = Math.ceil(extent.max.y * PX) + 2, w = midX + Math.ceil(extent.max.x * PX) + 2, h = midY + Math.ceil(-extent.min.y * PX) + 2;
  Object.assign(camera, { left: -midX / PX, right: (w - midX) / PX, top: midY / PX, bottom: (midY - h) / PX }); camera.updateProjectionMatrix();
  renderer.setSize(w * FINE, h * FINE, false);
  const frames = (color: number, panes = false) => {
    const scene = new THREE.Scene(), car = make(color), small = document.createElement('canvas'), pen = (small.width = w, small.height = h, small.getContext('2d', { willReadFrequently: true })!);
    if (panes) car.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && [GLASS, SKY].includes(m.color.getHex())) m.color.set(0xffffff); });
    light(scene); scene.add(car); pen.imageSmoothingQuality = 'high';
    return Array.from({ length: HEADINGS }, (_, k) => { car.rotation.y = turn(k); renderer.render(scene, camera); pen.clearRect(0, 0, w, h); pen.drawImage(renderer.domElement, 0, 0, w, h); return pen.getImageData(0, 0, w, h); });
  };
  const base = frames(0x000000), bright = frames(0xffffff), lit = frames(0x000000, true);
  bright.forEach(({ data }, k) => {
    const b = base[k]!.data, g = lit[k]!.data;
    for (let i = 0; i < b.length; i += 4) { data[i] = Math.max(0, data[i]! - b[i]!); data[i + 1] = Math.max(0, g[i]! - b[i]!); data[i + 2] = 0; data[i + 3] = 255; }
  });
  const cut: Drawn['cut'] = [], at: CarRow['at'] = base.map(({ data }) => {
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3]! > 4) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    cut.push([x0, y0]);
    return [0, 0, x1 - x0 + 1, y1 - y0 + 1, midX - x0, midY - y0];
  });
  return { row: { long: long * TILES_PER_UNIT, at }, cut, base, light: bright };
}

const info: TrainSheets = {}, pictures: { id: string; base: string; light: string }[] = [];
for (const t of TRAINS) {
  const id = t.name.toLowerCase().replaceAll(' ', '-'), kinds = [...new Set(t.cars.map(c => c.kind))], drawn = kinds.map(k => { const c = t.cars.find(c => c.kind === k)!; return draw(c.make, c.long); });
  const all = drawn.flatMap(d => d.row.at.map((at, k) => ({ at, d, k }))).sort((a, b) => b.at[3] - a.at[3]);
  let x = 0, y = 0, row = 0;
  for (const { at } of all) { if (x + at[2] > WIDE) { x = 0; y += row + 2; row = 0; } at[0] = x; at[1] = y; x += at[2] + 2; row = Math.max(row, at[3]); }
  const high = 2 ** Math.ceil(Math.log2(y + row)); // sides that are powers of two: only such pictures shrink smoothly
  const [base, lights] = (['base', 'light'] as const).map(which => {
    const c = document.createElement('canvas'), pen = c.getContext('2d')!; c.width = WIDE; c.height = high;
    if (which === 'light') { pen.fillStyle = '#000'; pen.fillRect(0, 0, WIDE, high); }
    for (const { at, d, k } of all) { const [cx, cy] = d.cut[k]!; pen.putImageData(d[which][k]!, at[0] - cx, at[1] - cy, cx, cy, at[2], at[3]); }
    return c.toDataURL('image/png');
  });
  info[id] = { gap: GAP * TILES_PER_UNIT, wide: WIDE, high, rows: drawn.map(d => d.row), cars: t.cars.map(c => ({ row: kinds.indexOf(c.kind), ...(c.back ? { back: true } : {}) })) };
  pictures.push({ id, base: base!, light: lights! });
}
Object.assign(window, { sheets: { info, pictures }, done: true });
