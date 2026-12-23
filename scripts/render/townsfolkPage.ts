// The review sheet of the townspeople and the crew (townsfolk.ts): each close by and walking away, then
// everybody together with four of the agents, as small as in the city.
import * as THREE from 'three';
import { DESIGNS } from './castModels.ts';
import { pose } from './castMoves.ts';
import { partOf } from './castBasics.ts';
import type { Name } from '../../shared/city/people.ts';
import { CREW, FOLK, linger, stroll, townsperson, type Folk } from './townsfolk.ts';

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), W = 230, H = 380, ACROSS = 8, HEAD = 64, STREET = 262;
function shot(people: { group: THREE.Group }[], width: number, height: number, tall: number, up: number, floor: number): HTMLCanvasElement {
  const scene = new THREE.Scene(), k = tall / height, camera = new THREE.OrthographicCamera(-width * k / 2, width * k / 2, tall, 0, 0.1, 50), sun = new THREE.DirectionalLight(0xfff2dc, 2.3), fill = new THREE.DirectionalLight(0xbfd4ff, 0.7);
  sun.position.set(-3, 6, 5); fill.position.set(5, 2, 2);
  scene.add(new THREE.HemisphereLight(0xf4f6ff, 0x9a8f88, 1.6), sun, fill, ...people.map(p => p.group));
  camera.position.set(0, Math.sin(up) * 10 - floor, Math.cos(up) * 10); camera.rotation.x = -up;
  renderer.setSize(width * 2, height * 2, false); renderer.setClearColor(0, 0); renderer.render(scene, camera);
  const c = document.createElement('canvas'); c.width = width; c.height = height; const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(renderer.domElement, 0, 0, width, height);
  return c;
}
const made = (f: Folk, face: number, t?: number) => { const p = townsperson(f); pose(p, t === undefined ? linger(f, 0.1) : stroll(f, t)); p.group.rotation.y = face; return p; };

const rows = Math.ceil(FOLK.length / ACROSS), page = document.createElement('canvas'), pen = page.getContext('2d')!;
page.width = W * ACROSS; page.height = HEAD * 2 + H * (rows + 1) + STREET;
pen.fillStyle = '#e9e4d8'; pen.fillRect(0, 0, page.width, page.height);
const title = (text: string, x: number, y: number) => { pen.fillStyle = '#2b2630'; pen.font = '700 30px system-ui'; pen.fillText(text, x, y); };
const cell = (f: Folk, x: number, y: number, odd: boolean) => {
  pen.fillStyle = odd ? '#e2dccd' : '#ece7dc'; pen.fillRect(x, y, W, H);
  pen.fillStyle = 'rgba(60,50,40,0.15)'; pen.beginPath(); pen.ellipse(x + 82, y + 343, 52, 14, 0, 0, 7); pen.ellipse(x + 185, y + 343, 28, 8, 0, 0, 7); pen.fill();
  pen.drawImage(shot([made(f, 0.42)], 220, 370, 1.22, 0.24, 0.1), x - 28, y);
  pen.drawImage(shot([made(f, 2.6, 0.1)], 110, 185, 1.22, 0.4, 0.1), x + 130, y + 178);
};
title('Townspeople', 24, 43);
FOLK.forEach((f, i) => cell(f, i % ACROSS * W, HEAD + Math.floor(i / ACROSS) * H, (i + Math.floor(i / ACROSS)) % 2 === 1));
const low = HEAD + rows * H;
title('Building crew', 24, low + 43); title('Four of them walking', W * CREW.length + 24, low + 43);
CREW.forEach((f, i) => cell(f, i * W, low + HEAD, i % 2 === 1));
[0.05, 0.3, 0.55, 0.8].forEach((t, i) => pen.drawImage(shot([made(FOLK[[0, 7, 17, 20][i]!]!, 0.8, t)], 250, 380, 1.25, 0.3, 0.1), W * CREW.length + 20 + i * 280, low + HEAD - 6));
// A street, at the size of the city zoomed in: twelve steps of everybody, and four agents with their rings.
const y = low + HEAD + H; pen.fillStyle = '#d9d8c9'; pen.fillRect(0, y, page.width, STREET); pen.fillStyle = '#6f6f7e'; pen.fillRect(0, y + 215, page.width, STREET - 215); pen.fillStyle = '#c3c5de'; pen.fillRect(0, y + 207, page.width, 9);
title('In the city, with four agents among them', 24, y + 42);
const everybody: (Folk | Name)[] = [...FOLK, ...CREW], agents: Name[] = ['Juno', 'Rook', 'Pixel', 'Moss']; agents.forEach((n, i) => everybody.splice(4 + i * 8, 0, n));
everybody.forEach((f, i) => {
  const x = 40 + i % 16 * 112 + (i > 15 ? 50 : 0), top = y + (i > 15 ? 118 : 62), face = i % 3 ? 0.8 : -0.8; let p;
  if (typeof f === 'string') { const part = partOf(f, 'walk'); p = DESIGNS.find(d => d.name === f)!.make(); part.with?.(p.joints); pose(p, part.at(0.1)[0]); p.group.rotation.y = 0.8; pen.lineWidth = 3; pen.strokeStyle = '#e2453c'; pen.fillStyle = 'rgba(226,69,60,0.35)'; pen.beginPath(); pen.ellipse(x + 40, top + 71, 21, 10.5, 0, 0, 7); pen.fill(); pen.stroke(); }
  else p = made(f, face, (i * 0.37) % 1);
  pen.drawImage(shot([p], 80, 80, 1.3, 0.5236, 0.12), x, top);
});
document.body.append(page);
(window as unknown as { done: boolean }).done = true;
