// The review sheet of the trains (trainModels.ts): each close by, then all of them side by side as the city shows them.
import * as THREE from 'three';
import { sedan } from './carModels.ts';
import { box, group } from './made.ts';
import { linger, FOLK, townsperson } from './townsfolk.ts';
import { pose } from './castMoves.ts';
import { TRAINS, trainOf } from './trainModels.ts';

const LINES = [0xd7263d, 0x2e86ab, 0x3a7d44, 0xf46036, 0x1b998b, 0xe56399]; // as the plan's lines (shared/city/cityPlan.ts)
const W = 2300, ROW = 300, CITY = 1000, FINE = 2, renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
const page = document.createElement('canvas'), pen = page.getContext('2d')!;
page.width = W; page.height = ROW * TRAINS.length + CITY; pen.fillStyle = '#e4dfd2'; pen.fillRect(0, 0, W, page.height);

// Track as the city draws it (client/city/flats.ts): its gravel, sleepers and rails. The train stands on the rails.
const UP = 0.012;
function track(long: number): THREE.Group {
  const g = group(box(0.333, 0.002, long, 0x9d9689, 0, -0.004, 0, 0.01));
  for (let z = -long / 2 + 0.05; z < long / 2; z += 0.1) g.add(box(0.24, 0.004, 0.036, 0x6d5744, 0, -0.002, z, 0.003));
  return g.add(...[-1, 1].map(s => box(0.016, UP - 0.002, long, 0xc9ced4, s * 0.0767, 0.002, 0, 0.002)));
}
const stand = (o: THREE.Object3D, x: number, y: number, z: number, turn = 0) => { o.position.set(x, y, z); o.rotation.y = turn; return o; };
function picture(things: THREE.Object3D[], w: number, h: number, wide: number, up: number, round: number, at: THREE.Vector3): HTMLCanvasElement {
  const scene = new THREE.Scene(), tall = wide * h / w, camera = new THREE.OrthographicCamera(-wide / 2, wide / 2, tall / 2, -tall / 2, 0.1, 100), sun = new THREE.DirectionalLight(0xfff2dc, 2.4), fill = new THREE.DirectionalLight(0xbfd4ff, 0.8);
  sun.position.set(2, 6, 4); fill.position.set(6, 2, -1);
  scene.add(new THREE.HemisphereLight(0xf4f6ff, 0x9a8f88, 1.7), sun, fill, ...things);
  camera.position.set(Math.cos(up) * Math.sin(round), Math.sin(up), Math.cos(up) * Math.cos(round)).multiplyScalar(30).add(at); camera.lookAt(at);
  renderer.setSize(w * FINE, h * FINE, false); renderer.setClearColor(0, 0); renderer.render(scene, camera);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(renderer.domElement, 0, 0, w, h);
  return c;
}
const title = (text: string, note: string, y: number) => { pen.fillStyle = '#2b2630'; pen.font = '700 30px system-ui'; pen.fillText(text, 24, y); const w = pen.measureText(text).width; pen.font = '400 24px system-ui'; pen.fillStyle = '#6b6470'; pen.fillText(note, 24 + w + 16, y); };

TRAINS.forEach((t, i) => {
  if (i % 2) { pen.fillStyle = '#ebe7dc'; pen.fillRect(0, i * ROW, W, ROW); }
  pen.drawImage(picture([track(8), stand(trainOf(t, LINES[i]!), 0, UP, 0)], W, ROW, 5.6, 0.22, 1.3, new THREE.Vector3(0, 0.11, 0)), 0, i * ROW);
  title(t.name, t.note, i * ROW + 44);
});
const y = ROW * TRAINS.length, things: THREE.Object3D[] = [];
pen.fillStyle = '#8fa873'; pen.fillRect(0, y, W, CITY);
TRAINS.forEach((t, i) => things.push(stand(track(13), i * 0.62, 0, 0), stand(trainOf(t, LINES[(i + 1) % 6]!), i * 0.62, UP, 0)));
things.push(box(0.36, 0.13, 4, 0xd8d3c4, 6 * 0.62 - 0.17, 0, 0), box(1, 0.004, 13, 0x6f6f7e, 5.05, 0, 0), stand(sedan(0x2a5489), 5.22, 0.004, 0.3), stand(sedan(0xf2b41f), 4.85, 0.004, -0.9, Math.PI));
FOLK.slice(0, 6).forEach((f, i) => { const p = townsperson(f); pose(p, linger(f, 0.1)); p.group.scale.setScalar(0.235); things.push(stand(p.group, 6 * 0.62 - 0.17, 0.13, -1.1 + i * 0.4, 0.6)); });
pen.drawImage(picture(things, W, CITY, 7.6, Math.PI / 6, Math.PI / 4, new THREE.Vector3(2.3, 0, 0.1)), 0, y);
title('In the city', 'as the page shows them, beside a platform, people and cars', y + 44);
document.body.append(page);
(window as unknown as { done: boolean }).done = true;
