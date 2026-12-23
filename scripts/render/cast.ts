// The review page of our own characters (castModels.ts): each one close by with what they hold, then
// walking, all the way round, and as small as the city shows them.
import * as THREE from 'three';
import { bend, DESIGNS, walk } from './castModels.ts';

const W = 300, ACROSS = 6, ROW = 850, renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
// One picture: `up` is how high the camera looks from, in radians.
function shot(make: (scene: THREE.Scene) => void, width: number, height: number, tall: number, up: number, floor = 0.1): HTMLCanvasElement {
  const scene = new THREE.Scene(), k = tall / height, camera = new THREE.OrthographicCamera(-width * k / 2, width * k / 2, tall, 0, 0.1, 50);
  const sun = new THREE.DirectionalLight(0xfff2dc, 2.3), fill = new THREE.DirectionalLight(0xbfd4ff, 0.7);
  sun.position.set(-3, 6, 5); fill.position.set(5, 2, 2);
  scene.add(new THREE.HemisphereLight(0xf4f6ff, 0x9a8f88, 1.6), sun, fill);
  camera.position.set(0, Math.sin(up) * 10 - floor, Math.cos(up) * 10); camera.rotation.x = -up;
  make(scene);
  renderer.setSize(width, height, false); renderer.setClearColor(0, 0); renderer.render(scene, camera);
  const c = document.createElement('canvas'); c.width = width; c.height = height; c.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
  return c;
}
const person = (i: number, face: number, pose: (p: ReturnType<(typeof DESIGNS)[number]['make']>) => void) => (scene: THREE.Scene) => { const p = DESIGNS[i]!.make(); pose(p); p.group.rotation.y = face; scene.add(p.group); };

const page = document.createElement('canvas'), pen = page.getContext('2d')!;
page.width = W * ACROSS; page.height = ROW * Math.ceil(DESIGNS.length / ACROSS);
pen.fillStyle = '#e9e4d8'; pen.fillRect(0, 0, page.width, page.height);
pen.textAlign = 'center';
DESIGNS.forEach((d, i) => {
  const x = i % ACROSS * W;
  pen.setTransform(1, 0, 0, 1, 0, Math.floor(i / ACROSS) * ROW);
  pen.fillStyle = i % 2 ? '#e3ddcf' : '#eae5da'; pen.fillRect(x, 0, W, ROW);
  pen.fillStyle = 'rgba(60,50,40,0.16)'; pen.beginPath(); pen.ellipse(x + W / 2, 393, 78, 20, 0, 0, 7); pen.fill();
  pen.drawImage(shot(person(i, 0.42, p => { bend(p, d.pose); d.hold(p.joints); }), W, 410, 1.2, 0.24, 0.05), x, 8);
  pen.fillStyle = '#2b2630'; pen.font = '700 32px system-ui'; pen.fillText(d.name, x + W / 2, 456);
  pen.font = '17px system-ui'; pen.fillStyle = '#6a6058'; pen.fillText(d.job, x + W / 2, 481);
  [0.1, 0.6].forEach((t, k) => pen.drawImage(shot(person(i, [0.8, 2.6][k]!, p => walk(p, t)), 140, 190, 1.25, 0.5, 0.12), x + 8 + k * 142, 500)); // walking towards you, and away
  pen.drawImage(shot(person(i, 0.6, p => { bend(p, d.pose); d.hold(p.joints); }), 60, 60, 1.35, 0.615, 0.12), x + 60, 760);
  pen.drawImage(shot(person(i, 0.8, p => walk(p, 0.1)), 60, 60, 1.35, 0.615, 0.12), x + 122, 760);
  pen.drawImage(shot(person(i, 3.6, p => walk(p, 0.35)), 60, 60, 1.35, 0.615, 0.12), x + 184, 760);
});
pen.setTransform(1, 0, 0, 1, 0, 0); pen.textAlign = 'left'; pen.fillStyle = '#6a6058'; pen.font = '600 15px system-ui';
pen.fillText('Walking', 14, 520); pen.fillText('As big as they are in the city, zoomed in', 14, 742);
document.body.append(page);
(window as unknown as { done: boolean }).done = true;
