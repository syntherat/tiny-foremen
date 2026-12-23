// The review page of the characters' own moves (castMoves.ts): a row for each, a column for each act.
// draw(seconds) shows that moment; it plays by itself with ?play; ?who=Juno,Moss shows only those.
import * as THREE from 'three';
import { DESIGNS } from './castModels.ts';
import { act, ACTS, MOVES } from './castMoves.ts';

const W = 250, H = 270, LEFT = 120, TOP = 46, part = new URLSearchParams(location.search).get('who')?.split(','), names = Object.keys(MOVES).filter(n => !part || part.includes(n)), renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(W, H, false); renderer.setClearColor(0, 0);
const page = document.createElement('canvas'), pen = page.getContext('2d')!, UP = 0.3, camera = new THREE.OrthographicCamera(-W / H * 0.78, W / H * 0.78, 1.56, 0, 0.1, 50);
page.width = LEFT + W * ACTS.length; page.height = TOP + H * names.length;
camera.position.set(0, Math.sin(UP) * 10 - 0.16, Math.cos(UP) * 10); camera.rotation.x = -UP;
const cells = names.flatMap((name, row) => ACTS.map((what, col) => {
  const scene = new THREE.Scene(), d = DESIGNS.find(d => d.name === name)!, p = d.make(), sun = new THREE.DirectionalLight(0xfff2dc, 2.3), fill = new THREE.DirectionalLight(0xbfd4ff, 0.7), a = MOVES[name]![what];
  sun.position.set(-3, 6, 5); fill.position.set(5, 2, 2);
  scene.add(new THREE.HemisphereLight(0xf4f6ff, 0x9a8f88, 1.6), sun, fill, p.group);
  if (a.hold) d.hold(p.joints);
  if (a.seat) { const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.15, 0.2), new THREE.MeshStandardMaterial({ color: 0xc8433a, roughness: 0.6 })); box.position.set(0, 0.075, -0.05); p.group.add(box); }
  p.group.rotation.y = what === 'Walks' ? 0.75 : what === 'Rests' && name === 'Ziggy' ? 1.15 : 0.35;
  if (what === 'Rests' && name !== 'Olive') p.group.position.z = -0.14; // room for their feet
  return { name, what, row, col, scene, p, a };
}));

function draw(time: number): void {
  pen.fillStyle = '#e9e4d8'; pen.fillRect(0, 0, page.width, page.height);
  pen.fillStyle = '#6a6058'; pen.font = '600 19px system-ui'; pen.textAlign = 'center';
  ACTS.forEach((a, i) => pen.fillText(a, LEFT + W * (i + 0.5), 31));
  for (const c of cells) {
    const x = LEFT + c.col * W, y = TOP + c.row * H, t = time / c.a.seconds % 1;
    pen.fillStyle = (c.row + c.col) % 2 ? '#e2dccd' : '#ece7dc'; pen.fillRect(x, y, W, H);
    pen.fillStyle = 'rgba(60,50,40,0.15)'; pen.beginPath(); pen.ellipse(x + W / 2, y + H - 29, 48, 14, 0, 0, 7); pen.fill();
    act(c.p, c.name, c.what, t);
    renderer.render(c.scene, camera);
    pen.drawImage(renderer.domElement, x, y);
    if (c.a.sign) { pen.globalAlpha = Math.sin(t * Math.PI); pen.fillStyle = c.a.sign === '♥' ? '#e2453c' : c.a.sign === '#' ? '#c8433a' : c.a.sign === '✦' ? '#e09a12' : '#5a4fa8'; pen.font = '700 26px system-ui'; pen.fillText(c.a.sign === '#' ? '!!' : c.a.sign, x + W * 0.77, y + 52 - 18 * t); pen.globalAlpha = 1; }
  }
  pen.fillStyle = '#2b2630'; pen.font = '700 25px system-ui';
  names.forEach((n, i) => pen.fillText(n, LEFT / 2, TOP + H * (i + 0.5)));
}
document.body.append(page);
draw(0);
Object.assign(window, { draw, done: true });
if (location.search.includes('play')) { const go = (now: number) => { draw(now / 1000); requestAnimationFrame(go); }; requestAnimationFrame(go); }
