// The people who live in the cities, and the building crew (docs/characters.md). They have no names. All on the
// skeleton of castModels.ts, put together from a few parts: a body, hair or a hat, clothes, and something to carry.
// Plainer and softer in colour than the twelve, so that the agents stand out.
import * as THREE from 'three';
import { ball, block, body, face, FORE, hair, hairline, hangs, HEAD, paint, put, ring, rod, TORSO, tube, UPPER, wrap, type Joints, type Person, type Ring } from './castModels.ts';
import type { Pose } from './castMoves.ts';
import { AWAY_FANS, CROWD_IDS, HOME_FANS, type BallId, type BandId, type GridId, type CrewId, type Folk as FolkId, type PlayerId, type PorterId } from '../../shared/city/folk.ts';

type Hair = 'short' | 'crop' | 'side' | 'long' | 'bun' | 'tail' | 'bob' | 'curls' | 'puffs' | 'bald' | 'scarf' | 'turban' | 'cap' | 'beanie' | 'sunhat' | 'helmet';
type Clothes = 'tee' | 'shirt' | 'jumper' | 'jacket' | 'coat' | 'suit' | 'dress' | 'skirt' | 'tunic' | 'vest';
type Thing = 'bag' | 'rucksack' | 'briefcase' | 'shopping' | 'stick' | 'phone' | 'hammer' | 'shovel' | 'plank';
export type Folk = {
  who: FolkId | CrewId | PorterId | PlayerId | BallId | GridId | BandId | BandId;
  skin: number; hair: number; head: Hair; hat?: number;
  wears: Clothes; top: number; over?: number; //      over: the jacket, the skirt or the vest
  legs: number; bare?: boolean; shorts?: boolean; shoes: number;
  size?: number; broad?: number; child?: boolean; old?: boolean; beard?: boolean; glasses?: boolean;
  has?: Thing; colour?: number; scarf?: number;
};

const PALE = 0xf3cdb0, FAIR = 0xe9b68e, TAN = 0xd09a6c, OLIVE = 0xc48a5e, BROWN = 0x9a6343, DEEP = 0x6f4530, DARK = 0x543324;
const BLACK = 0x231d22, UMBER = 0x4a3226, CHESTNUT = 0x7a4a2c, SAND = 0xc79a5b, GINGER = 0xb4622f, GREY = 0xb3b2b5, SNOW = 0xe9e7e2;

export const FOLK: Folk[] = [
  { who: 'suit', skin: FAIR, hair: UMBER, head: 'side', wears: 'suit', top: 0xeef0f2, over: 0x4a5468, legs: 0x4a5468, shoes: 0x2f2a2c, has: 'briefcase', colour: 0x6b4a34 },
  { who: 'blazer', skin: DEEP, hair: BLACK, head: 'bun', wears: 'suit', top: 0xf0e6da, over: 0x7b5566, legs: 0x3c3a48, shoes: 0x2f2a2c, has: 'bag', colour: 0x3c3a48 },
  { who: 'jumper', skin: OLIVE, hair: BLACK, head: 'short', wears: 'jumper', top: 0x7f9a8c, legs: 0x4c4f5c, shoes: 0x6b4a34, glasses: true, beard: true, has: 'phone' },
  { who: 'student', skin: PALE, hair: SAND, head: 'tail', wears: 'jacket', top: 0xe9e2d2, over: 0x6c87a8, legs: 0x5a6478, shoes: 0xe4e0d6, size: 0.96, has: 'rucksack', colour: 0xa86a4c },
  { who: 'curls', skin: BROWN, hair: BLACK, head: 'curls', wears: 'tee', top: 0xc9a24e, legs: 0x47506a, bare: true, shoes: 0xe4e0d6, size: 0.98, has: 'rucksack', colour: 0x54705e },
  { who: 'shopper', skin: TAN, hair: CHESTNUT, head: 'long', wears: 'coat', top: 0xe8dcc8, over: 0xb0785a, legs: 0x51495a, shoes: 0x5c4030, has: 'shopping', colour: 0xe9d9b0 },
  { who: 'tunic', skin: OLIVE, hair: BLACK, head: 'long', wears: 'tunic', top: 0xa4546a, legs: 0xe2d6c2, shoes: 0x8a5f3e, size: 0.96, has: 'bag', colour: 0xc79a5b },
  { who: 'headscarf', skin: TAN, hair: UMBER, head: 'scarf', hat: 0x8fa3b8, wears: 'dress', top: 0x5d6d86, over: 0x5d6d86, legs: 0x3f475a, shoes: 0x3a3236, has: 'bag', colour: 0x8a5f3e },
  { who: 'turban', skin: OLIVE, hair: BLACK, head: 'turban', hat: 0xb5653f, wears: 'shirt', top: 0xdfe5e8, legs: 0x6e6452, shoes: 0x4a3628, beard: true, broad: 1.05 },
  { who: 'dress', skin: DARK, hair: BLACK, head: 'crop', wears: 'dress', top: 0xd9a35c, over: 0xd9a35c, bare: true, legs: DARK, shoes: 0xa65a44, has: 'bag', colour: 0xe9dcc4 },
  { who: 'bob', skin: PALE, hair: BLACK, head: 'bob', wears: 'skirt', top: 0xefe9de, over: 0x6f8f86, legs: 0x3f3c48, shoes: 0x2f2a2c, size: 0.95, glasses: true },
  { who: 'beanie', skin: FAIR, hair: GINGER, head: 'beanie', hat: 0x5f7a6a, wears: 'jacket', top: 0xd8d2c6, over: 0x8a6d4e, legs: 0x4a5468, shoes: 0x6b4a34, beard: true },
  { who: 'shirt', skin: BROWN, hair: BLACK, head: 'crop', wears: 'shirt', top: 0x8fa9b8, bare: true, legs: 0x5f5a4c, shoes: 0x3a302c, broad: 1.2, size: 1.05 },
  { who: 'coat', skin: PALE, hair: CHESTNUT, head: 'bald', wears: 'coat', top: 0xc9cfd4, over: 0x56606c, legs: 0x3d3f4a, shoes: 0x2f2a2c, broad: 1.08, size: 1.03, glasses: true },
  { who: 'runner', skin: DEEP, hair: BLACK, head: 'tail', wears: 'tee', top: 0x7fb0ac, legs: 0xe4e0d6, shorts: true, over: 0x3e4658, bare: true, shoes: 0xd87a5a },
  { who: 'holiday', skin: FAIR, hair: SAND, head: 'cap', hat: 0x7d95ac, wears: 'shirt', top: 0xd98f7c, legs: 0xe4e0d6, shorts: true, over: 0xb9a582, bare: true, shoes: 0x8a6d4e, has: 'phone', broad: 1.06 },
  { who: 'nurse', skin: OLIVE, hair: UMBER, head: 'bun', wears: 'tunic', top: 0x8ec0c4, bare: true, legs: 0x8ec0c4, shoes: 0xf0eee8 },
  { who: 'grandmother', skin: FAIR, hair: SNOW, head: 'bun', wears: 'skirt', top: 0xb79ab0, over: 0x6d5f74, legs: 0xcdb8a4, shoes: 0x5c4030, size: 0.88, broad: 1.1, old: true, glasses: true, has: 'stick' },
  { who: 'grandfather', skin: BROWN, hair: GREY, head: 'cap', hat: 0x7a705e, wears: 'vest', top: 0xe6dfd0, over: 0x6f6a50, legs: 0x6a5c4c, shoes: 0x4a3628, size: 0.93, old: true, beard: true, has: 'stick' },
  { who: 'sunhat', skin: PALE, hair: GREY, head: 'sunhat', hat: 0xe3cf9f, wears: 'tunic', top: 0x86a5bd, legs: 0xd9cfbd, shoes: 0x8a6d4e, size: 0.9, old: true, has: 'shopping', colour: 0xb7c79a },
  { who: 'schoolbag', skin: TAN, hair: BLACK, head: 'short', wears: 'tee', top: 0xd57f5f, bare: true, legs: 0xe4e0d6, shorts: true, over: 0x55688a, shoes: 0xe4e0d6, child: true, has: 'rucksack', colour: 0x5f8f86 },
  { who: 'puffs', skin: DEEP, hair: BLACK, head: 'puffs', wears: 'dress', top: 0xe2b85c, over: 0xe2b85c, bare: true, legs: 0xf0ebe0, shoes: 0xb8566a, child: true },
  { who: 'cap', skin: PALE, hair: GINGER, head: 'cap', hat: 0x6c93b5, wears: 'jumper', top: 0x8aa86a, legs: 0x5a5f72, shoes: 0xc8584a, child: true },
  { who: 'plait', skin: FAIR, hair: CHESTNUT, head: 'tail', wears: 'jacket', top: 0xf0e6da, over: 0xc27a92, legs: 0x5a6478, shoes: 0xe4e0d6, child: true, has: 'rucksack', colour: 0xe0b45a },
];
// The crew: hard hats and bright vests, so you see at once what they are. Not orange with a yellow hat: that's Rook.
export const CREW: Folk[] = [
  { who: 'hammer', skin: BROWN, hair: BLACK, head: 'helmet', hat: 0x3f78b5, wears: 'vest', top: 0x4d6078, over: 0xcfd63a, legs: 0x5f574a, shoes: 0x7a5232, broad: 1.1, beard: true, has: 'hammer' },
  { who: 'shovel', skin: FAIR, hair: GINGER, head: 'helmet', hat: 0xf4f2ea, wears: 'vest', top: 0x8a5a4a, over: 0xcfd63a, legs: 0x44546c, shoes: 0x7a5232, has: 'shovel' },
  { who: 'plank', skin: DARK, hair: BLACK, head: 'helmet', hat: 0xf4f2ea, wears: 'vest', top: 0xd6cfbf, over: 0xcfd63a, legs: 0x44546c, shoes: 0x7a5232, broad: 1.04, has: 'plank' },
];
// A teammate's crew, whose work was pulled (docs/pulled-work.md): red hard hats.
export const GUESTS: Folk[] = CREW.map(f => ({ ...f, hat: 0xd63c2f }));
// Who carries goods between a lorry and a building: work clothes and empty hands.
export const PORTERS: Folk[] = [
  { who: 'apron', skin: TAN, hair: UMBER, head: 'cap', hat: 0x3f6f64, wears: 'vest', top: 0xefe6d4, over: 0x3f6f64, legs: 0x4a5468, shoes: 0x5c4030, broad: 1.05 },
  { who: 'overalls', skin: DEEP, hair: BLACK, head: 'cap', hat: 0xb5533f, wears: 'vest', top: 0xd9dfe4, over: 0x44617f, legs: 0x44617f, shoes: 0x4a3628, broad: 1.08 },
];

// At a stadium: townspeople in the colours of their side, with a scarf and empty hands; and the players.
const RED = 0xc8463c, BLUE = 0x3f6fb0, CREAM = 0xf2ecdc;
const fan = (id: FolkId, i: number, side: number): Folk => {
  const { has: _, over: __, ...f } = FOLK.find(q => q.who === id)!, top = i % 3 === 2 ? CREAM : side, dress = f.wears === 'dress';
  return { ...f, wears: dress ? 'dress' : i % 2 ? 'jumper' : 'tee', top, over: dress ? top : f.shorts ? 0x55607a : top, scarf: top === CREAM ? side : CREAM, ...(f.hat && i % 3 !== 1 ? { hat: side } : {}) };
};
export const FANS: Folk[] = [...HOME_FANS.map((id, i) => fan(id, i, RED)), ...AWAY_FANS.map((id, i) => fan(id, i, BLUE))];
const kit = (who: PlayerId, skin: number, hair: number, head: Hair, top: number, shorts: number): Folk => ({ who, skin, hair, head, wears: 'tee', top, over: shorts, shorts: true, legs: skin, bare: true, shoes: 0x2b2630 });
export const PLAYERS: Folk[] = [
  kit('home', BROWN, BLACK, 'crop', RED, CREAM), kit('home2', FAIR, SAND, 'short', RED, CREAM), kit('away', DEEP, BLACK, 'curls', BLUE, 0x2e3f63), kit('away2', TAN, UMBER, 'tail', BLUE, 0x2e3f63),
  kit('keeper', OLIVE, BLACK, 'side', 0xe0c24a, 0x3d3f4a), kit('referee', PALE, CHESTNUT, 'crop', 0x2f3038, 0x2f3038),
];

// Baseball: caps and long trousers, a glove for who is in the field, a bat for who isn't.
const ballplayer = (who: BallId, skin: number, hair: number, top: number, sleeves: number, legs: number, hat: number): Folk => ({ who, skin, hair, head: 'cap', hat, wears: 'tee', top, over: sleeves, legs, shoes: 0x2b2630 });
export const BALLPLAYERS: Folk[] = [
  ballplayer('home', BROWN, BLACK, 0xfaf5ea, RED, 0xf2ecdc, RED), ballplayer('home2', FAIR, SAND, 0xfaf5ea, RED, 0xf2ecdc, RED),
  ballplayer('away', DEEP, BLACK, BLUE, BLUE, 0xb4bcc8, 0x2e3f63), ballplayer('away2', TAN, UMBER, BLUE, BLUE, 0xb4bcc8, 0x2e3f63), ballplayer('umpire', PALE, CHESTNUT, 0x2f3038, 0x2f3038, 0x5a5d68, 0x2f3038),
];

// American football: helmets, wide shoulders, tight trousers; the judges in stripes.
const gridder = (who: GridId, skin: number, hair: number, top: number, legs: number, hat: number): Folk => ({ who, skin, hair, head: 'crop', hat, wears: 'tee', top, over: top, legs, shoes: 0x2b2630, broad: 1.22 });
export const GRIDDERS: Folk[] = [
  gridder('home', BROWN, BLACK, RED, CREAM, RED), gridder('home2', FAIR, SAND, RED, CREAM, RED), gridder('away', DEEP, BLACK, 0xf4f4f2, BLUE, BLUE), gridder('away2', TAN, UMBER, 0xf4f4f2, BLUE, BLUE),
  { who: 'judge', skin: PALE, hair: CHESTNUT, head: 'cap', hat: 0xfaf8f0, wears: 'tee', top: 0xf4f4f2, over: 0xf4f4f2, legs: 0x26262c, shoes: 0x26262c },
];
// Pads on the shoulders, a bar across the face, a number; or a judge's stripes.
export function padded(f: Folk): Person {
  const p = townsperson(f), { torso, head } = p.joints;
  if (f.who === 'judge') { for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * PI * 2; torso.add(block(sin(a) * 0.112, 0.16, cos(a) * 0.075, 0.026, 0.24, 0.026, 0x26262c)); } return p; }
  for (const s of [1, -1]) torso.add(ball(s * 0.125, 0.27, 0, 0.085, 0.052, 0.082, f.top));
  // The helmet: a round shell down over the ears and the neck, open in front, with a stripe over the top.
  head.add(wrap(HEAD, { from: a => (Math.abs(a) < 0.95 ? 0.172 : 0.02), to: 0.262, color: f.hat!, grow: 0.03, square: 0.95, shine: 0.35 }), tube([[0, 0.185, 0.145], [0, 0.262, 0.09], [0, 0.297, -0.006], [0, 0.262, -0.1], [0, 0.15, -0.155]], 0.014, f.who.startsWith('home') ? CREAM : 0xf4f4f2, false, 0.35));
  head.add(tube([[-0.105, 0.075, 0.075], [-0.05, 0.062, 0.145], [0.05, 0.062, 0.145], [0.105, 0.075, 0.075]], 0.009, 0xdfe3e6), tube([[-0.105, 0.115, 0.08], [-0.05, 0.1, 0.15], [0.05, 0.1, 0.15], [0.105, 0.115, 0.08]], 0.008, 0xdfe3e6));
  torso.add(block(0, 0.16, -0.095, 0.075, 0.085, 0.012, f.top === RED ? CREAM : BLUE));
  return p;
}
export const GRID_MOVES: Record<'set' | 'throw' | 'down', (t: number) => Pose> = {
  set: () => ({ legL: [1.3, 0.2], legR: [0.75, 0.2], shinL: 1.5, shinR: 1.35, up: -0.17, torso: [0.85, 0, 0], head: [-0.6, 0, 0], armR: [0.95, 0], foreR: [0.1], armL: [0.4, 0.15], foreL: [0.9] }),
  throw: t => BALL_MOVES.pitch(t),
  down: () => ({ flip: PI / 2 - 0.12, up: -0.31, armL: [2.4, 0.3], armR: [2.2, 0.35], foreL: [0.4], foreR: [0.5], legL: [0.1, 0.15], legR: [-0.1, 0.18], shinL: 0.3, shinR: 0.1, head: [-0.4, 0.4, 0] }),
};

const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();

function headOf(j: Joints, f: Folk): void {
  const h = j.head, c = f.hair, hat = f.hat ?? c, dark = shade(hat, 0.82), lock = (x: number, y: number, z: number, r: number, tall = r) => h.add(ball(x, y, z, r, tall, r, c));
  face(j, f.skin, f.head === 'bald' || f.old ? shade(c, 0.85) : c, f.wears === 'suit' || f.beard ? 'calm' : 'smile');
  if (f.child) for (const s of [1, -1]) h.add(ball(s * 0.07, 0.074, 0.086, 0.017, 0.011, 0.008, shade(f.skin, 0.86)));
  if (f.beard) {
    h.add(wrap(HEAD, { from: -0.008, to: a => 0.04 + 0.055 * Math.min(1, Math.max(0, Math.abs(a) - 0.35) * 1.6), a0: -1.75, a1: 1.75, color: c, grow: 0.01, square: 0.95 }));
    for (const s of [1, -1]) h.add(put(ball(0, 0, 0, 0.022, 0.0085, 0.011, c), s * 0.018, 0.067, 0.114, [0, 0, s * -0.3]));
  }
  if (f.glasses) {
    for (const s of [1, -1]) h.add(put(ring(0.0275, 0.0034, 0x3b3438, 0.3), s * 0.043, 0.108, 0.117, [0, s * 0.12, 0]), tube([[s * 0.07, 0.112, 0.112], [s * 0.108, 0.114, 0.07], [s * 0.118, 0.112, 0.01]], 0.003, 0x3b3438));
    h.add(tube([[-0.016, 0.112, 0.119], [0, 0.116, 0.121], [0.016, 0.112, 0.119]], 0.003, 0x3b3438));
  }
  const peak = (y: number, long: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 10, 0, Math.PI, 0, Math.PI / 2), paint(dark)); m.scale.set(0.096, 0.026, long); h.add(put(m, 0, y, 0.088, [-0.12, 0, 0])); };
  switch (f.head) {
    case 'short': h.add(hair(c, 0.182, 0.085, 0.03, 0.014), wrap(HEAD, { from: a => 0.168 + 0.02 * Math.abs(Math.sin(a * 3)), to: 0.25, a0: -0.9, a1: 0.9, color: c, grow: 0.024 })); break;
    case 'crop': h.add(hair(c, 0.19, 0.09, 0.04, 0.007)); break;
    case 'side': h.add(hair(c, 0.188, 0.085, 0.03, 0.013), wrap(HEAD, { from: a => 0.166 + 0.05 * Math.max(0, a + 0.2), to: 0.248, a0: -1.2, a1: 0.8, color: c, grow: 0.026 })); break;
    case 'long':
      h.add(hair(c, 0.182, 0.03, -0.004, 0.018), wrap(HEAD, { from: a => 0.15 + 0.07 * Math.max(0, a), to: 0.24, a0: -1.25, a1: 0.7, color: c, grow: 0.023 }));
      for (let k = 0; k < 9; k++) { const a = 1.75 + k * 0.35; h.add(put(ball(0, 0, 0, 0.036, 0.085, 0.026, c), Math.sin(a) * 0.108, 0.01, Math.cos(a) * 0.1 - 0.006, [0, a, 0])); }
      break;
    case 'bun': h.add(hair(c, 0.184, 0.07, 0.01, 0.015)); lock(0, 0.215, -0.118, 0.05, 0.046); break;
    case 'tail':
      h.add(hair(c, 0.182, 0.07, 0.015, 0.015), wrap(HEAD, { from: a => 0.158 + 0.045 * Math.abs(a + 0.3), to: 0.24, a0: -1, a1: 0.8, color: c, grow: 0.022 }), put(ring(0.024, 0.009, f.over ?? 0xd6cfbf), 0, 0.175, -0.13, [0.5, 0, 0]));
      for (let k = 0; k < 5; k++) lock(0, 0.16 - k * 0.036, -0.152 - 0.012 * Math.sin(k), 0.033 - k * 0.003, 0.03);
      break;
    case 'bob': h.add(hair(c, 0.158, 0.02, 0, 0.02), wrap(HEAD, { from: 0.146, to: 0.235, a0: -0.95, a1: 0.95, color: c, grow: 0.024 })); break;
    case 'curls':
      h.add(hair(c, 0.186, 0.08, 0.03, 0.016));
      for (let k = 0; k < 26; k++) { const y = 0.12 + 0.13 * (k / 25), a = k * 2.4, r = Math.sqrt(Math.max(0, 1 - ((y - 0.11) / 0.16) ** 2)) * 0.125; if (Math.cos(a) * r < 0.075 || y > 0.19) lock(Math.sin(a) * r, y + 0.012, Math.cos(a) * r - 0.006, 0.036); }
      break;
    case 'puffs': h.add(hair(c, 0.182, 0.08, 0.03, 0.011)); for (const s of [1, -1]) { lock(s * 0.108, 0.232, -0.02, 0.054); h.add(put(ring(0.03, 0.009, 0xb8566a), s * 0.08, 0.205, -0.016, [0, Math.PI / 2, s * 0.7])); } break;
    case 'bald': h.add(wrap(HEAD, { from: hairline(0.15, 0.06, 0.03), to: a => 0.151 - 0.012 * Math.cos(a), a0: 1.25, a1: Math.PI * 2 - 1.25, color: c, grow: 0.01, square: 0.95 })); break;
    case 'scarf':
      h.add(wrap(HEAD, { from: hairline(0.172, 0.02, -0.004), to: 0.256, color: hat, grow: 0.022, square: 0.95 }), wrap(HEAD, { from: a => 0.166 - 0.03 * a * a, to: a => 0.184 - 0.02 * a * a, a0: -1.2, a1: 1.2, color: dark, grow: 0.025 }));
      for (const s of [1, -1]) h.add(tube([[s * 0.012, 0.184, 0.128], [s * 0.088, 0.155, 0.098], [s * 0.118, 0.09, 0.048], [s * 0.098, 0.022, 0.07], [s * 0.03, -0.018, 0.098]], 0.017, hat));
      j.torso.add(tube([[0, 0.276, 0.083], [0.082, 0.296, 0.045], [0.098, 0.305, -0.03], [0, 0.295, -0.082], [-0.098, 0.305, -0.03], [-0.082, 0.296, 0.045]], 0.03, hat, true));
      break;
    case 'turban':
      h.add(hair(c, 0.18, 0.06, 0.02, 0.01), wrap(HEAD, { from: a => 0.16 - 0.035 * Math.abs(a) / Math.PI, to: 0.256, color: hat, grow: 0.034, square: 0.95 }));
      for (const [k, s] of [[0, 1], [1, -1], [2, 1]] as const) h.add(tube([[s * -0.13, 0.15 + k * 0.022, 0.02], [s * -0.06, 0.172 + k * 0.03, 0.128 - k * 0.014], [s * 0.05, 0.196 + k * 0.026, 0.122 - k * 0.016], [s * 0.128, 0.2 + k * 0.016, 0.01]], 0.017, k % 2 ? dark : hat));
      break;
    case 'cap': h.add(hair(c, 0.19, 0.075, 0.025, 0.011), wrap(HEAD, { from: a => 0.178 - 0.04 * Math.abs(a) / Math.PI, to: 0.256, color: hat, grow: 0.022, square: 0.95 })); peak(0.172, f.old ? 0.07 : 0.11); break;
    case 'beanie': h.add(hair(c, 0.19, 0.07, 0.025, 0.012), wrap(HEAD, { from: a => 0.17 - 0.05 * Math.abs(a) / Math.PI, to: 0.256, color: hat, grow: 0.028, square: 0.95 }), wrap(HEAD, { from: a => 0.166 - 0.05 * Math.abs(a) / Math.PI, to: a => 0.196 - 0.05 * Math.abs(a) / Math.PI, color: dark, grow: 0.033, square: 0.95 })); break;
    case 'sunhat': case 'helmet': {
      const hard = f.head === 'helmet', brim = new THREE.Mesh(new THREE.CylinderGeometry(hard ? 0.148 : 0.19, hard ? 0.153 : 0.205, 0.012, 36), paint(hat, hard ? 0.35 : 0.85)); brim.scale.z = hard ? 1.12 : 1;
      h.add(hair(c, 0.18, 0.05, 0.01, 0.012), wrap(HEAD, { from: 0.168, to: 0.256, color: hat, grow: hard ? 0.026 : 0.022, square: 0.95, ...(hard ? { shine: 0.35 } : {}) }), put(brim, 0, 0.17, hard ? 0.012 : 0, [hard ? 0.06 : -0.08, 0, 0]));
      if (hard) h.add(tube([[0, 0.178, 0.15], [0, 0.25, 0.09], [0, 0.289, -0.006], [0, 0.25, -0.1], [0, 0.178, -0.155]], 0.011, dark, false, 0.35)); else h.add(wrap(HEAD, { from: 0.176, to: 0.198, color: 0x8a6d6a, grow: 0.026, square: 0.95 }));
    }
  }
}

function clothesOf(j: Joints, f: Folk): void {
  const wide = f.broad ?? 1, over = f.over ?? f.top, dark = shade(over, 0.82), on = (o: THREE.Mesh) => { o.scale.x = wide; j.torso.add(o); };
  const open = (gap: number, grow: number, color: number, from = -0.02) => on(wrap(TORSO, { from, to: 0.292, a0: gap, a1: Math.PI * 2 - gap, color, grow }));
  const lapels = (gap: number, color: number) => { for (const s of [1, -1]) on(wrap(TORSO, { from: a => 0.13 + 0.12 * Math.abs(Math.abs(a) - gap), to: 0.288, a0: s * (gap - 0.03), a1: s * (gap + 0.33), color, grow: 0.017 })); };
  const collar = (color: number) => on(wrap(TORSO, { from: a => 0.272 + 0.02 * Math.min(1, Math.abs(a)), to: 0.316, a0: 0.16, a1: Math.PI * 2 - 0.16, color, grow: 0.013 }));
  const skirt = (color: number, long: number, flare: number) => { const r: Ring[] = [[-long - 0.01, 0.112 + flare, 0.088 + flare], [-long / 2, 0.112 + flare * 0.5, 0.086 + flare * 0.5], [0.03, 0.106, 0.077]]; on(hangs(wrap(r, { from: -long, to: 0.025, color, grow: 0.002 }))); };
  // Where a top ends: straight round the hips, over the trousers.
  const hem = (color: number, long = 0.045, gap = 0, grow = 0.006) => { const r: Ring[] = [[-long - 0.01, 0.112, 0.082], [0.045, 0.106, 0.076]]; on(hangs(wrap(r, { from: -long, to: 0.045, a0: gap, a1: Math.PI * 2 - gap, color, grow: grow + (f.shorts ? 0.01 : 0) }), f.shorts ? 0.016 : 0)); };
  switch (f.wears) {
    case 'tee': hem(f.top); on(wrap(TORSO, { from: 0.13, to: 0.165, color: shade(f.top, 0.84), grow: 0.003 })); break;
    case 'shirt': hem(f.top); collar(shade(f.top, 1.08)); for (const y of [0.06, 0.12, 0.18, 0.24]) j.torso.add(ball(0, y, 0.076, 0.006, 0.006, 0.005, shade(f.top, 0.7))); break;
    case 'jumper': on(wrap(TORSO, { from: 0.03, to: 0.292, color: f.top, grow: 0.008 })); hem(shade(f.top, 0.84), 0.03); on(wrap(TORSO, { from: 0.286, to: 0.314, color: shade(f.top, 0.84), grow: 0.012 })); break;
    case 'jacket': open(0.3, 0.012, over, 0.02); hem(dark, 0.03, 0.3, 0.012); collar(dark); break;
    case 'suit': open(0.2, 0.012, over, 0.02); hem(over, 0.07, 0.2, 0.011); lapels(0.24, shade(over, 1.18)); if (f.head !== 'bun') j.torso.add(block(0, 0.215, 0.083, 0.02, 0.1, 0.008, 0x8a4a4a)); break;
    case 'coat': {
      const tails: Ring[] = [[-0.21, 0.136, 0.106], [-0.08, 0.12, 0.092], [0.02, 0.108, 0.08]];
      open(0.24, 0.012, over, 0); lapels(0.28, dark); on(hangs(wrap(tails, { from: -0.19, to: 0.012, a0: 0.3, a1: Math.PI * 2 - 0.3, color: over, grow: 0.006 }))); on(wrap(TORSO, { from: 0.05, to: 0.072, a0: 0.24, a1: Math.PI * 2 - 0.24, color: dark, grow: 0.016 })); break;
    }
    case 'dress': skirt(f.top, f.bare ? 0.2 : 0.3, f.bare ? 0.05 : 0.035); on(wrap(TORSO, { from: 0.02, to: 0.29, color: f.top, grow: 0.006 })); on(wrap(TORSO, { from: 0.075, to: 0.095, color: shade(f.top, 0.78), grow: 0.01 })); break;
    case 'skirt': skirt(over, 0.24, 0.04); on(wrap(TORSO, { from: 0.03, to: 0.055, color: dark, grow: 0.007 })); if (f.old) { open(0.3, 0.01, shade(f.top, 0.85), 0.03); } else collar(f.top); break;
    case 'tunic': skirt(f.top, 0.13, 0.02); on(wrap(TORSO, { from: 0.01, to: 0.29, color: f.top, grow: 0.006 })); on(wrap(TORSO, { from: a => 0.225 + 0.25 * Math.abs(a), to: 0.3, a0: -0.3, a1: 0.3, color: f.skin, grow: 0.009 })); break;
    case 'vest':
      open(f.head === 'helmet' ? 0.12 : 0.34, 0.012, over, 0.005); if (f.head !== 'helmet') hem(over, 0.02, 0.34, 0.01);
      if (f.head === 'helmet') { const bright = 0xf4f0c4; on(wrap(TORSO, { from: 0.075, to: 0.1, color: bright, grow: 0.0145 })); for (const s of [1, -1]) on(wrap(TORSO, { from: 0.1, to: 0.285, a0: s * 0.62, a1: s * 0.9, color: bright, grow: 0.0145 })); on(wrap(TORSO, { from: -0.012, to: 0.016, color: 0x5a3a24, grow: 0.015 })); }
      else collar(f.top);
  }
  if (f.scarf !== undefined) {
    j.torso.add(tube([[0, 0.276, 0.083], [0.082, 0.296, 0.045], [0.098, 0.305, -0.03], [0, 0.295, -0.082], [-0.098, 0.305, -0.03], [-0.082, 0.296, 0.045]], 0.026, f.scarf, true));
    for (const [k, s] of [[0, 1], [1, -1]] as const) j.torso.add(tube([[s * 0.03, 0.27, 0.09], [s * 0.045, 0.2, 0.1], [s * 0.05, 0.14 - k * 0.03, 0.1]], 0.02, f.scarf));
  }
  if (f.shorts) on(wrap(TORSO, { from: -0.03, to: 0.02, color: f.over ?? f.legs, grow: 0.006 }));
}

function carry(j: Joints, f: Folk): void {
  const c = f.colour ?? 0x6b4a34, dark = shade(c, 0.75), wide = f.broad ?? 1, one = (o: THREE.Object3D, x: number, y: number, z: number, turn: [number, number, number] = [0, 0, 0]) => j.foreR.add(put(o, x, y, z, turn));
  switch (f.has) {
    case 'bag': // on a strap across
      j.torso.add(tube([[-0.085, 0.293, 0.02], [-0.045, 0.23, 0.092], [0.03, 0.12, 0.094], [0.112 * wide, 0.02, 0.05]], 0.0075, dark), tube([[-0.085, 0.293, 0.02], [-0.05, 0.24, -0.086], [0.03, 0.12, -0.088], [0.112 * wide, 0.02, -0.04]], 0.0075, dark), block(0.15 * wide, -0.02, 0, 0.045, 0.09, 0.12, c), block(0.155 * wide, 0, 0, 0.045, 0.055, 0.126, dark)); break;
    case 'rucksack': j.torso.add(ball(0, 0.15, -0.12, 0.08, 0.1, 0.052, c), ball(0, 0.105, -0.162, 0.052, 0.042, 0.022, dark)); for (const s of [1, -1]) j.torso.add(tube([[s * 0.068, 0.26, -0.075], [s * 0.072, 0.302, 0.01], [s * 0.074, 0.25, 0.082], [s * 0.088, 0.1, 0.062], [s * 0.085, 0.07, -0.07]], 0.0095, dark)); break;
    case 'briefcase': one(new THREE.Group().add(block(0, 0, 0, 0.04, 0.12, 0.17, c), block(0.001, 0.02, 0, 0.043, 0.012, 0.172, dark), put(ring(0.02, 0.005, dark), 0, 0.066, 0, [0, Math.PI / 2, 0])), 0, -0.215, 0.006); break;
    case 'shopping': for (const [arm, x] of [[j.foreR, -0.004], [j.foreL, 0.004]] as const) { if (f.old && arm === j.foreL) continue; arm.add(put(new THREE.Group().add(block(0, 0, 0, 0.06, 0.13, 0.105, c), block(0, -0.01, 0, 0.063, 0.035, 0.108, dark), put(ring(0.024, 0.004, dark), 0, 0.072, 0, [0, Math.PI / 2, 0])), x, -0.23, 0.004)); } break;
    case 'stick': one(new THREE.Group().add(rod(0.0075, 0.3, 0x6b4527), put(rod(0.0095, 0.07, 0x54351d), 0, 0.152, 0.008, [Math.PI / 2, 0, 0])), 0, -0.285, 0.02, [0, 0, 0]); break;
    case 'phone': one(new THREE.Group().add(block(0, 0, 0, 0.034, 0.062, 0.007, 0x2b2c36), block(0, 0, 0.004, 0.028, 0.052, 0.002, 0xa9d4e6)), 0.004, -0.155, 0.032, [-1.9, 0, 0]); break;
    case 'hammer': one(new THREE.Group().add(rod(0.009, 0.22, 0xa87443), put(rod(0.02, 0.09, 0x59606e, 0.02, 0.35), 0, 0.105, 0, [Math.PI / 2, 0, 0])), 0, -0.14, 0.05, [1.35, 0, 0]); break;
    case 'shovel': // over the shoulder, as the plank
      j.torso.add(put(new THREE.Group().add(rod(0.0085, 0.5, 0xa87443), put(block(0, 0, 0, 0.1, 0.13, 0.012, 0x7a828e), 0, 0.3, 0), put(rod(0.008, 0.06, 0x59606e), 0, -0.25, 0, [0, 0, Math.PI / 2])), -0.14 * wide, 0.3, 0, [-1.05, 0, 0])); break;
    case 'plank': j.torso.add(put(block(0, 0, 0, 0.055, 0.03, 0.72, 0xc49a5c), -0.155 * wide, 0.315, -0.03, [0.12, 0, 0])); break;
    case undefined:
  }
}

export function townsperson(f: Folk): Person {
  const p = body({ skin: f.skin, hair: f.hair, top: f.top, ...(f.wears === 'suit' || f.wears === 'jacket' || f.wears === 'coat' ? { sleeve: f.over ?? f.top } : {}), ...(f.bare ? { bare: true } : {}), legs: f.legs, ...(f.shorts ? { shorts: f.over ?? f.legs } : {}), shoes: f.shoes, sole: shade(f.shoes, 0.7), broad: f.broad ?? 1, ...(f.head === 'helmet' ? { tall: true, gloves: 0xc9a56a } : {}), add: j => { headOf(j, f); clothesOf(j, f); carry(j, f); } });
  p.group.scale.setScalar((f.size ?? 1) * (f.child ? 0.68 : 1));
  if (f.child) p.joints.head.scale.setScalar(1.24);
  return p;
}

// ---------- how they go about ----------

const { sin, cos, abs, max, min, PI } = Math;
// A calm walk, whatever is in their hands. t: 0 to 1, two steps.
export function stroll(f: Folk, t: number): Pose {
  const s = sin(t * PI * 2), c = cos(t * PI * 2), far = f.old ? 0.28 : f.child ? 0.55 : f.wears === 'dress' && !f.bare ? 0.34 : 0.46, knee = f.old ? 0.4 : 0.65;
  const hang = f.has === 'briefcase' || f.has === 'shopping' ? 0.25 : 1, right: Pose = f.has === 'phone' ? { armR: [0.5, 0.02], foreR: [1.35, -0.3] } : f.has === 'stick' ? { armR: [0.35 + 0.3 * s, 0.12], foreR: [0.1] } : f.has === 'plank' || f.has === 'shovel' ? { armR: [1.1, 0.2], foreR: [2.1, 0.1] } : f.has === 'hammer' ? { armR: [0.25 + 0.15 * s, 0.14], foreR: [0.9] } : { armR: [s * far * 0.85 * hang, 0.1], foreR: [0.3 * hang] };
  return { legL: [s * far], legR: [-s * far], shinL: 0.08 + knee * max(0, c), shinR: 0.08 + knee * max(0, -c), up: -0.016 + 0.012 * abs(c), armL: [-s * far * 0.85 * (f.has === 'shopping' ? hang : 1), 0.1], foreL: [f.has === 'shopping' ? 0.08 : 0.3], ...right, torso: [f.old ? 0.2 : 0.04, 0.06 * s, 0], head: [f.old ? -0.12 : f.has === 'phone' ? 0.2 : 0, 0, 0] };
}
export function linger(f: Folk, t: number): Pose {
  const s = sin(t * PI * 2), walking = stroll(f, 0);
  return { ...walking, legL: [0], legR: [0], shinL: 0, shinR: 0, up: -0.003 - 0.003 * s, armL: [f.has === 'shopping' ? 0 : 0.06, 0.12], head: [(walking.head?.[0] ?? 0) + 0.02 * s, 0.25 * s, 0], torso: [f.old ? 0.17 : 0.01 * s, 0, 0.012 * s], ...(f.has === 'stick' ? { armR: [0.3, 0.12] as [number, number] } : {}) };
}

// ---------- at a stadium ----------

const SEATED: Pose = { legL: [1.45, 0.1], legR: [1.45, 0.1], shinL: 1.35, shinR: 1.35, up: -0.19 };
export const FAN_MOVES: Record<'sit' | 'clap' | 'cheer' | 'dance' | 'fist', (t: number) => Pose> = {
  sit: t => { const s = t < 0.5 ? 1 : -1; return { ...SEATED, armL: [0.55, 0.05], foreL: [0.6, -0.25], armR: [0.55, 0.05], foreR: [0.6, -0.25], head: [0.04, 0.22 * s, 0], torso: [0.05, 0, 0.02 * s] }; },
  clap: t => { const k = 0.5 - 0.5 * cos(t * PI * 2); return { ...SEATED, armL: [1.05, 0.12 + 0.2 * k], foreL: [0.95, -0.75 + 0.5 * k], armR: [1.05, 0.12 + 0.2 * k], foreR: [0.95, -0.75 + 0.5 * k], torso: [-0.03, 0, 0], head: [-0.05, 0, 0] }; },
  cheer: t => { const s = sin(t * PI * 2); return { armL: [2.75, 0.35 + 0.25 * s], foreL: [0.25, 0.1], armR: [2.75, 0.35 - 0.25 * s], foreR: [0.25, 0.1], legL: [0.06, 0.1], legR: [-0.04, 0.1], torso: [-0.06, 0, 0.07 * s], head: [-0.18, 0, 0.05 * s], up: 0.02 * abs(s) }; },
  dance: t => { const s = sin(t * PI * 2), c = cos(t * PI * 2); return { armL: [1.5 + 1.1 * s, 0.35], foreL: [0.9], armR: [1.5 - 1.1 * s, 0.35], foreR: [0.9], legL: [0.25 * max(0, s), 0.12], legR: [0.25 * max(0, -s), 0.12], shinL: 0.5 * max(0, s), shinR: 0.5 * max(0, -s), torso: [0.03, 0.3 * s, 0.12 * c], head: [0, -0.2 * s, -0.1 * c], up: -0.03 * abs(c) }; },
  fist: t => { const s = 0.5 - 0.5 * cos(t * PI * 2); return { armR: [2.2 + 0.6 * s, 0.12], foreR: [0.9 - 0.75 * s], armL: [0.25, 0.14], foreL: [0.5], legL: [0.08, 0.1], legR: [-0.05, 0.1], shinL: 0.12 * s, torso: [-0.03, 0.12, 0.04], head: [-0.15, 0, 0.04], up: 0.015 * s }; },
};
// The band of a concert: each with what they play, and how they play it.
export const BAND: Folk[] = [
  { who: 'singer', skin: BROWN, hair: BLACK, head: 'puffs', wears: 'jacket', top: 0xf4f0e4, over: 0xe0476f, legs: 0x26262c, shoes: 0xf0eee8 },
  { who: 'guitar', skin: FAIR, hair: GINGER, head: 'tail', wears: 'jacket', top: 0xe8e2d2, over: 0x2c2f3a, legs: 0x44546c, shoes: 0x2b2630 },
  { who: 'bass', skin: DEEP, hair: BLACK, head: 'curls', wears: 'tee', top: 0xf2b63c, over: 0xf2b63c, legs: 0x2c2f3a, shoes: 0xc8584a },
  { who: 'drummer', skin: TAN, hair: UMBER, head: 'crop', wears: 'tee', top: 0x3f8f86, over: 0x3f8f86, bare: true, legs: 0x2c2f3a, shoes: 0xf0eee8 },
  { who: 'keys', skin: PALE, hair: SAND, head: 'short', wears: 'shirt', top: 0x8f6bd0, legs: 0x3a3d4a, shoes: 0x2b2630 },
];
// Who comes to a concert or a festival: townspeople with empty hands.
export const CROWD: Folk[] = CROWD_IDS.map(id => { const { has: _, ...f } = FOLK.find(q => q.who === id)!; return f; });
export function withInstrument(f: Folk): Person {
  const p = townsperson(f), { torso, foreR, foreL } = p.joints;
  if (f.who === 'singer') foreR.add(put(new THREE.Group().add(rod(0.011, 0.09, 0x2b2c36), ball(0, 0.055, 0, 0.022, 0.024, 0.022, 0x9aa2ac)), 0, -0.17, 0.03, [1.1, 0, 0]));
  if (f.who === 'guitar' || f.who === 'bass') {
    const color = f.who === 'bass' ? 0x2f5f9e : 0xc8382f;
    torso.add(put(new THREE.Group().add(block(0, 0, 0, 0.17, 0.12, 0.035, color), block(-0.05, 0.03, 0, 0.09, 0.09, 0.034, color), block(0, 0, 0.02, 0.07, 0.07, 0.006, 0xf4f0e4), block(0.23, 0.005, 0.004, 0.32, 0.026, 0.02, 0x6b4527), block(0.41, 0.008, 0, 0.06, 0.045, 0.02, color)), 0.01, 0.1, 0.13, [0, 0, 0.38]));
  }
  if (f.who === 'drummer') for (const hand of [foreR, foreL]) hand.add(put(rod(0.006, 0.2, 0xe2c08a), 0, -0.17, 0.08, [1.4, 0, 0]));
  return p;
}
export function playing(who: string, t: number): Pose {
  const s = sin(t * PI * 2), c = cos(t * PI * 2), sway: Pose = { legL: [0.12, 0.12], legR: [-0.08, 0.12], shinL: 0.12 + 0.12 * abs(s), shinR: 0.1 + 0.12 * abs(c), up: -0.02 * abs(s), torso: [-0.05, 0.08 * s, 0.05 * s], head: [0.1 * c, 0, 0.05 * s] };
  if (who === 'singer') return { ...sway, armR: [1.15, -0.1], foreR: [1.75, -0.35], armL: [1.5 + 0.9 * s, 0.6], foreL: [0.4] };
  if (who === 'drummer') return { ...SEATED, armR: [1 + 0.45 * s, 0.25], foreR: [0.8 + 0.35 * s], armL: [1 - 0.45 * s, 0.25], foreL: [0.8 - 0.35 * s], torso: [0.12, 0.08 * s, 0], head: [0.14 * abs(c), 0.1 * s, 0] };
  if (who === 'keys') return { ...sway, armR: [0.85 + 0.12 * s, 0.1], foreR: [0.65], armL: [0.85 - 0.12 * s, 0.1], foreL: [0.65], torso: [0.14, 0.05 * s, 0] };
  return { ...sway, armR: [0.55 + 0.18 * s, 0.12], foreR: [1.25, -0.75], armL: [0.75, 0.45], foreL: [1.1, 0.1] };
}
export function sprint(t: number): Pose {
  const s = sin(t * PI * 2), c = cos(t * PI * 2);
  return { legL: [s * 0.85], legR: [-s * 0.85], shinL: 0.25 + 1.1 * max(0, c), shinR: 0.25 + 1.1 * max(0, -c), up: -0.03 + 0.03 * abs(c), armL: [-s * 0.8, 0.1], foreL: [1.3], armR: [s * 0.8, 0.1], foreR: [1.3], torso: [0.17, 0.12 * s, 0], head: [-0.1, 0, 0] };
}

// Baseball. A swing: the bat waits over the shoulder, then comes round. A throw: wind up, step, let go.
export const BALL_MOVES: Record<'crouch' | 'pitch' | 'swing', (t: number) => Pose> = {
  crouch: () => ({ legL: [1.75, 0.35], legR: [1.75, 0.35], shinL: 2.2, shinR: 2.2, up: -0.2, armL: [1.2, 0.05], foreL: [0.5, -0.2], armR: [0.7, 0.05], foreR: [0.9, -0.4], torso: [0.12, 0, 0], head: [-0.1, 0, 0] }),
  pitch: t => { const k = min(1, max(0, (t - 0.3) / 0.35)), wind = min(1, t / 0.3) * (1 - k); return { armR: [2.7 * wind + 0.6 * k + 0.2, 0.3 + 0.5 * wind], foreR: [1.5 * wind + 0.15], armL: [1.3 * wind + 0.2, 0.2], foreL: [0.6], legL: [1.2 * wind + 0.6 * k, 0.05], shinL: 1.1 * wind + 0.2 * k, legR: [-0.45 * k], shinR: 0.3 * k, torso: [-0.12 * wind + 0.4 * k, -0.5 * wind + 0.35 * k, 0], up: -0.03 * k }; },
  swing: t => { const k = min(1, max(0, (t - 0.15) / 0.45)), s = k * k * (3 - 2 * k), turn = -0.75 + 2 * s; return { armR: [1.5 - 0.2 * s, -0.15], foreR: [1.3 - 0.9 * s, -0.3], armL: [1.45 - 0.2 * s, -0.3], foreL: [1 - 0.6 * s, -0.35], torso: [0.12, turn, 0], head: [0, -turn * 0.8, 0], legL: [0.25, 0.14], legR: [-0.15, 0.2], shinL: 0.2, shinR: 0.25 + 0.35 * s, up: -0.03 }; },
};
export function withBall(f: Folk, show: string): Person {
  const p = townsperson(f);
  if (show === 'swing') { // the bat: in the right hand, up over the shoulder as they wait
    const bat = new THREE.Group().add(rod(0.012, 0.2, 0x8a5a34), put(rod(0.024, 0.3, 0xd9ac6c), 0, 0.22, 0));
    p.joints.foreR.add(put(bat, 0, -0.15, 0.03, [0.5, 0, 0.2]));
  } else if (f.who !== 'umpire') p.joints.foreL.add(ball(0, -0.17, 0.02, 0.05, 0.055, 0.035, 0x7a4a2a));
  return p;
}

// ---------- the crew at work ----------

// A blow with the hammer: up slowly, down fast. It lands at the last frame of 8.
export function strike(t: number): Pose {
  const up = t < 0.7 ? sin(t / 0.7 * PI / 2) : 1 - ((t - 0.7) / 0.18) ** 2, k = max(0, up);
  return { armR: [0.75 + 1.75 * k, 0.12], foreR: [0.5 + 0.9 * k], armL: [0.5, 0.16], foreL: [0.7, -0.3], legL: [0.28], legR: [-0.2], shinL: 0.22, shinR: 0.14, up: -0.022, torso: [0.3 - 0.32 * k, 0.16 * k, 0], head: [0.12, 0, 0] };
}
// A shovel in both hands: down into the ground, then up and over.
export function dig(t: number): Pose {
  const k = (1 - cos(t * PI * 2)) / 2; // 1: right down
  return { armR: [0.75 - 0.2 * k, -0.1], foreR: [0.95 - 0.55 * k, -0.35], armL: [1.0 - 0.2 * k, -0.12], foreL: [0.7 - 0.3 * k, -0.5], legL: [0.34], legR: [-0.24], shinL: 0.4, shinR: 0.2, up: -0.035, torso: [0.2 + 0.42 * k, 0.25 * (1 - k), 0], head: [0.08, 0, 0] };
}
// The same shovel or hammer for all three while they work, whatever they walk with.
export const atWork = (f: Folk, show: 'hammer' | 'dig'): Person => {
  const { has: _, ...rest } = f, p = townsperson(show === 'hammer' ? { ...rest, has: 'hammer' } : rest);
  if (show === 'dig') p.joints.torso.add(put(new THREE.Group().add(rod(0.0085, 0.46, 0xa87443), put(block(0, 0, 0, 0.1, 0.13, 0.014, 0x7a828e), 0, -0.29, 0), put(rod(0.008, 0.07, 0x59606e), 0, 0.23, 0, [0, 0, PI / 2])), 0.02, 0.02, 0.25, [-0.55, 0, 0.12]));
  return p;
};
