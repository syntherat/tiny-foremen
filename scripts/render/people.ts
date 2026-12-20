// The characters' faces and the moves the kit lacks.
//
// Faces: Mini Characters have no face pictures: eyes and mouth are small dark shapes
// just in front of the head. For an expression we take those away and put our own
// in their place, on the head's bone, so they move with it.
//
// Moves: every character has the same 7 joints (root, legs, torso, arms, head), each
// a single piece (no elbows or knees). A move starts from one of the kit's animations
// and sets some joints itself, as a loop over t from 0 to 1.

import * as THREE from 'three';

import type { Expression, Move } from '../../shared/faces.ts';

export type { Expression, Move };
export const EXPRESSIONS: Expression[] = ['neutral', 'focused', 'determined', 'happy', 'frustrated', 'worried', 'expectant', 'sleepy'];

export const MOVES: Move[] = ['read', 'type', 'hand-up', 'cheer', 'sleep', 'carry', 'hammer'];

// ---- Faces --------------------------------------------------------------------

const INK = 0x34313a;
const FACE_TOP = 0.535, FACE_BOTTOM = 0.385, FACE_SIDE = 0.135; // where eyes and mouth are, in the model's units
const IN_FRONT = 0.158; // the face's skin is at about this z; features sit in front of it

let pixels: { data: Uint8ClampedArray; w: number; h: number } | undefined;

function darkAt(map: THREE.Texture, u: number, v: number): boolean {
  if (!pixels) {
    const img = map.image as CanvasImageSource & { width: number; height: number };
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    pixels = { data: ctx.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
  }
  const x = Math.min(pixels.w - 1, Math.max(0, Math.floor(u * pixels.w)));
  const y = Math.min(pixels.h - 1, Math.max(0, Math.floor(v * pixels.h)));
  const i = (y * pixels.w + x) * 4;
  const lum = (0.3 * pixels.data[i]! + 0.59 * pixels.data[i + 1]! + 0.11 * pixels.data[i + 2]!) / 255;
  return lum < 0.32;
}

// Where the kit's own eyes and mouth are, and the head without them.
type Face = { x: number; top: number; bottom: number; z: number };

function takeFeatures(head: THREE.SkinnedMesh): Face | undefined {
  const geo = head.geometry.clone();
  head.geometry = geo; // the clone of the model shares geometry with the kit's: don't change theirs
  const pos = geo.attributes.position!, uv = geo.attributes.uv!;
  const index = geo.index!;
  const map = (head.material as THREE.MeshStandardMaterial).map!;
  const keep: number[] = [];
  let x = 0, top = -1, bottom = 1, frontZ = 0, found = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let t = 0; t < index.count; t += 3) {
    const [i, j, k] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, j);
    c.fromBufferAttribute(pos, k);
    n.subVectors(b, a).cross(c.clone().sub(a)).normalize();
    const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3, cz = (a.z + b.z + c.z) / 3;
    const inFace = n.z > 0.6 && cz > IN_FRONT && cy > FACE_BOTTOM && cy < FACE_TOP && Math.abs(cx) < FACE_SIDE;
    if (inFace) frontZ = Math.max(frontZ, a.z, b.z, c.z);
    if (inFace && darkAt(map, uv.getX(i), uv.getY(i))) {
      found++;
      for (const p of [a, b, c]) {
        x = Math.max(x, Math.abs(p.x));
        top = Math.max(top, p.y);
        bottom = Math.min(bottom, p.y);
      }
      continue;
    }
    keep.push(i, j, k);
  }
  if (found === 0) return undefined;
  geo.setIndex(keep);
  return { x, top, bottom, z: frontZ + 0.002 };
}

// Flat shapes, in the face's plane.
function flat(shape: THREE.Shape, color = INK): THREE.Mesh {
  return new THREE.Mesh(new THREE.ShapeGeometry(shape, 8), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
}
function ellipse(cx: number, cy: number, rx: number, ry: number): THREE.Shape {
  const s = new THREE.Shape();
  s.absellipse(cx, cy, rx, ry, 0, Math.PI * 2, false, 0);
  return s;
}
// A bar from (x0, y0) to (x1, y1), `thick` wide, with round-ish ends.
function bar(x0: number, y0: number, x1: number, y1: number, thick: number): THREE.Shape {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * (thick / 2), ny = (dx / len) * (thick / 2);
  const s = new THREE.Shape();
  s.moveTo(x0 + nx, y0 + ny);
  s.lineTo(x1 + nx, y1 + ny);
  s.lineTo(x1 - nx, y1 - ny);
  s.lineTo(x0 - nx, y0 - ny);
  s.closePath();
  return s;
}
// An arc of a ring: centre, radius, thickness, from angle a0 to a1 (radians, anticlockwise).
function arc(cx: number, cy: number, r: number, thick: number, a0: number, a1: number): THREE.Shape {
  const s = new THREE.Shape();
  s.absarc(cx, cy, r + thick / 2, a0, a1, false);
  s.absarc(cx, cy, r - thick / 2, a1, a0, true);
  s.closePath();
  return s;
}

// Sizes are about the kit's own eyes and mouth, so a changed face reads as well as theirs.
function features(e: Expression, f: Face): THREE.Shape[] {
  const ex = Math.max(0.05, f.x - 0.024); // eye centres, either side
  const eyeY = f.top - 0.03;
  const mouthY = f.bottom + 0.018;
  const browY = eyeY + 0.05;
  const L = -ex, R = ex;
  const LINE = 0.013; // brows and mouths
  const eyes = (ry: number, rx = 0.02, dy = 0) => [ellipse(L, eyeY + dy, rx, ry), ellipse(R, eyeY + dy, rx, ry)];
  const brows = (inner: number, outer: number, lift = 0) => [
    bar(L - 0.03, browY + outer + lift, L + 0.024, browY + inner + lift, LINE),
    bar(R + 0.03, browY + outer + lift, R - 0.024, browY + inner + lift, LINE),
  ];
  switch (e) {
    case 'neutral':
      return [];
    case 'focused': // narrowed eyes, level brows, a small straight mouth
      return [...eyes(0.016), ...brows(-0.008, -0.002), bar(-0.024, mouthY, 0.024, mouthY, LINE)];
    case 'determined': // brows down to the middle, firm wide mouth
      return [...eyes(0.02), ...brows(-0.02, 0.006), bar(-0.036, mouthY, 0.036, mouthY, LINE + 0.002)];
    case 'happy': // eyes as upturned arcs, a big smile
      return [
        arc(L, eyeY - 0.01, 0.021, 0.012, 0.25, Math.PI - 0.25), arc(R, eyeY - 0.01, 0.021, 0.012, 0.25, Math.PI - 0.25),
        ...brows(0.006, 0.002, 0.008),
        arc(0, mouthY + 0.032, 0.04, LINE + 0.002, Math.PI + 0.35, Math.PI * 2 - 0.35),
      ];
    case 'frustrated': // steep brows, narrowed eyes, a frown
      return [...eyes(0.015, 0.021, -0.003), ...brows(-0.028, 0.01), arc(0, mouthY - 0.024, 0.034, LINE, 0.45, Math.PI - 0.45)];
    case 'worried': // brows up in the middle, wide eyes, a small wavering mouth
      return [...eyes(0.027, 0.02), ...brows(0.02, -0.006, 0.006), arc(0, mouthY - 0.014, 0.02, LINE, 0.5, Math.PI - 0.5)];
    case 'expectant': // raised brows, big eyes, a little open mouth
      return [...eyes(0.03, 0.021, 0.003), ...brows(0.008, 0.008, 0.016), ellipse(0, mouthY, 0.012, 0.015)];
    case 'sleepy': // closed eyes, relaxed brows, a soft open mouth
      return [
        arc(L, eyeY + 0.008, 0.02, 0.01, Math.PI + 0.35, Math.PI * 2 - 0.35), arc(R, eyeY + 0.008, 0.02, 0.01, Math.PI + 0.35, Math.PI * 2 - 0.35),
        ...brows(-0.003, -0.008, -0.006), ellipse(0, mouthY, 0.009, 0.01),
      ];
  }
}

export function setFace(model: THREE.Object3D, e: Expression): boolean {
  if (e === 'neutral') return true;
  const head = model.getObjectByName('head-mesh') as THREE.SkinnedMesh | undefined;
  const bone = model.getObjectByName('head') as THREE.Bone | undefined;
  if (!head?.isSkinnedMesh || !bone) return false;
  const face = takeFeatures(head);
  if (!face) return false; // a helmet or visor: keep it as it is
  const boneIndex = head.skeleton.bones.indexOf(bone);
  const toBone = head.skeleton.boneInverses[boneIndex]!.clone().multiply(head.bindMatrix);
  for (const shape of features(e, face)) {
    const m = flat(shape);
    m.position.z = face.z;
    m.updateMatrix();
    m.applyMatrix4(toBone); // from the model's bind pose into the head bone's own space
    bone.add(m);
  }
  return true;
}

// ---- Moves --------------------------------------------------------------------

// Which kit animation each move starts from, and at what point of it (none: it plays along).
export const MOVE_BASE: Record<Move, { anim: string; t?: number }> = {
  read: { anim: 'idle', t: 0 },
  type: { anim: 'idle', t: 0 },
  'hand-up': { anim: 'idle', t: 0 },
  cheer: { anim: 'idle', t: 0 },
  sleep: { anim: 'sit', t: 0.5 },
  carry: { anim: 'walk' },
  hammer: { anim: 'idle', t: 0 },
};

const wave = (t: number, k = 1) => Math.sin(t * Math.PI * 2 * k);

function turn(model: THREE.Object3D, joint: string, x: number, y = 0, z = 0): void {
  const bone = model.getObjectByName(joint);
  if (bone) bone.quaternion.setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));
}

// Joint angles in radians. Arms hang down: about x, positive swings forward (PI/2 straight
// ahead, PI straight up); about z, the right arm (at -x) goes out with negative, the left with positive.
// The head nods down with positive x.
export function pose(model: THREE.Object3D, move: Move, t: number): THREE.Object3D[] {
  const props: THREE.Object3D[] = [];
  switch (move) {
    case 'read': {
      turn(model, 'arm-right', 1.05, 0, 0.32);
      turn(model, 'arm-left', 1.05, 0, -0.32);
      turn(model, 'head', 0.32 + 0.04 * wave(t), 0.06 * wave(t, 0.5), 0);
      props.push(book());
      break;
    }
    case 'type': {
      turn(model, 'arm-right', 1.25 - 0.14 * Math.max(0, wave(t, 2)), 0, 0.18);
      turn(model, 'arm-left', 1.25 - 0.14 * Math.max(0, -wave(t, 2)), 0, -0.18);
      turn(model, 'head', 0.25, 0, 0);
      break;
    }
    case 'hand-up': {
      turn(model, 'arm-right', Math.PI - 0.12, 0, 0.12 * wave(t));
      turn(model, 'head', -0.12, 0, 0.06 * wave(t));
      break;
    }
    case 'cheer': {
      const up = Math.abs(wave(t / 2));
      turn(model, 'arm-right', Math.PI - 0.25, 0, -0.45);
      turn(model, 'arm-left', Math.PI - 0.25, 0, 0.45);
      turn(model, 'head', -0.18, 0, 0);
      const root = model.getObjectByName('root');
      if (root) root.position.y += 0.12 * up;
      break;
    }
    case 'carry': { // both arms out, a crate on them
      turn(model, 'arm-right', 1.3, 0, 0.1);
      turn(model, 'arm-left', 1.3, 0, -0.1);
      props.push(crate());
      break;
    }
    case 'hammer': { // up slowly, down fast
      const up = t < 0.6 ? Math.sin((t / 0.6) * (Math.PI / 2)) : Math.cos(((t - 0.6) / 0.4) * (Math.PI / 2));
      turn(model, 'arm-right', 0.95 + 1.5 * up, 0, 0.12);
      turn(model, 'arm-left', 0.7, 0, -0.2);
      turn(model, 'torso', 0.22 * (1 - up), 0, 0);
      turn(model, 'head', 0.12, 0, 0);
      props.push(hammer());
      break;
    }
    case 'sleep': {
      turn(model, 'head', 0.38, 0, 0.32);
      turn(model, 'torso', 0.04 * wave(t), 0, 0);
      break;
    }
  }
  return props;
}

// A small open book, held in front of the chest (in the model's own units, on the torso).
function book(): THREE.Object3D {
  const g = new THREE.Group();
  const page = new THREE.MeshStandardMaterial({ color: 0xf6f1e4 });
  const cover = new THREE.MeshStandardMaterial({ color: 0xc9524c });
  for (const s of [-1, 1]) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.012, 0.13), page);
    leaf.position.set(s * 0.05, 0, 0);
    leaf.rotation.z = s * -0.18;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.008, 0.134), cover);
    back.position.set(s * 0.05, -0.009, 0);
    back.rotation.z = s * -0.18;
    g.add(leaf, back);
  }
  g.rotation.x = -0.9; // tilted up towards the face
  g.position.set(0, 0.11, 0.2);
  g.userData.joint = 'torso';
  return g;
}

// A crate held in front of the chest (on the torso).
function crate(): THREE.Object3D {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xc48a52 }), edge = new THREE.MeshStandardMaterial({ color: 0x8a5a34 });
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.19), wood));
  for (const y of [-0.08, 0.08]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.03, 0.2), edge);
    band.position.y = y;
    g.add(band);
  }
  g.position.set(0, 0.12, 0.24);
  g.userData.joint = 'torso';
  return g;
}

// A hammer in the right hand: the arm hangs down, so its hand is below the shoulder.
function hammer(): THREE.Object3D {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.24), new THREE.MeshStandardMaterial({ color: 0x9a6a3c }));
  handle.position.z = 0.1;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.07), new THREE.MeshStandardMaterial({ color: 0x5c6270 }));
  head.position.z = 0.22;
  g.add(handle, head);
  g.position.set(-0.06, -0.14, 0);
  g.userData.joint = 'arm-right';
  return g;
}
