// What stands only while something is on (docs/events.md): the stalls of a market or a festival, the strings of
// lights over them, and the stage of a concert. In road cells; a stall and the stage look to +z.
import * as THREE from 'three';
import { FAIR_POLES } from '../../shared/city/stands.ts';
import { STAGE } from '../../shared/city/concert.ts';
import { BOARD, FRONTS } from '../../shared/city/films.ts';
import { sign } from './details.ts';
import { box, cylinder, group, MADE } from './made.ts';

const WOOD = 0xa97a4e, DARK = 0x6e4c33, CREAM = 0xf5eedd, STEEL = 0x8e969e, BLACK = 0x24272e, CLOTH = 0x33363f, BULB = 0xffd98a;
const glow = (color: number) => ({ emissive: color, emissiveIntensity: 0.55 });
const ball = (r: number, color: number, x: number, y: number, z: number, more = {}): THREE.Mesh => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...more })); m.position.set(x, y, z); return m; };
// A thin pole from here to there.
function pole(a: readonly [number, number, number], b: readonly [number, number, number], r: number, color: number): THREE.Mesh {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), m = cylinder(r, from.distanceTo(to), color, ...a, 6);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
  return m;
}

// ---- Stalls: a counter with things on it under a striped awning.
const WIDE = 0.44, DEEP = 0.26, TOP = 0.13;
function awning(color: number, w = WIDE + 0.05): THREE.Group {
  const g = group(), n = 8, long = 0.36, tilt = 0.32;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * w / n - w / 2, c = i % 2 ? CREAM : color;
    const s = box(w / n, 0.012, long, c, x, 0.4, 0.02, 0); s.rotation.x = tilt; g.add(s);
    g.add(box(w / n, 0.04, 0.008, c, x, 0.4 - Math.sin(tilt) * long / 2 - 0.035, 0.02 + Math.cos(tilt) * long / 2, 0));
  }
  return g;
}
function stall(color: number, goods: (g: THREE.Group) => void): THREE.Group {
  const g = group(box(WIDE, TOP - 0.015, DEEP * 0.62, WOOD, 0, 0, 0.05, 0.004), box(WIDE + 0.03, 0.016, DEEP * 0.72, DARK, 0, TOP - 0.016, 0.05, 0.004));
  for (let i = 0; i < 5; i++) g.add(box(0.006, TOP - 0.02, 0.004, DARK, (i - 2) * 0.1, 0, 0.05 + DEEP * 0.31, 0));
  for (const s of [-1, 1]) g.add(cylinder(0.009, 0.44, DARK, s * WIDE / 2, 0, -DEEP / 2, 8), cylinder(0.009, 0.34, DARK, s * WIDE / 2, 0, 0.15, 8));
  g.add(awning(color));
  goods(g);
  return g;
}
// Crates side by side, each full of round things of one colour.
const crates = (colors: number[], r = 0.016) => (g: THREE.Group) => colors.forEach((c, i) => {
  const w = (WIDE - 0.02) / colors.length, x = (i + 0.5) * w - (WIDE - 0.02) / 2;
  g.add(box(w - 0.01, 0.026, 0.13, 0xc79a66, x, TOP, 0.055, 0));
  for (let k = 0; k < 9; k++) g.add(ball(r, c, x + (k % 3 - 1) * w * 0.27, TOP + 0.03 + (k % 2) * 0.004, 0.055 + (Math.floor(k / 3) - 1) * 0.038));
});
const flowers = (g: THREE.Group) => [0xe45b7a, 0xf4c542, 0xb277d6, 0xf07f3c, 0xffffff, 0xe04848].forEach((c, i) => {
  const x = (i - 2.5) * 0.07;
  g.add(cylinder(0.02, 0.035, 0x7c9aa5, x, TOP, 0.06, 10), ball(0.028, 0x5c9a4c, x, TOP + 0.045, 0.06));
  for (let k = 0; k < 5; k++) g.add(ball(0.013, c, x + Math.sin(k * 1.26) * 0.02, TOP + 0.062, 0.06 + Math.cos(k * 1.26) * 0.02));
});
const bread = (g: THREE.Group) => { for (let i = 0; i < 6; i++) for (const z of [0.02, 0.09]) { const b = ball(0.03, i % 2 ? 0xc98a45 : 0xdba560, (i - 2.5) * 0.068, TOP + 0.014, z); b.scale.set(0.85, 0.6, 1.1); g.add(b); } };
const pots = (g: THREE.Group) => [0x3f7f8c, 0xd9a441, 0xb5563f, 0x5b8a5f, 0xe8e2d2].forEach((c, i) => g.add(cylinder(0.022, 0.03 + (i % 3) * 0.012, c, (i - 2) * 0.082, TOP, 0.04, 12), cylinder(0.016, 0.02, c, (i - 2) * 0.082 + 0.03, TOP, 0.11, 12)));
const grill = (g: THREE.Group) => {
  g.add(box(0.2, 0.03, 0.12, BLACK, -0.09, TOP, 0.055, 0.004), box(0.18, 0.004, 0.1, 0xff7a33, -0.09, TOP + 0.03, 0.055, 0, glow(0xff5a1c)));
  for (let i = 0; i < 5; i++) { const s = ball(0.012, 0x9a4a2c, -0.16 + i * 0.035, TOP + 0.042, 0.055); s.scale.z = 3; g.add(s); }
  g.add(cylinder(0.045, 0.05, STEEL, 0.12, TOP, 0.055, 16), cylinder(0.038, 0.052, 0xe0b04a, 0.12, TOP, 0.055, 16));
};
const cups = (g: THREE.Group) => { g.add(cylinder(0.05, 0.085, 0xb06a3c, -0.12, TOP, 0.05, 16), cylinder(0.052, 0.012, 0xd9a441, -0.12, TOP + 0.085, 0.05, 16)); for (let i = 0; i < 6; i++) g.add(cylinder(0.012, 0.03, i % 2 ? 0xc2453b : CREAM, 0.0 + (i % 3) * 0.05, TOP, 0.03 + Math.floor(i / 3) * 0.05, 10)); };
const sweets = (g: THREE.Group) => [0xf29ac0, 0x9fd3e8, 0xf7d774, 0xf29ac0, 0x9fd3e8].forEach((c, i) => g.add(cylinder(0.004, 0.06, CREAM, (i - 2) * 0.08, TOP, 0.06, 6), ball(0.03, c, (i - 2) * 0.08, TOP + 0.08, 0.06)));

// A pole with a flag, and lights from its top to the next: points round the square.
export function lights(points: readonly (readonly [number, number])[], high = 0.62, closed = true): THREE.Group {
  const g = group(), colors = [0xe45b4f, 0xf2c14e, 0x4f9d8f, 0x5b86c4];
  points.forEach(([x, z], i) => {
    g.add(cylinder(0.011, high, CREAM, x, 0, z, 8), ball(0.017, 0xd9a441, x, high, z));
    const next = points[(i + 1) % points.length]!;
    if (!closed && i === points.length - 1) return;
    const n = 12;
    for (let k = 1; k <= n; k++) {
      const at = (u: number): [number, number, number] => [x + (next[0] - x) * u, high - 0.01 - 0.3 * u * (1 - u), z + (next[1] - z) * u], p = at((k - 0.5) / n);
      g.add(pole(at((k - 1) / n), at(k / n), 0.0025, DARK));
      if (k % 2) g.add(ball(0.013, BULB, p[0], p[1] - 0.012, p[2], glow(BULB)));
      else { const f = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.04, 3), new THREE.MeshStandardMaterial({ color: colors[(k / 2 + i) % 4]!, side: THREE.DoubleSide })); f.scale.z = 0.2; f.rotation.set(Math.PI, Math.atan2(next[0] - x, next[1] - z) + Math.PI / 2, 0, 'YXZ'); f.position.set(p[0], p[1] - 0.02, p[2]); g.add(f); }
    }
  });
  return g;
}

// ---- The stage: a deck with stairs, four towers of truss, a roof, a wall of screens behind the band, loudspeakers and lamps.
function truss(a: readonly [number, number, number], b: readonly [number, number, number], r = 0.03): THREE.Group {
  const g = group(), from = new THREE.Vector3(...a), way = new THREE.Vector3(...b).sub(from), long = way.length(), n = Math.round(long / (r * 3));
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize()), corner = (i: number, u: number): [number, number, number] => { const v = new THREE.Vector3([-r, r, r, -r][i % 4]!, u * long, [-r, -r, r, r][i % 4]!).applyQuaternion(q).add(from); return [v.x, v.y, v.z]; };
  for (let i = 0; i < 4; i++) {
    g.add(pole(corner(i, 0), corner(i, 1), 0.006, STEEL));
    for (let k = 0; k < n; k++) g.add(pole(corner(i + k % 2, k / n), corner(i + 1 - k % 2, (k + 1) / n), 0.0035, STEEL));
  }
  return g;
}
function speakers(x: number, z: number): THREE.Group {
  const g = group();
  for (let k = 0; k < 7; k++) { const s = box(0.13, 0.055, 0.08, BLACK, x, 1.0 - k * 0.06, z + 0.03 - k * k * 0.0016, 0.004); s.rotation.x = k * 0.05; g.add(s, box(0.11, 0.035, 0.004, 0x4a4f5a, x, 1.01 - k * 0.06, z + 0.073 - k * k * 0.0016, 0)); }
  return g;
}
function drums(): THREE.Group {
  const g = group(box(0.44, 0.06, 0.3, CLOTH, 0, 0, 0, 0.004)), red = 0xc4473a;
  const kick = cylinder(0.055, 0.07, red, 0, 0.115, 0.08, 20); kick.rotation.x = Math.PI / 2; const skin = cylinder(0.05, 0.004, CREAM, 0, 0.115, 0.15, 20); skin.rotation.x = Math.PI / 2;
  g.add(kick, skin);
  for (const [x, y, z, r] of [[-0.05, 0.18, 0.08, 0.03], [0.05, 0.18, 0.08, 0.03], [0.12, 0.09, 0.02, 0.042], [-0.12, 0.12, 0.02, 0.035]] as const) g.add(cylinder(r, 0.05, red, x, y, z, 16), cylinder(r - 0.003, 0.052, CREAM, x, y, z, 16));
  for (const [x, z] of [[-0.16, 0.1], [0.17, 0.08]] as const) g.add(cylinder(0.004, 0.19, STEEL, x, 0.06, z, 6), cylinder(0.045, 0.004, 0xe0b84a, x, 0.25, z, 18));
  return g;
}
// In layers, so the band can stand between them (shared/city/concert.ts): the deck, what is before the band, what is
// behind it, the roof, and what they play on.
type Layer = 'deck' | 'fore' | 'rear' | 'roof' | 'gear';
export function stage(): Record<Layer, THREE.Group> {
  const { wide: w, deep: d, deck, high } = STAGE, fore = group(), rear = group(), roof = group(), gear = group(), g = group(box(w, deck, d, CLOTH, 0, 0, 0, 0.006), box(w + 0.02, 0.014, d + 0.02, 0x545a66, 0, deck - 0.012, 0, 0.006));
  // A walkway out to the people, and stairs at the sides.
  g.add(box(0.26, deck, 0.5, CLOTH, 0, 0, d / 2 + 0.24, 0.006), box(0.28, 0.014, 0.52, 0x545a66, 0, deck - 0.012, d / 2 + 0.24, 0.006), box(0.012, 0.012, 0.5, BULB, -0.135, deck, d / 2 + 0.24, 0, glow(BULB)), box(0.012, 0.012, 0.5, BULB, 0.135, deck, d / 2 + 0.24, 0, glow(BULB)));
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) g.add(box(0.05, deck - k * 0.05, 0.2, 0x545a66, s * (w / 2 + 0.03 + k * 0.045), 0, -d / 4, 0));
  const X = w / 2 - 0.05, Z = d / 2 - 0.05;
  for (const [part, z] of [[rear, -Z], [fore, Z]] as const) { for (const x of [-X, X]) part.add(truss([x, deck, z], [x, high, z])); part.add(truss([-X, high, z], [X, high, z])); }
  for (const x of [-X, X]) roof.add(truss([x, high, -Z], [x, high, Z]));
  // The roof: a bent sheet, light above and dark below.
  const n = 16, bend = (x: number) => high + 0.05 + 0.2 * Math.cos(x / (w / 2 + 0.12) * Math.PI / 2);
  for (let i = 0; i < n; i++) { const from = -w / 2 - 0.12 + i * (w + 0.24) / n, to = from + (w + 0.24) / n, s = box(Math.hypot(to - from, bend(to) - bend(from)) + 0.004, 0.02, d - 0.04, i === 0 || i === n - 1 ? 0xd65b4a : 0x3b4252, (from + to) / 2, (bend(from) + bend(to)) / 2, -0.06, 0); s.rotation.z = Math.atan2(bend(to) - bend(from), to - from); const edge = s.clone(); edge.material = new THREE.MeshStandardMaterial({ color: 0xd65b4a }); edge.scale.set(1, 1.6, 0.04); edge.position.z += (d - 0.04) / 2; roof.add(s, edge); }
  // The wall of screens, a picture of a sunset in tall stripes; its back is plain.
  rear.add(box(w - 0.3, 0.72, 0.05, BLACK, 0, deck + 0.12, -Z + 0.06, 0.004));
  const tones = [0x3b2a7a, 0x6a2f94, 0xa5359a, 0xe0487f, 0xf57a4d, 0xfbb34a];
  for (let i = 0; i < 17; i++) for (let k = 0; k < 6; k++) { const c = tones[Math.max(0, Math.min(5, Math.round(k + 1.6 * Math.sin(i * 0.75))))]!; rear.add(box(0.094, 0.108, 0.006, c, (i - 8) * 0.099, deck + 0.14 + k * 0.114, -Z + 0.088, 0, glow(c))); }
  for (const s of [-1, 1]) {
    fore.add(speakers(s * (w / 2 + 0.12), Z), pole([s * X, high, Z], [s * (w / 2 + 0.14), high - 0.02, Z], 0.008, STEEL), pole([s * (w / 2 + 0.12), high, Z], [s * (w / 2 + 0.12), 1.04, Z + 0.03], 0.004, STEEL));
    for (let k = 0; k < 2; k++) fore.add(box(0.15, 0.11, 0.12, BLACK, s * (w / 2 + 0.12), k * 0.115, Z, 0.004), box(0.12, 0.08, 0.004, 0x4a4f5a, s * (w / 2 + 0.12), 0.015 + k * 0.115, Z + 0.062, 0));
    g.add(box(0.16, 0.13, 0.08, BLACK, s * 0.42, deck, -0.14, 0.004), box(0.13, 0.1, 0.004, 0x5a606c, s * 0.42, deck + 0.015, -0.098, 0)); // amplifiers
  }
  for (let i = 0; i < 7; i++) { const x = (i - 3) * 0.28; fore.add(box(0.05, 0.05, 0.05, BLACK, x, high - 0.1, Z, 0.004), cylinder(0.02, 0.012, 0xfff0c4, x, high - 0.112, Z, 12, glow(0xfff0c4))); }
  const kit = drums(); kit.position.set(0, deck, -0.12); gear.add(kit);
  for (const [x, z] of [[-0.42, 0.18], [0, 0.26], [0.42, 0.18]] as const) gear.add(cylinder(0.004, 0.17, STEEL, x, deck, z, 6), ball(0.011, BLACK, x, deck + 0.175, z), box(0.1, 0.03, 0.05, BLACK, x, deck, z + 0.09, 0.004));
  gear.add(box(0.2, 0.018, 0.07, CREAM, 0.68, deck + 0.1, 0.05, 0.003), box(0.2, 0.014, 0.075, BLACK, 0.68, deck + 0.088, 0.045, 0.003), cylinder(0.005, 0.09, STEEL, 0.61, deck, 0.05, 6), cylinder(0.005, 0.09, STEEL, 0.75, deck, 0.05, 6)); // a keyboard
  return { deck: g, fore, rear, roof, gear };
}
// Where the sound and the lights are run from, out in the crowd.
export const desk = (): THREE.Group => group(box(0.34, 0.05, 0.26, CLOTH, 0, 0, 0, 0.004), box(0.28, 0.07, 0.08, BLACK, 0, 0.05, 0.07, 0.004), ...[-1, 1].flatMap(x => [-1, 1].map(z => cylinder(0.008, 0.34, STEEL, x * 0.16, 0, z * 0.12, 6))), box(0.38, 0.02, 0.3, CREAM, 0, 0.34, 0, 0.006));

// The festival ground, 8 x 6: trodden gravel with a rope round it, and an arch over the way in.
function fairGround(): THREE.Group {
  const g = group(box(7.9, 0.02, 5.9, 0xd6c8a6, 0, 0, 0, 0.35)), rope = 0xc85a48;
  for (const [x, z, w, d] of [[-1.2, 0.4, 3.4, 2.6], [2.1, -0.7, 2.6, 2.2], [0.6, 1.9, 2.8, 1.1], [-2.6, -1.8, 1.8, 1.3]] as const) g.add(box(w, 0.0215, d, 0xcdbd98, x, 0, z, 0.5));
  const post = (x: number, z: number) => g.add(cylinder(0.018, 0.17, CREAM, x, 0.02, z, 8), ball(0.024, rope, x, 0.2, z));
  const line = (x0: number, z0: number, x1: number, z1: number) => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.62); for (let i = 0; i <= n; i++) { const at = (k: number) => [x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n] as const, [x, z] = at(i); post(x, z); if (i < n) { const [p, q] = at(i + 0.5), [u, v] = at(i + 1); g.add(pole([x, 0.17, z], [p, 0.125, q], 0.008, rope), pole([p, 0.125, q], [u, 0.17, v], 0.008, rope)); } } };
  line(-0.62, 2.9, -3.88, 2.9); line(-3.88, 2.9, -3.88, -2.9); line(-3.88, -2.9, 3.88, -2.9); line(3.88, -2.9, 3.88, 2.9); line(3.88, 2.9, 0.62, 2.9);
  for (const s of [-1, 1]) g.add(cylinder(0.04, 0.82, 0x2f7d74, s * 0.62, 0, 2.9, 12), ball(0.055, 0xf2c14e, s * 0.62, 0.86, 2.9));
  g.add(box(1.3, 0.2, 0.05, 0x2f7d74, 0, 0.58, 2.9, 0.01), box(1.18, 0.12, 0.056, CREAM, 0, 0.62, 2.9, 0.01));
  for (let i = 0; i < 7; i++) g.add(box(0.09, 0.07, 0.062, [0xe45b4f, 0xf2c14e, 0x4f9d8f, 0x5b86c4][i % 4]!, (i - 3) * 0.155, 0.645, 2.9, 0.004));
  return g;
}
function table(): THREE.Group {
  const g = group(cylinder(0.2, 0.018, 0xd8b483, 0, 0.17, 0, 20), cylinder(0.02, 0.62, CREAM, 0, 0, 0, 8));
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2, x = Math.cos(a) * 0.32, z = Math.sin(a) * 0.32; g.add(cylinder(0.055, 0.015, WOOD, x, 0.1, z, 12), cylinder(0.012, 0.1, DARK, x, 0, z, 6)); }
  for (let i = 0; i < 8; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.13, 3, 1, true, i * Math.PI / 4, Math.PI / 4), new THREE.MeshStandardMaterial({ color: i % 2 ? CREAM : 0xe0604f, side: THREE.DoubleSide, roughness: 0.85 })); c.position.y = 0.62; g.add(c); }
  return g;
}
function loos(): THREE.Group {
  const g = group();
  for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.3; g.add(box(0.27, 0.5, 0.28, 0x3f78a8, x, 0, 0, 0.01), box(0.19, 0.4, 0.01, 0x5b96c6, x, 0.03, 0.142, 0.004), box(0.29, 0.03, 0.3, CREAM, x, 0.5, 0, 0.01), box(0.03, 0.03, 0.012, CREAM, x + 0.06, 0.24, 0.148, 0)); }
  return g;
}
function greatTree(): THREE.Group {
  const g = group(cylinder(0.42, 0.1, 0xa5523d, 0, 0, 0, 24), cylinder(0.08, 0.3, DARK, 0, 0.1, 0, 10)), tones = [0xe45b4f, 0xf2c14e, 0x5b86c4, 0xf5eedd];
  for (let k = 0; k < 6; k++) {
    const r = 0.62 - k * 0.095, y = 0.32 + k * 0.29, c = new THREE.Mesh(new THREE.ConeGeometry(r, 0.52, 22), new THREE.MeshStandardMaterial({ color: k % 2 ? 0x2f6e4a : 0x2a6343, roughness: 0.95 })); c.position.y = y + 0.26; g.add(c);
    for (let i = 0; i < 11 - k; i++) { const a = i / (11 - k) * Math.PI * 2 + k * 0.7; g.add(ball(0.03, tones[(i + k) % 4]!, Math.cos(a) * r * 0.93, y + 0.05, Math.sin(a) * r * 0.93, glow(tones[(i + k) % 4]!)), ball(0.014, BULB, Math.cos(a + 0.3) * r * 0.72, y + 0.17, Math.sin(a + 0.3) * r * 0.72, glow(BULB))); }
  }
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), new THREE.MeshStandardMaterial({ color: 0xffd34a, ...glow(0xffd34a) })); star.position.y = 2.37; star.scale.z = 0.5; g.add(star);
  return g;
}

// ---- Before a cinema while a film is on: a red carpet between ropes, and a board over it (shared/city/films.ts).
function filmFront(design: string): THREE.Group {
  const { board: [x, y, z], posts, carpet: [cx, from, to], steps = [] } = FRONTS[design]!, { w, h, deep } = BOARD, g = group(), gold = 0xf2ac3e, long = to - from;
  const floor = (at: number) => steps.find(s => at <= s[0])?.[1] ?? 0; let a = from;
  for (const end of [...steps.map(s => s[0]), to]) {
    const part = end - a, y0 = floor(a + part / 2) + 0.012; if (part < 0.02) break;
    g.add(box(0.36, 0.03, part + (y0 > 0.02 ? 0.008 : 0), 0xc2323a, cx, y0, a + part / 2, 0.004), box(0.4, 0.024, part, gold, cx, y0, a + part / 2, 0.004));
    if (y0 > 0.02) g.add(box(0.36, 0.07, 0.012, 0xc2323a, cx, y0 - 0.05, end + 0.004, 0)); // down the front of the step
    a = end;
  }
  const n = Math.max(2, Math.round(long / 0.2));
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const a = from + 0.06 + i * (long - 0.12) / (n - 1), px = cx + s * 0.25, up = floor(a); g.add(cylinder(0.011, 0.15, gold, px, up + 0.012, a, 8), ball(0.017, gold, px, up + 0.17, a));
    if (i) { const b = a - (long - 0.12) / (n - 1), m = (a + b) / 2, low = (up + floor(b)) / 2 + 0.115; g.add(pole([px, floor(b) + 0.145, b], [px, low, m], 0.008, 0xc2323a), pole([px, low, m], [px, up + 0.145, a], 0.008, 0xc2323a)); }
  }
  if (posts) for (const s of [-1, 1]) g.add(box(0.05, y + h, 0.05, gold, x + s * (w / 2 - 0.06), 0, z - 0.03, 0.004), box(0.11, 0.05, 0.11, BLACK, x + s * (w / 2 - 0.06), 0, z - 0.03, 0.004));
  else for (const s of [-1, 1]) g.add(box(0.04, 0.06, 0.05, BLACK, x + s * w * 0.35, y - 0.05, z, 0));
  g.add(box(w + 0.06, h + 0.06, deep, gold, x, y - 0.03, z, 0.004), box(w - 0.06, h - 0.06, deep + 0.012, 0x7a1f2b, x, y + 0.03, z, 0));
  sign(g, 'NOW SHOWING', x, y + 0.07, z + deep / 2 - 0.012, 0.095, 0x7a1f2b, 0xfff2b0);
  return g;
}

export const STALLS: Record<string, () => THREE.Group> = {
  'stall-fruit': () => stall(0xd65b4a, crates([0xd8433a, 0xf0a13a, 0x8cb84a, 0xf2d24b])), 'stall-greens': () => stall(0x4f8f5b, crates([0x6fa04a, 0xe07b35, 0x8a4b7d, 0xc9d6a0], 0.018)),
  'stall-flowers': () => stall(0xc65c86, flowers), 'stall-bread': () => stall(0xd99a3d, bread), 'stall-pots': () => stall(0x3f7f9c, pots),
  'stall-grill': () => stall(0xc4473a, grill), 'stall-drinks': () => stall(0x3f8f86, cups), 'stall-sweets': () => stall(0xe58bb0, sweets),
};
Object.assign(MADE, STALLS, Object.fromEntries(Object.keys(FRONTS).map(d => ['film-' + d, () => filmFront(d)])), {
  'fair-ground': fairGround, 'fair-table': table, 'fair-loos': loos, 'fair-tree': greatTree,
  'fair-lights': () => lights(FAIR_POLES, 0.95), 'fair-lights-across': () => group(lights(FAIR_POLES, 0.95), ...[-1.25, 1.25].map(x => lights([[x, -2.75], [x, 2.75]], 0.95, false))),
  'concert-stage': () => group(...Object.values(stage())), ...Object.fromEntries((['deck', 'fore', 'rear', 'roof', 'gear'] as const).map(k => ['concert-' + k, () => stage()[k]])), 'concert-desk': desk });
