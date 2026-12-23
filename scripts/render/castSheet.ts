// Draws the characters' sheets (scripts/render-people.ts asks for them, one name at a time): every frame seen as
// the cities are, cut to what is on it, and packed (studio.ts).
import * as THREE from 'three';
import { SHOW_NAMES, SHOWS, YOU, type Frame, type Name, type Sheet } from '../../shared/city/people.ts';
import { partOf } from './castBasics.ts';
import { DESIGNS, setMood, type Mood, type Person } from './castModels.ts';
import { pose } from './castMoves.ts';
import { lights, pack, studio } from './studio.ts';

const TALL = 88, WIDE = 2048, HIGH = 1024, GAP = 4; // pixels to one unit
const view = studio(TALL, 1.15, 1.95, 0.6);

function stage(name: Name, seat: boolean, hold?: (j: Person['joints']) => void): { scene: THREE.Scene; p: Person } {
  const scene = new THREE.Scene(), p = DESIGNS.find(d => d.name === name)!.make();
  scene.add(...lights(), p.group);
  hold?.(p.joints);
  if (seat) { const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.15, 0.2), new THREE.MeshStandardMaterial({ color: 0xc8433a, roughness: 0.6 })); box.position.set(0, 0.075, -0.05); p.group.add(box); }
  return { scene, p };
}

function drawSheet(name: Name): { picture: string; sheet: Sheet; size: [number, number] } {
  const shows = {} as Sheet['shows'], frames: Frame[] = [], pictures: HTMLCanvasElement[] = [];
  for (const show of SHOW_NAMES) {
    const part = partOf(name, show), { turns } = SHOWS[show], n = SHOWS[show].frames || Math.max(10, Math.min(20, Math.round(part.seconds * 9))), { scene, p } = stage(name, !!part.seat, part.with);
    shows[show] = { first: frames.length, frames: n, seconds: part.seconds, ...(part.sign ? { sign: part.sign } : {}) };
    for (let dir = 0; dir < turns; dir++) for (let k = 0; k < n; k++) {
      const [how, mood]: [Parameters<typeof pose>[1], Mood] = part.at(k / n);
      pose(p, how); setMood(p.joints, mood);
      // The body's own spin is in there: turn round it. A little to the side when it faces you, so the arms show.
      p.group.rotation.y = turns === 8 ? (YOU - dir) * Math.PI / 4 : show === 'rest' && name === 'Ziggy' ? 1.15 : 0.35;
      const f = view.frame(scene, p.joints.head);
      frames.push(f.frame); pictures.push(f.picture);
    }
    scene.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  }
  const { picture, used } = pack(frames, pictures, WIDE, HIGH, GAP);
  return { picture, sheet: { tall: TALL, shows, frames }, size: [WIDE, used] };
}
Object.assign(window, { drawSheet, done: true });
