// What every character must be able to do in the app and has no move of their own for (castMoves.ts has
// those): stand, carry, read, type, ask, be stuck. The same for all, but each stands in their own way.
import * as THREE from 'three';
import type { Name, Show } from '../../shared/city/people.ts';
import { DESIGNS, MOODS, type Joints, type Mood } from './castModels.ts';
import { MOVES, type Act, type Pose } from './castMoves.ts';

const { sin, PI, max } = Math, wave = (t: number, k = 1, off = 0) => sin((t * k + off) * PI * 2);
const both = (arm: [number, number], fore: [number, number]): Pose => ({ armL: arm, armR: arm, foreL: fore, foreR: fore });

// How each one stands with nothing to do, and how far they sway (radians).
const STANCE: Record<Name, { arms: Pose; sway: number; tilt: number; seconds: number; mood?: Mood }> = {
  Juno: { arms: { armL: [-0.35, 0.18], foreL: [0.35, -1.1], armR: [0.05, 0.12], foreR: [0.2] }, sway: 0.01, tilt: 0.06, seconds: 2.6 }, // a hand behind
  Rook: { arms: both([0.05, 0.62], [0.4, -1.45]), sway: 0.02, tilt: 0, seconds: 3 }, // fists on the belt
  Moss: { arms: both([0.2, 0.16], [0.9, -0.65]), sway: 0.03, tilt: 0.12, seconds: 3.4, mood: MOODS.glad }, // hands in the bib
  Pixel: { arms: both([0.25, 0.04], [0.65, -0.6]), sway: 0.05, tilt: 0.1, seconds: 1.6, mood: MOODS.dreamy }, // nods along
  Dash: { arms: both([-0.1, 0.16], [1.3, -0.1]), sway: 0.04, tilt: 0, seconds: 0.9 }, // about to go
  Ember: { arms: both([-0.15, 0.36], [0.5, -0.62]), sway: 0.02, tilt: 0.12, seconds: 2.8 }, // hands in pockets
  Nova: { arms: { armL: [0.45, 0.02], foreL: [1.35, -0.95], armR: [0.95, 0.02], foreR: [1.95, -0.35] }, sway: 0.02, tilt: 0.14, seconds: 2.2, mood: MOODS.busy }, // chin in hand
  Otis: { arms: both([-0.4, 0.2], [0.35, -1.1]), sway: 0.06, tilt: 0, seconds: 3 }, // hands behind, rolling
  Wren: { arms: both([0.35, 0.02], [0.75, -0.7]), sway: 0.02, tilt: 0.16, seconds: 2.8 }, // hands folded
  Flint: { arms: both([0.3, 0.28], [1.75, -0.4]), sway: 0.015, tilt: 0, seconds: 3.2 }, // thumbs in the straps
  Olive: { arms: both([0.05, 0.75], [0.35, -1.6]), sway: 0.02, tilt: 0.08, seconds: 2.6, mood: MOODS.glad }, // hands on hips
  Ziggy: { arms: { armL: [0.1, 0.2], foreL: [0.5], armR: [-0.1, 0.25], foreR: [0.7] }, sway: 0.08, tilt: 0.12, seconds: 1.1, mood: MOODS.cheeky },
};

const box = (w: number, h: number, d: number, color: number) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
const put = (o: THREE.Object3D, x: number, y: number, z: number, tip = 0) => { o.position.set(x, y, z); o.rotation.x = tip; return o; };
export const crate = (j: Joints) => {
  const g = new THREE.Group().add(box(0.2, 0.15, 0.15, 0xb9854a));
  for (const y of [-0.066, 0.066]) g.add(put(box(0.208, 0.02, 0.158, 0x8a5c30), 0, y, 0));
  for (const x of [-0.094, 0.094]) { const post = box(0.02, 0.15, 0.158, 0x8a5c30); post.position.x = x; g.add(post); }
  j.torso.add(put(g, 0, 0.13, 0.185));
};
const paper = (j: Joints) => {
  const g = new THREE.Group().add(box(0.15, 0.19, 0.006, 0xf7f3e8), put(box(0.158, 0.198, 0.004, 0x5f9bdc), 0, 0, 0.006)); // its back is blue, so it shows from the front
  for (const y of [0.05, 0.025, 0, -0.025, -0.05]) g.add(put(box(0.11, 0.006, 0.002, 0x8d97a8), 0, y, -0.004));
  j.torso.add(put(g, 0, 0.2, 0.225, 0.5));
};
const laptop = DESIGNS.find(d => d.name === 'Pixel')!.hold, hold = (name: Name) => DESIGNS.find(d => d.name === name)!.hold;

export type Part = Act & { with?: (j: Joints) => void }; // what they have in their hands
export function partOf(name: Name, show: Show): Part {
  const own = MOVES[name]!, s = STANCE[name], ownPart = (a: Act): Part => ({ ...a, ...(a.hold ? { with: hold(name) } : {}) });
  const legs = (t: number): Pose => ({ roll: s.sway * wave(t), up: -0.003 - 0.003 * wave(t) }), calm = s.mood ?? MOODS.calm;
  switch (show) {
    case 'walk': return ownPart(own.Walks);
    case 'work': return ownPart(own.Works);
    case 'cheer': return ownPart(own.Celebrates);
    case 'upset': return ownPart(own['Gets upset']);
    case 'rest': return ownPart(own.Rests);
    case 'emote': return ownPart(own['Own emote']);
    case 'stand': return { seconds: s.seconds, at: t => [{ ...legs(t), ...s.arms, torso: [0.012 * wave(t), 0, 0], head: [0.02 * wave(t, 1, 0.2), 0, s.tilt + 0.4 * s.sway * wave(t)] }, calm] };
    case 'carry': return { seconds: own.Walks.seconds, with: crate, at: t => { const [p] = own.Walks.at(t); return [{ ...p, ...both([0.72, 0.1], [0.72, -0.12]), torso: [-0.04, 0, 0], head: [0, 0, p.head?.[2] ?? 0] }, MOODS.busy]; } };
    case 'read': return name === 'Wren' ? ownPart(own.Works)
      : { seconds: 2.4, with: paper, at: t => [{ ...legs(t), ...both([0.72, 0.06], [1.05, -0.32]), head: [0.08, 0.16 * wave(t), s.tilt * 0.7] }, MOODS.busy] };
    case 'type': return name === 'Pixel' ? ownPart(own.Works)
      : { seconds: 0.9, with: laptop, at: t => { const [p] = MOVES.Pixel!.Works.at(t); return [{ ...p, ...legs(t), legL: [0], shinL: 0, head: [0.07, 0.05 * wave(t), s.tilt * 0.7] }, MOODS.busy]; } };
    case 'ask': return { seconds: 1.2, sign: '?', at: t => [{ ...s.arms, armR: [0.15, 2.45 + 0.14 * wave(t)], foreR: [0.1, 0.3 * wave(t)], up: 0.012 * max(0, wave(t, 2)), torso: [-0.04, 0, 0.05], head: [-0.1, 0, -0.1] }, { eyes: 'open', mouth: 'smile', brow: -0.2, lift: 0.014 }] };
    case 'stuck': return { seconds: 1.8, sign: '?', at: t => [{ ...s.arms, armR: [2.15, 0.35], foreR: [1.95 + 0.12 * wave(t, 3), -0.45], torso: [0.03, 0, -0.04], head: [0.08, 0.12 * wave(t), 0.2] }, MOODS.sad] }; // scratches their head
  }
}
