// Our own people for the new cities (docs/characters.md): built here, piece by piece,
// on one skeleton with elbows and knees. A design is what somebody wears; every move fits all of them.
// One unit tall, standing on y 0, facing +z; their left is +x.
import * as THREE from 'three';

export type Ring = [y: number, wide: number, deep: number, z?: number]; // half its width and depth there
type Cut = number | ((angle: number) => number);
type Wrap = { from: Cut; to: Cut; color: number; grow?: number; a0?: number; a1?: number; square?: number; shine?: number };

const INK = 0x2b2630, WHITE = 0xf5f2ea;
const materials = new Map<string, THREE.MeshStandardMaterial>();
export const paint = (color: number, shine = 0.85) => {
  const key = color + '/' + shine;
  let m = materials.get(key);
  if (!m) materials.set(key, m = new THREE.MeshStandardMaterial({ color, roughness: shine, side: THREE.DoubleSide }));
  return m;
};
const at = (cut: Cut, a: number) => typeof cut === 'number' ? cut : cut(a);

// A body's outline at a height, smoothly between its rings.
function ringAt(rings: Ring[], y: number): [number, number, number] {
  let i = 0;
  while (i < rings.length - 2 && rings[i + 1]![0] < y) i++;
  const p = [rings[Math.max(0, i - 1)]!, rings[i]!, rings[i + 1]!, rings[Math.min(rings.length - 1, i + 2)]!], t = Math.max(0, Math.min(1, (y - p[1]![0]) / (p[2]![0] - p[1]![0])));
  const mix = (k: 1 | 2 | 3) => {
    const [a, b, c, d] = p.map(r => r[k] ?? 0) as [number, number, number, number], m = (c - a) / 2, n = (d - b) / 2, h = c - b;
    return b + m * t + (3 * h - 2 * m - n) * t * t + (m + n - 2 * h) * t * t * t;
  };
  return [Math.max(0, mix(1)), Math.max(0, mix(2)), mix(3)];
}

// Something wrapped round a body: skin, a shirt, hair, a strap. From a height to another (either may
// differ round the body), and from one angle to another: 0 is the front, a quarter their left.
export function wrap(rings: Ring[], { from, to, color, grow = 0, a0 = -Math.PI, a1 = Math.PI, square = 0.85, shine }: Wrap): THREE.Mesh {
  const U = 36, V = 14, pos: number[] = [], index: number[] = [];
  for (let v = 0; v <= V; v++) for (let u = 0; u <= U; u++) {
    const a = a0 + (a1 - a0) * u / U, y0 = at(from, a), y = y0 + (at(to, a) - y0) * v / V, [w, d, z] = ringAt(rings, y), s = Math.sin(a), c = Math.cos(a);
    const more = grow * Math.min(1, w / 0.02); // closed at the very top
    pos.push(Math.sign(s) * Math.abs(s) ** square * (w + more), y + (w < 0.06 && y > 0.2 && rings === HEAD ? grow * 0.8 * (1 - w / 0.06) : 0), Math.sign(c) * Math.abs(c) ** square * (d + more) + z);
    if (u < U && v < V) { const i = v * (U + 1) + u; index.push(i, i + 1, i + U + 1, i + 1, i + U + 2, i + U + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return new THREE.Mesh(g, paint(color, shine));
}

export const ball = (x: number, y: number, z: number, rx: number, ry: number, rz: number, color: number, shine?: number) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), paint(color, shine));
  m.scale.set(rx, ry, rz); m.position.set(x, y, z);
  return m;
};
export const block = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, turn: [number, number, number] = [0, 0, 0], shine?: number) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), paint(color, shine));
  m.position.set(x, y, z); m.rotation.set(...turn);
  return m;
};
export const tube = (points: [number, number, number][], r: number, color: number, closed = false, shine?: number) =>
  new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed), 40, r, 8, closed), paint(color, shine));
export const ring = (r: number, thick: number, color: number, shine?: number) => new THREE.Mesh(new THREE.TorusGeometry(r, thick, 8, 28), paint(color, shine));
export const rod = (r: number, h: number, color: number, r2 = r, shine?: number) => new THREE.Mesh(new THREE.CylinderGeometry(r2, r, h, 20), paint(color, shine));
export const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, turn: [number, number, number] = [0, 0, 0]) => { o.position.set(x, y, z); o.rotation.set(...turn); return o; };

// ---------- the body ----------

const HIP = 0.4, THIGH = 0.185, SHOULDER = 0.265, ARM = 0.125; // from the hip up; then a limb's upper half
export const HEAD: Ring[] = [[-0.004, 0.03, 0.03, 0.012], [0.012, 0.062, 0.066, 0.014], [0.05, 0.096, 0.098, 0.008], [0.1, 0.112, 0.112, 0], [0.15, 0.115, 0.118, -0.004], [0.2, 0.1, 0.108, -0.006], [0.235, 0.066, 0.074, -0.006], [0.252, 0.028, 0.032, -0.006], [0.256, 0, 0, -0.006]];
export const TORSO: Ring[] = [[-0.03, 0.06, 0.05], [0, 0.098, 0.07], [0.04, 0.104, 0.074], [0.11, 0.098, 0.068], [0.18, 0.113, 0.074, 0.002], [0.24, 0.12, 0.07], [0.275, 0.1, 0.056], [0.3, 0.055, 0.042], [0.318, 0.036, 0.036]];
export const UPPER: Ring[] = [[-ARM - 0.02, 0.026, 0.027], [-ARM, 0.032, 0.033], [-0.06, 0.036, 0.038], [-0.01, 0.039, 0.043], [0.014, 0.034, 0.037], [0.03, 0.018, 0.02], [0.036, 0, 0]];
export const FORE: Ring[] = [[-0.115, 0.022, 0.023], [-0.09, 0.026, 0.027], [-0.03, 0.032, 0.033], [0.01, 0.031, 0.032], [0.028, 0.016, 0.017], [0.031, 0, 0]];
const LEG: Ring[] = [[-THIGH - 0.02, 0.037, 0.04], [-THIGH, 0.043, 0.047], [-0.08, 0.051, 0.057], [0, 0.056, 0.066], [0.03, 0.04, 0.05], [0.04, 0, 0]];
const SHIN: Ring[] = [[-0.19, 0.03, 0.033], [-0.15, 0.033, 0.037], [-0.08, 0.041, 0.047, -0.003], [0, 0.043, 0.047], [0.025, 0.026, 0.03], [0.032, 0, 0]];

export type Joints = Record<'root' | 'torso' | 'head' | 'armL' | 'armR' | 'foreL' | 'foreR' | 'legL' | 'legR' | 'shinL' | 'shinR', THREE.Group>;
export type Person = { group: THREE.Group; joints: Joints };
export type Wear = {
  skin: number; hair: number;
  top: number; sleeve?: number; bare?: boolean; //   bare: short sleeves
  legs: number; shorts?: number; //                  shorts: skin below the knee, over socks of this colour
  shoes: number; sole?: number; tall?: boolean; //   tall: boots
  gloves?: number; broad?: number; //                broad: how much wider than most
  add: (j: Joints) => void;
};

export function body(w: Wear): Person {
  const names = ['root', 'torso', 'head', 'armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR'] as const;
  const j = Object.fromEntries(names.map(n => [n, new THREE.Group()])) as Joints, group = new THREE.Group(), broad = w.broad ?? 1;
  const join = (child: keyof Joints, parent: keyof Joints, x: number, y: number, z = 0) => { j[child].position.set(x, y, z); j[parent].add(j[child]); };
  group.add(j.root); j.root.position.y = HIP;
  join('torso', 'root', 0, 0); join('head', 'torso', 0, 0.312, 0.004);
  j.torso.add(wrap(TORSO, { from: 0.004, to: 0.3, color: w.top }), wrap(TORSO, { from: 0.285, to: 0.318, color: w.skin, grow: 0.002 }), wrap(TORSO, { from: -0.03, to: 0.03, color: w.shorts ?? w.legs, grow: 0.003 }));
  j.torso.children.forEach(o => { o.scale.x = broad; });
  j.head.add(wrap(HEAD, { from: -0.004, to: 0.256, color: w.skin, square: 0.95 }));
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R' as const, arm = `arm${L}` as const, fore = `fore${L}` as const, leg = `leg${L}` as const, shin = `shin${L}` as const, sleeve = w.sleeve ?? w.top;
    join(arm, 'torso', s * 0.134 * broad, SHOULDER - 0.018); join(fore, arm, 0, -ARM); join(leg, 'root', s * 0.053 * broad, -0.005); join(shin, leg, 0, -THIGH);
    j[arm].add(wrap(UPPER, { from: -ARM - 0.015, to: 0.036, color: w.bare ? w.skin : sleeve }));
    if (w.bare) j[arm].add(wrap(UPPER, { from: -0.075, to: 0.036, color: sleeve, grow: 0.006 }));
    j[fore].add(wrap(FORE, { from: -0.115, to: 0.031, color: w.bare ? w.skin : sleeve }));
    if (!w.bare) j[fore].add(wrap(FORE, { from: -0.112, to: -0.09, color: sleeve, grow: 0.005 }));
    const hand = w.gloves ?? w.skin;
    j[fore].add(ball(0, -0.135, 0.004, 0.024, 0.032, 0.03, hand), ball(-s * 0.012, -0.124, 0.026, 0.011, 0.02, 0.012, hand)); // and the thumb
    if (w.gloves) j[fore].add(wrap(FORE, { from: -0.118, to: -0.075, color: w.gloves, grow: 0.007 }));
    j[leg].add(wrap(LEG, { from: -THIGH - 0.02, to: 0.04, color: w.shorts ?? w.legs, ...w.shorts !== undefined && { grow: 0.008 } }));
    j[shin].add(wrap(SHIN, { from: -0.19, to: 0.032, color: w.shorts !== undefined ? w.skin : w.legs }));
    if (w.shorts !== undefined) j[shin].add(wrap(SHIN, { from: -0.19, to: -0.115, color: w.legs, grow: 0.004 }));
    else j[shin].add(wrap(SHIN, { from: -0.175, to: -0.15, color: w.legs, grow: 0.006 }));
    if (w.tall) j[shin].add(wrap(SHIN, { from: -0.19, to: -0.09, color: w.shoes, grow: 0.009 }), wrap(SHIN, { from: -0.103, to: -0.088, color: w.shoes, grow: 0.013 }));
    const shoe: Ring[] = [[0, 0.036, 0.062], [0.022, 0.038, 0.064], [0.04, 0.034, 0.05, -0.008], [0.056, 0.024, 0.032, -0.018], [0.062, 0, 0, -0.018]], foot = new THREE.Group();
    foot.position.set(0, -0.21, 0.02);
    foot.add(wrap(shoe, { from: 0.01, to: 0.062, color: w.shoes, square: 0.8 }), wrap(shoe, { from: 0, to: 0.014, color: w.sole ?? WHITE, grow: 0.003, square: 0.8 }));
    j[shin].add(foot);
  }
  w.add(j);
  return { group, joints: j };
}

// ---------- faces ----------

type Eyes = 'open' | 'happy' | 'shut' | 'wide' | 'narrow' | 'wink';
type Mouth = 'smile' | 'grin' | 'calm' | 'frown' | 'shout' | 'oh' | 'wobble' | 'tongue';
export type Mood = { eyes: Eyes; mouth: Mouth; brow?: number; lift?: number }; // brow: how far it tips, down to the middle above 0; lift: and up
export const MOODS = {
  glad: { eyes: 'happy', mouth: 'grin', lift: 0.012 }, calm: { eyes: 'open', mouth: 'calm' }, busy: { eyes: 'narrow', mouth: 'calm', brow: 0.18 }, cross: { eyes: 'narrow', mouth: 'frown', brow: 0.5 },
  sad: { eyes: 'open', mouth: 'wobble', brow: -0.45, lift: 0.006 }, amazed: { eyes: 'wide', mouth: 'oh', lift: 0.022 }, furious: { eyes: 'narrow', mouth: 'shout', brow: 0.6 }, asleep: { eyes: 'shut', mouth: 'oh', lift: -0.004 },
  dreamy: { eyes: 'shut', mouth: 'smile', lift: 0.008 }, cheeky: { eyes: 'wink', mouth: 'tongue', lift: 0.012 }, wild: { eyes: 'wide', mouth: 'grin', brow: 0.25, lift: 0.016 },
} satisfies Record<string, Mood>;

const GAPE = 0x5a1f26, LIP = 0x7a3a36;
const line = (points: [number, number][], r = 0.0036, color = LIP) => tube(points.map(([x, y]) => [x, y, 0.111 - x * x * 7]), r, color);

// Eyes, brows and a mouth, in place of the ones before.
export function setMood(j: Joints, m: Mood): void {
  const old = j.head.getObjectByName('mood'), g = new THREE.Group(), hair = j.head.userData.brows as number;
  if (old) { old.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); j.head.remove(old); }
  g.name = 'mood'; j.head.add(g);
  for (const s of [1, -1]) {
    const x = s * 0.043, eye = m.eyes === 'wink' ? (s > 0 ? 'happy' : 'open') : m.eyes;
    if (eye === 'happy' || eye === 'shut') { const up = eye === 'happy' ? 1 : -1; g.add(tube([[x - 0.017, 0.106 - up * 0.004, 0.107], [x, 0.106 + up * 0.009, 0.112], [x + 0.017, 0.106 - up * 0.004, 0.107]], 0.0045, INK)); }
    else {
      const tall = eye === 'wide' ? 0.024 : eye === 'narrow' ? 0.012 : 0.018;
      if (eye === 'wide') g.add(ball(x, 0.108, 0.097, 0.02, 0.028, 0.012, WHITE));
      g.add(ball(x, 0.108, 0.1, eye === 'wide' ? 0.0115 : 0.0125, eye === 'wide' ? 0.0155 : tall, 0.012, INK, 0.3), ball(x + 0.004, 0.115, 0.111, 0.004, eye === 'narrow' ? 0.003 : 0.005, 0.003, 0xffffff, 0.3));
    }
    g.add(block(s * 0.044, 0.143 + (m.lift ?? 0), 0.107, 0.034, 0.0085, 0.012, hair, [-0.15, s * 0.35, s * (m.brow ?? 0)]));
  }
  if (m.mouth === 'smile') g.add(line([[-0.024, 0.06], [0, 0.049], [0.024, 0.06]]));
  else if (m.mouth === 'calm') g.add(line([[-0.018, 0.055], [0, 0.053], [0.018, 0.055]]));
  else if (m.mouth === 'frown') g.add(line([[-0.022, 0.046], [0, 0.058], [0.022, 0.046]], 0.0042));
  else if (m.mouth === 'wobble') g.add(line([[-0.024, 0.05], [-0.012, 0.057], [0, 0.05], [0.012, 0.057], [0.024, 0.05]]));
  else if (m.mouth === 'oh') g.add(ball(0, 0.052, 0.103, 0.012, 0.016, 0.01, GAPE));
  else if (m.mouth === 'shout') g.add(ball(0, 0.052, 0.1, 0.027, 0.02, 0.012, GAPE), ball(0, 0.064, 0.106, 0.02, 0.005, 0.007, WHITE));
  else {
    const open = new THREE.Mesh(new THREE.SphereGeometry(0.03, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), paint(GAPE));
    open.scale.set(1, 0.72, 0.3);
    g.add(put(open, 0, 0.066, 0.104, [0.1, 0, 0]), ball(0, 0.0615, 0.1065, 0.0235, 0.0065, 0.009, WHITE));
    if (m.mouth === 'tongue') g.add(ball(0.006, 0.045, 0.112, 0.012, 0.014, 0.007, 0xe8737c));
  }
}

// A nose and ears, and the face they wear when nothing is happening.
export function face(j: Joints, skin: number, hair: number, mouth: 'smile' | 'grin' | 'calm' = 'smile', brow = 0): void {
  const dark = new THREE.Color(skin).multiplyScalar(0.8).getHex(), h = j.head;
  for (const s of [1, -1]) h.add(ball(s * 0.114, 0.1, -0.004, 0.015, 0.026, 0.02, skin), ball(s * 0.122, 0.1, 0, 0.009, 0.015, 0.012, dark));
  h.add(ball(0, 0.086, 0.114, 0.0125, 0.012, 0.014, skin), ball(0, 0.08, 0.113, 0.0125, 0.008, 0.012, dark));
  h.userData.brows = hair;
  setMood(j, { eyes: 'open', mouth, brow });
}

// Hair over the head: down to this height at the front, the sides and the back.
export const hairline = (front: number, side: number, back: number) => (a: number) => {
  const t = Math.abs(a) / Math.PI, ease = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
  return front + (side - front) * ease((t - 0.2) / 0.2) + (back - side) * ease((t - 0.5) / 0.25);
};
export const hair = (color: number, front: number, side: number, back: number, grow = 0.014) => wrap(HEAD, { from: hairline(front, side, back), to: 0.256, color, grow, square: 0.95 });

// ---------- who they are ----------

export type Design = { name: string; job: string; make: () => Person; pose: Bend; hold: (j: Joints) => void }; // pose: how they stand with what they hold

const JUNO = { skin: 0xc98d62, hair: 0x2c2030 }, ROOK = { skin: 0xf0bd96, hair: 0xa8552a }, MOSS = { skin: 0x7d4d34, hair: 0x231a1c };
const PIXEL = { skin: 0xf6cfae, hair: 0xe8629a }, DASH = { skin: 0xa8683f, hair: 0x1f1a22 }, EMBER = { skin: 0xf3c4a4, hair: 0xd1491f };
const NOVA = { skin: 0xe9b68e, hair: 0x9fabc2 }, OTIS = { skin: 0x9a6343, hair: 0xf1efe9 }, WREN = { skin: 0xd9a27a, hair: 0x3a2a24 };
const FLINT = { skin: 0xe8b48c, hair: 0x4a4038 }, OLIVE = { skin: 0xf2c8a2, hair: 0x7a4526 }, ZIGGY = { skin: 0xc48a5e, hair: 0x3ec46d };

export const DESIGNS: Design[] = [
  {
    name: 'Juno', job: 'plans the city',
    make: () => body({
      ...JUNO, top: 0xf3ead8, sleeve: 0x1f8a8a, legs: 0x2d3550, shoes: 0xe9e4da, sole: 0xffffff,
      add: j => {
        face(j, JUNO.skin, JUNO.hair, 'smile');
        j.head.add(hair(JUNO.hair, 0.178, 0.07, 0.0, 0.017), ball(0.012, 0.29, -0.045, 0.056, 0.05, 0.054, JUNO.hair), put(ring(0.036, 0.009, 0xf2b134), 0.008, 0.262, -0.036, [Math.PI / 2 + 0.25, 0, 0]));
        // A parting, swept to one side.
        j.head.add(wrap(HEAD, { from: a => 0.15 + 0.06 * Math.max(0, a), to: 0.24, a0: -1.25, a1: 0.7, color: JUNO.hair, grow: 0.022 }));
        for (const s of [1, -1]) j.head.add(put(ring(0.0285, 0.0038, 0x3a2b24, 0.3), s * 0.043, 0.108, 0.117, [0, s * 0.12, 0]), tube([[s * 0.07, 0.112, 0.112], [s * 0.108, 0.114, 0.07], [s * 0.118, 0.112, 0.01]], 0.0032, 0x3a2b24));
        j.head.add(tube([[-0.016, 0.112, 0.119], [0, 0.116, 0.121], [0.016, 0.112, 0.119]], 0.0032, 0x3a2b24));
        // An open jacket with lapels.
        j.torso.add(wrap(TORSO, { from: -0.055, to: 0.292, a0: 0.34, a1: Math.PI * 2 - 0.34, color: 0x1f8a8a, grow: 0.011 }));
        for (const s of [1, -1]) j.torso.add(wrap(TORSO, { from: a => 0.15 + 0.1 * Math.abs(Math.abs(a) - 0.34), to: 0.285, a0: s * 0.3, a1: s * 0.68, color: 0x2ea6a4, grow: 0.017 }));
        j.torso.add(wrap(TORSO, { from: 0.03, to: 0.048, a0: -0.4, a1: 0.4, color: 0xb9854a, grow: 0.006 }), block(0.085, 0.19, 0.083, 0.03, 0.012, 0.006, 0xf2b134, [0, 0.4, 0]));
      },
    }),
    pose: { armL: 0.45, foreL: 1.25, armR: 0.55, foreR: 1.15, head: 0.1, look: 0.15 },
    hold: j => { // a plan on a board, and a pencil
      j.foreL.add(put(new THREE.Group().add(block(0, 0, 0, 0.15, 0.2, 0.01, 0x9a6b3f), block(0, -0.004, 0.007, 0.13, 0.17, 0.004, 0x2f6fb5), ...[-0.05, -0.02, 0.02, 0.05].map(y => block(0, y, 0.01, 0.1, 0.004, 0.002, 0xdcebff)), block(-0.02, 0, 0.01, 0.004, 0.11, 0.002, 0xdcebff), block(0, 0.095, 0.008, 0.05, 0.02, 0.012, 0xc9ccd6)), -0.045, -0.15, 0.05, [-1.0, 0.2, 0]));
      j.foreR.add(put(rod(0.006, 0.11, 0xf2b134), 0, -0.15, 0.045, [1.1, 0, 0]));
    },
  },
  {
    name: 'Rook', job: 'builds things',
    make: () => body({
      ...ROOK, broad: 1.14, top: 0x3a5a86, bare: true, legs: 0x7a6245, shoes: 0xb9772f, sole: 0x3a2f2a, tall: true,
      add: j => {
        face(j, ROOK.skin, ROOK.hair, 'calm', 0.1);
        // A full beard and a moustache.
        j.head.add(wrap(HEAD, { from: -0.012, to: a => 0.042 + 0.062 * Math.min(1, Math.max(0, Math.abs(a) - 0.35) * 1.6), a0: -1.85, a1: 1.85, color: ROOK.hair, grow: 0.015, square: 0.95 }));
        for (const s of [1, -1]) j.head.add(put(ball(0, 0, 0, 0.024, 0.0105, 0.012, ROOK.hair), s * 0.019, 0.067, 0.114, [0, 0, s * -0.3]));
        j.head.add(hair(ROOK.hair, 0.19, 0.07, 0.03, 0.01));
        // A hard hat: its shell, ridge and brim.
        const hat = 0xf5b21a;
        j.head.add(wrap(HEAD, { from: 0.165, to: 0.256, color: hat, grow: 0.026, square: 0.95, shine: 0.35 }));
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.155, 0.012, 36), paint(hat, 0.35));
        brim.scale.z = 1.12; j.head.add(put(brim, 0, 0.166, 0.012, [0.06, 0, 0]), tube([[0, 0.175, 0.15], [0, 0.25, 0.09], [0, 0.29, -0.006], [0, 0.25, -0.1], [0, 0.175, -0.155]], 0.013, 0xffc63f, false, 0.35), block(0, 0.215, 0.135, 0.04, 0.026, 0.02, 0xffffff, [-0.5, 0, 0]));
        // A high-visibility vest, and a belt with tools.
        const vest = 0xf26a21, bright = 0xf4f0c4, on = (o: THREE.Mesh) => { o.scale.x = 1.14; j.torso.add(o); };
        on(wrap(TORSO, { from: 0.012, to: 0.293, a0: 0.12, a1: Math.PI * 2 - 0.12, color: vest, grow: 0.012 }));
        on(wrap(TORSO, { from: 0.075, to: 0.102, a0: 0.12, a1: Math.PI * 2 - 0.12, color: bright, grow: 0.0145 }));
        for (const s of [1, -1]) on(wrap(TORSO, { from: 0.1, to: 0.285, a0: s * 0.62, a1: s * 0.92, color: bright, grow: 0.0145 }));
        on(wrap(TORSO, { from: -0.008, to: 0.022, color: 0x5a3a24, grow: 0.016 }));
        j.torso.add(block(0, 0.007, 0.094, 0.03, 0.026, 0.01, 0xd8b45a, [0, 0, 0], 0.3), block(0.125, -0.03, 0.04, 0.03, 0.06, 0.06, 0x7a4f30), block(0.13, 0.012, 0.05, 0.012, 0.05, 0.012, 0xd84a3a), block(0.13, 0.008, 0.028, 0.01, 0.045, 0.01, 0xc9ccd6), block(-0.125, -0.028, 0.03, 0.03, 0.055, 0.07, 0x7a4f30));
      },
    }),
    pose: { armR: 0.35, foreR: 1.1, armL: -0.05, foreL: 0.25, out: 0.16 },
    hold: j => { j.foreR.add(put(new THREE.Group().add(put(rod(0.0095, 0.25, 0xa87443), 0, 0, 0), put(rod(0.022, 0.1, 0x59606e, 0.022, 0.35), 0, 0.12, 0, [Math.PI / 2, 0, 0])), 0, -0.14, 0.05, [1.35, 0, 0])); },
  },
  {
    name: 'Moss', job: 'grows the farms',
    make: () => body({
      ...MOSS, top: 0xc8433a, legs: 0x4a6b4a, shoes: 0x2f5d50, sole: 0x24453c, tall: true,
      add: j => {
        face(j, MOSS.skin, MOSS.hair, 'grin');
        j.head.add(hair(MOSS.hair, 0.185, 0.085, 0.03, 0.012));
        // A wide straw hat.
        const straw = 0xe6c06a, brim = new THREE.Mesh(new THREE.LatheGeometry([[0.1, 0.012], [0.15, 0.002], [0.215, -0.018], [0.218, -0.012], [0.15, 0.012], [0.1, 0.024]].map(([x, y]) => new THREE.Vector2(x, y)), 40), paint(straw));
        j.head.add(put(brim, 0, 0.196, -0.016, [-0.26, 0, 0]), put(rod(0.122, 0.085, straw, 0.098), 0, 0.238, -0.03, [-0.26, 0, 0]), put(ball(0, 0, 0, 0.098, 0.022, 0.098, straw), 0, 0.279, -0.041, [-0.26, 0, 0]), put(rod(0.124, 0.024, 0x8f3b2f, 0.12), 0, 0.213, -0.022, [-0.26, 0, 0]));
        // Dungarees: a bib, two straps, brass buttons, a pocket with a seedling in it. A checked shirt.
        const green = 0x4a6b4a;
        for (const y of [0.075, 0.14, 0.205]) j.torso.add(wrap(TORSO, { from: y, to: y + 0.016, color: 0x8f2a2a, grow: 0.002 }));
        for (const a of [-2.4, -1.5, 1.5, 2.4]) j.torso.add(wrap(TORSO, { from: 0.03, to: 0.27, a0: a - 0.07, a1: a + 0.07, color: 0x8f2a2a, grow: 0.0025 }));
        j.torso.add(wrap(TORSO, { from: -0.02, to: a => Math.abs(a) < 0.82 ? 0.2 : 0.085, a0: -Math.PI, a1: Math.PI, color: green, grow: 0.01 }));
        for (const s of [1, -1]) j.torso.add(tube([[s * 0.062, 0.19, 0.09], [s * 0.068, 0.262, 0.074], [s * 0.062, 0.297, 0.02], [s * 0.06, 0.262, -0.066], [s * 0.035, 0.08, -0.084]], 0.0105, green), put(ball(0, 0, 0, 0.011, 0.011, 0.005, 0xe2b64c, 0.3), s * 0.062, 0.188, 0.101));
        j.torso.add(block(0, 0.12, 0.084, 0.07, 0.055, 0.012, 0x5b7f5a, [0.04, 0, 0]), tube([[0.01, 0.14, 0.092], [0.012, 0.18, 0.1], [0.006, 0.205, 0.104]], 0.004, 0x79b34a), put(ball(0, 0, 0, 0.021, 0.007, 0.011, 0x8fce55), 0.024, 0.205, 0.106, [0, 0, 0.5]), put(ball(0, 0, 0, 0.019, 0.007, 0.011, 0x79b34a), -0.012, 0.212, 0.106, [0, 0, -0.5]));
      },
    }),
    pose: { armR: 0.12, foreR: 0.15, armL: -0.1, foreL: 0.3, out: 0.17 },
    hold: j => { // a watering can
      const can = 0x5f9fc4, g = new THREE.Group().add(rod(0.05, 0.085, can, 0.044, 0.4), put(rod(0.008, 0.12, can, 0.007, 0.4), 0, 0.012, 0.085, [0.9, 0, 0]), put(rod(0.01, 0.018, can, 0.021, 0.4), 0, 0.054, 0.137, [0.9, 0, 0]), put(ring(0.038, 0.0065, can, 0.4), 0, 0.052, -0.012, [0, Math.PI / 2, 0]));
      j.foreR.add(put(g, 0, -0.225, 0.012));
    },
  },
  {
    name: 'Pixel', job: 'writes the code',
    make: () => body({
      ...PIXEL, top: 0x6a4fc4, legs: 0x2a2c3a, shoes: 0x37d0c0, sole: 0xffffff,
      add: j => {
        face(j, PIXEL.skin, 0xb84a78, 'smile');
        // A bob with a fringe, and headphones.
        j.head.add(hair(PIXEL.hair, 0.155, 0.02, 0.0, 0.02), wrap(HEAD, { from: a => 0.142 + 0.014 * Math.abs(Math.sin(a * 5)), to: 0.23, a0: -0.95, a1: 0.95, color: 0xf27bb0, grow: 0.025 }));
        j.head.add(tube([[0.138, 0.11, 0], [0.13, 0.2, 0], [0.075, 0.272, 0], [0, 0.292, 0], [-0.075, 0.272, 0], [-0.13, 0.2, 0], [-0.138, 0.11, 0]], 0.0105, 0x2a2c3a, false, 0.4));
        for (const s of [1, -1]) j.head.add(put(rod(0.043, 0.03, 0x2a2c3a, 0.043, 0.4), s * 0.146, 0.1, 0, [0, 0, Math.PI / 2]), put(rod(0.028, 0.036, 0x37d0c0, 0.028, 0.4), s * 0.149, 0.1, 0, [0, 0, Math.PI / 2]));
        // A hoodie: its hood, strings, pocket and a pixel heart.
        j.torso.add(tube([[0, 0.262, 0.078], [0.07, 0.288, 0.045], [0.085, 0.3, -0.03], [0, 0.29, -0.088], [-0.085, 0.3, -0.03], [-0.07, 0.288, 0.045]], 0.027, 0x5a40b0, true), ball(0, 0.25, -0.085, 0.075, 0.055, 0.03, 0x5a40b0));
        for (const s of [1, -1]) j.torso.add(tube([[s * 0.022, 0.255, 0.1], [s * 0.026, 0.22, 0.094], [s * 0.024, 0.185, 0.09]], 0.004, WHITE));
        j.torso.add(wrap(TORSO, { from: a => 0.028 + 0.02 * Math.abs(a), to: 0.095, a0: -0.75, a1: 0.75, color: 0x5a40b0, grow: 0.008 }), wrap(TORSO, { from: 0.002, to: 0.034, color: 0x5a40b0, grow: 0.011 }));
        for (const [x, y] of [[-1, 1], [1, 1], [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [-1, -1], [0, -1], [1, -1], [0, -2]] as const) j.torso.add(block(x * 0.0105, 0.15 + y * 0.0105, 0.0745, 0.0105, 0.0105, 0.006, 0xff7aa8));
      },
    }),
    pose: { armL: 0.5, foreL: 1.15, armR: 0.5, foreR: 1.15, head: 0.18, out: 0.02 },
    hold: j => { // an open laptop
      const g = new THREE.Group().add(block(0, 0, 0, 0.19, 0.01, 0.13, 0xc9ccd6, [0, 0, 0], 0.4), block(0, 0.006, -0.006, 0.16, 0.003, 0.07, 0x4a4d5c), put(new THREE.Group().add(block(0, 0.062, 0, 0.19, 0.125, 0.008, 0xc9ccd6, [0, 0, 0], 0.4), block(0, 0.062, -0.0055, 0.17, 0.105, 0.002, 0x1d2333), ball(0, 0.066, 0.005, 0.014, 0.014, 0.003, 0x37d0c0, 0.3)), 0, 0.004, 0.066, [0.3, 0, 0]));
      j.torso.add(put(g, 0, 0.095, 0.21, [0.06, 0, 0]));
    },
  },
  {
    name: 'Dash', job: 'brings things in',
    make: () => body({
      ...DASH, top: 0xf7c325, legs: 0xf5f2ea, shorts: 0x34405e, shoes: 0xe2453c, sole: 0xffffff,
      add: j => {
        face(j, DASH.skin, DASH.hair, 'grin', -0.1);
        j.head.add(hair(DASH.hair, 0.19, 0.075, 0.025, 0.012));
        // A cap: its crown, a pale front, a button, and a curved peak over the brow.
        const cap = 0xe2453c, dark = 0xb8322c, peak = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 10, 0, Math.PI, 0, Math.PI / 2), paint(dark));
        peak.scale.set(0.098, 0.03, 0.115);
        j.head.add(wrap(HEAD, { from: a => 0.178 - 0.04 * Math.abs(a) / Math.PI, to: 0.256, color: cap, grow: 0.024, square: 0.95 }), wrap(HEAD, { from: 0.182, to: a => 0.232 - 0.05 * a * a, a0: -0.7, a1: 0.7, color: WHITE, grow: 0.0265, square: 0.95 }), ball(0, 0.279, -0.006, 0.014, 0.009, 0.014, dark), put(peak, 0, 0.172, 0.088, [-0.16, 0, 0]));
        // A windbreaker: its zip, collar and a pale band. A bag on a strap across.
        j.torso.add(wrap(TORSO, { from: 0.15, to: 0.185, color: WHITE, grow: 0.003 }), wrap(TORSO, { from: 0.285, to: 0.325, a0: 0.25, a1: Math.PI * 2 - 0.25, color: 0xe0ab12, grow: 0.016 }), wrap(TORSO, { from: 0.0, to: 0.285, a0: -0.045, a1: 0.045, color: 0x34405e, grow: 0.005 }), wrap(TORSO, { from: 0.002, to: 0.032, color: 0xe0ab12, grow: 0.012 }));
        j.torso.add(tube([[-0.085, 0.293, 0.02], [-0.045, 0.23, 0.086], [0.03, 0.12, 0.088], [0.105, 0.03, 0.05]], 0.0095, 0x4d3a2e), tube([[-0.085, 0.293, 0.02], [-0.05, 0.24, -0.08], [0.03, 0.12, -0.082], [0.105, 0.03, -0.04]], 0.0095, 0x4d3a2e));
        j.torso.add(block(0.14, 0.0, -0.005, 0.05, 0.11, 0.14, 0x8a5a3a), block(0.146, 0.022, -0.005, 0.05, 0.07, 0.146, 0x74492d), block(0.173, -0.008, -0.005, 0.006, 0.02, 0.024, 0xe2b64c, [0, 0, 0], 0.3));
      },
    }),
    pose: { armL: 0.55, foreL: 1.05, armR: 0.55, foreR: 1.05, out: 0.04 },
    hold: j => { const g = new THREE.Group().add(block(0, 0, 0, 0.17, 0.12, 0.13, 0xc99a62), block(0, 0, 0, 0.034, 0.123, 0.133, 0xe8d3a4), block(0.05, 0.02, 0.066, 0.04, 0.03, 0.002, 0xffffff)); j.torso.add(put(g, 0, 0.13, 0.175)); },
  },
  {
    name: 'Ember', job: 'fixes and welds',
    make: () => body({
      ...EMBER, top: 0x59616f, bare: true, legs: 0x39414f, shoes: 0x3a2c28, sole: 0x1f1a1a, tall: true, gloves: 0xd9913a,
      add: j => {
        face(j, EMBER.skin, 0xa83a18, 'smile', 0.06);
        for (const [x, y] of [[0.05, 0.078], [0.066, 0.086], [0.06, 0.068], [-0.05, 0.078], [-0.066, 0.086], [-0.06, 0.068]] as const) j.head.add(ball(x, y, 0.1085 - Math.abs(x) * 0.16, 0.0035, 0.0035, 0.003, 0xd08a62));
        // Big curls, all round.
        j.head.add(hair(EMBER.hair, 0.185, 0.05, 0.0, 0.014));
        const curl = (a: number, y: number, r: number, k: number) => { const [w, d, z] = ringAt(HEAD, y); j.head.add(ball(Math.sin(a) * (w + 0.018), y, Math.cos(a) * (d + 0.018) + z, r, r * 1.05, r, k % 3 ? EMBER.hair : 0xe5662f)); };
        for (let k = 0; k < 15; k++) curl(1.15 + k * (Math.PI * 2 - 2.3) / 14, 0.045 + 0.02 * (k % 2), 0.036, k);
        for (let k = 0; k < 14; k++) curl(0.98 + k * (Math.PI * 2 - 1.96) / 13, 0.12 + 0.02 * (k % 2), 0.035, k + 1);
        for (let k = 0; k < 13; k++) curl(k * Math.PI * 2 / 13, 0.205, 0.034, k + 2);
        for (let k = 0; k < 7; k++) j.head.add(ball(Math.sin(k * 0.9) * 0.05, 0.262, Math.cos(k * 0.9) * 0.05 - 0.006, 0.036, 0.034, 0.036, k % 3 ? EMBER.hair : 0xe5662f));
        // Goggles pushed up.
        j.head.add(wrap(HEAD, { from: 0.17, to: 0.19, color: 0x2f2a2e, grow: 0.034, square: 0.95 }));
        for (const s of [1, -1]) j.head.add(put(rod(0.031, 0.03, 0xb98a3e, 0.034, 0.35), s * 0.037, 0.184, 0.142, [Math.PI / 2 - 0.2, 0, s * -0.2]), put(rod(0.025, 0.034, 0x57c7d9, 0.025, 0.15), s * 0.037, 0.185, 0.144, [Math.PI / 2 - 0.2, 0, s * -0.2]));
        // A leather apron, down to the knees, with a pocket and a rag.
        const hide = 0x8c5a34;
        j.torso.add(wrap(TORSO, { from: -0.02, to: a => 0.245 - 0.12 * Math.max(0, Math.abs(a) - 0.6), a0: -1.25, a1: 1.25, color: hide, grow: 0.012 }), wrap(TORSO, { from: 0.045, to: 0.062, color: 0x5e3a20, grow: 0.0145 }));
        const skirt: Ring[] = [[-0.17, 0.118, 0.092], [-0.02, 0.108, 0.082]];
        j.torso.add(hangs(wrap(skirt, { from: -0.16, to: -0.015, a0: -1.2, a1: 1.2, color: hide, grow: 0.002 })));
        for (const s of [1, -1]) j.torso.add(tube([[s * 0.062, 0.24, 0.088], [s * 0.05, 0.3, 0.03], [s * 0.045, 0.296, -0.045]], 0.009, 0x5e3a20));
        j.torso.add(wrap(TORSO, { from: 0.09, to: 0.15, a0: -0.42, a1: 0.42, color: 0x9d6a40, grow: 0.0155 }), block(-0.02, 0.158, 0.092, 0.01, 0.045, 0.008, 0xc9ccd6, [0, 0, 0], 0.35), block(0.085, -0.03, 0.085, 0.045, 0.07, 0.01, 0xc8433a, [0, 0.5, 0.1]));
      },
    }),
    pose: { armR: 0.4, foreR: 1.2, armL: -0.05, foreL: 0.3, out: 0.15 },
    hold: j => { // a big spanner
      const g = new THREE.Group().add(block(0, 0, 0, 0.022, 0.2, 0.012, 0xb4bac6, [0, 0, 0], 0.3)), jaw = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0105, 8, 20, Math.PI * 1.45), paint(0xb4bac6, 0.3));
      g.add(put(jaw, 0, 0.122, 0, [0, 0, Math.PI * 0.77]), put(ring(0.018, 0.009, 0xb4bac6, 0.3), 0, -0.108, 0)); j.foreR.add(put(g, 0, -0.14, 0.055, [1.2, 0, 0.2]));
    },
  },
  {
    name: 'Nova', job: 'tests everything',
    make: () => body({
      ...NOVA, top: 0x4fb3a5, sleeve: 0xf4f6f8, legs: 0x3b4663, shoes: 0x2e3446, sole: 0xdfe5ee,
      add: j => {
        face(j, NOVA.skin, 0x8d94a8, 'smile');
        // Silver hair, tousled, with orange glasses.
        j.head.add(hair(NOVA.hair, 0.185, 0.07, 0.015, 0.012));
        for (let k = 0; k < 13; k++) { const a = 0.95 + k * (Math.PI * 2 - 1.9) / 12, y = 0.09 + 0.035 * (k % 2), [w, d, z] = ringAt(HEAD, y); j.head.add(put(ball(0, 0, 0, 0.03, 0.05, 0.02, k % 3 ? NOVA.hair : 0xc9d2e2), Math.sin(a) * (w + 0.008), y, Math.cos(a) * (d + 0.008) + z, [0, a, k % 2 ? 0.35 : -0.35])); }
        for (let k = 0; k < 6; k++) j.head.add(put(ball(0, 0, 0, 0.034, 0.024, 0.062, k % 2 ? 0xc9d2e2 : NOVA.hair), -0.075 + k * 0.03, 0.226 + 0.018 * Math.sin(k * 0.63), 0.066, [0.55, 0.5, -0.25]));
        for (const s of [1, -1]) j.head.add(tube([[s * 0.018, 0.128, 0.122], [s * 0.07, 0.128, 0.108], [s * 0.071, 0.092, 0.108], [s * 0.02, 0.09, 0.121]], 0.0042, 0xf2784b, true), tube([[s * 0.071, 0.118, 0.108], [s * 0.112, 0.116, 0.06], [s * 0.12, 0.112, 0.005]], 0.0036, 0xf2784b));
        j.head.add(tube([[-0.018, 0.114, 0.121], [0, 0.118, 0.125], [0.018, 0.114, 0.121]], 0.0036, 0xf2784b));
        // A long lab coat, open, with a pocket of pens and a badge.
        const coat = 0xf4f6f8, tails: Ring[] = [[-0.21, 0.135, 0.105], [-0.08, 0.12, 0.092], [0.02, 0.108, 0.08]];
        j.torso.add(wrap(TORSO, { from: 0, to: 0.294, a0: 0.3, a1: Math.PI * 2 - 0.3, color: coat, grow: 0.012 }), hangs(wrap(tails, { from: -0.2, to: 0.012, a0: 0.42, a1: Math.PI * 2 - 0.42, color: coat, grow: 0.006 })));
        for (const s of [1, -1]) j.torso.add(wrap(TORSO, { from: a => 0.14 + 0.1 * Math.abs(Math.abs(a) - 0.3), to: 0.288, a0: s * 0.27, a1: s * 0.66, color: 0xdde4ec, grow: 0.018 }), block(s * 0.105, -0.05, 0.075, 0.05, 0.05, 0.008, 0xe3e9f0, [0, s * 0.75, 0]));
        j.torso.add(block(0.075, 0.175, 0.085, 0.042, 0.04, 0.007, 0xe3e9f0, [0, 0.4, 0]), block(0.068, 0.2, 0.088, 0.007, 0.03, 0.007, 0x2f6fb5), block(0.081, 0.2, 0.083, 0.007, 0.03, 0.007, 0xd84a3a), block(-0.072, 0.18, 0.087, 0.03, 0.038, 0.006, 0xf2b134, [0, -0.4, 0]));
      },
    }),
    pose: { armR: 0.55, foreR: 1.35, armL: 0.35, foreL: 0.9, head: 0.08, look: -0.12, out: 0.1 },
    hold: j => { // a flask, bubbling
      const g = new THREE.Group().add(put(rod(0.05, 0.075, 0x6fe0a0, 0.014, 0.2), 0, 0, 0), put(rod(0.014, 0.05, 0xd9f2f4, 0.014, 0.2), 0, 0.06, 0), put(ring(0.0155, 0.004, 0xd9f2f4, 0.2), 0, 0.085, 0, [Math.PI / 2, 0, 0]), ball(0.012, 0.11, 0, 0.009, 0.009, 0.009, 0x9bf0c0, 0.2), ball(-0.008, 0.132, 0.004, 0.006, 0.006, 0.006, 0x9bf0c0, 0.2));
      j.foreR.add(put(g, 0, -0.165, 0.055, [1.85, 0, 0]));
    },
  },
  {
    name: 'Otis', job: 'sails the ferries',
    make: () => body({
      ...OTIS, broad: 1.1, top: 0x24365c, legs: 0xe9e4d6, shoes: 0x2b2630, sole: 0x17141a,
      add: j => {
        face(j, OTIS.skin, OTIS.hair, 'calm');
        // A round white beard, and a captain's cap.
        j.head.add(wrap(HEAD, { from: -0.02, to: a => 0.05 + 0.06 * Math.min(1, Math.max(0, Math.abs(a) - 0.4) * 1.5), a0: -1.75, a1: 1.75, color: OTIS.hair, grow: 0.024, square: 0.95 }), hair(OTIS.hair, 0.19, 0.075, 0.03, 0.012));
        for (const s of [1, -1]) j.head.add(put(ball(0, 0, 0, 0.027, 0.011, 0.013, OTIS.hair), s * 0.021, 0.067, 0.115, [0, 0, s * -0.25]));
        const brow = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 10, 0, Math.PI, 0, Math.PI / 2), paint(0x17141a, 0.25));
        brow.scale.set(0.095, 0.018, 0.07);
        j.head.add(wrap(HEAD, { from: 0.17, to: 0.206, color: 0x1c2a4a, grow: 0.024, square: 0.95 }), put(ball(0, 0, 0, 0.152, 0.036, 0.15, WHITE), 0, 0.232, -0.012, [-0.14, 0, 0]), put(brow, 0, 0.17, 0.1, [0.12, 0, 0]), wrap(HEAD, { from: 0.17, to: 0.179, a0: -1, a1: 1, color: 0xe2b64c, grow: 0.0275, square: 0.95, shine: 0.3 }), put(ball(0, 0, 0, 0.017, 0.017, 0.007, 0xe2b64c, 0.3), 0, 0.2, 0.133));
        // A double-breasted coat with brass buttons and gold on its cuffs.
        const on = (o: THREE.Mesh) => { o.scale.x = 1.1; j.torso.add(o); };
        on(wrap(TORSO, { from: -0.03, to: 0.292, color: 0x24365c, grow: 0.011 }));
        on(wrap(TORSO, { from: a => 0.17 + 0.26 * Math.abs(a), to: 0.3, a0: -0.42, a1: 0.42, color: WHITE, grow: 0.0135 }));
        for (const s of [1, -1]) { on(wrap(TORSO, { from: a => 0.12 + 0.3 * Math.abs(Math.abs(a) - 0.12), to: 0.29, a0: s * 0.3, a1: s * 0.62, color: 0x31477a, grow: 0.017 })); for (const y of [0.03, 0.085, 0.14]) j.torso.add(put(ball(0, 0, 0, 0.0095, 0.0095, 0.005, 0xe2b64c, 0.3), s * 0.036, y, 0.083)); }
        j.torso.add(block(0, 0.225, 0.092, 0.018, 0.075, 0.008, 0x1c2338));
        for (const f of [j.foreL, j.foreR]) for (const y of [-0.108, -0.09]) f.add(wrap(FORE, { from: y, to: y + 0.008, color: 0xe2b64c, grow: 0.0075, shine: 0.3 }));
      },
    }),
    pose: { armR: 0.75, foreR: 1.35, armL: -0.1, foreL: 0.35, out: 0.15 },
    hold: j => { // a brass spyglass
      const g = new THREE.Group().add(put(rod(0.017, 0.08, 0x7a4a2c), 0, 0, 0), put(rod(0.0145, 0.06, 0xe2b64c, 0.0145, 0.25), 0, -0.065, 0), put(rod(0.021, 0.018, 0xe2b64c, 0.021, 0.25), 0, 0.045, 0)); j.foreR.add(put(g, 0, -0.14, 0.045, [0.5, 0, 0.5]));
    },
  },
  {
    name: 'Wren', job: 'reads every page',
    make: () => body({
      ...WREN, top: 0x7d3550, legs: 0x51425e, shoes: 0xb67a4b, sole: 0x5a3a24,
      add: j => {
        face(j, WREN.skin, WREN.hair, 'smile');
        // A headscarf, folded round the neck and pinned.
        const scarf = 0xeab03c, fold = 0xd3962a;
        j.head.add(wrap(HEAD, { from: hairline(0.17, 0.02, -0.004), to: 0.256, color: scarf, grow: 0.022, square: 0.95 }), wrap(HEAD, { from: a => 0.163 - 0.03 * a * a, to: a => 0.185 - 0.02 * a * a, a0: -1.2, a1: 1.2, color: fold, grow: 0.026 }));
        for (const s of [1, -1]) j.head.add(tube([[s * 0.012, 0.183, 0.128], [s * 0.088, 0.155, 0.098], [s * 0.118, 0.09, 0.048], [s * 0.098, 0.022, 0.07], [s * 0.03, -0.018, 0.098]], 0.017, scarf));
        j.torso.add(tube([[0, 0.276, 0.083], [0.082, 0.296, 0.045], [0.098, 0.305, -0.03], [0, 0.295, -0.082], [-0.098, 0.305, -0.03], [-0.082, 0.296, 0.045]], 0.03, scarf, true), wrap(TORSO, { from: a => 0.17 + 0.16 * Math.abs(a + 0.1), to: 0.29, a0: -0.75, a1: 0.6, color: fold, grow: 0.018 }), put(ball(0, 0, 0, 0.01, 0.01, 0.006, 0x3fc0b0, 0.2), 0.045, 0.262, 0.108));
        // A long cardigan over a dress.
        const knit = 0x3f7d78, dress: Ring[] = [[-0.26, 0.155, 0.13], [-0.12, 0.128, 0.105], [0.02, 0.106, 0.077]], long: Ring[] = [[-0.2, 0.158, 0.13], [-0.08, 0.13, 0.102], [0.02, 0.112, 0.082]];
        j.torso.add(hangs(wrap(dress, { from: -0.25, to: 0.015, color: 0x7d3550 })), wrap(TORSO, { from: 0, to: 0.29, a0: 0.42, a1: Math.PI * 2 - 0.42, color: knit, grow: 0.011 }), hangs(wrap(long, { from: -0.19, to: 0.012, a0: 0.5, a1: Math.PI * 2 - 0.5, color: knit, grow: 0.005 }), 0.008));
        for (const a of ['armL', 'armR', 'foreL', 'foreR'] as const) j[a].add(wrap(a.startsWith('arm') ? UPPER : FORE, { from: a.startsWith('arm') ? -ARM - 0.015 : -0.115, to: a.startsWith('arm') ? 0.036 : 0.031, color: knit, grow: 0.004 }));
      },
    }),
    pose: { armL: 0.4, foreL: 1.2, armR: 0.4, foreR: 1.2, head: 0.12, out: 0.03 },
    hold: j => { // a pile of books
      const g = new THREE.Group(); ([[0, 0xc8433a, 0.02], [0.034, 0x2f6fb5, -0.12], [0.068, 0xf2b134, 0.1], [0.1, 0x4a8f5a, -0.05]] as const).forEach(([y, c, t], i) => g.add(put(new THREE.Group().add(block(0, 0, 0, 0.165 - i * 0.01, 0.03, 0.12, c), block(0.004, 0, 0.004, 0.16 - i * 0.01, 0.021, 0.119, 0xf6f0de)), 0, y, 0, [0, t, 0]))); j.torso.add(put(g, 0, 0.06, 0.18));
    },
  },
  {
    name: 'Flint', job: 'lays the tracks',
    make: () => body({
      ...FLINT, broad: 1.08, top: 0xe8e2d2, legs: 0x3f5f86, shoes: 0x4a3426, sole: 0x241a14, tall: true, gloves: 0x8a6a48,
      add: j => {
        face(j, FLINT.skin, FLINT.hair, 'calm', -0.05);
        // Stubbly sideburns and a moustache, under a striped engine driver's cap.
        for (const s of [1, -1]) j.head.add(wrap(HEAD, { from: 0.045, to: 0.16, a0: s * 1.05, a1: s * 1.5, color: FLINT.hair, grow: 0.009 }), put(ball(0, 0, 0, 0.026, 0.0115, 0.012, FLINT.hair), s * 0.021, 0.067, 0.114, [0, 0, s * -0.42]));
        j.head.add(hair(FLINT.hair, 0.19, 0.08, 0.03, 0.011));
        const peak = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 10, 0, Math.PI, 0, Math.PI / 2), paint(0x34507a));
        peak.scale.set(0.095, 0.022, 0.09);
        j.head.add(wrap(HEAD, { from: 0.17, to: 0.2, color: 0x34507a, grow: 0.022, square: 0.95 }), put(rod(0.13, 0.062, 0xe9edf2, 0.137), 0, 0.232, -0.006), put(ball(0, 0, 0, 0.137, 0.018, 0.137, 0xe9edf2), 0, 0.262, -0.006), put(peak, 0, 0.17, 0.09, [-0.05, 0, 0]));
        for (let k = 0; k < 18; k++) { const a = k * Math.PI / 9; j.head.add(block(Math.sin(a) * 0.1335, 0.232, Math.cos(a) * 0.1335 - 0.006, 0.016, 0.064, 0.008, 0x34507a, [0, a, 0])); }
        // Overalls and a red neckerchief.
        const blue = 0x3f5f86, on = (o: THREE.Mesh) => { o.scale.x = 1.08; j.torso.add(o); };
        on(wrap(TORSO, { from: -0.01, to: a => Math.abs(a) < 0.85 ? 0.195 : 0.08, color: blue, grow: 0.011 }));
        on(wrap(TORSO, { from: 0.26, to: 0.315, color: 0xd1403a, grow: 0.015 }));
        for (const s of [1, -1]) j.torso.add(tube([[s * 0.066, 0.185, 0.09], [s * 0.074, 0.262, 0.076], [s * 0.068, 0.297, 0.02], [s * 0.065, 0.262, -0.068], [s * 0.035, 0.075, -0.086]], 0.0115, blue), put(ball(0, 0, 0, 0.0115, 0.0115, 0.005, 0xe2b64c, 0.3), s * 0.066, 0.182, 0.102), put(block(0, 0, 0, 0.028, 0.05, 0.007, 0xd1403a), s * 0.014, 0.238, 0.094, [-0.1, 0, s * 0.35]));
        j.torso.add(block(0, 0.12, 0.086, 0.075, 0.05, 0.01, 0x4d709b, [0.04, 0, 0]), tube([[0.03, 0.13, 0.094], [0.05, 0.1, 0.098], [0.075, 0.115, 0.09]], 0.003, 0xe2b64c, false, 0.3));
      },
    }),
    pose: { armR: 0.2, foreR: 0.35, armL: -0.05, foreL: 0.3, out: 0.17 },
    hold: j => { // a lit lantern
      const g = new THREE.Group().add(put(rod(0.036, 0.014, 0x3a3f4c, 0.032, 0.4), 0, -0.05, 0), put(rod(0.026, 0.07, 0xffd66b, 0.026, 0.2), 0, -0.008, 0), put(rod(0.034, 0.02, 0x3a3f4c, 0.016, 0.4), 0, 0.037, 0), put(ring(0.032, 0.0042, 0x3a3f4c, 0.4), 0, 0.066, 0)); for (let k = 0; k < 4; k++) g.add(put(rod(0.003, 0.08, 0x3a3f4c), Math.sin(k * 1.571 + 0.785) * 0.031, -0.008, Math.cos(k * 1.571 + 0.785) * 0.031)); j.foreR.add(put(g, 0, -0.235, 0.012));
    },
  },
  {
    name: 'Olive', job: 'feeds the crew',
    make: () => body({
      ...OLIVE, broad: 1.06, top: 0xf6f3ec, legs: 0x5d6470, shoes: 0x7a9a4a, sole: 0x4c632c,
      add: j => {
        face(j, OLIVE.skin, OLIVE.hair, 'grin');
        for (const s of [1, -1]) j.head.add(ball(s * 0.07, 0.074, 0.086, 0.017, 0.011, 0.008, 0xe08c7c));
        // Two plaits, and a tall cook's hat.
        j.head.add(hair(OLIVE.hair, 0.178, 0.06, 0.02, 0.015));
        for (const s of [1, -1]) { for (let k = 0; k < 5; k++) j.head.add(ball(s * (0.108 + 0.006 * k), 0.04 - k * 0.034, 0.028 + 0.008 * k, 0.027 - k * 0.0015, 0.024, 0.027 - k * 0.0015, OLIVE.hair)); j.head.add(ball(s * 0.137, -0.128, 0.064, 0.014, 0.011, 0.014, 0x7a9a4a), ball(s * 0.139, -0.15, 0.066, 0.017, 0.022, 0.017, OLIVE.hair)); }
        j.head.add(wrap(HEAD, { from: 0.182, to: 0.236, color: 0xffffff, grow: 0.022, square: 0.95 }), put(rod(0.108, 0.06, 0xffffff, 0.108), 0, 0.242, -0.006));
        for (let k = 0; k < 8; k++) j.head.add(ball(Math.sin(k * Math.PI / 4) * 0.078, 0.298, Math.cos(k * Math.PI / 4) * 0.078 - 0.006, 0.058, 0.05, 0.058, 0xffffff));
        j.head.add(ball(0, 0.322, -0.006, 0.075, 0.045, 0.075, 0xffffff));
        // A cook's jacket, a neckerchief, and a green apron.
        const on = (o: THREE.Mesh) => { o.scale.x = 1.06; j.torso.add(o); }, apron = 0x7a9a4a, skirt: Ring[] = [[-0.19, 0.13, 0.1], [0.02, 0.112, 0.082]];
        for (const s of [1, -1]) for (const y of [0.13, 0.175, 0.22]) j.torso.add(ball(s * 0.03, y, 0.078, 0.0075, 0.0075, 0.005, 0x3a3f4c));
        on(wrap(TORSO, { from: 0.268, to: 0.315, color: 0xd1403a, grow: 0.013 })); on(wrap(TORSO, { from: 0.01, to: 0.1, color: apron, grow: 0.011 })); on(wrap(TORSO, { from: 0.075, to: 0.095, color: 0x5d7a34, grow: 0.0145 }));
        on(hangs(wrap(skirt, { from: -0.18, to: 0.015, a0: -1.9, a1: 1.9, color: apron, grow: 0.004 })));
        j.torso.add(block(0.06, -0.055, 0.1, 0.07, 0.06, 0.008, 0x8fb05a, [0, 0.35, 0]), block(-0.07, 0.03, 0.1, 0.04, 0.09, 0.008, 0xffffff, [0, -0.45, 0]));
      },
    }),
    pose: { armR: 0.65, foreR: 1.45, armL: 0.45, foreL: 1.15, out: 0.1 },
    hold: j => { // a pan, and a wooden spoon
      j.foreL.add(put(new THREE.Group().add(put(rod(0.062, 0.03, 0x3a3f4c, 0.07, 0.4), 0, 0, 0.1), put(ball(0, 0, 0, 0.055, 0.012, 0.055, 0xf0a63a), 0, 0.012, 0.1), block(0, 0.004, 0, 0.018, 0.012, 0.09, 0x7a4a2c)), 0, -0.14, 0.02, [1.55, 0, 0]));
      j.foreR.add(put(new THREE.Group().add(rod(0.006, 0.15, 0xb98352), put(ball(0, 0, 0, 0.021, 0.027, 0.009, 0xb98352), 0, 0.09, 0)), 0, -0.145, 0.05, [1.9, 0, 0]));
    },
  },
  {
    name: 'Ziggy', job: 'catches the bugs',
    make: () => body({
      ...ZIGGY, top: 0xf2efe6, bare: true, legs: 0xd9c9a4, shorts: 0x7d7a4c, shoes: 0x5a4a8a, sole: 0xffffff,
      add: j => {
        face(j, ZIGGY.skin, 0x2f7a4a, 'grin', -0.12);
        // A mohawk, tall in the middle, shaved at the sides, and an earring.
        j.head.add(hair(0x4a3a34, 0.19, 0.09, 0.05, 0.004));
        for (let k = 0; k < 9; k++) { const a = -0.55 + k * 0.33, spike = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.105 + 0.03 * Math.sin(k / 8 * Math.PI), 10), paint(k % 2 ? 0x3ec46d : 0x59dd86)); spike.scale.x = 0.62; j.head.add(put(spike, 0, 0.128 + Math.cos(a) * 0.158, -Math.sin(a) * 0.15, [-a, 0, 0])); }
        j.head.add(put(ring(0.012, 0.0032, 0xe2b64c, 0.3), 0.127, 0.072, 0.002, [0, Math.PI / 2, 0]));
        // A denim vest with badges over a striped shirt, and a rucksack.
        for (const y of [0.05, 0.1, 0.15, 0.2]) j.torso.add(wrap(TORSO, { from: y, to: y + 0.02, a0: -0.7, a1: 0.7, color: 0xd1403a, grow: 0.0025 }));
        j.torso.add(wrap(TORSO, { from: 0.005, to: 0.293, a0: 0.4, a1: Math.PI * 2 - 0.4, color: 0x3f6aa0, grow: 0.012 }));
        for (const s of [1, -1]) j.torso.add(wrap(TORSO, { from: a => 0.21 + 0.08 * Math.abs(Math.abs(a) - 0.4), to: 0.292, a0: s * 0.38, a1: s * 0.8, color: 0x5584bd, grow: 0.0185 }));
        j.torso.add(put(ball(0, 0, 0, 0.014, 0.014, 0.005, 0xf2b134), 0.082, 0.165, 0.071, [0, 0.9, 0]), put(ball(0, 0, 0, 0.012, 0.012, 0.005, 0xe8629a), -0.084, 0.13, 0.066, [0, -0.9, 0]), put(ball(0, 0, 0, 0.012, 0.012, 0.005, 0x59dd86), -0.08, 0.17, 0.072, [0, -0.9, 0]));
        j.torso.add(ball(0, 0.15, -0.125, 0.085, 0.105, 0.055, 0xd9803a), ball(0, 0.105, -0.17, 0.055, 0.045, 0.025, 0xb9642a), wrap(TORSO, { from: 0.003, to: 0.022, color: 0x3a2f2a, grow: 0.0145 }));
      },
    }),
    pose: { armR: 0.3, foreR: 1.05, armL: 0.2, foreL: 0.75, out: 0.32 },
    hold: j => { // a butterfly net
      const net = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.14, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
      const g = new THREE.Group().add(put(rod(0.0075, 0.36, 0xb98352), 0, 0.08, 0), put(ring(0.062, 0.005, 0x59606e, 0.4), 0, 0.32, 0, [0, 0, 0]), put(net, 0, 0.32, -0.07, [-Math.PI / 2, 0, 0]), put(ball(0, 0, 0, 0.016, 0.012, 0.012, 0x59dd86), 0.01, 0.31, -0.03)); j.foreR.add(put(g, 0, -0.14, 0.05, [1.35, 0, 0.6]));
    },
  },
];

// ---------- moves ----------

// Cloth that hangs from the waist: drape() moves it out of the legs' way. over: this much outside what is under it.
export function hangs(cloth: THREE.Mesh, over = 0): THREE.Mesh {
  cloth.userData.hangs = { still: (cloth.geometry.getAttribute('position').array as Float32Array).slice(), over };
  return cloth;
}
export function drape({ joints: j }: Person): void {
  for (const cloth of j.torso.children as THREE.Mesh[]) {
    const how = cloth.userData.hangs as { still: Float32Array; over: number } | undefined;
    if (!how) continue;
    const spots = cloth.geometry.getAttribute('position') as THREE.BufferAttribute, to = spots.array as Float32Array, lean = j.torso.rotation.x;
    for (let i = 0; i < to.length; i += 3) {
      const x = how.still[i]!, y = how.still[i + 1]!, z = how.still[i + 2]!;
      let out = z;
      for (const [leg, shin] of [[j.legL, j.shinL], [j.legR, j.shinR]] as const) {
        const swing = -leg.rotation.x, down = -y * Math.cos(lean) + z * Math.sin(lean), knee = THIGH * Math.cos(swing); // forward above 0
        if (down <= 0) continue;
        const sits = Math.max(0, Math.min(1, (1.25 - Math.abs(swing)) / 0.3)); // sitting down, it stays on the lap
        const at = down < knee ? down * Math.tan(swing) : THIGH * Math.sin(swing) + (down - knee) * Math.tan(Math.max(-1.1, Math.min(1.1, swing - shin.rotation.x)));
        const near = Math.max(0, 1 - Math.max(0, Math.abs(x - leg.position.x) - 0.045) / 0.075), soft = near * near * (3 - 2 * near) * sits * Math.min(1, down / 0.04);
        const front = at + down * Math.sin(lean) + 0.074 + how.over, behind = at + down * Math.sin(lean) - 0.07 - how.over;
        if (z > 0.01) out = Math.max(out, z + Math.max(0, front - z) * soft);
        else if (z < -0.01) out = Math.min(out, z - Math.max(0, z - behind) * soft);
      }
      to[i + 2] = out;
    }
    spots.needsUpdate = true;
    cloth.geometry.computeVertexNormals();
  }
}

// How far each joint bends, in radians: limbs forward, elbows forward, knees back.
export type Bend = Partial<Record<keyof Joints, number>> & { out?: number; lift?: number; look?: number };
export function bend({ joints: j }: Person, b: Bend): void {
  for (const n of ['armL', 'armR', 'foreL', 'foreR', 'legL', 'legR'] as const) j[n].rotation.x = -(b[n] ?? 0);
  for (const n of ['shinL', 'shinR', 'torso', 'head'] as const) j[n].rotation.x = b[n] ?? 0;
  j.armL.rotation.z = b.out ?? 0.1; j.armR.rotation.z = -(b.out ?? 0.1);
  j.head.rotation.y = b.look ?? 0;
  j.root.position.y = HIP + (b.lift ?? 0);
}

export function walk(p: Person, t: number): void {
  const s = Math.sin(t * Math.PI * 2), c = Math.cos(t * Math.PI * 2);
  bend(p, { legL: s * 0.55, legR: -s * 0.55, shinL: 0.12 + 0.75 * Math.max(0, c), shinR: 0.12 + 0.75 * Math.max(0, -c), armL: -s * 0.55, armR: s * 0.55, foreL: 0.45, foreR: 0.45, torso: 0.06, lift: -0.018 + 0.012 * Math.abs(c) });
}
