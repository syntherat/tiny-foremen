// Our own trains for the new cities (docs/trains.md), one for each age of the city's railway
// (shared/city/railAge.ts), and a goods train. Built from the vehicles' parts (carModels.ts). In road
// units (three tiles); they face +z, their wheels on y = 0. Two tracks lie 0.37 apart, so none is wider than 0.24.
import * as THREE from 'three';
import { both, cap, cylinderAlong, cylinderUp, DARK, GLASS, CHROME, LENS, materialOf, patch, SEAM, shape, SKY, slab, TAIL, TRIM, wheel, words, type Section } from './carModels.ts';
import { group } from './made.ts';

const WIDE = 0.112, CREAM = 0xf1e8d2, WHITE = 0xf3f4f2, SILVER = 0xc4cad0, BRASS = 0xd3a648, IRON = 0x2b2e33, TIMBER = 0x8c5a34, ROOF = 0x565c66, BUFFER = 0xb3322c;
const shade = (color: number, k: number) => new THREE.Color(color).multiplyScalar(k).getHex();
export const GAP = 0.035; // between two carriages

// A carriage body. Up its side v goes 0 the sill, 1/3 under the windows, 1/2 over them, 2/3 the shoulder, 1 the middle of the roof.
type Shell = { from: number; to: number; high?: number | ((z: number) => number); plan?: (z: number) => number; base?: number; flat?: boolean };
function shell({ from, to, high = 0.262, plan = () => 1, base = 0.05, flat = false }: Shell): Section {
  const h = typeof high === 'number' ? () => high : high;
  return z => { const w = WIDE * plan(z), t = h(z), y = (k: number) => base + (t - base) * k; return [[w * 0.95, base], [w, y(0.12)], [w, y(0.44)], [w * 0.985, y(0.76)], [w * 0.93, y(flat ? 0.94 : 0.9)], [w * 0.58, y(0.99)], [0, t + (flat ? 0.001 : 0.004)]]; };
}
const skin = (s: Section, from: number, to: number, color: number, n = 20) => group(patch(s, [from, to], [0, 1], color, 0, n, 18), cap(s, to, color), cap(s, from, color));
const strip = (s: Section, from: number, to: number, v0: number, v1: number, color: number, off = 0.0009) => patch(s, [from, to], [v0, v1], color, off, Math.max(2, Math.round((to - from) * 24)), 4);
// Windows between these ends, each with a bit of sky in it.
function windows(s: Section, from: number, to: number, n: number, gap: number, v0 = 0.345, v1 = 0.49): THREE.Group {
  const g = new THREE.Group(), step = (to - from) / n;
  for (let i = 0; i < n; i++) { const a = from + i * step + gap / 2, b = a + step - gap; g.add(strip(s, a, b, v0, v1, GLASS, 0.0012), strip(s, a + 0.003, b - 0.003, v1 - 0.03, v1 - 0.012, SKY, 0.0018)); }
  return g;
}
// Where the roof meets the side: the gutter, a line of light under it.
const gutter = (s: Section, from: number, to: number, color = 0x3a3f46, v = 0.575) => strip(s, from, to, v, v + 0.018, color, 0.0022);
const handrail = (y: number, from: number, to: number, x: number, color = BRASS) => both(s => cylinderAlong(0.0028, to - from, s * x, y, (from + to) / 2, color, 6));
// Two axles in a frame.
const bogie = (z: number, r = 0.031, apart = 0.095) => group(slab(0.15, 0.018, apart + 0.07, IRON, 0, r + 0.004, z, 0.004), both(s => group(slab(0.01, 0.02, apart + 0.05, TRIM, s * 0.088, r - 0.004, z, 0.002), ...[-1, 1].map(e => wheel(0.086, z + e * apart / 2, r, s, 'steel', SILVER, 0.018)))));
const underneath = (long: number, r?: number) => group(bogie(-long / 2 + 0.14, r), bogie(long / 2 - 0.14, r), slab(0.13, 0.026, long * 0.32, TRIM, 0, 0.026, 0, 0.004));
// The dark folds people walk through from one carriage to the next.
const folds = (long: number) => group(...[-1, 1].map(e => slab(0.15, 0.17, GAP / 2 + 0.004, 0x24272c, 0, 0.06, e * (long / 2 + GAP / 4), 0.002)));
const couplings = (long: number) => group(...[-1, 1].map(e => slab(0.022, 0.014, GAP / 2 + 0.006, IRON, 0, 0.05, e * (long / 2 + GAP / 4), 0.002)));
const buffers = (z: number, way: 1 | -1) => group(slab(0.2, 0.026, 0.008, BUFFER, 0, 0.05, z, 0.002), both(s => cylinderAlong(0.012, 0.016, s * 0.07, 0.063, z + way * 0.01, IRON)));
const lamp = (x: number, y: number, z: number, r = 0.012) => group(cylinderAlong(r * 1.35, 0.008, x, y, z - 0.002, IRON), cylinderAlong(r, 0.01, x, y, z, LENS));
const tails = (z: number, y = 0.09) => both(s => slab(0.016, 0.014, 0.004, TAIL, s * 0.078, y, z - 0.001, 0.003));

// ---------- steam ----------

const boiler = (r: number, from: number, to: number, y: number, color: number) => { const g = group(cylinderAlong(r, to - from, 0, y, (from + to) / 2, color, 24)); return g; };
const ringsOn = (r: number, zs: number[], y: number, color = BRASS) => group(...zs.map(z => cylinderAlong(r + 0.0015, 0.005, 0, y, z, color, 24)));
const chimney = (y: number, z: number, h: number, r: number) => group(cylinderUp(r, h, 0, y, z, IRON, 16), cylinderUp(r * 1.4, 0.012, 0, y + h - 0.006, z, IRON, 16), cylinderUp(r * 1.42, 0.004, 0, y + h - 0.012, z, BRASS, 16));
const dome = (r: number, y: number, z: number, color = BRASS) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), materialOf(color)); m.position.set(0, y, z); m.scale.y = 1.15; return m; };
// The big wheels, with the rod that joins them.
const drivers = (zs: number[], r: number, color: number) => both(s => group(...zs.map(z => wheel(0.092, z, r, s, 'spokes', color, 0.018)), slab(0.006, 0.01, zs.at(-1)! - zs[0]! + 0.02, SILVER, s * 0.1, r - 0.018, (zs[0]! + zs.at(-1)!) / 2, 0.002)));
const cabOf = (color: number, from: number, to: number, high: number) => group(
  slab(0.21, 0.08, to - from, color, 0, 0.062, (from + to) / 2, 0.003), slab(0.236, 0.012, to - from + 0.034, IRON, 0, high, (from + to) / 2, 0.005),
  both(s => group(...[from + 0.006, to - 0.006].map(z => slab(0.007, high - 0.14, 0.009, color, s * 0.101, 0.142, z, 0.001)), slab(0.005, 0.005, to - from, BRASS, s * 0.104, 0.142, (from + to) / 2, 0.001))),
  slab(0.2, high - 0.14, 0.006, color, 0, 0.142, to - 0.004, 0.001), both(s => slab(0.042, 0.04, 0.008, GLASS, s * 0.07, 0.172, to - 0.004, 0.006)));

function steamEngine(color: number): THREE.Group { // small, with its water in tanks at the sides
  const y = 0.15, g = group(slab(0.2, 0.02, 0.6, IRON, 0, 0.052, 0, 0.004), boiler(0.066, -0.1, 0.2, y, color), boiler(0.068, 0.2, 0.278, y, IRON), ringsOn(0.066, [-0.06, 0.05, 0.196], y));
  g.add(cylinderAlong(0.05, 0.008, 0, y, 0.281, 0x3b3f46, 20), cylinderAlong(0.01, 0.012, 0, y, 0.285, BRASS), chimney(y + 0.058, 0.232, 0.085, 0.019), dome(0.028, y + 0.066, 0.075), cylinderUp(0.009, 0.026, 0, y + 0.06, -0.02, BRASS, 10));
  g.add(both(s => group(slab(0.034, 0.078, 0.19, color, s * 0.088, 0.066, 0.02, 0.006), slab(0.0355, 0.003, 0.17, BRASS, s * 0.088, 0.128, 0.02, 0.002), slab(0.0355, 0.003, 0.17, BRASS, s * 0.088, 0.078, 0.02, 0.002))));
  g.add(cabOf(color, -0.24, -0.1, 0.252), slab(0.2, 0.066, 0.06, color, 0, 0.066, -0.268, 0.004), slab(0.17, 0.014, 0.04, 0x1b1b1d, 0, 0.13, -0.268, 0.008), drivers([-0.03, 0.09], 0.05, BUFFER), both(s => wheel(0.09, -0.2, 0.033, s, 'spokes', BUFFER, 0.016)));
  g.add(both(s => cylinderAlong(0.021, 0.07, s * 0.083, 0.055, 0.215, IRON)), both(s => wheel(0.088, 0.2, 0.026, s, 'spokes', BUFFER, 0.014)), buffers(0.3, 1), buffers(-0.3, -1), lamp(0, 0.228, 0.284, 0.011), both(s => lamp(s * 0.07, 0.092, 0.304, 0.009)));
  g.add(handrail(y + 0.034, -0.08, 0.27, 0.062), both(s => group(slab(0.0024, 0.02, 0.07, BRASS, s * 0.106, 0.095, 0.02, 0.0004), slab(0.0028, 0.012, 0.06, 0x8f2a26, s * 0.106, 0.099, 0.02, 0.0004)))); // rails along the boiler, its name in brass
  g.add(cylinderUp(0.007, 0.022, 0.014, y + 0.062, -0.06, BRASS, 8), cylinderUp(0.007, 0.022, -0.014, y + 0.062, -0.06, BRASS, 8), slab(0.17, 0.004, 0.09, BUFFER, 0, 0.0725, 0.25, 0.001), slab(0.21, 0.005, 0.14, shade(IRON, 1.7), 0, 0.2635, -0.17, 0.004));
  g.add(both(s => slab(0.004, 0.005, 0.19, SILVER, s * 0.108, 0.05, 0.11, 0.001)), slab(0.2, 0.004, 0.62, BUFFER, 0, 0.0505, 0, 0.001));
  return g;
}
function woodenCoach(color: number): THREE.Group { // four wheels, timber, doors along the side
  const long = 0.56, e = long / 2, s = shell({ from: -e, to: e, high: 0.235 }), g = skin(s, -e, e, TIMBER);
  g.add(strip(s, -e, e, 0.62, 1, 0xdfd3b8, 0.0016), strip(s, -e + 0.003, e - 0.003, 0.505, 0.56, color), windows(s, -e + 0.02, e - 0.02, 8, 0.018));
  for (let i = 0; i <= 8; i++) { const z = -e + 0.02 + i * (long - 0.04) / 8; g.add(strip(s, z - 0.002, z + 0.002, 0.02, 0.5, shade(TIMBER, 0.62), 0.001)); }
  g.add(strip(s, -e + 0.002, e - 0.002, 0.295, 0.312, shade(TIMBER, 0.62)), both(k => group(...[-0.17, 0.17].map(z => group(wheel(0.088, z, 0.036, k, 'spokes', SILVER, 0.016), slab(0.008, 0.014, 0.08, IRON, k * 0.094, 0.038, z, 0.002))), slab(0.02, 0.005, long * 0.9, shade(TIMBER, 0.6), k * 0.112, 0.034, 0, 0.001))));
  for (const z of [-0.16, 0, 0.16]) g.add(cylinderUp(0.011, 0.016, 0, 0.236, z, IRON, 10));
  g.add(gutter(s, -e, e, shade(TIMBER, 0.5), 0.585), strip(s, -e + 0.004, e - 0.004, 0.02, 0.07, shade(TIMBER, 0.7), 0.0012), ...Array.from({ length: 8 }, (_, i) => both(k => slab(0.003, 0.012, 0.003, BRASS, k * 0.1135, 0.108, -e + 0.034 + i * 0.065, 0.0006)))); // a handle to each door
  g.add(...[-0.24, -0.08, 0.08, 0.24].map(z => patch(s, [z - 0.004, z + 0.004], [0.62, 1], 0xb9ab88, 0.003, 1, 8)));
  return g.add(couplings(long), tails(-e));
}
function expressEngine(color: number): THREE.Group { // a long boiler, six big wheels
  const y = 0.162, body = shade(color, 0.72), g = group(slab(0.2, 0.02, 0.86, IRON, 0, 0.056, 0, 0.004), boiler(0.078, -0.2, 0.3, y, body), boiler(0.08, 0.3, 0.392, y, IRON), ringsOn(0.078, [-0.16, -0.03, 0.1, 0.23, 0.297], y));
  g.add(cylinderAlong(0.062, 0.008, 0, y, 0.395, 0x3b3f46, 22), cylinderAlong(0.012, 0.014, 0, y, 0.4, BRASS), chimney(y + 0.07, 0.345, 0.045, 0.023), dome(0.03, y + 0.07, 0.15, body), dome(0.021, y + 0.072, 0.02), cylinderUp(0.008, 0.02, 0, y + 0.074, -0.12, BRASS, 10));
  g.add(both(s => group(slab(0.036, 0.007, 0.6, body, s * 0.093, 0.108, 0.06, 0.002), slab(0.004, 0.007, 0.6, CREAM, s * 0.1115, 0.108, 0.06, 0.001), slab(0.005, 0.085, 0.1, IRON, s * 0.1, 0.13, 0.35, 0.002), cylinderAlong(0.024, 0.09, s * 0.086, 0.062, 0.3, body))));
  g.add(both(s => group(...[-0.09, 0.04, 0.17].map(z => { const m = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.004, 4, 16, Math.PI), materialOf(body)); m.rotation.y = Math.PI / 2; m.position.set(s * 0.104, 0.054, z); return m; }))));
  g.add(cabOf(body, -0.37, -0.2, 0.262), drivers([-0.09, 0.04, 0.17], 0.054, SILVER), both(s => group(wheel(0.09, -0.29, 0.032, s, 'spokes', SILVER, 0.016), wheel(0.088, 0.285, 0.027, s, 'spokes', SILVER, 0.014), wheel(0.088, 0.37, 0.027, s, 'spokes', SILVER, 0.014))));
  g.add(handrail(y + 0.04, -0.18, 0.38, 0.072, SILVER), both(s => group(slab(0.0024, 0.024, 0.11, BRASS, s * 0.1125, 0.119, 0.02, 0.0004), slab(0.0028, 0.014, 0.1, 0x1b1b1d, s * 0.1125, 0.124, 0.02, 0.0004), slab(0.005, 0.006, 0.3, SILVER, s * 0.112, 0.06, 0.12, 0.001), slab(0.0022, 0.004, 0.13, CREAM, s * 0.106, 0.128, -0.285, 0.0004), slab(0.0022, 0.004, 0.13, CREAM, s * 0.106, 0.074, -0.285, 0.0004))));
  g.add(slab(0.205, 0.005, 0.15, shade(IRON, 1.7), 0, 0.274, -0.285, 0.004), ...[-0.03, 0.1, 0.23].map(z => cylinderAlong(0.0798, 0.0025, 0, y, z + 0.005, CREAM, 24)), slab(0.05, 0.014, 0.004, BUFFER, 0, 0.106, 0.436, 0.001), slab(0.036, 0.006, 0.005, BRASS, 0, 0.11, 0.4365, 0.0006));
  return g.add(buffers(0.43, 1), slab(0.18, 0.008, 0.07, IRON, 0, 0.078, 0.405, 0.002), lamp(0, 0.24, 0.396, 0.013), both(s => lamp(s * 0.072, 0.094, 0.436, 0.01)));
}
function tender(color: number): THREE.Group {
  const body = shade(color, 0.72), g = group(slab(0.212, 0.12, 0.4, body, 0, 0.064, 0, 0.012), slab(0.18, 0.012, 0.3, 0x17171a, 0, 0.183, 0.03, 0.01), slab(0.215, 0.004, 0.38, CREAM, 0, 0.094, 0, 0.01), slab(0.215, 0.004, 0.38, CREAM, 0, 0.158, 0, 0.01));
  for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.016 + (i % 3) * 0.004), materialOf(0x222226)); m.position.set(-0.06 + (i * 37 % 13) * 0.01, 0.196 + (i % 4) * 0.004, -0.08 + (i * 29 % 23) * 0.0095); g.add(m); }
  g.add(slab(0.2145, 0.052, 0.36, shade(body, 0.86), 0, 0.1, 0, 0.01), both(k => group(cylinderUp(0.0028, 0.07, k * 0.098, 0.12, -0.196, SILVER, 6), slab(0.004, 0.012, 0.36, IRON, k * 0.1, 0.182, 0.01, 0.001))));
  return g.add(both(s => group(...[-0.13, 0, 0.13].map(z => wheel(0.09, z, 0.034, s, 'spokes', SILVER, 0.016)))), couplings(0.4), buffers(-0.2, -1));
}
function bogieCoach(color: number): THREE.Group { // cream over the line's colour, a raised roof with little windows
  const long = 0.9, e = long / 2, s = shell({ from: -e, to: e, high: 0.248 }), low = shade(color, 0.72), g = skin(s, -e, e, low);
  g.add(strip(s, -e + 0.001, e - 0.001, 0.31, 0.56, CREAM, 0.0008), strip(s, -e, e, 0.6, 1, 0x6b6f78, 0.0016), windows(s, -e + 0.075, e - 0.075, 9, 0.024), strip(s, -e + 0.004, e - 0.004, 0.3, 0.312, BRASS, 0.0012));
  for (const z of [-e + 0.036, e - 0.036]) g.add(strip(s, z - 0.022, z + 0.022, 0.05, 0.5, shade(low, 0.8), 0.0011), strip(s, z - 0.013, z + 0.013, 0.35, 0.48, GLASS, 0.0016));
  g.add(slab(0.092, 0.024, long - 0.07, 0x7d818a, 0, 0.247, 0, 0.006), slab(0.106, 0.006, long - 0.05, 0x6b6f78, 0, 0.27, 0, 0.006));
  for (let i = 0; i < 12; i++) g.add(slab(0.0935, 0.011, 0.034, SKY, 0, 0.254, -0.37 + i * 0.0673, 0.001));
  g.add(gutter(s, -e, e, 0x34373d, 0.572), strip(s, -e + 0.004, e - 0.004, 0.07, 0.085, BRASS, 0.0012), both(k => group(slab(0.002, 0.018, 0.2, 0x8f2a26, k * 0.1105, 0.205, 0, 0.0004), slab(0.0024, 0.007, 0.17, CREAM, k * 0.1105, 0.2105, 0, 0.0004), ...[-e + 0.036, e - 0.036].map(z => group(slab(0.03, 0.004, 0.05, IRON, k * 0.1, 0.036, z, 0.001), slab(0.0036, 0.05, 0.003, BRASS, k * 0.1135, 0.09, z + 0.024, 0.0006))))));
  return g.add(underneath(long), folds(long), tails(-e));
}

// ---------- diesel, electric, modern ----------

function diesel(color: number): THREE.Group { // a round nose under a high cab
  const e = 0.42, high = shape([-e, 0.262], [0.18, 0.262], [0.225, 0.258], [0.275, 0.196], [0.36, 0.182], [0.405, 0.158], [e, 0.128]), plan = shape([-e, 1], [0.24, 1], [0.34, 0.93], [0.4, 0.74], [e, 0.54]), s = shell({ from: -e, to: e, high, plan }), g = skin(s, -e, e, color, 40);
  g.add(strip(s, -e + 0.002, e - 0.006, 0.17, 0.27, CREAM), strip(s, -e + 0.002, e - 0.02, 0.285, 0.3, CREAM), strip(s, -e, 0.17, 0.66, 1, ROOF, 0.0014));
  g.add(patch(s, [0.226, 0.272], [0.72, 0.97], GLASS, 0.0014, 6, 6), patch(s, [0.23, 0.24], [0.74, 0.95], SKY, 0.002, 2, 4), strip(s, 0.16, 0.215, 0.36, 0.5, GLASS, 0.0014), strip(s, 0.164, 0.211, 0.47, 0.485, SKY, 0.002), strip(s, 0.1, 0.145, 0.05, 0.5, shade(color, 0.78)), strip(s, 0.11, 0.135, 0.37, 0.48, GLASS, 0.0014));
  for (let i = 0; i < 5; i++) g.add(strip(s, -0.36 + i * 0.09, -0.29 + i * 0.09, 0.36, 0.49, SEAM, 0.001), ...[0, 1, 2, 3].map(k => strip(s, -0.357 + i * 0.09, -0.293 + i * 0.09, 0.375 + k * 0.03, 0.384 + k * 0.03, SILVER, 0.0016)));
  for (const z of [-0.27, -0.12, 0.03]) g.add(cylinderUp(0.04, 0.008, 0, 0.264, z, TRIM, 20), cylinderUp(0.031, 0.009, 0, 0.2645, z, 0x2e3238, 20));
  g.add(strip(s, 0.24, e - 0.012, 0.275, 0.5, CREAM, 0.0012), strip(s, -e + 0.002, e - 0.02, 0.29, 0.345, shade(color, 0.62), 0.0013), strip(s, -e, 0.2, 0.6, 0.625, CREAM, 0.0018)); // cream over its nose, a dark line along it
  g.add(both(k => group(cylinderAlong(0.007, 0.034, k * 0.03, 0.276, 0.17, BRASS, 8), cylinderUp(0.0026, 0.09, k * 0.1125, 0.1, 0.095, SILVER, 6), cylinderUp(0.0026, 0.09, k * 0.1125, 0.1, 0.15, SILVER, 6), slab(0.022, 0.003, 0.05, IRON, k * 0.102, 0.04, 0.122, 0.001))), slab(0.0024, 0.07, 0.004, CREAM, 0, 0.2, 0.258, 0.0004));
  g.add(slab(0.09, 0.02, 0.09, 0x4a4f57, 0, 0.262, -0.36, 0.005), ...[0, 1, 2].map(i => slab(0.08, 0.004, 0.012, SEAM, 0, 0.281, -0.385 + i * 0.025, 0.001)));
  return g.add(slab(0.05, 0.016, 0.05, IRON, 0, 0.262, 0.12, 0.004), lamp(0, 0.152, e - 0.002, 0.016), both(k => lamp(k * 0.048, 0.092, e + 0.001, 0.01)), slab(0.17, 0.034, 0.03, IRON, 0, 0.022, e - 0.02, 0.008), underneath(e * 2, 0.034), couplings(e * 2 - 0.01));
}
function steelCoach(color: number): THREE.Group { // ribbed steel, the line's colour round the windows
  const long = 0.98, e = long / 2, s = shell({ from: -e, to: e, high: 0.254 }), g = skin(s, -e, e, SILVER);
  g.add(strip(s, -e + 0.001, e - 0.001, 0.325, 0.51, color), windows(s, -e + 0.1, e - 0.1, 9, 0.02, 0.35, 0.485), strip(s, -e, e, 0.62, 1, 0x9aa1a9, 0.0014));
  for (const v of [0.09, 0.14, 0.19, 0.24, 0.29]) g.add(strip(s, -e + 0.003, e - 0.003, v, v + 0.012, 0x8d949c, 0.0008));
  for (const z of [-e + 0.052, e - 0.052]) g.add(strip(s, z - 0.026, z + 0.026, 0.05, 0.505, 0xb3bac1, 0.0013), strip(s, z - 0.014, z + 0.014, 0.35, 0.48, GLASS, 0.0018));
  for (let i = -2; i <= 2; i++) g.add(slab(0.05, 0.007, 0.07, 0x858c94, 0, 0.256, i * 0.18, 0.004));
  g.add(gutter(s, -e, e, 0x6f767e, 0.555), strip(s, -e + 0.003, e - 0.003, 0.325, 0.337, shade(color, 0.6), 0.0014), strip(s, -e + 0.003, e - 0.003, 0.5, 0.512, shade(color, 0.6), 0.0014), both(k => group(...[-e + 0.052, e - 0.052].map(z => group(slab(0.024, 0.004, 0.05, IRON, k * 0.102, 0.038, z, 0.001), slab(0.0036, 0.05, 0.003, CHROME, k * 0.1135, 0.09, z + 0.024, 0.0006))))));
  return g.add(underneath(long), folds(long), tails(-e));
}
const doorsAt = (s: Section, zs: number[], color: number, wide = 0.05) => group(...zs.map(z => group(strip(s, z - wide, z + wide, 0.03, 0.52, color, 0.0024), strip(s, z - wide * 0.8, z - wide * 0.2, 0.36, 0.46, GLASS, 0.0031), strip(s, z + wide * 0.2, z + wide * 0.8, 0.36, 0.46, GLASS, 0.0031), strip(s, z - 0.001, z + 0.001, 0.03, 0.52, SEAM, 0.0034))));
const coolers = (y: number, zs: number[], long = 0.15) => group(...zs.map(z => group(slab(0.12, 0.013, long, 0xaeb4ba, 0, y, z, 0.006), ...[-1, 1].map(k => cylinderUp(0.024, 0.003, 0, y + 0.012, z + k * long / 4, TRIM, 16)))));

const foldsBehind = (long: number) => slab(0.15, 0.17, GAP / 2 + 0.004, 0x24272c, 0, 0.06, -long / 2 - GAP / 4, 0.002);

function electric(color: number, cab: boolean): THREE.Group { // a city train with wide doors, its power from a rail beside the track
  const long = 0.98, e = long / 2, tip = cab ? shape([-e, 1], [e - 0.05, 1], [e - 0.015, 0.95], [e, 0.88]) : () => 1, high = cab ? shape([-e, 0.258], [e - 0.07, 0.258], [e - 0.02, 0.246], [e, 0.222]) : 0.258, s = shell({ from: -e, to: e, high, plan: tip, flat: true }), g = skin(s, -e, e, WHITE, 32), front = cab ? e - 0.13 : e;
  g.add(strip(s, -e + 0.002, front - 0.01, 0.335, 0.5, GLASS), windows(s, -e + 0.015, front - 0.02, 8, 0.012, 0.345, 0.49), strip(s, -e + 0.001, e - 0.004, 0.13, 0.225, color), strip(s, -e, cab ? e - 0.07 : e, 0.6, 1, 0xc9ced3, 0.0014), doorsAt(s, cab ? [-0.32, -0.02, 0.26] : [-0.32, 0, 0.32], color), coolers(0.257, cab ? [-0.25, 0.12] : [-0.22, 0.22]));
  if (cab) g.add(strip(s, e - 0.1, e - 0.05, 0.34, 0.49, GLASS, 0.0014), strip(s, e - 0.045, e - 0.001, 0.02, 0.6, color, 0.0012), slab(0.178, 0.084, 0.005, GLASS, 0, 0.128, e, 0.006), slab(0.16, 0.012, 0.0056, SKY, 0, 0.192, e + 0.0004, 0.003), slab(0.186, 0.05, 0.005, color, 0, 0.07, e, 0.006), slab(0.07, 0.013, 0.0062, 0xf4a52a, 0, 0.197, e + 0.0004, 0.001), both(k => group(slab(0.032, 0.013, 0.004, LENS, k * 0.066, 0.092, e + 0.003, 0.005), slab(0.012, 0.013, 0.004, TAIL, k * 0.038, 0.092, e + 0.003, 0.003))), slab(0.18, 0.03, 0.02, IRON, 0, 0.022, e - 0.008, 0.006));
  g.add(gutter(s, -e, cab ? e - 0.06 : e, color, 0.545), strip(s, -e + 0.001, e - 0.006, 0, 0.075, 0x4a5058, 0.0012), ...(cab ? [-0.32, -0.02, 0.26] : [-0.32, 0, 0.32]).map(z => group(both(k => slab(0.026, 0.004, 0.1, 0xe6c02f, k * 0.1, 0.043, z, 0.001)), strip(s, z - 0.05, z + 0.05, 0.525, 0.545, 0x24272c, 0.0026)))); // yellow steps under the doors
  g.add(...(cab ? [0.0] : [-0.02]).map(z => slab(0.1, 0.012, 0.09, 0x8e959c, 0, 0.257, z, 0.005)), both(k => slab(0.006, 0.006, long * 0.8, 0x9ba2a9, k * 0.055, 0.257, -0.05, 0.002)));
  return g.add(underneath(long), cab ? foldsBehind(long) : folds(long));
}
function modern(color: number, cab: boolean, rear = false): THREE.Group { // a long low nose, one dark band of glass
  const long = cab ? 1.08 : 1, e = long / 2, n = e - 0.34, plan = cab ? shape([-e, 1], [n + 0.05, 1], [n + 0.2, 0.92], [n + 0.3, 0.68], [e, 0.36]) : () => 1, high = cab ? shape([-e, 0.256], [n, 0.256], [n + 0.1, 0.236], [n + 0.21, 0.178], [n + 0.3, 0.126], [e, 0.092]) : 0.256;
  const base = 0.032, s = shell({ from: -e, to: e, high, plan, base }), g = skin(s, -e, e, WHITE, 48), last = cab ? n - 0.03 : e;
  g.add(strip(s, -e + 0.001, last, 0.32, 0.505, 0x1d242c), windows(s, -e + 0.02, last - 0.012, cab ? 6 : 9, 0.008, 0.34, 0.49), strip(s, -e + 0.001, cab ? e - 0.03 : e, 0.11, 0.16, color), strip(s, -e, cab ? n + 0.02 : e, 0.6, 0.66, color, 0.001), strip(s, -e + 0.001, cab ? e - 0.05 : e, 0, 0.06, 0x7c838b));
  g.add(doorsAt(s, cab ? [-0.36, 0.02] : [-0.35, 0.35], color, 0.036), slab(0.1, 0.008, long * 0.5, 0xdfe3e6, 0, 0.257, cab ? -0.17 : 0, 0.02), slab(0.07, 0.004, long * 0.42, 0x355a78, 0, 0.265, cab ? -0.17 : 0, 0.01));
  if (cab) g.add(patch(s, [n + 0.085, n + 0.2], [0.68, 1], 0x1d242c, 0.0014, 14, 8), patch(s, [n + 0.1, n + 0.125], [0.72, 1], SKY, 0.002, 4, 6), strip(s, n + 0.2, n + 0.318, 0.4, 0.53, SEAM, 0.0014), strip(s, n + 0.24, n + 0.316, 0.43, 0.51, rear ? TAIL : LENS, 0.002));
  g.add(strip(s, -e + 0.001, last, 0.29, 0.315, shade(color, 1.5), 0.0012), strip(s, -e + 0.001, cab ? e - 0.05 : e, 0.075, 0.105, 0xb9bfc5, 0.001), both(k => slab(0.008, 0.012, long * (cab ? 0.5 : 0.86), 0xd3d8dc, k * 0.07, 0.25, cab ? -0.2 : 0, 0.004)), ...(cab ? [-0.36, 0.02] : [-0.35, 0.35]).map(z => strip(s, z - 0.038, z + 0.038, 0.525, 0.545, 0xe6c02f, 0.0026)));
  if (cab) g.add(strip(s, n + 0.06, e - 0.012, 0.18, 0.24, color, 0.0012), strip(s, n + 0.02, e - 0.03, 0.02, 0.09, 0x3a4048, 0.0014), patch(s, [n + 0.088, n + 0.092], [0.68, 1], color, 0.0022, 1, 8), slab(0.02, 0.014, 0.012, 0x3a4048, 0, 0.05, e - 0.001, 0.004)); // its colour runs down the nose
  return g.add(bogie(-e + 0.15), bogie(cab ? n - 0.02 : e - 0.15), slab(0.2, 0.02, long * 0.36, 0x7c838b, 0, 0.024, cab ? -0.12 : 0, 0.01), cab ? foldsBehind(long) : folds(long));
}

// ---------- goods ----------

function shunter(color: number): THREE.Group { // a hood with a cab in the middle of it
  const g = group(slab(0.216, 0.022, 0.78, IRON, 0, 0.06, 0, 0.006), slab(0.13, 0.1, 0.36, color, 0, 0.082, 0.19, 0.012), slab(0.13, 0.086, 0.2, color, 0, 0.082, -0.27, 0.012), slab(0.204, 0.13, 0.17, color, 0, 0.082, -0.08, 0.006), slab(0.216, 0.012, 0.19, ROOF, 0, 0.248, -0.08, 0.006), slab(0.2, 0.052, 0.166, GLASS, 0, 0.19, -0.08, 0.004), slab(0.206, 0.014, 0.172, color, 0, 0.238, -0.08, 0.004));
  for (const x of [-1, 1]) for (const z of [-0.162, -0.08, 0.002]) g.add(slab(0.008, 0.054, 0.01, color, x * 0.099, 0.19, z, 0.001));
  for (let i = 0; i < 7; i++) g.add(slab(0.1325, 0.052, 0.012, SEAM, 0, 0.106, 0.06 + i * 0.036, 0.001));
  for (let i = 0; i < 8; i++) for (const e of [-1, 1]) { const m = slab(0.0135, 0.022, 0.004, i % 2 ? 0x1d1f22 : 0xf2b41f, -0.094 + i * 0.027, 0.0605, e * 0.391, 0.0005); g.add(m); }
  g.add(both(s => group(slab(0.004, 0.004, 0.74, 0xf2b41f, s * 0.104, 0.128, 0, 0.001), ...[-0.36, -0.2, 0.05, 0.2, 0.36].map(z => slab(0.004, 0.05, 0.004, 0xf2b41f, s * 0.104, 0.08, z, 0.0005)))), cylinderUp(0.013, 0.03, 0.02, 0.18, 0.12, IRON, 10), lamp(0, 0.158, 0.372, 0.013), both(s => lamp(s * 0.045, 0.108, 0.373, 0.009)), tails(-0.392, 0.066));
  g.add(slab(0.1, 0.004, 0.1, 0x3a3f46, 0, 0.182, 0.24, 0.002), cylinderUp(0.03, 0.006, 0, 0.184, 0.24, SEAM, 16), both(s => group(slab(0.003, 0.018, 0.16, CREAM, s * 0.1035, 0.112, -0.08, 0.0005), slab(0.003, 0.016, 0.34, CREAM, s * 0.0662, 0.088, 0.19, 0.0005), slab(0.02, 0.004, 0.05, SILVER, s * 0.1, 0.036, -0.34, 0.001), slab(0.02, 0.004, 0.05, SILVER, s * 0.1, 0.036, 0.34, 0.001))), slab(0.05, 0.01, 0.012, 0xf6a21c, 0, 0.26, -0.08, 0.003));
  return g.add(bogie(-0.25, 0.034), bogie(0.25, 0.034), slab(0.12, 0.03, 0.2, TRIM, 0, 0.026, 0, 0.006), couplings(0.78));
}
const wagonFrame = (long: number) => group(slab(0.2, 0.016, long, IRON, 0, 0.062, 0, 0.003), bogie(-long / 2 + 0.12), bogie(long / 2 - 0.12), couplings(long), tails(-long / 2, 0.063));
function boxWagon(): THREE.Group {
  const long = 0.72, g = wagonFrame(long), RUST = 0x9c4a35;
  g.add(slab(0.214, 0.154, long - 0.01, RUST, 0, 0.078, 0, 0.004), slab(0.224, 0.01, long, 0xa7adb3, 0, 0.231, 0, 0.004), both(s => group(slab(0.006, 0.138, 0.19, shade(RUST, 1.2), s * 0.108, 0.084, 0, 0.001), slab(0.008, 0.005, 0.38, IRON, s * 0.109, 0.222, 0.06, 0.001))));
  for (let i = 0; i < 9; i++) if (Math.abs(i - 4) > 1) g.add(both(s => slab(0.005, 0.15, 0.007, shade(RUST, 0.8), s * 0.108, 0.08, -0.33 + i * 0.0825, 0.001)));
  g.add(words('RAIL', 0.05, 0.1125, 0.125, 0.235, CREAM), ...Array.from({ length: 6 }, (_, i) => slab(0.218, 0.004, 0.006, 0x8b9197, 0, 0.24, -0.3 + i * 0.12, 0.001)), slab(0.05, 0.004, long - 0.04, 0x7f868c, 0, 0.243, 0, 0.001));
  for (let i = 0; i < 5; i++) g.add(both(s => slab(0.004, 0.003, 0.05, SILVER, s * 0.1125, 0.095 + i * 0.028, -0.325, 0.0006)));
  return g;
}
function hopper(): THREE.Group {
  const long = 0.66, g = wagonFrame(long), GREY = 0x6f7b86;
  g.add(slab(0.212, 0.1, long - 0.02, GREY, 0, 0.082, 0, 0.006), slab(0.222, 0.012, long - 0.01, shade(GREY, 0.75), 0, 0.176, 0, 0.004));
  for (let i = 0; i < 9; i++) g.add(both(s => slab(0.007, 0.1, 0.01, shade(GREY, 0.8), s * 0.108, 0.082, -0.28 + i * 0.07, 0.001)));
  for (let i = 0; i < 90; i++) { const x = (i * 37 % 19) / 9 - 1, z = (i * 53 % 61) / 30 - 1, m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.018 + i % 4 * 0.004), new THREE.MeshStandardMaterial({ color: [0xb09a76, 0x9c8867, 0xbfaa86][i % 3]!, roughness: 1 })); m.position.set(x * 0.082, 0.184 + 0.03 * (1 - x * x) * (0.6 + 0.4 * Math.cos(z * 9)), z * 0.28); m.rotation.y = i; g.add(m); }
  g.add(both(s => group(slab(0.003, 0.03, 0.12, 0xe9b53a, s * 0.1115, 0.12, 0.1, 0.0005), slab(0.003, 0.03, 0.07, CREAM, s * 0.1115, 0.12, -0.12, 0.0005))));
  return g;
}
function tankWagon(): THREE.Group {
  const long = 0.68, g = wagonFrame(long), STEEL = 0xd3d8dc, y = 0.162;
  g.add(cylinderAlong(0.086, long - 0.12, 0, y, 0, STEEL, 28), cylinderAlong(0.0872, 0.1, 0, y, 0, 0x2e6da4, 28));
  for (const e of [-1, 1]) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.086, 24, 12), materialOf(STEEL)); m.scale.z = 0.4; m.position.set(0, y, e * (long / 2 - 0.06)); g.add(m, cylinderAlong(0.0875, 0.008, 0, y, e * 0.2, 0x8b9299, 28)); }
  g.add(words('OIL', 0.05, 0.088, 0.137, 0, CREAM), both(k => slab(0.0026, 0.026, 0.026, 0xf08a1f, k * 0.0865, 0.15, -0.22, 0.0004)), both(k => cylinderAlong(0.0025, 0.4, k * 0.03, 0.258, 0, SILVER, 6)), ...[-0.2, 0.2].map(z => slab(0.12, 0.05, 0.03, IRON, 0, 0.076, z, 0.003)));
  return g.add(cylinderUp(0.024, 0.02, 0, 0.243, 0, TRIM, 14), slab(0.04, 0.003, 0.4, 0x8b9299, 0, 0.247, 0, 0.001), both(s => slab(0.004, 0.17, 0.004, 0x8b9299, s * 0.09, 0.07, 0.07, 0.001)));
}
function containerWagon(): THREE.Group {
  const long = 0.8, g = wagonFrame(long);
  [[-0.2, 0x2f6d7d], [0.2, 0xc9722c]].forEach(([z, c]) => { g.add(slab(0.2, 0.156, 0.37, c!, 0, 0.08, z!, 0.001)); for (let i = 0; i < 16; i++) g.add(both(s => slab(0.004, 0.136, 0.011, shade(c!, 0.82), s * 0.1005, 0.09, z! - 0.17 + i * 0.0227, 0.0004)), slab(0.186, 0.002, 0.011, shade(c!, 0.82), 0, 0.2355, z! - 0.17 + i * 0.0227, 0.0004)); });
  g.add(words('SEA', 0.06, 0.103, 0.13, 0.2, CREAM), words('LINE', 0.05, 0.103, 0.135, -0.2, CREAM));
  return g;
}

// ---------- the trains ----------

export type Train = { name: string; note: string; cars: { kind: string; make: (color: number) => THREE.Group; long: number; back?: boolean }[] }; // the first in front; kind: cars that look the same; back: it faces the other way
const car = (kind: string, make: (color: number) => THREE.Group, long: number, back = false) => ({ kind, make, long, ...(back ? { back } : {}) });
export const TRAINS: Train[] = [
  { name: 'Steam', note: 'a new city', cars: [car('engine', steamEngine, 0.62), car('coach', woodenCoach, 0.56), car('coach', woodenCoach, 0.56), car('coach', woodenCoach, 0.56), car('coach', woodenCoach, 0.56), car('coach', woodenCoach, 0.56)] },
  { name: 'Late steam', note: 'from 50 edits', cars: [car('engine', expressEngine, 0.87), car('tender', tender, 0.4), car('coach', bogieCoach, 0.9), car('coach', bogieCoach, 0.9), car('coach', bogieCoach, 0.9)] },
  { name: 'Diesel', note: 'from 200 edits', cars: [car('engine', diesel, 0.84), car('coach', steelCoach, 0.98), car('coach', steelCoach, 0.98), car('coach', steelCoach, 0.98)] },
  { name: 'Electric', note: 'from 600 edits', cars: [car('cab', c => electric(c, true), 0.98), car('coach', c => electric(c, false), 0.98), car('coach', c => electric(c, false), 0.98), car('cab', c => electric(c, true), 0.98, true)] },
  { name: 'Modern', note: 'from 1500 edits', cars: [car('cab', c => modern(c, true), 1.08), car('coach', c => modern(c, false), 1), car('coach', c => modern(c, false), 1), car('rear', c => modern(c, true, true), 1.08, true)] },
  { name: 'Goods', note: 'the freight line', cars: [car('engine', () => shunter(0xd9722a), 0.78), car('box', boxWagon, 0.72), car('hopper', hopper, 0.66), car('tank', tankWagon, 0.68), car('container', containerWagon, 0.8), car('box', boxWagon, 0.72), car('hopper', hopper, 0.66)] },
];
export const lengthOf = (t: Train) => t.cars.reduce((n, c) => n + c.long + GAP, -GAP);
// All of one train along z, its middle at 0.
export function trainOf(t: Train, color: number): THREE.Group {
  const g = new THREE.Group();
  let z = lengthOf(t) / 2;
  for (const c of t.cars) { const m = c.make(color); m.position.z = z - c.long / 2; if (c.back) m.rotation.y = Math.PI; g.add(m); z -= c.long + GAP; }
  return g;
}
