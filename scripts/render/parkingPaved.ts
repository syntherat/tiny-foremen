// The car parks cars drive into, paved (docs/traffic.md): in the streets' own colours, with kerbs, planted beds,
// thin painted lines, lamps, and an entrance where the road turns in. Empty grounds, and what stands on them
// (shared/city/parkingParts.ts says where). On a dirt road they look like parkingDirt.ts.
//
// Street cells from a car park's middle, the street at +z.
import * as THREE from 'three';
import { box, cylinder, group, MADE } from './made.ts';
import { plot } from './scale.ts';
import { FANS, LOTS, planted, rowsOf, type Fans } from '../../shared/city/parking.ts';

const aisle = 0x666b80, bay = 0x595e72, kerb = 0xc3cbe6, paving = 0xd9d8cd, joint = 0xc3c3b8, paint = 0xf3eedf, blue = 0x3f6fb5, green = 0x4f9a78, yellow = 0xf2b134;
const grass = 0x86b36a, soil = 0x7a5843, leaf = 0x4f8a4f, light = 0x77ad58, trunk = 0x835e42, steel = 0x7d8298, dark = 0x39435a, white = 0xf4f1e8, stop = 0xd5d8e2;
const LOW = 0.012, KERB = 0.03, OVER = LOW + 0.0015; // heights: the asphalt, a kerb, paint on the asphalt

const strip = (x0: number, x1: number, z0: number, z1: number, color: number, h: number, y = 0, round = 0) => box(x1 - x0, h, z1 - z0, color, (x0 + x1) / 2, y, (z0 + z1) / 2, round);
const ball = (r: number, color: number, x: number, y: number, z: number, flat = 1) => {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), (box(1, 1, 1, color) as THREE.Mesh).material);
  m.scale.y = flat; m.position.set(x, y, z);
  return m;
};
const line = (x0: number, x1: number, z0: number, z1: number, color = paint) => strip(x0, x1, z0, z1, color, 0.001, OVER);

const beds: [number, number, number, number][] = [];
// A kerbed bed: grass, or a paved bit.
function island(x0: number, x1: number, z0: number, z1: number, top = grass, round = 0.045) {
  beds.push([x0, x1, z0, z1]);
  const e = 0.016;
  return group(strip(x0, x1, z0, z1, kerb, KERB, 0, round), strip(x0 + e, x1 - e, z0 + e, z1 - e, top, 0.006, KERB - 0.002, Math.max(0.004, round - e)));
}
// Small slabs, for walking on.
function slabs(x0: number, x1: number, z0: number, z1: number, step = 0.12) {
  const g = group(strip(x0, x1, z0, z1, paving, 0.022));
  for (let x = x0 + step; x < x1 - 0.02; x += step) g.add(strip(x - 0.003, x + 0.003, z0, z1, joint, 0.001, 0.022));
  for (let z = z0 + step; z < z1 - 0.02; z += step) g.add(strip(x0, x1, z - 0.003, z + 0.003, joint, 0.001, 0.022));
  return g;
}
function arrow(x: number, z: number, down: boolean) {
  const s = down ? 1 : -1, head = new THREE.Shape([[0, 0.055], [0.042, -0.005], [-0.042, -0.005]].map(([a, b]) => new THREE.Vector2(a, b)));
  const m = new THREE.Mesh(new THREE.ShapeGeometry(head), (box(1, 1, 1, paint) as THREE.Mesh).material);
  m.rotation.x = -Math.PI / 2; m.position.set(0, OVER + 0.001, 0);
  const g = group(m, line(-0.009, 0.009, 0, 0.09));
  g.rotation.y = down ? Math.PI : 0; g.position.set(x, 0, z - s * 0.02);
  return g;
}
const flat = (points: [number, number][]) => { const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(points.map(([a, b]) => new THREE.Vector2(a, b)))), (box(1, 1, 1, paint) as THREE.Mesh).material); m.rotation.x = -Math.PI / 2; return m; };
const bolt = () => group(flat([[0.012, 0.085], [-0.045, -0.012], [-0.006, -0.012], [-0.014, -0.085], [0.045, 0.018], [0.006, 0.018]]));
function chair() { // somebody in a wheelchair, as painted on the ground
  const wheel = new THREE.Mesh(new THREE.RingGeometry(0.036, 0.05, 20, 1, Math.PI * 0.75, Math.PI * 1.35), (box(1, 1, 1, paint) as THREE.Mesh).material);
  wheel.rotation.x = -Math.PI / 2; wheel.position.set(-0.004, 0, 0.03);
  const head = new THREE.Mesh(new THREE.CircleGeometry(0.016, 14), wheel.material);
  head.rotation.x = -Math.PI / 2; head.position.set(-0.012, 0, -0.078);
  return group(wheel, head, flat([[-0.021, 0.055], [-0.003, 0.055], [-0.003, 0.012], [0.04, 0.012], [0.056, -0.045], [0.041, -0.05], [0.028, -0.004], [-0.021, -0.004]]));
}
// A space: its darker ground, open towards the aisle (`to`: 1 is +z), a line on each side and a stop for the wheels.
function space(x: number, z: number, to: 1 | -1, half = 0.1667, kind?: 'electric' | 'wide', deep = 0.255) {
  const back = z - to * deep, front = z + to * deep, a = Math.min(back, front), b = Math.max(back, front), t = 0.0065;
  const g = group(strip(x - half, x + half, a, b, kind === 'electric' ? 0x4c7f70 : kind === 'wide' ? 0x44669c : bay, 0.001, LOW));
  for (const s of [-1, 1]) g.add(line(x + s * half - t, x + s * half + t, a, b));
  g.add(box(0.17, 0.016, 0.028, stop, x, LOW, back + to * 0.028, 0.008));
  if (kind) { const m = kind === 'electric' ? bolt() : chair(); m.position.set(x, OVER + 0.001, z); g.add(m); } // in sight while the space is empty
  return g;
}
const drain = (x: number, z: number) => group(strip(x - 0.035, x + 0.035, z - 0.022, z + 0.022, 0x474b5c, 0.001, LOW), ...[-1, 0, 1].map(k => strip(x + k * 0.02 - 0.004, x + k * 0.02 + 0.004, z - 0.016, z + 0.016, 0x8a90a6, 0.001, OVER)));
// The asphalt with a kerb round it, open where the drive meets the street, and the footway going on across the drive.
function yard(w: number, d: number, drive: number, wide = 0.17) {
  const x = w / 2, z = d / 2, k = 0.022, g = group(strip(-x + k, x - k, -z + k, z, aisle, LOW));
  g.add(strip(-x, x, -z, -z + k, kerb, KERB), strip(-x, -x + k, -z, z, kerb, KERB), strip(x - k, x, -z, z, kerb, KERB));
  g.add(mouth(w, z, drive, wide));
  if (drive - wide > -x + k) g.add(strip(-x, drive - wide, z - k, z, kerb, KERB));
  if (drive + wide < x - k) g.add(strip(drive + wide, x, z - k, z, kerb, KERB));
  return g;
}
// Where the road turns in: the street's pavement ends in two round corners, its gutter follows them, and the
// asphalt runs through. It lies over the street's own edge: 0.1 of pavement, then 0.1 of gutter.
function mouth(w: number, z: number, drive: number, wide = 0.17) {
  const sheet = (shape: THREE.Shape, color: number, y: number) => { const m = new THREE.Mesh(new THREE.ShapeGeometry(shape, 16), (box(1, 1, 1, color) as THREE.Mesh).material); m.rotation.x = -Math.PI / 2; m.position.set(drive, y, z); return m; };
  const round = (s: number) => Math.max(0.012, Math.min(0.095, (w / 2 - s * drive - wide) * 0.6)); // always some straight kerb left on the car park's own side
  // Shapes are drawn with y up the page: the street is at minus y.
  const cut = (inset: number, deep: number) => {
    const shape = new THREE.Shape(), l = -wide + inset, r = wide - inset, a = round(-1), b = round(1);
    shape.moveTo(l, 0.03); shape.lineTo(l, -0.1 + a);
    shape.absarc(-wide - a, -0.1 + a, a + inset, 0, -Math.PI / 2, true);
    shape.lineTo(-wide - a, -deep); shape.lineTo(wide + b, -deep); shape.lineTo(wide + b, -0.1 - inset);
    shape.absarc(wide + b, -0.1 + b, b + inset, -Math.PI / 2, -Math.PI, true);
    shape.lineTo(r, 0.03);
    return shape;
  };
  return group(sheet(cut(0, 0.1), 0x515566, 0.0212), sheet(cut(0.028, 0.2), aisle, 0.0218));
}
const walk = (drive: number, z: number, wide = 0.17) => group(...[-2, -1, 0, 1, 2].map(k => strip(drive + k * wide * 0.36 - 0.015, drive + k * wide * 0.36 + 0.015, z + 0.012, z + 0.088, paint, 0.001, 0.0222)));

// ---------- the ground ----------

function lot(w: number, d: number): THREE.Group {
  const { back, front, middle, z } = rowsOf(w, d, true), row = z / 3, x = w / 2, e = d / 2, g = yard(w, d, 0, 0.19), end = Math.max(...back) / 3 + 0.1667, last = Math.max(...front) / 3 + 0.1667, first = Math.min(...front.filter(v => v > 0)) / 3 - 0.1667;
  for (const v of back) g.add(space(v / 3, -row, 1, 0.1667, Math.abs(v) < 1 && w === 3 ? 'wide' : undefined));
  for (const v of front) g.add(space(v / 3, row, -1));
  g.add(island(-x + 0.022, x - 0.022, -e + 0.012, -e + 0.092, grass, 0.012));
  const deep = middle.length ? d === 4 ? 0.485 : 0.245 : 0; // the rows in the middle, with a bed at each end
  for (const m of middle) g.add(space(m.x / 3, m.z / 3, m.to, 0.1667, d === 4 ? 'electric' : undefined, 0.235));
  if (deep) for (const s of [-1, 1]) for (const [a, b] of [[last + 0.02, last + 0.27], [first - 0.27, first - 0.02]] as const) g.add(island(Math.min(s * a, s * b), Math.max(s * a, s * b), -deep, deep));
  for (const s of [-1, 1]) {
    const side = (a: number, b: number, z0: number, z1: number) => g.add(island(Math.min(s * a, s * b), Math.max(s * a, s * b), z0, z1));
    side(end + 0.02, x - 0.022, -e + 0.02, -e + 0.56); //  the corners
    side(last + 0.02, x - 0.022, e - 0.52, e - 0.012);
    side(0.2, first - 0.02, e - 0.5, e - 0.012); //        beside the drive
  }
  g.add(line(-0.006, 0.006, e - 0.3, e - 0.14), arrow(0.085, e - 0.22, false), arrow(-0.085, e - 0.22, true), walk(0, e, 0.19), drain(0.62, 0.02), drain(-0.62, 0.02));
  return g;
}
// A stadium's (shared/city/parking.ts, FANS): open to the pieces beside it, with a kerb and a bed only where the ground ends.
function fans(f: Fans): THREE.Group {
  const [w, d] = f.lot, { back, front, middle, z } = rowsOf(w, d, true), row = z / 3, X = f.w / 2, Z = f.d / 2, x = w / 2, e = d / 2, trees = planted(f), g = group(), lot = group(), k = 0.022;
  const last = Math.max(...front) / 3 + 0.1667, first = Math.min(...front.filter(v => v > 0)) / 3 - 0.1667, deep = d === 4 ? 0.485 : 0.245;
  g.add(strip(-X, X, -Z, Z, aisle, LOW));
  for (const v of back) lot.add(space(v / 3, -row, 1));
  for (const v of front) lot.add(space(v / 3, row, -1));
  for (const m of middle) if (!trees.includes(m.x)) lot.add(space(m.x / 3, m.z / 3, m.to, 0.1667, undefined, 0.235));
  for (const v of trees) lot.add(island(v / 3 - 0.13, v / 3 + 0.13, -deep, deep));
  for (const s of [-1, 1]) {
    const side = (a: number, b: number, z0: number, z1: number) => lot.add(island(Math.min(s * a, s * b), Math.max(s * a, s * b), z0, z1));
    if (d > 2) { side(last + 0.02, last + 0.24, -deep, deep); side(first - 0.24, first - 0.02, -deep, deep); }
    side(0.2, first - 0.02, e - 0.5, e - 0.012);
    if (f.wing || s !== f.join) side(last + 0.02, x - 0.022, e - 0.5, e - 0.012);
  }
  lot.add(line(-0.006, 0.006, e - 0.3, e - 0.14), arrow(0.085, e - 0.22, false), arrow(-0.085, e - 0.22, true), walk(0, e, 0.19), drain(0.62, 0.02));
  lot.position.set(f.at.x, 0, f.at.y);
  const drive = f.at.x;
  g.add(lot, mouth(f.w, Z, drive, 0.19), strip(-X, drive - 0.19, Z - k, Z, kerb, KERB), strip(drive + 0.19, X, Z - k, Z, kerb, KERB));
  const s = f.join;
  if (f.wing) {
    // The walk beside the stadium, and beds at both ends of the ground.
    const a = s * (X - 3), b = -s * X;
    g.add(slabs(Math.min(a, b), Math.max(a, b), -Z, -Z + 0.98, 0.25), strip(Math.min(a, b), Math.max(a, b), -Z + 0.98, -Z + 1, kerb, KERB));
    for (const t of [-1, 1]) g.add(island(t < 0 ? -X : X - 0.2, t < 0 ? -X + 0.2 : X, t === s ? -Z + 0.02 : -Z + 1, Z - 0.02));
  } else if (f.w > w) g.add(slabs(s > 0 ? -X : X - 1, s > 0 ? -X + 1 : X, -Z, Z, 0.25)); // half of the main walk
  return g;
}
const grounds: Record<string, [w: number, d: number, make: () => THREE.Group]> = {
  'parking-pocket': [1, 1, () => {
    const g = yard(1, 1, 0, 0.4);
    for (const x of [-0.21, 0.21]) g.add(space(x, -0.066, 1, 0.19));
    g.add(island(-0.478, 0.478, -0.49, -0.335, grass, 0.03));
    for (const s of [-1, 1]) g.add(island(Math.min(s * 0.478, s * 0.408), Math.max(s * 0.478, s * 0.408), -0.33, 0.2, grass, 0.03));
    return g;
  }],
  'parking-lane': [1, 2, () => {
    const g = yard(1, 2, 0.317, 0.17);
    for (const z of [-0.223, 0.183, 0.587]) { // grass grows through the slabs of its spaces
      g.add(strip(-0.445, 0.02, z - 0.16, z + 0.16, 0x9db489, 0.001, LOW));
      for (let i = 0; i < 6; i++) for (let k = 0; k < 4; k++) g.add(box(0.058, 0.003, 0.062, 0xd0d2c8, -0.41 + i * 0.076, LOW, z - 0.117 + k * 0.078, 0.008));
      g.add(box(0.028, 0.016, 0.17, stop, -0.43, LOW, z, 0.008));
    }
    for (const z of [-0.426, -0.02, 0.385, 0.79]) g.add(line(-0.445, 0.02, z - 0.0065, z + 0.0065));
    g.add(island(-0.478, 0.17, -0.985, -0.5, grass), island(-0.478, 0.1, 0.83, 0.985, grass));
    g.add(arrow(0.24, 0.72, false), arrow(0.395, 0.72, true), walk(0.317, 1, 0.17));
    return g;
  }],
  'parking-solar': [2, 2, () => {
    const g = yard(2, 2, 0.633, 0.19);
    for (const x of [-0.21, 0.21, 0.63]) g.add(space(x, -0.51, 1, 0.2, 'electric'));
    g.add(island(-0.478, 0.978, -0.985, -0.8, grass), island(-0.978, -0.47, -0.985, -0.2, grass));
    g.add(slabs(-0.978, 0.1, 0.61, 0.978), island(-0.978, 0.36, 0.43, 0.62, grass), island(0.12, 0.42, 0.64, 0.978, grass), island(0.86, 0.978, -0.3, 0.978, grass, 0.03));
    g.add(arrow(0.555, 0.74, false), arrow(0.71, 0.74, true), walk(0.633, 1, 0.19));
    return g;
  }],
  'parking-side': [2, 1, () => {
    const g = group(slabs(-0.98, 0.42, -0.49, 0.49), strip(0.42, 0.85, -0.46, 0.5, aisle, LOW), strip(0.4, 0.42, -0.49, 0.5, kerb, KERB), strip(0.42, 0.98, -0.49, -0.46, kerb, KERB));
    g.add(space(0.62, 0, 1, 0.19), island(0.85, 0.985, -0.49, 0.49, grass, 0.03), island(0.42, 0.85, -0.48, -0.31, grass, 0.03), walk(0.62, 0.5, 0.17), mouth(2, 0.5, 0.62, 0.17));
    for (const [a, b] of [[-0.94, -0.47], [-0.2, 0.22]] as const) g.add(island(a, b, 0.3, 0.42, grass, 0.03));
    return g;
  }],
  'parking-rear': [2, 2, () => {
    const g = yard(2, 2, 0.667, 0.19);
    for (const x of [-0.195, 0.225]) g.add(space(x, -0.53, 1, 0.2));
    g.add(island(-0.978, -0.43, -0.985, -0.23, grass), island(0.46, 0.978, -0.985, -0.3, grass), island(-0.41, 0.44, -0.985, -0.82, grass, 0.03));
    g.add(slabs(-0.978, 0.4, 0.26, 0.978), island(0.88, 0.978, 0.0, 0.978, grass, 0.03));
    g.add(arrow(0.59, 0.72, false), arrow(0.745, 0.72, true), walk(0.667, 1, 0.17), drain(0.0, 0.0));
    return g;
  }],
  ...Object.fromEntries(Object.entries(FANS).map(([id, f]) => [id, [f.w, f.d, () => fans(f)] as [number, number, () => THREE.Group]])),
  ...Object.fromEntries(Object.entries(LOTS).map(([id, [w, d]]) => [id, [w, d, () => lot(w, d)] as [number, number, () => THREE.Group]])),
};

// ---------- what stands on it ----------

const blossom = [0xf0a8b8, 0xf6e3a1, 0xe98f7f, 0xd9c7f0];
// Low bushes along a bed, with flowers here and there; the same ones every time.
function shrubs(w: number, d: number, seed: number, y = KERB, size = 0.038) {
  const g = group(), n = Math.max(1, Math.round(w / (size * 1.7)));
  let r = seed * 7919 + 17;
  const luck = () => (r = r * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n * w - w / 2 + (luck() - 0.5) * 0.012, z = (luck() - 0.5) * Math.max(0, d - size * 2), s = size * (0.8 + luck() * 0.35);
    g.add(ball(s, luck() < 0.5 ? leaf : light, x, y + s * 0.55, z, 0.85));
    if (luck() < 0.6) for (let k = 0; k < 3; k++) { const a = luck() * 6.28; g.add(ball(0.0085, blossom[(seed + i) % blossom.length]!, x + Math.cos(a) * s * 0.6, y + s * 1.25, z + Math.sin(a) * s * 0.6)); }
  }
  return g;
}
// A round tree, a slim one for narrow beds.
function crown(slim = false) {
  const g = group(cylinder(0.075, 0.004, soil, 0, KERB + 0.003, 0, 14), cylinder(0.014, 0.24, trunk, 0, KERB, 0, 8));
  if (slim) g.add(ball(0.075, leaf, 0, 0.27, 0, 1.25), ball(0.062, light, 0.004, 0.36, 0.004, 1.3));
  else g.add(ball(0.105, leaf, -0.03, 0.3, 0.015), ball(0.095, leaf, 0.045, 0.31, -0.03), ball(0.09, light, 0.01, 0.385, 0.012), ball(0.06, light, 0.055, 0.35, 0.05));
  return g;
}
function lamp() { // two arms, one over each side
  const g = group(cylinder(0.02, 0.03, dark, 0, KERB, 0, 10), cylinder(0.0085, 0.6, dark, 0, KERB, 0, 8), box(0.2, 0.012, 0.014, dark, 0, 0.62, 0, 0.004));
  for (const s of [-1, 1]) g.add(box(0.075, 0.014, 0.036, dark, s * 0.095, 0.612, 0, 0.006), box(0.06, 0.005, 0.026, 0xfff1c4, s * 0.095, 0.607, 0, 0.004));
  return g;
}
function sign() {
  const g = group(cylinder(0.009, 0.34, steel, 0, KERB, 0, 8), box(0.135, 0.17, 0.018, white, 0, 0.29, 0, 0.02), box(0.121, 0.156, 0.022, blue, 0, 0.297, 0, 0.016));
  for (const s of [-1, 1]) {
    const f = group(box(0.02, 0.1, 0.002, paint, -0.024, 0.325, 0, 0), box(0.052, 0.017, 0.002, paint, 0, 0.408, 0, 0), box(0.052, 0.017, 0.002, paint, 0, 0.362, 0, 0), box(0.018, 0.063, 0.002, paint, 0.026, 0.362, 0, 0));
    f.position.z = s * 0.012; if (s < 0) { f.rotation.y = Math.PI; }
    g.add(f);
  }
  return g;
}
const payer = () => group(box(0.055, 0.15, 0.045, dark, 0, KERB, 0, 0.012), box(0.04, 0.05, 0.048, 0x9fd3e6, 0, KERB + 0.075, 0, 0.004), box(0.062, 0.02, 0.052, yellow, 0, KERB + 0.15, 0, 0.01));
const charger = () => group(box(0.05, 0.16, 0.04, white, 0, KERB, 0, 0.012), box(0.036, 0.045, 0.044, green, 0, KERB + 0.095, 0, 0.004), cylinder(0.008, 0.06, dark, 0.032, KERB + 0.03, 0, 6));
function bench() {
  const g = group();
  for (const s of [-1, 1]) g.add(box(0.012, 0.045, 0.05, dark, s * 0.075, 0.02, 0, 0.003));
  for (const z of [-0.016, 0.004, 0.024]) g.add(box(0.19, 0.008, 0.016, 0xb07a4c, 0, 0.065, z, 0.003));
  g.add(box(0.19, 0.03, 0.008, 0xb07a4c, 0, 0.085, -0.03, 0.003));
  return g;
}
// The roof over the electric spaces: two steel trees and a thin tilted deck of panels.
function roof(post = 0.21) {
  const g = group();
  for (const x of [-post, post]) { // between the cars
    g.add(box(0.045, 0.03, 0.08, kerb, x, 0, 0.0, 0.01), box(0.03, 0.56, 0.035, white, x, 0.02, 0, 0.006));
    for (const s of [-1, 1]) { const arm = box(0.022, 0.4, 0.022, white, 0, 0, 0, 0.004); arm.position.set(x, 0.36, 0); arm.rotation.x = s * 0.88; g.add(arm); }
  }
  const deck = group(box(1.34, 0.022, 0.72, white, 0, 0, 0, 0.02));
  for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) {
    const x = -0.545 + i * 0.218, z = -0.222 + k * 0.222;
    deck.add(box(0.2, 0.008, 0.204, 0x2b4a78, x, 0.022, z, 0.004), box(0.2, 0.001, 0.004, 0x6f93c4, x, 0.0302, z, 0), ...[-1, 1].map(s => box(0.003, 0.001, 0.204, 0x6f93c4, x + s * 0.035, 0.0302, z, 0)));
  }
  deck.position.y = 0.6; deck.rotation.x = 0.13;
  g.add(deck);
  return g;
}

const models: Record<string, () => THREE.Group> = {
  'parking-sign': sign, 'parking-lamp': lamp, 'parking-payer': payer, 'parking-charger': charger, 'parking-bench': bench, 'parking-canopy': () => roof(), 'parking-canopy-row': () => roof(0.3333),
  'parking-tree': () => group(crown(), shrubs(0.2, 0.1, 2, KERB, 0.026)), 'parking-slim': () => crown(true),
  'parking-hedge': () => shrubs(0.44, 0.05, 3), 'parking-bed': () => shrubs(0.24, 0.12, 5), 'parking-row': () => { const g = shrubs(0.44, 0.05, 6); g.rotation.y = Math.PI / 2; return group(g); },
};
for (const [id, make] of Object.entries(models)) MADE[id] = make;
for (const [id, [w, d, make]] of Object.entries(grounds)) MADE['ground-' + id] = () => group(plot(w, d), make());
// The kerbed beds of a car park, for the checks.
export function bedsOf(id: string) { beds.length = 0; grounds[id]![2](); return [...beds]; }
