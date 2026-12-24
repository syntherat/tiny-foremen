// The three stadiums, built from their plan (shared/city/stands.ts): a pitch that lies inside its stands, rows of
// seats with stairs between them, and round it what makes each its own. In road cells.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BLOCKS, BOWLS, outOf, rimOf, SECTORS, seatsOf, STAIR, treadOf } from '../../shared/city/stands.ts';
import { box, cylinder, floodlight, group, MADE } from './made.ts';
import { chalk, copper, glass, ink, plot, sand, slate } from './scale.ts';

const GRASS = 0x4f9a55, STRIPE = 0x5ea95c, CONCRETE = 0xc9ccc4, RISER = 0xaeb3ae, STEP = 0xe8e6da;
const HOME = [0xc8503f, 0xd86a4e], AWAY = [0x3d6ea8, 0x4f82ba], PLAIN = 0xf0ead9, SCREEN = 0x1d2b3c; // not the ink of windows: its back stays dark at night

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
  return g;
}

// Every seat, what one sits on and its back. Thousands of them: one mesh for each colour.
function seats(design: string): THREE.Group {
  const g = group(), by = new Map<number, THREE.BufferGeometry[]>(), b = BOWLS[design]!, upper = b.tier?.from ?? b.rows;
  for (const s of seatsOf(design)) {
    const paint = s.away ? AWAY[s.row % 2]! : s.row === 3 || s.row === upper + 3 ? PLAIN : HOME[s.row % 2]!, list = by.get(paint) ?? by.set(paint, []).get(paint)!;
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
  const g = group(box(1.5, 0.74, 0.34, chalk, 0, 0, from + 0.12), box(1.62, 0.06, 0.62, copper, 0, 0.6, from + 0.3), box(1.3, 0.15, 0.03, 0xc8503f, 0, 0.7, from + 0.3));
  for (let i = -4; i <= 4; i++) g.add(box(0.07, 0.07, 0.01, PLAIN, i * 0.125, 0.74, from + 0.32));
  for (let i = -2; i <= 2; i++) g.add(box(0.2, 0.46, 0.02, SCREEN, i * 0.27, 0, from + 0.29));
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

function openPitch(): THREE.Group {
  const g = plot(8, 6);
  g.add(box(7.52, 0.42, 5.54, slate), pitchOf('scaleStadium', 0.3));
  rows(g, 'scaleStadium');
  for (const s of [-1, 1]) {
    g.add(box(7.5, 1.62, 0.09, chalk, 0, 0, s * 2.74), box(0.09, 1.62, 5.54, chalk, s * 3.74, 0), box(7.62, 0.08, 0.5, 0xc2d3d9, 0, 1.78, s * 2.6));
    for (let i = -8; i <= 8; i++) { const y = pillarFrom(i * 0.42); g.add(box(0.075, 1.78 - y, 0.17, slate, i * 0.42, y, s * 2.79)); }
    for (let i = -6; i <= 6; i++) { const y = pillarFrom(i * 0.42); g.add(box(0.17, 1.68 - y, 0.075, slate, s * 3.79, y, i * 0.42)); }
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
