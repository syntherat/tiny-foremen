// Draws the characters' sheets (scripts/render-people.ts asks for them, one name at a time): every frame seen as
// the cities are, cut to what is on it, and packed.
import * as THREE from 'three';
import { SHOW_NAMES, SHOWS, YOU, type Frame, type Name, type Sheet } from '../../shared/city/people.ts';
import { partOf } from './castBasics.ts';
import { DESIGNS, setMood, type Mood, type Person } from './castModels.ts';
import { pose } from './castMoves.ts';

const TALL = 88, FINE = 3, SIDE = 1.15, OVER = 1.95, UNDER = 0.6; // pixels to one unit (a person is about 0.9); drawn 3 times finer; how much room there is round the feet
const W = Math.round(SIDE * 2 * TALL), H = Math.round((OVER + UNDER) * TALL), WIDE = 2048, HIGH = 1024, GAP = 4, UP = Math.PI / 6; // the cities are seen from 30 degrees up
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(W * FINE, H * FINE, false); renderer.setClearColor(0, 0);
const camera = new THREE.OrthographicCamera(-SIDE, SIDE, OVER, -UNDER, 0.1, 50);
camera.position.set(0, Math.sin(UP) * 10, Math.cos(UP) * 10); camera.rotation.x = -UP; camera.updateMatrixWorld();
const small = document.createElement('canvas'); small.width = W; small.height = H;
const pen = small.getContext('2d', { willReadFrequently: true })!; pen.imageSmoothingQuality = 'high';

function stage(name: Name, seat: boolean, hold?: (j: Person['joints']) => void): { scene: THREE.Scene; p: Person } {
  const scene = new THREE.Scene(), p = DESIGNS.find(d => d.name === name)!.make(), sun = new THREE.DirectionalLight(0xfff2dc, 2.3), fill = new THREE.DirectionalLight(0xbfd4ff, 0.7);
  sun.position.set(-3, 6, 5); fill.position.set(5, 2, 2);
  scene.add(new THREE.HemisphereLight(0xf4f6ff, 0x9a8f88, 1.6), sun, fill, p.group);
  hold?.(p.joints);
  if (seat) { const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.15, 0.2), new THREE.MeshStandardMaterial({ color: 0xc8433a, roughness: 0.6 })); box.position.set(0, 0.075, -0.05); p.group.add(box); }
  return { scene, p };
}

// The part of the picture that has something on it.
function cut(): [number, number, number, number] {
  const { data } = pen.getImageData(0, 0, W, H);
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3]! > 6) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = y; }
  if (x1 < 0) throw new Error('nothing drawn');
  if (!x0 || !y0 || x1 === W - 1 || y1 === H - 1) throw new Error('it does not fit its frame');
  return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

function drawSheet(name: Name): { picture: string; sheet: Sheet; size: [number, number] } {
  const shows = {} as Sheet['shows'], frames: Frame[] = [], pictures: HTMLCanvasElement[] = [], head = new THREE.Vector3();
  for (const show of SHOW_NAMES) {
    const part = partOf(name, show), { turns } = SHOWS[show], n = SHOWS[show].frames || Math.max(10, Math.min(20, Math.round(part.seconds * 9))), { scene, p } = stage(name, !!part.seat, part.with);
    shows[show] = { first: frames.length, frames: n, seconds: part.seconds, ...(part.sign ? { sign: part.sign } : {}) };
    for (let dir = 0; dir < turns; dir++) for (let k = 0; k < n; k++) {
      const [how, mood]: [Parameters<typeof pose>[1], Mood] = part.at(k / n);
      pose(p, how); setMood(p.joints, mood);
      // The body's own spin is in there: turn round it. A little to the side when it faces you, so the arms show.
      p.group.rotation.y = turns === 8 ? (YOU - dir) * Math.PI / 4 : show === 'rest' && name === 'Ziggy' ? 1.15 : 0.35;
      renderer.render(scene, camera);
      pen.clearRect(0, 0, W, H); pen.drawImage(renderer.domElement, 0, 0, W, H);
      const [x, y, w, h] = cut(), c = document.createElement('canvas');
      c.width = w; c.height = h; c.getContext('2d')!.drawImage(small, -x, -y);
      p.joints.head.localToWorld(head.set(0, 0.26, 0)).project(camera);
      frames.push([0, 0, w, h, x - W / 2, Math.round(y - OVER * TALL), Math.round(head.x * W / 2), Math.round((1 - head.y) / 2 * H - OVER * TALL)]);
      pictures.push(c);
    }
    scene.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  }
  // Pack: the tallest first, in rows.
  let x = 0, y = 0, row = 0;
  for (const i of frames.map((_, i) => i).sort((a, b) => frames[b]![3] - frames[a]![3] || a - b)) {
    const f = frames[i]!;
    if (x + f[2] > WIDE) { x = 0; y += row + GAP; row = 0; }
    f[0] = x; f[1] = y; x += f[2] + GAP; row = Math.max(row, f[3]);
  }
  const page = document.createElement('canvas'); page.width = WIDE; page.height = HIGH; // powers of two: only such pictures shrink smoothly (mipmaps)
  if (y + row > HIGH) throw new Error(`${name} needs ${y + row} pixels`);
  const to = page.getContext('2d')!; pictures.forEach((c, i) => to.drawImage(c, frames[i]![0], frames[i]![1]));
  return { picture: page.toDataURL('image/png'), sheet: { tall: TALL, shows, frames }, size: [WIDE, y + row] };
}
Object.assign(window, { drawSheet, done: true });
