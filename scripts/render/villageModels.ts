// The village airfield (docs/airport.md): what a small young project gets first, all of old wood. A barn for a hangar,
// an open shelter, a hut with a porch, and a log gate where the track leaves the street. Units are road cells; +z is the
// street, -z the grass where the planes stand.
import * as THREE from 'three';
import { box, cylinder, group } from './made.ts';
import { rod, solid } from './stationModels.ts';

const BOARDS = [0x9b8468, 0x8b7459, 0xa8937a, 0x7d6a54, 0x93806b], LOG = 0x7a6047, RUST = [0x9c5b3c, 0x8a6a58, 0x9a8f86, 0xa8704a, 0x7f7a75], DARK = 0x2c2620, HAY = 0xd9b65c, CREAM = 0xe9dfc4, RED = 0xa5432f;
const pick = (list: number[], i: number) => list[Math.abs(Math.round(Math.sin(i * 12.9898) * 43758)) % list.length]!, slip = (i: number, by: number) => (Math.abs(Math.sin(i * 78.233) * 43758) % 1 - 0.5) * by;

// Upright boards side by side along x at z, up to top(x); each its own grey, some a little short. gap: no boards between these.
function boards(w: number, z: number, top: (x: number) => number, seed: number, gap: [number, number] | null = null, over = 0): THREE.Group {
  const g = group(), n = Math.round(w / 0.085); for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * w, open = gap && x > gap[0] && x < gap[1], y = open ? over : 0.015, h = top(x) - y - Math.max(0, slip(i + seed, 0.03)); g.add(box(w / n - 0.007, h, 0.022, pick(BOARDS, i + seed), x, y, z + slip(i * 3 + seed, 0.006), 0.002)); } return g;
}
// A slope of old tin sheets from the ridge (y0, z0) to the eave (y1, z1), some rusted, one patched, one lifted.
function tin(w: number, y0: number, z0: number, y1: number, z1: number, seed: number): THREE.Group {
  const g = group(), n = Math.round(w / 0.24), long = Math.hypot(y1 - y0, z1 - z0), tilt = Math.atan2(y0 - y1, z1 - z0);
  for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { const q = group(box(w / n + 0.012, 0.012, long / 2 + 0.03, pick(RUST, i * 2 + k + seed), 0, 0, 0, 0.002)); for (let r = -1; r <= 1; r++) q.add(box(0.012, 0.02, long / 2 + 0.03, new THREE.Color(pick(RUST, i * 2 + k + seed)).multiplyScalar(0.86).getHex(), r * w / n * 0.3, 0, 0, 0.002)); const e = (k + 0.5) / 2; q.position.set(((i + 0.5) / n - 0.5) * w, y0 + (y1 - y0) * e + (k ? 0 : 0.012), z0 + (z1 - z0) * e); q.rotation.x = tilt + slip(i + k + seed, 0.03); g.add(q); }
  return g;
}
const bale = (x: number, z: number, y = 0, turn = 0) => { const m = cylinder(0.11, 0.2, HAY, 0, 0, 0, 18); m.rotation.z = Math.PI / 2; const g = group(m, ...[-0.05, 0.05].map(k => { const r = cylinder(0.112, 0.008, 0xb8923f, 0, 0, 0, 18); r.rotation.z = Math.PI / 2; r.position.x = k + 0.0; return r; })); g.position.set(x, y + 0.11, z); g.rotation.y = turn; return g; };
const drum = (x: number, z: number, color: number) => group(cylinder(0.055, 0.17, color, x, 0, z, 16), ...[0.05, 0.115].map(y => cylinder(0.058, 0.008, new THREE.Color(color).multiplyScalar(0.8).getHex(), x, y, z, 16)));
const tyre = (x: number, y: number, z: number) => { const m = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.024, 8, 18), solid(DARK)); m.position.set(x, y, z); return m; };

// 3.2 by 1.8. Its great doors look at the grass; a cart door at the back stands open on hay and the tail of an old plane.
export function barn(): THREE.Group {
  const w = 2.9, d = 1.5, eave = 0.56, top = 1.12, g = group(box(w + 0.16, 0.012, d + 0.2, 0xa8926a, 0, 0, 0, 0.02), box(w - 0.06, 0.004, d - 0.06, 0x6d5a42, 0, 0.012, 0, 0.004));
  g.add(boards(w, d / 2, () => eave, 3, [-0.42, 0.42], 0.44), boards(w, -d / 2, () => eave, 9, [-0.95, 0.95], 0.5)); // the long sides
  for (const s of [-1, 1]) { const q = boards(d, 0, x => eave + (top - eave) * (1 - Math.abs(x) / (d / 2)), 20 + s, s > 0 ? [-0.12, 0.12] : null, 0.3); q.rotation.y = Math.PI / 2; q.position.x = s * w / 2; g.add(q, box(0.03, 0.17, 0.2, DARK, s * (w / 2 + 0.002), 0.66, 0, 0.002), ...[-1, 1].map(k => rod([s * (w / 2 + 0.02), 0.66, k * 0.1], [s * (w / 2 + 0.02), 0.83, -k * 0.1], 0.008, CREAM))); }
  g.add(tin(w + 0.22, top + 0.03, 0, eave - 0.05, d / 2 + 0.13, 4), tin(w + 0.22, top + 0.03, 0, eave - 0.05, -d / 2 - 0.13, 11), box(w + 0.24, 0.03, 0.07, 0x8a6a58, 0, top + 0.025, 0, 0.006));
  for (const x of [-w / 2, -w / 6, w / 6, w / 2]) for (const z of [-d / 2, d / 2]) g.add(box(0.06, eave, 0.06, LOG, x, 0.01, z, 0.006));
  for (const s of [-1, 1]) { g.add(box(0.44, 0.44, 0.025, RED, s * 0.68, 0.02, d / 2 + 0.03, 0.003), ...[0.05, 0.4].map(y => box(0.44, 0.04, 0.034, CREAM, s * 0.68, y, d / 2 + 0.032, 0.002)), rod([s * 0.48, 0.07, d / 2 + 0.05], [s * 0.88, 0.41, d / 2 + 0.05], 0.014, CREAM)); }
  g.add(box(1.86, 0.03, 0.03, LOG, 0, 0.47, d / 2 + 0.035, 0.003), bale(-0.26, 0.42), bale(0.02, 0.36, 0, 0.3), bale(-0.14, 0.38, 0.2), box(0.03, 0.34, 0.24, CREAM, 0.27, 0.05, 0.34, 0.01), box(0.036, 0.1, 0.24, RED, 0.27, 0.24, 0.34, 0.006));
  g.add(drum(1.2, d / 2 + 0.14, 0x3f6a7d), drum(1.06, d / 2 + 0.16, RED), tyre(-1.2, 0.07, d / 2 + 0.06), tyre(-1.08, 0.07, d / 2 + 0.08), rod([-1.34, 0, d / 2 + 0.2], [-1.3, 0.5, d / 2 + 0.03], 0.01, LOG), rod([-1.44, 0, d / 2 + 0.2], [-1.4, 0.5, d / 2 + 0.03], 0.01, LOG), ...[1, 2, 3, 4].map(i => rod([-1.345 + i * 0.008, i * 0.1, d / 2 + 0.2 - i * 0.034], [-1.445 + i * 0.008, i * 0.1, d / 2 + 0.2 - i * 0.034], 0.007, LOG)));
  return g;
}
// 1.7 by 1.5: a tin roof on leaning posts, a workbench and drums beneath, open on all sides.
export function shelter(): THREE.Group {
  const g = group(box(1.62, 0.01, 1.36, 0xb39a6c, 0, 0, 0, 0.03)), h = 0.52; for (const x of [-0.72, 0, 0.72]) for (const [z, y] of [[-0.6, h + 0.12], [0.6, h - 0.06]] as const) g.add(rod([x + slip(x * 9 + z, 0.05), 0, z], [x, y, z], 0.024, LOG)); 
  for (const [z, y] of [[-0.6, h + 0.12], [0.6, h - 0.06]] as const) g.add(rod([-0.8, y, z], [0.8, y + 0.01, z], 0.018, LOG)); for (const x of [-0.72, 0.72]) g.add(rod([x, 0.2, 0.6], [x * 0.7, h - 0.06, 0.6], 0.012, LOG));
  g.add(tin(1.72, h + 0.18, -0.74, h - 0.05, 0.74, 7), box(0.6, 0.02, 0.2, 0xa8937a, -0.36, 0.2, 0.42, 0.003), ...[-0.6, -0.12].map(x => box(0.03, 0.2, 0.18, LOG, x, 0, 0.42, 0.002)), box(0.12, 0.07, 0.08, RED, -0.5, 0.22, 0.42, 0.004), box(0.06, 0.05, 0.06, 0x3f6a7d, -0.24, 0.22, 0.44, 0.004), drum(0.36, 0.44, RED), drum(0.5, 0.42, 0x3f6a7d), drum(0.44, 0.3, 0x6e7378), tyre(0.05, 0.07, 0.52)); return g;
}
// 1.7 by 1: the hut, its porch towards the planes.
export function hut(): THREE.Group {
  const g = group(box(1.6, 0.012, 0.98, 0xb39a6c, 0, 0, 0, 0.03), box(1.24, 0.045, 0.82, 0x8b7459, 0, 0.01, 0, 0.004)), w = 1.06, h = 0.38, z0 = 0.34, z1 = -0.14, y = 0.055;
  for (let i = 0; i < 6; i++) { const c = pick(BOARDS, i * 5 + 2); for (const z of [z0, z1]) g.add(rod([-w / 2 - 0.05, y + 0.03 + i * 0.062, z], [w / 2 + 0.05, y + 0.03 + i * 0.062, z], 0.033, c)); for (const x of [-w / 2, w / 2]) g.add(rod([x, y + 0.03 + i * 0.062, z1 - 0.05], [x, y + 0.03 + i * 0.062, z0 + 0.05], 0.033, pick(BOARDS, i * 7))); } // laid logs, crossed at the corners
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) g.add(box(0.03, 0.055, 0.44 - i * 0.12, pick(BOARDS, i + 30), s * w / 2, y + h + i * 0.055, 0.1, 0.002));
  g.add(tin(w + 0.34, 0.7, 0.1, 0.4, 0.5, 2), tin(w + 0.34, 0.7, 0.1, 0.36, -0.52, 5), box(w + 0.36, 0.025, 0.06, 0x8a6a58, 0, 0.695, 0.1, 0.005)); for (const x of [-0.58, 0, 0.58]) g.add(rod([x, 0.05, -0.44], [x, 0.39, -0.44], 0.018, LOG)); g.add(rod([-0.6, 0.2, -0.44], [-0.02, 0.2, -0.44], 0.012, LOG));
  for (const z of [z0 + 0.03, z1 - 0.03]) g.add(box(0.17, 0.27, 0.02, 0x3f6a7d, 0.02, y, z, 0.002), ...[-0.34, 0.34].flatMap(x => [box(0.21, 0.17, 0.02, CREAM, x, y + 0.13, z, 0.002), box(0.17, 0.13, 0.03, 0x33424d, x, y + 0.15, z, 0.001), box(0.012, 0.13, 0.036, CREAM, x, y + 0.15, z, 0.001), box(0.17, 0.012, 0.036, CREAM, x, y + 0.21, z, 0.001)]));
  g.add(cylinder(0.035, 0.26, 0x55504a, 0.36, 0.55, 0.22, 10), cylinder(0.05, 0.015, 0x55504a, 0.36, 0.82, 0.22, 10), box(0.36, 0.02, 0.1, 0xa8937a, -0.3, 0.16, z0 + 0.13, 0.003), ...[-0.44, -0.16].map(x => box(0.025, 0.15, 0.09, LOG, x, 0.01, z0 + 0.13, 0.002)), box(0.4, 0.1, 0.02, CREAM, 0.02, 0.4, z0 + 0.09, 0.003), box(0.3, 0.02, 0.026, RED, 0.02, 0.44, z0 + 0.09, 0.001));
  return g;
}
// 3.2 along x: the log gate over the track, a painted plane on its board, post and rail fence to both sides.
export function gate(): THREE.Group {
  const g = group(), post = (x: number, h: number, r: number) => rod([x, 0, 0], [x + slip(x * 5, 0.02), h, 0], r, LOG); g.add(post(-0.52, 0.92, 0.036), post(0.52, 0.92, 0.036), rod([-0.68, 0.9, 0], [0.68, 0.92, 0], 0.034, 0x8b7459), rod([-0.52, 0.68, 0], [-0.32, 0.9, 0], 0.016, LOG), rod([0.52, 0.68, 0], [0.32, 0.9, 0], 0.016, LOG));
  g.add(box(0.62, 0.17, 0.026, 0xa8937a, 0, 0.66, 0, 0.004), box(0.56, 0.12, 0.032, CREAM, 0, 0.685, 0, 0.003), ...[-0.24, 0.24].map(x => rod([x, 0.82, 0], [x, 0.9, 0], 0.005, DARK)), ...([[0, 0.745, 0.3, 0.02], [-0.02, 0.745, 0.05, 0.1], [-0.13, 0.745, 0.026, 0.045]] as [number, number, number, number][]).map(([x, y, w, h]) => box(w, h, 0.04, RED, x, y - h / 2, 0, 0.004)));
  for (const s of [-1, 1]) { for (const x of [0.98, 1.54]) g.add(post(s * x, 0.3, 0.022)); for (const y of [0.12, 0.24]) g.add(rod([s * 0.52, y, 0], [s * 1.62, y + slip(s * 7 + y, 0.02), 0], 0.012, pick(BOARDS, y * 50 + s))); } return g;
}
