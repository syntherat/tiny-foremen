// Draws the sheets of the townspeople, the crew and the porters (scripts/render-townsfolk.ts), with their shadow on the ground.
import * as THREE from 'three';
import { BALL_SHOWS, BAND_SHOWS, CROWD_SHOWS, CREW_SHOWS, GRID_SHOWS, FAN_SHOWS, FOLK_SHOWS, PLAYER_SHOWS, PORTER_SHOWS, type FolkSheet } from '../../shared/city/folk.ts';
import { YOU, type Frame } from '../../shared/city/people.ts';
import { crate } from './castBasics.ts';
import { pose } from './castMoves.ts';
import { lights, pack, studio } from './studio.ts';
import { atWork, BAND, CROWD, BALL_MOVES, BALLPLAYERS, CREW, GRIDDERS, GRID_MOVES, GUESTS, padded, dig, FANS, FAN_MOVES, FOLK, linger, PLAYERS, PORTERS, sprint, strike, stroll, townsperson, withBall, withInstrument, playing } from './townsfolk.ts';

const GAP = 3;

function drawFolk(what: 'townspeople' | 'crew' | 'guests' | 'porters' | 'fans' | 'players' | 'ballplayers' | 'gridders' | 'band' | 'crowd'): { picture: string; sheet: FolkSheet; size: [number, number] } {
  const TALL = what === 'fans' || what === 'players' || what === 'ballplayers' || what === 'gridders' ? 32 : what === 'crowd' ? 48 : 64, view = studio(TALL, 1, 1.7, 0.7); // pixels to one unit: at a stadium they are drawn small
  const [people, shows, wide, high] = what === 'fans' ? [FANS, FAN_SHOWS, 1024, 2048] as const : what === 'players' ? [PLAYERS, PLAYER_SHOWS, 1024, 1024] as const : what === 'crowd' ? [CROWD, CROWD_SHOWS, 2048, 2048] as const : what === 'band' ? [BAND, BAND_SHOWS, 2048, 1024] as const : what === 'gridders' ? [GRIDDERS, GRID_SHOWS, 1024, 1024] as const : what === 'ballplayers' ? [BALLPLAYERS, BALL_SHOWS, 1024, 1024] as const : what === 'crew' || what === 'guests' ? [what === 'crew' ? CREW : GUESTS, CREW_SHOWS, 2048, 1024] as const : what === 'porters' ? [PORTERS, PORTER_SHOWS, 1024, 1024] as const : [FOLK, FOLK_SHOWS, 2048, 2048] as const, frames: Frame[] = [], pictures: HTMLCanvasElement[] = [], first: Record<string, number> = {};
  for (const f of people) {
    first[f.who] = frames.length;
    const size = (f.size ?? 1) * (f.child ? 0.72 : 1) * (f.broad ?? 1);
    for (const [show, n] of Object.entries(shows)) {
      const p = show === 'hammer' || show === 'dig' ? atWork(f, show) : what === 'band' ? withInstrument(f) : what === 'gridders' ? padded(f) : what === 'ballplayers' ? withBall(f, show) : townsperson(f), scene = new THREE.Scene();
      scene.add(...lights(), p.group);
      if (show === 'carry') crate(p.joints); // both arms out, a crate on them
      for (let dir = 0; dir < 8; dir++) for (let k = 0; k < n; k++) {
        const t = k / n;
        pose(p, show === 'walk' ? stroll(f, t) : show === 'carry' ? { ...stroll(f, t), armL: [0.72, 0.1], foreL: [0.72, -0.12], armR: [0.72, 0.1], foreR: [0.72, -0.12], torso: [-0.04, 0, 0] } : show === 'play' ? playing(f.who, t) : show in FAN_MOVES ? FAN_MOVES[show as keyof typeof FAN_MOVES](t) : show in GRID_MOVES ? GRID_MOVES[show as keyof typeof GRID_MOVES](t) : show in BALL_MOVES ? BALL_MOVES[show as keyof typeof BALL_MOVES](t) : show === 'run' ? sprint(t) : show === 'hammer' ? strike(t) : show === 'dig' ? dig(t) : linger(f, 0));
        p.group.rotation.y = (YOU - dir) * Math.PI / 4;
        const drawn = view.frame(scene, p.joints.head, pen => { pen.fillStyle = 'rgba(24,22,44,0.24)'; pen.beginPath(); if (what !== 'fans') { pen.ellipse(0, 0, 13 * size * TALL / 64, 6.5 * size * TALL / 64, 0, 0, 7); pen.fill(); } });
        frames.push(drawn.frame); pictures.push(drawn.picture);
      }
      scene.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    }
  }
  const { picture, used } = pack(frames, pictures, wide, high, GAP);
  return { picture, sheet: { tall: TALL, first, frames }, size: [wide, used] };
}
Object.assign(window, { drawFolk, done: true });
