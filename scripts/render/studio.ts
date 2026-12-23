// What the pages that draw people's sheets share: a stage seen as the cities are, a frame cut to what is on it,
// and frames packed on one picture.
import * as THREE from 'three';
import type { Frame } from '../../shared/city/people.ts';

const FINE = 3, UP = Math.PI / 6; // drawn 3 times finer; the cities are seen from 30 degrees up

// `tall`: pixels to one unit (a person is about 0.9). `side`, `over`, `under`: how much room there is round the feet, in units.
export function studio(tall: number, side: number, over: number, under: number) {
  const W = Math.round(side * 2 * tall), H = Math.round((over + under) * tall), renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(W * FINE, H * FINE, false); renderer.setClearColor(0, 0);
  const camera = new THREE.OrthographicCamera(-side, side, over, -under, 0.1, 50);
  camera.position.set(0, Math.sin(UP) * 10, Math.cos(UP) * 10); camera.rotation.x = -UP; camera.updateMatrixWorld();
  const small = document.createElement('canvas'); small.width = W; small.height = H;
  const pen = small.getContext('2d', { willReadFrequently: true })!; pen.imageSmoothingQuality = 'high';

  // The part of the picture that has something on it.
  const cut = (): [number, number, number, number] => {
    const { data } = pen.getImageData(0, 0, W, H);
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3]! > 6) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = y; }
    if (x1 < 0) throw new Error('nothing drawn');
    if (!x0 || !y0 || x1 === W - 1 || y1 === H - 1) throw new Error('it does not fit its frame');
    return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
  };
  // One frame. `under`: draws on the ground first, round the feet at 0, 0.
  const frame = (scene: THREE.Scene, head: THREE.Object3D, ground?: (pen: CanvasRenderingContext2D) => void): { frame: Frame; picture: HTMLCanvasElement } => {
    renderer.render(scene, camera);
    pen.clearRect(0, 0, W, H);
    if (ground) { pen.save(); pen.translate(W / 2, over * tall); ground(pen); pen.restore(); }
    pen.drawImage(renderer.domElement, 0, 0, W, H);
    const [x, y, w, h] = cut(), picture = document.createElement('canvas'), top = new THREE.Vector3(0, 0.26, 0);
    picture.width = w; picture.height = h; picture.getContext('2d')!.drawImage(small, -x, -y);
    head.localToWorld(top).project(camera);
    return { picture, frame: [0, 0, w, h, x - W / 2, Math.round(y - over * tall), Math.round(top.x * W / 2), Math.round((1 - top.y) / 2 * H - over * tall)] };
  };
  return { frame };
}

export function lights(): THREE.Object3D[] {
  const sun = new THREE.DirectionalLight(0xfff2dc, 2.3), fill = new THREE.DirectionalLight(0xbfd4ff, 0.7);
  sun.position.set(-3, 6, 5); fill.position.set(5, 2, 2);
  return [new THREE.HemisphereLight(0xf4f6ff, 0x9a8f88, 1.6), sun, fill];
}

// Pack them, the tallest first, in rows; each frame is told its place. Sides that are powers of two: only such
// pictures shrink smoothly (mipmaps). Gives the picture, and how many rows of pixels it uses.
export function pack(frames: Frame[], pictures: HTMLCanvasElement[], wide: number, high: number, gap: number): { picture: string; used: number } {
  let x = 0, y = 0, row = 0;
  for (const i of frames.map((_, i) => i).sort((a, b) => frames[b]![3] - frames[a]![3] || a - b)) {
    const f = frames[i]!;
    if (x + f[2] > wide) { x = 0; y += row + gap; row = 0; }
    f[0] = x; f[1] = y; x += f[2] + gap; row = Math.max(row, f[3]);
  }
  if (y + row > high) throw new Error(`it needs ${y + row} pixels`);
  const page = document.createElement('canvas'); page.width = wide; page.height = high;
  const to = page.getContext('2d')!; pictures.forEach((c, i) => to.drawImage(c, frames[i]![0], frames[i]![1]));
  return { picture: page.toDataURL('image/png'), used: y + row };
}
