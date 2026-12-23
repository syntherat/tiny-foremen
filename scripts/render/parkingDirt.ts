// The car parks on a dirt road (docs/traffic.md): no lines and no kerbs, just a worn patch the road curves into,
// with ruts where the cars really drive, puddles, and whatever people left lying about.
//
// Street cells from a car park's middle, the street at +z. No plot under it: the land's own grass shows round it.
import * as THREE from 'three';
import { DIRT } from '../../shared/city/parking.ts';
import { box, cylinder, group, MADE } from './made.ts';

type Dot = [x: number, z: number];
const gravel = 0xbcae92, rut = 0xa69779, stone = 0xd6ccb5, dark = 0x8f8268, soil = 0x9a8566; // the dirt roads' own colours
const mud = 0x7f6c50, water = 0x7fa3ad, wood = 0xa27a50, old = 0x7d6147, pale = 0xc2a077, tin = 0x9aa3a8, rust = 0xa8583a, black = 0x33353c, white = 0xeee8da, leaf = 0x5f8f4c, light = 0x86ad58;
const LOW = 0.008;

const seeded = (n: number) => () => (n = n * 16807 % 2147483647) / 2147483647;
const sheet = (points: Dot[], color: number, y: number) => { // flat, just above the ground
  const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)))), (box(1, 1, 1, color) as THREE.Mesh).material);
  m.rotation.x = -Math.PI / 2; m.position.y = y;
  return m;
};
const ball = (r: number, color: number, x: number, y: number, z: number, flat = 1) => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), (box(1, 1, 1, color) as THREE.Mesh).material); m.scale.y = flat; m.position.set(x, y, z); return m; };
const lean = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => { o.rotation.set(x, y, z); return o; };
const blob = (x: number, z: number, rx: number, rz: number, color: number, y: number, seed: number, wild = 0.22) => {
  const luck = seeded(seed * 7919 + 3), p = luck() * 6, q = luck() * 6;
  return sheet(Array.from({ length: 40 }, (_, i): Dot => { const a = i / 40 * Math.PI * 2, r = 1 + wild * (0.6 * Math.sin(a * 3 + p) + 0.4 * Math.sin(a * 5 + q)); return [x + Math.cos(a) * rx * r, z + Math.sin(a) * rz * r]; }), color, y);
};

// ---------- the ground ----------

// The worn patch: a wavy edge all round, and at the drive the road's gravel curving in from both sides.
function patch(w: number, d: number, drive: number, wide: number, seed: number) {
  const x = w / 2, z = d / 2;
  const edge = (out: number): Dot[] => { // clockwise from the drive's right side; `out`: how far the soil sticks out
    const list: Dot[] = [], r = 0.16, corner = 0.17;
    const wave = (a: number) => 0.055 - out + 0.024 * Math.sin(a * 5.1 + seed) + 0.016 * Math.sin(a * 11.7 + seed * 2);
    const right = Math.min(drive + wide, x - 0.04), left = Math.max(drive - wide, -x + 0.04), room = (n: number) => Math.min(r, Math.max(0.05, n));
    const a = room(x - right), b = room(x + left);
    list.push([left - b - out, z + 0.21], [right + a + out, z + 0.21]);
    for (let k = 0; k <= 8; k++) { const t = k / 8 * Math.PI / 2; list.push([right + out + a - Math.sin(t) * a, z + 0.17 - (1 - Math.cos(t)) * a]); }
    const side = (fx: number, fz: number, tx: number, tz: number, nx: number, nz: number) => { const long = Math.hypot(tx - fx, tz - fz), n = Math.max(2, Math.round(long / 0.06)); for (let k = 0; k <= n; k++) { const u = k / n, px = fx + (tx - fx) * u, pz = fz + (tz - fz) * u, v = wave(px * 1.3 + pz * 1.7); list.push([px - nx * v, pz - nz * v]); } };
    if (right + 0.08 < x - corner) side(right + 0.08, z, x - corner, z, 0, 1);
    side(x, z - corner, x, -z + corner, 1, 0); side(x - corner, -z, -x + corner, -z, 0, -1); side(-x, -z + corner, -x, z - corner, -1, 0);
    if (left - 0.08 > -x + corner) side(-x + corner, z, left - 0.08, z, 0, 1);
    for (let k = 8; k >= 0; k--) { const t = k / 8 * Math.PI / 2; list.push([left - out - b + Math.sin(t) * b, z + 0.17 - (1 - Math.cos(t)) * b]); }
    return list;
  };
  return group(sheet(edge(0.04), soil, 0.0045), sheet(edge(0), gravel, LOW + 0.001));
}
// Two wheel marks along a line in tiles.
function wheels(line: { x: number; y: number }[], color: number, y: number) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const a: Dot[] = [], b: Dot[] = [];
    line.forEach((p, i) => { const u = line[Math.max(0, i - 1)]!, v = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(v.x - u.x, v.y - u.y) || 1, nx = -(v.y - u.y) / l, nz = (v.x - u.x) / l; a.push([(p.x + nx * (s * 0.21 + 0.045)) / 3, (p.y + nz * (s * 0.21 + 0.045)) / 3]); b.push([(p.x + nx * (s * 0.21 - 0.045)) / 3, (p.y + nz * (s * 0.21 - 0.045)) / 3]); });
    // In short pieces, so a tight turn never folds over itself.
    for (let i = 1; i < a.length; i++) g.add(sheet([a[i - 1]!, a[i]!, b[i]!, b[i - 1]!], color, y));
  }
  return g;
}
function ground(id: string, w: number, d: number, wide: number, seed: number): THREE.Group {
  const { stalls } = DIRT[id]!, drive = id === 'parking-pocket' ? 0 : stalls[0]!.drive / 3, g = patch(w, d, drive, wide, seed), luck = seeded(seed * 104729 + 11), z = d / 2;
  // Worn darker where everybody drives: the ways of the real cars, as far as the street.
  const join = (s: typeof stalls[number]) => ({ at: { x: s.drive - (s.court ? 1.2 : -1.6), y: d * 1.5 + 0.95 }, way: { x: 1, y: 0 } });
  const inside = (l: { x: number; y: number }[]) => l.filter(p => p.y < d * 1.5 + 0.55);
  stalls.forEach((s, n) => {
    if (s.court ? n % 3 !== 1 && stalls.length > 6 : false) return;
    for (const l of s.in(join(s)).done()) { const p = inside(l.line); if (p.length > 1) g.add(wheels(p, rut, LOW + 0.0016 + n * 0.00002)); }
  });
  stalls.forEach((s, n) => { // where a car stands: a darker, oily bit, and here and there a log to stop at
    const a = Math.atan2(s.way.x, s.way.y);
    if (n % 3 !== 2) g.add(blob(s.x / 3 + s.way.x * 0.05, s.z / 3 + s.way.y * 0.05, 0.07, 0.07, n % 2 ? dark : mud, LOW + 0.0026, n + seed, 0.3));
    if (n % 2 === 0) { const log = cylinder(0.016, 0.2, n % 4 ? old : wood, 0, -0.1, 0, 7), holder = group(log); log.rotation.z = Math.PI / 2; log.position.set(0.1, 0, 0); holder.position.set(s.x / 3 - s.way.x * 0.245, LOW + 0.012, s.z / 3 - s.way.y * 0.245); holder.rotation.y = a + (luck() - 0.5) * 0.3; g.add(holder); }
  });
  // Puddles in the ruts, stones all over, and tufts of grass at the edge.
  for (const [k, [x, y]] of ([[drive + 0.02, z - 0.28], [-w * 0.27, 0.06], [w * 0.31, -0.05]] as Dot[]).slice(0, w * d > 2 ? 3 : 1).entries()) g.add(blob(x, y, 0.105 - k * 0.012, 0.055, mud, LOW + 0.0034, seed + k * 5), blob(x, y, 0.085 - k * 0.012, 0.04, water, LOW + 0.004, seed + k * 5), blob(x - 0.02, y - 0.008, 0.028, 0.009, 0xb7d0d6, LOW + 0.0045, seed + k));
  for (let k = 0; k < w * d * 34; k++) { const size = 0.011 + luck() * 0.017; g.add(box(size, 0.007, size * (0.7 + luck() * 0.6), luck() < 0.55 ? stone : dark, (luck() - 0.5) * (w - 0.2), LOW, (luck() - 0.5) * (d - 0.2), 0.003)); }
  for (let k = 0; k < (w + d) * 7; k++) {
    const u = luck() * 2 - 1, back = luck() < 0.5, x = back ? u * (w / 2 - 0.06) : (luck() < 0.5 ? -1 : 1) * (w / 2 - 0.045), y = back ? -z + 0.045 : u * (z - 0.08);
    for (let i = 0; i < 4; i++) g.add(lean(cylinder(0.004, 0.035 + luck() * 0.03, luck() < 0.5 ? leaf : light, x + (luck() - 0.5) * 0.04, LOW, y + (luck() - 0.5) * 0.03, 4), (luck() - 0.5) * 0.6, 0, (luck() - 0.5) * 0.6));
  }
  return g;
}

// ---------- what lies about ----------

const tyre = (x: number, y: number, z: number, r = 0.05) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r * 0.72, r * 0.32, 8, 16), (box(1, 1, 1, black) as THREE.Mesh).material); m.rotation.x = Math.PI / 2; m.position.set(x, y + r * 0.3, z); return m; };
const drum = (color: number, x = 0, z = 0) => group(cylinder(0.042, 0.12, color, x, 0, z, 14), cylinder(0.044, 0.006, black, x, 0.036, z, 14), cylinder(0.044, 0.006, black, x, 0.078, z, 14), cylinder(0.034, 0.002, 0x3f4148, x, 0.1205, z, 14));
// Somebody painted a P on a plank. It hung straight once.
function sign() {
  const board = group(box(0.17, 0.075, 0.014, wood, 0, 0.05, 0, 0.004), box(0.16, 0.07, 0.014, pale, 0.006, -0.026, 0.001, 0.004));
  for (const s of [-1, 1]) { const p = group(box(0.02, 0.105, 0.002, white, -0.026, -0.018, 0, 0), box(0.056, 0.018, 0.002, white, 0.002, 0.072, 0, 0), box(0.05, 0.018, 0.002, white, 0, 0.026, 0, 0), lean(box(0.017, 0.055, 0.002, white, 0.028, 0.03, 0, 0), 0, 0, 0)); p.position.z = s * 0.0095; if (s < 0) p.rotation.y = Math.PI; board.add(p); }
  board.position.set(0.006, 0.25, 0.012); board.rotation.z = -0.2;
  return group(lean(cylinder(0.011, 0.36, old, 0, 0, 0, 6), 0.03, 0, 0.05), board);
}
// Fence posts that lean every which way; the rail has come off at one end.
function fence(seed: number) {
  const g = group(), luck = seeded(seed * 31 + 7);
  for (const x of [-0.18, 0, 0.18]) g.add(lean(box(0.022, 0.13 + luck() * 0.03, 0.022, luck() < 0.5 ? old : wood, x, 0, 0, 0.004), (luck() - 0.5) * 0.25, 0, (luck() - 0.5) * 0.3));
  for (const [y, tilt] of [[0.1, 0.02], [0.055, seed % 2 ? 0.16 : -0.1]] as const) { const rail = box(0.42, 0.018, 0.01, luck() < 0.5 ? pale : wood, 0, 0, 0.014, 0.003), h = group(rail); h.position.y = y; h.rotation.z = tilt; g.add(h); }
  return g;
}
// The attendant's hut: odd boards, a tin roof with a stone on it, and a stovepipe.
function hut() {
  const g = group(box(0.3, 0.27, 0.24, old, 0, 0, 0, 0.004));
  [wood, pale, 0x8a9a8c, wood, old, 0xb06a4a, pale].forEach((c, i) => g.add(lean(box(0.04, 0.25 + (i * 5 % 3) * 0.012, 0.012, c, -0.126 + i * 0.042, 0, 0.124, 0.002), 0, 0, (i % 3 - 1) * 0.03)));
  [pale, wood, 0x8a9a8c, old, wood].forEach((c, i) => g.add(box(0.012, 0.25 + (i % 2) * 0.014, 0.042, c, 0.153, 0, -0.09 + i * 0.045, 0.002)));
  g.add(box(0.085, 0.085, 0.01, 0x2f3b46, 0.055, 0.125, 0.132, 0.002), box(0.12, 0.012, 0.045, pale, 0.055, 0.112, 0.145, 0.002));
  const roof = group(box(0.38, 0.012, 0.33, tin, 0, 0, 0, 0.002)); for (let i = 0; i < 9; i++) roof.add(box(0.012, 0.007, 0.33, i % 4 === 1 ? rust : 0xb3bbbf, -0.17 + i * 0.0425, 0.011, 0, 0.002));
  roof.add(box(0.09, 0.008, 0.12, rust, 0.08, 0.014, -0.05, 0.001), ball(0.024, 0x8d9096, -0.07, 0.03, 0.06, 0.7));
  roof.position.y = 0.29; roof.rotation.set(0.13, 0.05, -0.05);
  g.add(roof, lean(cylinder(0.014, 0.12, black, -0.1, 0.27, -0.06, 8), 0, 0, 0.16));
  return g;
}
function sofa() { // the best seat in town
  const c = 0xb5524c, g = group(box(0.24, 0.05, 0.1, c, 0, 0.015, 0, 0.015), box(0.24, 0.12, 0.035, 0xa04640, 0, 0.02, -0.05, 0.015), box(0.035, 0.085, 0.11, 0xa04640, -0.12, 0.015, 0, 0.014), box(0.035, 0.085, 0.11, 0xa04640, 0.12, 0.015, 0, 0.014));
  g.add(box(0.09, 0.02, 0.08, 0xcf7a68, -0.05, 0.06, 0.008, 0.008), lean(box(0.09, 0.02, 0.08, 0xcf7a68, 0.055, 0.062, 0.012, 0.008), 0, 0.2, 0.12), box(0.05, 0.008, 0.05, 0xe5c36b, 0.05, 0.135, -0.05, 0.002));
  return g;
}
function tub() { // a bathtub with flowers in it
  const g = group(box(0.21, 0.075, 0.11, white, 0, 0.02, 0, 0.035), box(0.17, 0.004, 0.075, 0x6e4c33, 0, 0.0945, 0, 0.02));
  for (const x of [-0.07, 0.07]) for (const z of [-0.035, 0.035]) g.add(cylinder(0.008, 0.025, 0xb99a4a, x, 0, z, 6));
  [[-0.055, 0.01, 0xf0a8b8], [-0.01, -0.015, 0xf6d873], [0.035, 0.012, 0xe98f7f], [0.062, -0.01, 0xd9c7f0]].forEach(([x, z, c]) => g.add(ball(0.028, leaf, x!, 0.11, z!, 0.8), ball(0.013, c!, x!, 0.138, z!)));
  return g;
}
function wreck() { // it has been waiting for a spare part for years: no wheels, on bricks, a tree through the bonnet
  const g = group(); const body = 0x6f8f8a;
  for (const x of [-0.06, 0.06]) for (const z of [-0.12, 0.12]) g.add(box(0.045, 0.035, 0.045, rust, x, 0, z, 0.003));
  g.add(box(0.17, 0.055, 0.4, body, 0, 0.035, 0, 0.018), box(0.145, 0.055, 0.19, 0x5b7773, 0, 0.088, -0.03, 0.018), box(0.15, 0.032, 0.15, 0x2b333c, 0, 0.096, -0.03, 0.006), box(0.12, 0.006, 0.17, rust, 0, 0.143, -0.03, 0.004));
  for (const x of [-0.055, 0.055]) g.add(box(0.03, 0.02, 0.006, 0xe8e2c8, x, 0.058, 0.2, 0.002));
  g.add(box(0.1, 0.003, 0.08, rust, 0.02, 0.0905, 0.12, 0.001), cylinder(0.011, 0.2, 0x7a5a40, -0.01, 0.08, 0.125, 6), ball(0.075, leaf, -0.015, 0.3, 0.12), ball(0.055, light, 0.03, 0.345, 0.135));
  return g;
}
const hen = (x: number, z: number, a: number, c = white) => { const g = group(ball(0.022, c, 0, 0.034, 0, 0.9), ball(0.012, c, 0, 0.056, 0.018), box(0.005, 0.01, 0.012, 0xd8483a, 0, 0.066, 0.018, 0.001), box(0.005, 0.005, 0.01, 0xe9a23b, 0, 0.053, 0.032, 0.001), lean(box(0.014, 0.026, 0.006, c, 0, 0.034, -0.022, 0.002), -0.5)); for (const s of [-1, 1]) g.add(cylinder(0.002, 0.016, 0xe9a23b, s * 0.008, 0, 0, 4)); g.position.set(x, 0, z); g.rotation.y = a; return g; };
// The electric court before there is any money: sheets of tin on crooked poles, and one panel propped on top.
function shed() {
  const g = group();
  for (const [x, z, a, b] of [[-0.62, 0.27, 0.05, -0.04], [-0.21, 0.29, -0.04, 0.05], [0.21, 0.27, 0.04, 0.03], [0.62, 0.28, -0.03, -0.06], [-0.62, -0.29, 0, 0.05], [0.0, -0.3, 0.03, 0], [0.62, -0.29, -0.03, -0.04]] as const) { const p = cylinder(0.014, 0.5 - (z < 0 ? 0.08 : 0), old, x, 0, z, 6); p.rotation.set(a, 0, b); g.add(p); }
  const roof = group();
  [tin, rust, 0xb3bbbf, 0x7f9a94, tin, 0xc08a5a].forEach((c, i) => { const s = group(box(0.25, 0.01, 0.7 + (i % 3) * 0.05, c, 0, 0, 0, 0.002)); for (let k = 0; k < 5; k++) s.add(box(0.012, 0.007, 0.7 + (i % 3) * 0.05, c === rust ? 0x8f4a31 : 0x87929a, -0.1 + k * 0.05, 0.009, 0, 0.002)); s.position.set(-0.575 + i * 0.23, (i % 2) * 0.012, (i * 7 % 3 - 1) * 0.03); s.rotation.y = (i * 5 % 3 - 1) * 0.045; roof.add(s); });
  const panel = group(box(0.3, 0.014, 0.2, white, 0, 0, 0, 0.004), box(0.28, 0.006, 0.18, 0x2b4a78, 0, 0.013, 0, 0.002), box(0.004, 0.002, 0.18, 0x6f93c4, 0, 0.0185, 0, 0), box(0.28, 0.002, 0.004, 0x6f93c4, 0, 0.0185, 0, 0));
  panel.position.set(-0.2, 0.08, 0.05); panel.rotation.set(0.5, 0.35, 0.05);
  roof.add(panel, box(0.02, 0.09, 0.02, old, -0.2, 0.01, -0.03, 0.002), tyre(0.35, 0.02, 0.05, 0.05), ball(0.03, 0x8d9096, 0.1, 0.03, -0.2, 0.7));
  roof.position.y = 0.475; roof.rotation.set(0.11, 0, 0.025);
  g.add(roof);
  return g;
}
const tree = () => group(cylinder(0.016, 0.24, 0x7a5a40, 0, 0, 0, 7), ball(0.105, leaf, -0.03, 0.3, 0.015), ball(0.09, leaf, 0.05, 0.3, -0.03), ball(0.085, light, 0.01, 0.385, 0.012), cylinder(0.03, 0.05, old, 0.09, 0, 0.06, 9), cylinder(0.026, 0.002, pale, 0.09, 0.05, 0.06, 9));
const models: Record<string, () => THREE.Group> = {
  sign, hut, sofa, tub, wreck, shed, tree, 'fence': () => fence(1), 'fence-b': () => fence(4),
  tyres: () => group(tyre(0, 0, 0), tyre(0.008, 0.028, 0.004), tyre(-0.006, 0.056, 0), tyre(0.09, 0, 0.03), lean(tyre(-0.05, 0.03, 0.06), 0.5, 0.4)),
  drums: () => { const lying = drum(0x4f7f8c); lying.rotation.z = Math.PI / 2; lying.position.set(0.06, 0.042, 0.075); return group(drum(rust), drum(0x4f7f8c, 0.09, -0.02), lying); },
  hens: () => group(hen(-0.05, 0.02, 0.6), hen(0.04, -0.03, 2.4, 0xb5713f), hen(0.05, 0.05, -1.2)),
};
for (const [id, make] of Object.entries(models)) MADE['dirt-' + id] = make;
const SHAPES: Record<string, [w: number, d: number, wide: number, seed: number]> = { 'parking-pocket': [1, 1, 0.4, 2], 'parking-lane': [1, 2, 0.18, 5], 'parking-solar': [2, 2, 0.21, 7], lot0: [3, 2, 0.21, 3], lot1: [5, 3, 0.21, 6], lot2: [7, 4, 0.21, 9] };
for (const [id, [w, d, wide, seed]] of Object.entries(SHAPES)) MADE['ground-dirt-' + id] = () => ground(id, w, d, wide, seed);
