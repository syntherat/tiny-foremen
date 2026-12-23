// Draws the two sheets of the townspeople and the crew (scripts/render-townsfolk.ts), with their shadow on the ground.
import * as THREE from 'three';
import { CREW_SHOWS, FOLK_SHOWS, type FolkSheet } from '../../shared/city/folk.ts';
import { YOU, type Frame } from '../../shared/city/people.ts';
import { pose } from './castMoves.ts';
import { lights, pack, studio } from './studio.ts';
import { atWork, CREW, dig, FOLK, linger, strike, stroll, townsperson } from './townsfolk.ts';

const TALL = 64, GAP = 3, view = studio(TALL, 1, 1.7, 0.7); // pixels to one unit

function drawFolk(what: 'townspeople' | 'crew'): { picture: string; sheet: FolkSheet; size: [number, number] } {
  const crew = what === 'crew', frames: Frame[] = [], pictures: HTMLCanvasElement[] = [], first: Record<string, number> = {}, [wide, high] = crew ? [2048, 1024] : [2048, 2048];
  for (const f of crew ? CREW : FOLK) {
    first[f.who] = frames.length;
    const size = (f.size ?? 1) * (f.child ? 0.72 : 1) * (f.broad ?? 1);
    for (const [show, n] of Object.entries(crew ? CREW_SHOWS : FOLK_SHOWS)) {
      const p = show === 'hammer' || show === 'dig' ? atWork(f, show) : townsperson(f), scene = new THREE.Scene();
      scene.add(...lights(), p.group);
      for (let dir = 0; dir < 8; dir++) for (let k = 0; k < n; k++) {
        const t = k / n;
        pose(p, show === 'walk' ? stroll(f, t) : show === 'hammer' ? strike(t) : show === 'dig' ? dig(t) : linger(f, 0));
        p.group.rotation.y = (YOU - dir) * Math.PI / 4;
        const drawn = view.frame(scene, p.joints.head, pen => { pen.fillStyle = 'rgba(24,22,44,0.24)'; pen.beginPath(); pen.ellipse(0, 0, 13 * size, 6.5 * size, 0, 0, 7); pen.fill(); });
        frames.push(drawn.frame); pictures.push(drawn.picture);
      }
      scene.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    }
  }
  const { picture, used } = pack(frames, pictures, wide, high, GAP);
  return { picture, sheet: { tall: TALL, first, frames }, size: [wide, used] };
}
Object.assign(window, { drawFolk, done: true });
