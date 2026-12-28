// The three stadiums, built from their plan (shared/city/stands.ts): a pitch that lies inside its stands, rows of
// seats with stairs between them, and round it what makes each its own. In road cells.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bendOf, BLOCKS, BOWLS, DIAMOND, homeOf, outOf, PARK, rimOf, SECTORS, seatsOf, STAIR, treadOf, YARD } from '../../shared/city/stands.ts';
import { LAMPS } from '../../shared/city/crowds.ts';
import { LIGHT, sign } from './details.ts';
import { box, cylinder, floodlight, group, MADE } from './made.ts';
import { chalk, copper, glass, ink, plot, sand, slate } from './scale.ts';
import { tree } from './styles.ts';
import { of, PITCH } from './surfaces.ts';

const GRASS = 0x4f9a55, STRIPE = 0x5ea95c, CONCRETE = 0xc9ccc4, RISER = 0xaeb3ae, STEP = 0xe8e6da;
const PARKED = [0x2f6b52, 0x37795d], BRICK = 0xa5523d, DIRT = 0xc08a5a, TRACK = 0xb47d50, ROOF = 0x2e6a5a; // of the ballpark
const HOME = [0xc8503f, 0xd86a4e], AWAY = [0x3d6ea8, 0x4f82ba], PLAIN = 0xf0ead9, SCREEN = 0x1d2b3c; // not the ink of windows: its back stays dark at night

// The grass round a playing field, where the snow is pushed to: more of it lies there than on the field.
const edge = (w: number, d: number, wide: number, y: number) => group(...[-1, 1].flatMap(s => [box(w, 0.005, wide, GRASS, 0, y, s * (d - wide) / 2, 0), box(wide, 0.005, d - wide * 2, GRASS, s * (w - wide) / 2, y, 0, 0)]));
function pitchOf(design: string, rim: number): THREE.Group {
  const { pitch: { w, d, up } } = BOWLS[design]!, g = group(box(w + rim, up, d + rim, GRASS)), a = w / 2 - 0.09, b = d / 2 - 0.09, line = (x: number, z: number, long: number, deep: number) => g.add(box(long, 0.012, deep, chalk, x, up, z));
  for (let i = 0; i < 10; i += 2) g.add(box(w / 10, 0.004, d, STRIPE, (i + 0.5) * w / 10 - w / 2, up));
  g.add(cylinder(d * 0.155, 0.01, chalk, 0, up, 0, 40), cylinder(d * 0.155 - 0.02, 0.0115, GRASS, 0, up, 0, 40));
  line(0, 0, 0.02, b * 2);
  for (const s of [-1, 1]) {
    line(0, s * b, a * 2, 0.02); line(s * a, 0, 0.02, b * 2 + 0.02);
    const deep = w * 0.13, high = d * 0.27;
    line(s * (a - deep), 0, 0.02, high * 2); for (const z of [-high, high]) line(s * (a - deep / 2), z, deep, 0.02);
    // The goal: two posts, a bar, and its net.
    const mouth = d * 0.075, x = s * (a + 0.02);
    for (const z of [-mouth, mouth]) g.add(box(0.018, 0.17, 0.018, 0xffffff, x, up, z));
    g.add(box(0.018, 0.018, mouth * 2 + 0.018, 0xffffff, x, up + 0.17), box(0.008, 0.16, mouth * 2, 0xdfe6e6, x + s * 0.07, up), box(0.07, 0.008, mouth * 2, 0xdfe6e6, x + s * 0.035, up + 0.17));
  }
  return group(of(PITCH, g), edge(w + rim, d + rim, 0.075 + rim / 2, up));
}

// Every seat, what one sits on and its back. Thousands of them: one mesh for each colour.
function seats(design: string): THREE.Group {
  const g = group(), by = new Map<number, THREE.BufferGeometry[]>(), b = BOWLS[design]!, upper = b.tier?.from ?? b.rows;
  for (const s of seatsOf(design)) {
    const paint = b.shape === 'park' ? PARKED[s.row % 2]! : s.away ? AWAY[s.row % 2]! : s.row === 3 || s.row === upper + 3 ? PLAIN : HOME[s.row % 2]!, list = by.get(paint) ?? by.set(paint, []).get(paint)!;
    for (const [w, h, d, y, z] of [[0.06, 0.02, 0.036, 0.024, 0], [0.06, 0.05, 0.01, 0.05, -0.02]] as const) list.push(new THREE.BoxGeometry(w, h, d).translate(0, y, z).rotateY(s.face).translate(s.x, s.up, s.z));
  }
  for (const [paint, list] of by) { const m = new THREE.Mesh(mergeGeometries(list), new THREE.MeshStandardMaterial({ color: paint, roughness: 0.9 })); m.name = 'seats'; g.add(m); }
  return g;
}

// A way in: a wide porch with its doors open, a lit sign over them, and ticket gates. From the wall out, along +z.
// deep: how much land there is for it.
function gate(from: number, deep = DEEP): THREE.Group {
  const g = porch(0);
  g.scale.z = deep / DEEP;
  g.position.z = from;
  return group(g);
}
const DEEP = 0.61, HALF = 0.81; // of a gate: how deep it is, and half its width
function porch(from: number): THREE.Group {
  const g = group(box(1.5, 0.74, 0.34, chalk, 0, 0, from + 0.12), box(1.62, 0.06, 0.62, copper, 0, 0.6, from + 0.3));
  sign(g, 'STADIUM', 0, 0.67, from + 0.33, 0.115, 0xc8503f, LIGHT); // its letters shine at night
  g.add(box(1.36, 0.016, 0.05, LIGHT, 0, 0.586, from + 0.5, 0)); // a row of lamps under the roof
  for (let i = -2; i <= 2; i++) g.add(box(0.2, 0.46, 0.02, SCREEN, i * 0.27, 0, from + 0.29), box(0.18, 0.1, 0.026, LIGHT, i * 0.27, 0.34, from + 0.29, 0)); // the hall behind the doors is lit
  for (let i = -3; i <= 3; i++) g.add(box(0.045, 0.14, 0.16, i % 3 ? slate : copper, i * 0.27 - (i ? Math.sign(i) * 0.135 : 0), 0, from + 0.5));
  for (const s of [-1, 1]) g.add(box(0.05, 0.6, 0.05, slate, s * 0.74, 0, from + 0.56));
  return g;
}

function round(design: 'oval' | 'grounds0', g: THREE.Group): THREE.Group {
  const b = BOWLS[design]!;
  if (b.shape !== 'oval') return g;
  const { out, high } = rimOf(b);
  const under = cylinder(b.inner + 0.02, 0.05, 0x3f8450, 0, 0, 0, 64), bowl = group(under), N = 64;
  for (let i = 0; i < N; i++) {
    const at = i * Math.PI * 2 / N, stair = i % (N / SECTORS) === 0, entry = stair && i % 16 === 0, part = group();
    for (let row = 0; row < b.rows; row++) {
      const r = b.inner + outOf(b, row) + b.deep / 2;
      part.add(box(wide(r + b.deep / 2), treadOf(b, row), b.deep, row % 2 ? CONCRETE : RISER, 0, 0, r));
      if (stair) part.add(box(STAIR * 0.8, treadOf(b, row) + b.rise / 2, b.deep * 0.6, STEP, 0, 0, r + b.deep * 0.2));
    }
    // Between the tiers: a walkway, the front of the upper one, and dark ways out under it.
    if (b.tier) { const r = b.inner + b.tier.from * b.deep + b.tier.gap / 2, h = treadOf(b, b.tier.from - 1), front = treadOf(b, b.tier.from); part.add(box(wide(r + 0.05), h, b.tier.gap, STEP, 0, 0, r), box(wide(r + 0.05), 0.045, 0.02, chalk, 0, front - 0.01, r + b.tier.gap / 2)); if (i % 4 === 2) part.add(box(0.15, front - h - 0.03, 0.02, ink, 0, h, r + b.tier.gap / 2)); }
    // Its wall and pillars go up and down with the roof, and every piece of roof slopes on to the next.
    const top = high(at), roof = group(box(wide(out + 0.15), 0.09, 0.4, i % 4 ? chalk : 0xb3d8d5, 0, 0, out - 0.05));
    roof.position.y = top; roof.rotation.z = Math.atan((high(at + 0.05) - high(at - 0.05)) / 0.1 / out);
    part.add(box(wide(out + 0.06), top - 0.03, 0.08, entry ? ink : glass, 0, 0, out + 0.03), box(0.061, top + 0.02, 0.14, chalk, 0, 0, out + 0.08), roof);
    if (i % 16 === 8) part.add(gate(out + 0.08));
    part.rotation.y = at;
    bowl.add(part);
  }
  bowl.scale.x = b.wide;
  g.add(bowl, pitchOf(design, 0), seats(design));
  return g;
}
const wide = (r: number) => r * Math.PI * 2 / 64 * 1.04;

function rows(g: THREE.Group, design: string): void {
  const b = BOWLS[design]!;
  if (b.shape === 'oval') return;
  const corner = b.shape === 'box', cuts = Array.from({ length: BLOCKS - 1 }, (_, i) => (i + 1) / BLOCKS * 2 - 1);
  // One step round the pitch: how far out it begins, how deep it is, and how high.
  const round = (out: number, deep: number, h: number, color: number, y = 0) => {
    const z = b.z + out + deep / 2, x = b.x + out + deep / 2;
    for (const s of [-1, 1]) { g.add(box((corner ? x + deep / 2 : b.x) * 2, h, deep, color, 0, y, s * z)); if (corner) g.add(box(deep, h, (z - deep / 2) * 2, color, s * x, y)); }
  };
  const cut = (out: number, deep: number, h: number, wide: number, color: number, y = 0, which = cuts) => {
    for (const s of [-1, 1]) for (const u of which) { g.add(box(wide, h, deep, color, u * (corner ? b.x + out : b.x), y, s * (b.z + out + deep / 2))); if (corner) g.add(box(deep, h, wide, color, s * (b.x + out + deep / 2), y, u * (b.z + out))); }
  };
  for (let row = 0; row < b.rows; row++) {
    round(outOf(b, row), b.deep, treadOf(b, row), row % 2 ? CONCRETE : RISER);
    cut(outOf(b, row) + b.deep * 0.4, b.deep * 0.6, treadOf(b, row) + b.rise / 2, STAIR * 0.8, STEP);
  }
  if (b.tier) {
    const out = b.tier.from * b.deep, h = treadOf(b, b.tier.from - 1), front = treadOf(b, b.tier.from);
    round(out, b.tier.gap, h, STEP);
    round(out + b.tier.gap - 0.01, 0.02, 0.045, chalk, front - 0.01);
    cut(out + b.tier.gap - 0.015, 0.02, front - h - 0.03, 0.16, ink, h, cuts.map(u => u + 1 / BLOCKS));
  }
  g.add(seats(design));
}

// Pillars stop over a gate. And a thing that looks to the front, turned to another side: 1 is +x.
const pillarFrom = (along: number): number => (Math.abs(along) < HALF ? 0.92 : 0);
const turned = (g: THREE.Group, quarters: number): THREE.Group => { g.rotation.y = quarters * Math.PI / 2; return g; };

// A field for American football: end zones in the colours of both sides, a line every five yards, hash marks, numbers,
// and the yellow goalposts.
const LIT = ['1110111', '0010010', '1011101', '1011011', '0111010', '1101011'] as const; // the digits 0 to 5: top, left and right above, middle, left and right below, bottom
function gridiron(): THREE.Group {
  const { pitch: { w, d, up } } = BOWLS.scaleStadium!, g = group(box(w + 0.3, up, d + 0.3, GRASS)), half = 26.65 * YARD, y = up + 0.002;
  const mark = (x: number, z: number, long: number, deep: number, color: number = 0xffffff, high = 0.007) => g.add(box(long, high, deep, color, x, y, z, 0));
  for (let i = -5; i < 5; i += 2) mark((i + 0.5) * 10 * YARD, 0, 10 * YARD, half * 2, STRIPE, 0.003);
  for (const s of [-1, 1]) {
    mark(s * 55 * YARD, 0, 10 * YARD, half * 2, s < 0 ? HOME[0]! : AWAY[0]!, 0.005);
    for (let i = -4; i <= 4; i++) mark(s * 55 * YARD, i * 0.21, 0.13, 0.05, i % 2 ? PLAIN : 0xffffff, 0.007);
    mark(0, s * (half + 0.03), 120 * YARD + 0.12, 0.06); mark(s * (60 * YARD + 0.03), 0, 0.06, half * 2 + 0.12); mark(s * 50 * YARD, 0, 0.026, half * 2);
    // The posts: one foot behind the line, a bar, and two uprights.
    const gold = 0xf5cc3a, x = s * (60 * YARD + 0.1);
    g.add(cylinder(0.022, 0.2, gold, x, up, 0, 10), box(0.03, 0.03, 0.29, gold, x, up + 0.19));
    for (const z of [-1, 1]) g.add(cylinder(0.012, 0.52, gold, x, up + 0.2, z * 0.135, 8));
  }
  for (let i = -9; i <= 9; i++) mark(i * 5 * YARD, 0, i % 2 ? 0.01 : 0.016, half * 2);
  for (let i = -49; i <= 49; i++) if (i % 5) for (const z of [-half + 0.04, -3.1 * YARD, 3.1 * YARD, half - 0.04]) mark(i * YARD, z, 0.008, 0.035);
  const digit = (n: number, x: number, z: number, turn: number) => { // about three yards high
    const W = 0.05, H = 0.1, T = 0.015;
    [[0, -H / 2, W, T], [-W / 2, -H / 4, T, H / 2], [W / 2, -H / 4, T, H / 2], [0, 0, W, T], [-W / 2, H / 4, T, H / 2], [W / 2, H / 4, T, H / 2], [0, H / 2, W, T]].forEach(([a, b, c, e], i) => { if (LIT[n]![i] === '1') mark(x + a! * turn, z + b! * turn, c! + (i % 3 ? 0 : T), e! + (i % 3 ? T : 0)); });
  };
  for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) { const x = i * 10 * YARD; digit(5 - Math.abs(i), x - s * 0.05, s * half * 0.68, s); digit(0, x + s * 0.05, s * half * 0.68, s); }
  g.add(cylinder(0.17, 0.008, HOME[0]!, 0, y + 0.002, 0, 32), cylinder(0.12, 0.009, PLAIN, 0, y + 0.002, 0, 5));
  return group(of(PITCH, g), edge(w + 0.3, d + 0.3, 0.2, up));
}

function openPitch(): THREE.Group {
  const g = plot(8, 6);
  g.add(box(7.52, 0.42, 5.54, slate), gridiron());
  rows(g, 'scaleStadium');
  for (const [x, y, z] of LAMPS.scaleStadium!.at) if (y < 2) g.add(box(0.5, 0.05, 0.05, 0xfff3c4, x, y - 0.02, z, 0.005, { emissive: 0xfff3c4, emissiveIntensity: 0.5 }));
  for (const s of [-1, 1]) {
    g.add(box(7.5, 1.62, 0.09, chalk, 0, 0, s * 2.74), box(0.09, 1.62, 5.54, chalk, s * 3.74, 0), box(7.62, 0.08, 0.5, 0xc2d3d9, 0, 1.78, s * 2.6));
    for (let i = -8; i <= 8; i++) { const y = pillarFrom(i * 0.42); g.add(box(0.075, 1.78 - y, 0.17, slate, i * 0.42, y, s * 2.79)); }
    for (let i = -6; i <= 6; i++) { const y = pillarFrom(i * 0.42); g.add(box(0.17, 1.68 - y, 0.075, slate, s * 3.79, y, i * 0.42)); }
    // Windows between the pillars, on two floors; none where a gate is.
    const pane = (along: number, side: boolean) => { for (const [y, h] of [[0.28, 0.42], [0.98, 0.5]] as const) if (y > 0.9 || Math.abs(along) > HALF + 0.15) g.add(side ? box(0.02, h, 0.24, glass, s * 3.79, y, along, 0) : box(0.24, h, 0.02, glass, along, y, s * 2.79, 0)); };
    for (let i = -8; i < 8; i++) pane((i + 0.5) * 0.42, false);
    for (let i = -6; i < 6; i++) pane((i + 0.5) * 0.42, true);
    for (const z of [-2.68, 2.68]) {
      const lamp = floodlight(0, 0, 0.65);
      lamp.scale.setScalar(3.85);
      lamp.position.set(s * 3.64, 0, z);
      lamp.rotation.y = Math.atan2(-s * 3.64, -z);
      g.add(lamp);
    }
    g.add(turned(gate(2.79, 0.2), s > 0 ? 0 : 2), turned(gate(3.79, 0.2), s));
  }
  return g;
}

function grandstands(): THREE.Group {
  const g = plot(7, 5);
  g.add(box(5.6, 0.02, 2.5, 0x3f8450), pitchOf('stands', 0.1));
  rows(g, 'stands');
  for (const s of [-1, 1]) {
    g.add(box(5.88, 1.25, 0.06, sand, 0, 0, s * 2.27), box(6.02, 0.1, 0.56, slate, 0, 1.36, s * 2.14));
    for (let i = -5; i <= 5; i++) { const y = pillarFrom(0.55 * i); g.add(box(0.09, 1.36 - y, 0.11, ink, 0.55 * i, y, s * 2.36)); }
    g.add(turned(gate(2.3, 0.19), s > 0 ? 0 : 2));
    // The open ends: a fence from stand to stand, with a gate in one and the big screen over the other.
    for (const z of [-1, 1]) { g.add(box(0.03, 0.03, 1.4, chalk, s * 2.98, 0.27, z * 1.5)); for (let i = 0; i < 12; i++) g.add(box(0.02, 0.28, 0.02, slate, s * 2.98, 0, z * (0.82 + i * 0.124))); }
  }
  g.add(turned(gate(2.95, 0.5), 1), box(0.02, 0.46, 1.3, SCREEN, 2.89, 0));
  for (let i = -3; i <= 3; i++) if (i) g.add(box(0.16, 0.14, 0.045, i % 3 ? slate : copper, -2.98, 0, i * 0.25)); // and ticket gates under the screen
  g.add(box(0.1, 0.75, 1.46, SCREEN, -3.16, 0.58));
  for (const z of [-0.56, 0.56]) g.add(box(0.07, 0.62, 0.07, slate, -3.16, 0, z));
  return g;
}

Object.assign(MADE, { oval: () => round('oval', plot(9, 7)), scaleStadium: openPitch, stands: grandstands });
// The big ones, for cityBuildings.ts, which lays their plots.
export const grounds = (g: THREE.Group): void => { round('grounds0', g); };

// The football ground: steep stands close to the pitch on all four sides, a white lattice over glass, a roof all the
// way round with the lights under its edge, one big arch that holds it, and a screen behind a goal.
export function football(g: THREE.Group): void {
  const b = BOWLS.football0!;
  if (b.shape !== 'box') return;
  const out = outOf(b, b.rows - 1) + b.deep, X = b.x + out, Z = b.z + out, top = treadOf(b, b.rows - 1), roof = top + 0.22, WALL = 0.06, EDGE = 1.38, RED = 0xc8503f;
  g.add(box(b.x * 2, 0.05, b.z * 2, 0x3f8450), pitchOf('football0', 0.1));
  rows(g, 'football0');
  // Boards round the pitch.
  for (const s of [-1, 1]) g.add(box(b.x * 2, 0.17, 0.02, s < 0 ? RED : HOME[1]!, 0, 0.02, s * (b.z - 0.01)), box(0.02, 0.17, b.z * 2, RED, s * (b.x - 0.01), 0.02));
  // One rod from here to there.
  const rod = (a: THREE.Vector3, c: THREE.Vector3, r: number, color: number) => { const m = cylinder(r, a.distanceTo(c), color, 0, 0, 0, 8); const o = group(m); o.position.copy(a); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize()); return o; };
  const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // A wall with everything on it, looking to the front: half its length, and how far out it stands.
  const side = (half: number, far: number, turn: number, bays: number) => {
    const w = group(box(half * 2 + WALL, roof - 0.02, WALL, glass, 0, 0, far + WALL / 2), box(half * 2 + 0.2, 0.2, 0.12, slate, 0, 0, far + 0.07), box(half * 2 + 0.24, 0.13, 0.05, RED, 0, 0.82, far + 0.1)), z = far + 0.1, step = half * 2 / bays;
    for (let i = 0; i < bays; i++) {
      const x = -half + i * step, low = Math.abs(x + step / 2) < HALF ? 0.89 : 0.2, mid = low > 0.5 ? low : 0.2;
      w.add(rod(at(x, mid, z), at(x + step, roof, z), 0.026, chalk), rod(at(x + step, mid, z), at(x, roof, z), 0.026, chalk));
    }
    w.add(gate(far + 0.08, 0.42));
    g.add(turned(w, turn));
  };
  for (const s of [0, 2]) side(X, Z, s, 14);
  for (const s of [1, 3]) side(Z, X, s, 10);
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(cylinder(0.24, roof + 0.02, chalk, x * (X + 0.02), 0, z * (Z + 0.02), 28), cylinder(0.25, 0.1, RED, x * (X + 0.02), 0.84, z * (Z + 0.02), 28)); // round corners, with the stairs in them
  // The roof: a white ring, its inner edge see-through, and the lights under that.
  const ring = (from: number, to: number, h: number, color: number, y: number) => { for (const s of [-1, 1]) g.add(box((b.x + to) * 2, h, to - from, color, 0, y, s * (b.z + (from + to) / 2)), box(to - from, h, (b.z + from) * 2, color, s * (b.x + (from + to) / 2), y)); };
  ring(EDGE + 0.12, out + 0.18, 0.07, chalk, roof); ring(EDGE, EDGE + 0.12, 0.03, 0xb3d8d5, roof + 0.02); ring(out + 0.16, out + 0.2, 0.1, RED, roof - 0.015);
  for (let i = -9; i <= 9; i++) for (const s of [-1, 1]) { g.add(box(0.025, 0.05, out - EDGE + 0.1, 0xc2d3d9, i * 0.42, roof + 0.07, s * (b.z + (out + EDGE + 0.2) / 2))); if (Math.abs(i) < 7) g.add(box(out - EDGE + 0.1, 0.05, 0.025, 0xc2d3d9, s * (b.x + (out + EDGE + 0.2) / 2), roof + 0.07, i * 0.42)); }
  for (const [x, y, z] of LAMPS.football0!.at) { const long = Math.abs(z) > 2; g.add(box(long ? 0.5 : 0.05, 0.05, long ? 0.05 : 0.5, 0xfff3c4, x, y - 0.02, z, 0.005, { emissive: 0xfff3c4, emissiveIntensity: 0.5 })); }
  // The arch, over the back, and the cables from it to the edge of the roof.
  const N = 40, arch = (i: number, r = 0) => { const a = i / N * Math.PI; return at(-Math.cos(a) * (X + 0.42 - r), Math.sin(a) * (3.75 - r), -Z + 0.35 + Math.sin(a) * 0.75); };
  for (let i = 0; i < N; i++) {
    g.add(rod(arch(i), arch(i + 1), 0.035, 0xffffff), rod(arch(i, 0.17), arch(i + 1, 0.17), 0.028, 0xffffff), rod(arch(i, i % 2 ? 0 : 0.17), arch(i + 1, i % 2 ? 0.17 : 0), 0.014, 0xffffff));
    if (i > 7 && i < N - 7 && i % 3 === 2) { const p = arch(i, 0.17); g.add(rod(at(p.x * 0.86, roof + 0.06, -b.z - EDGE - 0.1), p, 0.007, 0xe8eef0)); }
  }
  for (const s of [-1, 1]) g.add(box(0.3, 0.3, 0.4, slate, s * (X + 0.36), 0, -Z + 0.35));
  // The screen, on the roof behind one goal.
  g.add(box(0.1, 0.77, 1.46, SCREEN, -3.955, 1.94), box(0.12, 0.05, 1.52, RED, -3.955, 2.71));
  for (const z of [-0.55, 0.55]) g.add(rod(at(-4.35, roof + 0.05, z), at(-4, 2.56, z), 0.025, slate));
  // The square in front: a big ball, trees and flags in the colours of the club.
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.27, 3), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 })); ball.position.set(2.6, 0.55, 4);
  g.add(cylinder(0.27, 0.2, slate, 2.6, 0, 4, 28), cylinder(0.17, 0.1, copper, 2.6, 0.2, 4, 28), ball);
  const corners = new THREE.IcosahedronGeometry(0.262, 0).getAttribute('position');
  for (let i = 0; i < corners.count; i++) { const p = [corners.getX(i), corners.getY(i), corners.getZ(i)]; const spot = cylinder(0.085, 0.02, SCREEN, 0, -0.005, 0, 5), o = group(spot); o.position.set(2.6 + p[0]!, 0.55 + p[1]!, 4 + p[2]!); o.quaternion.setFromUnitVectors(at(0, 1, 0), at(p[0]!, p[1]!, p[2]!).normalize()); g.add(o); }
  for (const [x, z] of [[-4.6, 4.05], [-3.7, 4.05], [-2.8, 4.05], [3.7, 4.05], [4.6, 4.05], [-4.6, -4.05], [-3, -4.05], [3, -4.05], [4.6, -4.05]] as const) g.add(cylinder(0.16, 0.07, 0x9aa79c, x, 0, z, 20), tree(x, z, 0.07));
  for (const x of [-1.9, -1.4, 1.4, 1.9]) g.add(cylinder(0.014, 1, slate, x, 0, 4.15, 8), box(0.02, 0.3, 0.2, Math.abs(x) > 1.5 ? RED : PLAIN, x, 0.68, 4.26));
}

// A quarter circle that lies on the ground, from home plate out over the field.
function sector(r: number, h: number, color: number, y: number, inner = 0): THREE.Mesh {
  const shape = new THREE.Shape(); // drawn flat, then laid down
  shape.moveTo(inner, 0); shape.lineTo(r, 0); shape.absarc(0, 0, r, 0, Math.PI / 2, false); shape.lineTo(0, inner);
  if (inner) shape.absarc(0, 0, inner, Math.PI / 2, 0, true);
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 48 }).rotateX(Math.PI / 2).translate(0, y + h, 0), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
  m.receiveShadow = true;
  return m;
}

// A flat piece with these edges, that lies at this height.
function flat(points: [number, number][], color: number, y: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2).translate(0, y, 0), new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide }));
  m.receiveShadow = true;
  return m;
}
// The infield, from home plate at 0, 0: dirt in a wide bow round the mound that runs on past the foul lines, grass
// inside it with a dirt corner at every base, the mound, the batter's boxes and the bases.
function infield(up: number): THREE.Group {
  const S = DIAMOND, mid = S / 2, PAST = 0.08, IN = 0.075, CUT = 0.19, y = up + 0.009, g = group();
  g.add(flat(Array.from({ length: 96 }, (_, i): [number, number] => { const a = i / 96 * Math.PI * 2, r = S * 0.87; return [Math.max(-PAST, mid + Math.cos(a) * r), Math.max(-PAST, mid + Math.sin(a) * r)]; }), DIRT, y));
  // The grass: a square whose corners are cut out round the bases.
  const bow = (x: number, z: number, from: number): [number, number][] => Array.from({ length: 9 }, (_, i) => { const a = from - i / 8 * Math.PI / 2; return [x + Math.cos(a) * CUT, z + Math.sin(a) * CUT]; });
  const Q = Math.PI / 2, a = IN, b = S - IN;
  g.add(flat([...bow(a, a, Q), ...bow(b, a, Q * 2), ...bow(b, b, Q * 3), ...bow(a, b, 0)], STRIPE, y + 0.003));
  g.add(cylinder(0.28, 0.004, DIRT, 0, y, 0, 40), cylinder(0.2, 0.014, DIRT, mid, y, mid, 32), cylinder(0.12, 0.014, 0xcb9a6b, mid, y + 0.012, mid, 28));
  const line = (x: number, z: number, w: number, d: number) => box(w, 0.004, d, 0xffffff, x, y + 0.005, z, 0), turned = (o: THREE.Object3D, turn: number) => { const t = group(o); t.rotation.y = turn; return t; };
  g.add(line(2.6, 0, 4.7, 0.024), line(0, 2.6, 0.024, 4.7));
  // The boxes on both sides of home plate, square to the pitcher.
  const boxes = group();
  for (const s of [-1, 1]) for (const [x, z, w, d] of [[-0.05, 0, 0.014, 0.22], [0.05, 0, 0.014, 0.22], [0, -0.11, 0.114, 0.014], [0, 0.11, 0.114, 0.014]] as const) boxes.add(line(s * 0.125 + x, z, w, d));
  g.add(turned(boxes, Math.PI / 4), turned(box(0.07, 0.008, 0.07, 0xffffff, 0, y + 0.004, 0, 0), 0));
  g.add((() => { const o = group(box(0.09, 0.008, 0.024, 0xffffff, 0, y + 0.026, 0, 0)); o.position.set(mid, 0, mid); o.rotation.y = Math.PI / 4; return o; })());
  for (const [x, z] of [[S - 0.04, 0.04], [S, S], [0.04, S - 0.04]] as const) g.add(box(0.095, 0.022, 0.095, 0xffffff, x, y + 0.002, z, 0.005));
  return g;
}

// The ballpark: two decks along the foul lines and round the corner behind home plate, bleachers in the outfield, brick
// walls with a green roof, light towers and a scoreboard.
export function ballpark(g: THREE.Group): void {
  const b = BOWLS.ballpark0!;
  if (b.shape !== 'park') return;
  const c = bendOf(b), home = homeOf(b), { up } = b.pitch, { bleachers: l, tier } = b, BEND = 9, step = Math.PI / 2 / BEND, deepest = outOf(b, b.rows - 1) + b.deep, lower = tier!.from * b.deep, top = treadOf(b, b.rows - 1);

  g.add(seats('ballpark0'));

  // The field: grass, stripes mown in rings, the dirt with its bases, and a track along the fence.
  const field = group(sector(b.fence + 0.02, up, TRACK, 0), sector(b.fence - 0.24, 0.004, GRASS, up));
  for (let r = 2; r < b.fence - 0.3; r += 0.68) field.add(sector(Math.min(b.fence - 0.24, r + 0.34), 0.003, STRIPE, up + 0.004, r));
  field.add(infield(up));
  field.position.set(home.x, 0, home.z);
  g.add(of(PITCH, field), box(b.to.x - b.x, up + 0.003, b.foul, GRASS, (b.to.x + b.x) / 2, 0, b.z + b.foul / 2), box(b.foul, up + 0.003, b.to.z - b.z, GRASS, b.x + b.foul / 2, 0, (b.to.z + b.z) / 2), box(b.foul, up + 0.003, 0.5, GRASS, b.x + b.foul / 2, 0, b.to.z + 0.24));
  for (const [x, z] of [[b.fence, 0], [0, b.fence]] as const) g.add(cylinder(0.016, 1.1, 0xf2c53d, home.x + x, 0, home.z + z, 8)); // the foul poles

  // One step of the two stands: how far out it begins, how deep it is, from what height up.
  const wedge = (r: number, deep: number, h: number, color: number, y: number, a: number, long: number) => { const m = group(box(long, h, deep, color, 0, y, r + deep / 2)); m.position.set(c.x, 0, c.z); m.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a)); return m; };
  const band = (out: number, deep: number, h: number, color: number, y = 0, past = 0) => {
    const lz = b.to.z - c.z + past, lx = b.to.x - c.x + past, r = b.bend + out;
    g.add(box(deep, h, lz, color, b.x - out - deep / 2, y, c.z + lz / 2), box(lx, h, deep, color, c.x + lx / 2, y, b.z - out - deep / 2));
    for (let i = 0; i < BEND; i++) g.add(wedge(r, deep, h, color, y, (i + 0.5) * step, 2 * (r + deep) * Math.tan(step / 2) * 1.01));
  };
  // The same places all along them, for stairs, pillars and windows: x, z, and which way out it is.
  const each = (gaps: readonly [number, number, number], put: (out: (o: number) => { x: number; z: number }, turn: number, k: number, part: number) => void, ends = false) => {
    const from = ends ? 0 : 1;
    for (let i = from; i <= gaps[0]; i++) put(o => ({ x: b.x - o, z: b.to.z - i / gaps[0] * (b.to.z - c.z) }), -Math.PI / 2, i, 0);
    for (let i = 1; i < gaps[1]; i++) { const a = i / gaps[1] * Math.PI / 2; put(o => ({ x: c.x - Math.cos(a) * (b.bend + o), z: c.z - Math.sin(a) * (b.bend + o) }), Math.atan2(-Math.cos(a), -Math.sin(a)), i, 1); }
    for (let i = 0; i <= gaps[2] - from; i++) put(o => ({ x: c.x + i / gaps[2] * (b.to.x - c.x), z: b.z - o }), Math.PI, i, 2);
  };
  const facing = (w: number, h: number, d: number, color: number, p: { x: number; z: number }, y: number, turn: number) => { const m = box(w, h, d, color, 0, y); const o = group(m); o.position.set(p.x, 0, p.z); o.rotation.y = turn; g.add(o); };

  const under = treadOf(b, tier!.from) - 0.13;
  for (let row = 0; row < b.rows; row++) {
    const h = treadOf(b, row), high = row >= tier!.from, out = outOf(b, row), y = high && out < lower ? under : 0;
    band(out, b.deep, h - y, row % 2 ? CONCRETE : RISER, y);
    each(PARK.blocks, (at, turn) => facing(STAIR * 0.8, 0.035, b.deep * 0.6, STEP, at(out + b.deep * 0.7), h, turn));
  }
  band(-0.03, 0.03, b.low + 0.05, ROOF); // the wall round the field
  band(outOf(b, tier!.from) - 0.02, 0.025, 0.17, chalk, under - 0.01); // the front of the upper deck
  each([7, 4, 10], (at, turn) => facing(0.34, 0.07, 0.01, ROOF, at(outOf(b, tier!.from) - 0.025), under + 0.04, turn));
  // Outside: brick with tall windows between pillars, and the roof over the last rows.
  const wall = deepest, roof = top + 0.36;
  band(wall, 0.05, top + 0.1, BRICK); band(wall + 0.045, 0.02, 0.09, sand, 1.16); band(wall + 0.045, 0.02, 0.1, sand, top); band(wall + 0.045, 0.02, 0.14, sand, 0);
  each([8, 6, 12], (at, turn) => { facing(0.09, roof - 0.02, 0.07, sand, at(wall + 0.05), 0, turn); }, true);
  each([16, 12, 24], (at, turn, k) => { if (k % 2) { facing(0.26, 0.7, 0.012, SCREEN, at(wall + 0.056), 0.26, turn); facing(0.26, 0.5, 0.012, glass, at(wall + 0.056), 1.36, turn); facing(0.32, 0.045, 0.02, sand, at(wall + 0.06), 0.96, turn); facing(0.32, 0.045, 0.02, sand, at(wall + 0.06), 1.86, turn); } });
  band(wall - 0.62, 0.72, 0.06, ROOF, roof, 0.06); band(wall - 0.64, 0.03, 0.12, chalk, roof - 0.03, 0.06);
  each([4, 3, 6], (at, turn) => facing(0.04, roof - top + 0.1, 0.04, slate, at(wall - 0.42), top - 0.1, turn), true);
  // The ends of the stands: brick too, stepped like the rows behind them.
  for (let row = 0; row < b.rows; row++) {
    const out = outOf(b, row) + b.deep / 2, h = treadOf(b, row) + 0.09;
    g.add(box(0.05, h, b.deep, BRICK, b.to.x + 0.025, 0, b.z - out, 0), box(b.deep, h, 0.05, BRICK, b.x - out, 0, b.to.z + 0.025, 0));
  }
  // Where the fence meets the stands: a fence across, and beyond it on one side where the pitchers warm up.
  g.add(box(0.05, 0.24, b.foul + 0.1, ROOF, b.to.x, 0, b.z + b.foul / 2), box(b.to.x - home.x - b.fence, 0.24, 0.05, ROOF, (b.to.x + home.x + b.fence) / 2, 0, home.z), box(b.foul + 0.1, 0.24, 0.05, ROOF, b.x + b.foul / 2, 0, home.z + b.fence));
  for (const z of [0.2, 0.48]) g.add(cylinder(0.07, 0.012, DIRT, b.to.x - 0.16, up + 0.002, b.z + z, 18), cylinder(0.05, 0.012, DIRT, home.x + b.fence + 0.12, up + 0.002, b.z + z, 18));
  // Dugouts: a dark bench under a low roof beside the lines.
  g.add(box(1.1, 0.13, 0.16, SCREEN, home.x + 1.5, up, b.z + 0.1), box(1.16, 0.025, 0.24, ROOF, home.x + 1.5, up + 0.13, b.z + 0.13), box(0.16, 0.13, 1.1, SCREEN, b.x + 0.1, up, home.z + 1.5), box(0.24, 0.025, 1.16, ROOF, b.x + 0.13, up + 0.13, home.z + 1.5));

  // The outfield: a padded fence, and the bleachers behind it.
  const N = 28, turn = Math.PI / 2 - 2 * PARK.aside;
  const arc = (r: number, deep: number, h: number, color: number, y = 0) => { for (let i = 0; i < N; i++) { const a = PARK.aside + (i + 0.5) / N * turn, m = group(box(2 * (r + deep) * Math.tan(turn / N / 2) * 1.01, h, deep, color, 0, y, r + deep / 2)); m.position.set(home.x, 0, home.z); m.rotation.y = Math.atan2(Math.cos(a), Math.sin(a)); g.add(m); } };
  arc(b.fence, l.behind, 0.24, ROOF); arc(b.fence, 0.03, 0.02, 0xf2c53d, 0.24);
  for (let k = 0; k < l.rows; k++) arc(b.fence + l.behind + k * l.deep, l.deep, l.low + k * l.rise, k % 2 ? CONCRETE : RISER);
  const back = b.fence + l.behind + l.rows * l.deep, high = l.low + l.rows * l.rise;
  arc(back, 0.05, high + 0.1, BRICK); arc(back - 0.005, 0.065, 0.03, sand, high + 0.1);
  const spoke = (a: number, r: number, m: THREE.Object3D) => { const o = group(m); m.position.z += r; o.position.set(home.x, 0, home.z); o.rotation.y = Math.atan2(Math.cos(a), Math.sin(a)); g.add(o); };
  for (let i = 0; i <= PARK.out; i++) { const a = PARK.aside + i / PARK.out * turn; if (i && i < PARK.out) for (let k = 0; k < l.rows; k++) spoke(a, b.fence + l.behind + (k + 0.7) * l.deep, box(STAIR * 0.8, l.low + k * l.rise + 0.02, l.deep * 0.6, STEP)); }
  for (let i = 0; i <= 21; i++) { const a = PARK.aside + i / 21 * turn; if (Math.abs(a - Math.PI / 4) > 0.14) spoke(a, back + 0.06, box(0.07, high + 0.12, 0.05, sand)); }

  // Gates: behind home plate at the corner, one in each long wall, and one in the middle of the outfield.
  const main = gate(b.bend + wall + 0.06, 0.46); main.rotation.y = Math.atan2(-1, -1); main.position.set(c.x, 0, c.z); g.add(main);
  const first = turned(gate(wall + 0.05, 0.16), 3), third = turned(gate(wall + 0.05, 0.16), 2);
  first.position.set(b.x, 0, 0.7); third.position.set(0.9, 0, b.z); g.add(first, third);
  spoke(Math.PI / 4, 0, gate(back + 0.05));

  // The scoreboard, and the lights.
  g.add(box(0.12, 0.8, 1.5, SCREEN, -3.51, 0.78, 3.62), box(0.16, 0.07, 1.6, ROOF, -3.51, 1.58, 3.62), box(0.05, 0.24, 1.2, chalk, -3.5, 1.65, 3.62));
  for (let i = -4; i <= 4; i++) g.add(box(0.02, 0.12, 0.07, BRICK, -3.47, 1.71, 3.62 + i * 0.125));
  for (const z of [3.1, 4.14]) g.add(box(0.1, 0.8, 0.1, slate, -3.53, 0, z));
  for (const [x, y, z] of LAMPS.ballpark0!.at) { const lamp = floodlight(0, 0, 0.65); lamp.scale.setScalar(3.85); lamp.position.set(x, y - 2.6, z); lamp.rotation.y = Math.atan2(-x, -z); g.add(lamp); }

  // The square outside the outfield: a big ball on a stand, trees and benches.
  const plaza = (x: number, z: number) => g.add(cylinder(0.16, 0.07, 0x9aa79c, x, 0, z, 20), tree(x, z, 0.07));
  for (const [x, z] of [[4.55, 2.3], [4.6, 3.1], [2.5, 4.1], [3.3, 4.15], [4.5, -1], [4.5, -0.1]] as const) plaza(x, z);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 28, 20), new THREE.MeshStandardMaterial({ color: 0xfbf7ee, roughness: 0.6 })); ball.position.set(3.95, 0.56, 3.5);
  g.add(cylinder(0.3, 0.2, slate, 3.95, 0, 3.5, 28), cylinder(0.2, 0.1, copper, 3.95, 0.2, 3.5, 28), ball);
  for (const s of [-1, 1]) { const seam = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.012, 8, 40), new THREE.MeshStandardMaterial({ color: 0xc8503f })); seam.position.set(3.95 + s * 0.19, 0.56, 3.5); seam.rotation.y = Math.PI / 2; g.add(seam); }
}
