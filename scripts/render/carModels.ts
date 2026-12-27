// Our own vehicles for the new cities (docs/traffic.md), in real proportions: smooth bodies with glass,
// pillars, lamps, a grille, door lines, mirrors and proper wheels. In road units; they face +z.
//
//   a loft    a skin over cross-sections from the tail to the nose, the same on both sides
//   a patch   a piece of that skin in another colour, a hair above it: windows, lamps, lines
import * as THREE from 'three';
import { vehicleModel, VEHICLES, type Paint } from '../../shared/vehicles.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, group, MADE } from './made.ts';
import { letters } from './details.ts';
import type { Piece } from './scene.ts';
import { mixer, tipper } from './siteModels.ts';

type Spot = [x: number, y: number];
export type Section = (z: number) => Spot[]; // from the sill up to the middle of the top, for x >= 0

export const GLASS = 0x26313d, SKY = 0x5f7486, SEAM = 0x15171a, TYRE = 0x1c1d20, RIM = 0xb9bec6, DARK = 0x202327, TRIM = 0x34383e, CHROME = 0xd5d9de, LENS = 0xf4f7fa, TAIL = 0xb3161d, AMBER = 0xe08a1e, PLATE = 0xeef0ee;
const paint = (color: number, roughness = 0.38, metalness = 0.12) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
const SHINE: Record<number, [number, number]> = { [GLASS]: [0.12, 0.35], [SKY]: [0.2, 0.2], [SEAM]: [0.9, 0], [TYRE]: [0.95, 0], [DARK]: [0.8, 0], [TRIM]: [0.7, 0], [RIM]: [0.35, 0.5], [CHROME]: [0.25, 0.6] };
export const materialOf = (color: number) => paint(color, ...(SHINE[color] ?? [0.38, 0.12]));

// A smooth line through these numbers, at t from 0 to 1 along them.
function along(points: number[], t: number): number {
  const n = points.length - 1, f = Math.min(Math.max(t, 0), 1) * n, i = Math.min(Math.floor(f), n - 1), k = f - i;
  const p = (j: number) => points[Math.min(Math.max(j, 0), n)]!, a = p(i - 1), b = p(i), c = p(i + 1), d = p(i + 2);
  return b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)));
}
// A value that changes along the car: stops of [z, value], a smooth curve through them that never overshoots.
export const shape = (...stops: [number, number][]) => {
  const slope = stops.slice(1).map(([z, v], i) => (v - stops[i]![1]) / (z - stops[i]![0]));
  const lean = stops.map((_, i) => { const a = slope[i - 1] ?? slope[0]!, b = slope[i] ?? a; return a * b <= 0 ? 0 : 2 * a * b / (a + b); });
  return (z: number) => {
    if (z <= stops[0]![0]) return stops[0]![1];
    for (let i = 1; i < stops.length; i++) {
      const [z1, b] = stops[i]!, [z0, a] = stops[i - 1]!, d = z1 - z0, t = (z - z0) / d;
      if (z <= z1) return a * (1 + 2 * t) * (1 - t) ** 2 + lean[i - 1]! * d * t * (1 - t) ** 2 + b * t * t * (3 - 2 * t) + lean[i]! * d * t * t * (t - 1);
    }
    return stops.at(-1)![1];
  };
};

// The skin between z0 and z1, and v0 and v1 (0 at the sill, 1 at the middle of the top).
export function patch(section: Section, [z0, z1]: [number, number], [v0, v1]: [number, number], color: number, off = 0, zs = 10, vs = 5, lean = 0): THREE.Group {
  const g = new THREE.Group();
  for (const side of [1, -1]) {
    const at: number[] = [], index: number[] = [];
    const point = (z: number, v: number) => { const s = section(z); return new THREE.Vector3(along(s.map(p => p[0]), v), along(s.map(p => p[1]), v), z); };
    for (let i = 0; i <= zs; i++) for (let j = 0; j <= vs; j++) {
      const v = v0 + (v1 - v0) * j / vs, z = z0 + (z1 - z0) * i / zs + lean * (j / vs), e = 0.0015, p = point(z, v);
      if (off) p.addScaledVector(point(z + e, v).sub(point(z - e, v)).cross(point(z, Math.min(1, v + 0.02)).sub(point(z, Math.max(0, v - 0.02)))).normalize(), -off);
      if (v === 1) p.x = 0; // the two halves meet
      at.push(p.x * side, p.y, p.z);
      if (i && j) { const a = i * (vs + 1) + j, b = a - vs - 1; index.push(...(side > 0 ? [b - 1, b, a, b - 1, a, a - 1] : [b - 1, a, b, b - 1, a - 1, a])); }
    }
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    q.setIndex(index);
    q.computeVertexNormals();
    g.add(new THREE.Mesh(q, materialOf(color)));
  }
  return g;
}

// A flat end for a loft: its outline, filled.
export function cap(section: Section, z: number, color: number): THREE.Mesh {
  const s = section(z), n = 24, right = Array.from({ length: n + 1 }, (_, i) => new THREE.Vector2(along(s.map(p => p[0]), i / n), along(s.map(p => p[1]), i / n)));
  const q = new THREE.ShapeGeometry(new THREE.Shape([...right, ...right.slice(0, -1).reverse().map(p => new THREE.Vector2(-p.x, p.y))]));
  q.translate(0, 0, z);
  return new THREE.Mesh(q, materialOf(color));
}

export const slab = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, bevel = 0.002) => { const m = box(w, h, d, color, x, y, z, bevel); m.material = materialOf(color); return m; };
export const both = (make: (side: 1 | -1) => THREE.Object3D) => group(make(1), make(-1));

// A wheel with its dark arch: the tyre rounded, five spokes, a hub.
export function wheel(x: number, z: number, r: number, side: 1 | -1, rims: 'spokes' | 'steel' | 'plain' = 'spokes', color = RIM, w = r * 0.62): THREE.Group {
  const g = new THREE.Group();
  const profile = [[r * 0.6, -w / 2], [r * 0.9, -w / 2], [r, -w * 0.3], [r, w * 0.3], [r * 0.9, w / 2], [r * 0.66, w / 2], [r * 0.62, w * 0.34]].map(([a, b]) => new THREE.Vector2(a, b));
  const tyre = new THREE.Mesh(new THREE.LatheGeometry(profile, 18), materialOf(TYRE)), dish = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.63, r * 0.63, w * 0.5, 14), materialOf(rims === 'steel' ? 0x7d828a : rims === 'plain' ? RIM : DARK));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.61, r * 0.055, 4, 18), materialOf(color));
  rim.rotation.x = Math.PI / 2; rim.position.y = w * 0.36;
  g.add(tyre, dish, rim);
  for (let i = 0; i < (rims === 'spokes' ? 5 : 0); i++) {
    const spoke = slab(r * 0.6, w * 0.12, r * 0.17, color, 0, 0, 0, 0.001), arm = new THREE.Group();
    spoke.position.set(r * 0.3, w * 0.26, 0); arm.add(spoke); arm.rotation.y = i * Math.PI * 0.4; g.add(arm);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.15, r * 0.18, w * 0.2, 8), materialOf(color));
  hub.position.y = w * 0.34; g.add(hub);
  g.rotation.z = -side * Math.PI / 2;
  g.position.set(side * (x - w / 2), r, z);
  return g;
}
// The opening round a wheel: a dark half disc just proud of the body, and its lip in the body's colour.
function arch(x: number, z: number, r: number, side: 1 | -1, color: number): THREE.Group {
  const hole = new THREE.Mesh(new THREE.CircleGeometry(r * 1.16, 18, -0.32, Math.PI + 0.64), materialOf(0x111214)), lip = new THREE.Mesh(new THREE.TorusGeometry(r * 1.2, r * 0.075, 4, 16, Math.PI), materialOf(color)), g = new THREE.Group();
  lip.scale.z = 0.6;
  g.add(hole, lip);
  g.rotation.y = side * Math.PI / 2;
  g.position.set(side * (x + 0.0006), r, z);
  return g;
}

// A colour, darker or lighter: the lines in a body are in its own colour, so they stay whole lines from afar.
export const shade = (color: number, k: number): number => new THREE.Color(color).multiplyScalar(k).getHex();
// Words on both sides, to be read from outside. x: how far out; y: their lower edge; z: their middle.
export const words = (text: string, high: number, x: number, y: number, z: number, color: number): THREE.Group => both(s => {
  const g = new THREE.Group(); letters(g, text, 0, 0, 0, high, color);
  g.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = materialOf(color); });
  g.scale.z = 0.12; g.rotation.y = s * Math.PI / 2; g.position.set(s * x, y, z); return g;
});
// Slanted stripes across the back, as on what works in the street. A few flat pieces.
const chevrons = (wide: number, y: number, high: number, z: number, a = 0xf2c21f, b = 0xc4242b) => group(...Array.from({ length: 8 }, (_, i) => slab(wide / 8, high, 0.002, i % 2 ? a : b, -wide / 2 + (i + 0.5) * wide / 8, y, z, 0.0002)));

type Car = {
  long: number; wide: number; base: number; //            length, half the width, the sill's height
  deck: (z: number) => number; //                         the bonnet, the waist, the boot
  belt: (z: number) => number; //                         the shoulder along the side
  plan: (z: number) => number; //                         how much of the width is left towards the ends
  roof: (z: number) => number; //                         the cabin's top
  cabin: [back: number, roofBack: number, roofFront: number, front: number];
  inset: number; //                                       the cabin's half width at the roof
  pillars: number[]; doors: number[]; //                  z of the pillars between windows, and of the door lines
  wheels: [back: number, front: number]; radius: number;
  tall?: boolean; //                                      an SUV: cladding, roof rails
  rails?: boolean; sunroof?: boolean; glassFrom?: number; // where the side windows start, for a van's blank sides
  tail?: number; //                                       the tail's height, where it isn't the deck's
};

function car(c: Car, color: number): THREE.Group {
  const g = new THREE.Group(), half = c.long / 2, LINE = shade(color, 0.42);
  const body: Section = z => {
    const w = c.wide * c.plan(z), y0 = c.base + (1 - c.plan(z)) * 0.02, top = c.deck(z), s = Math.min(c.belt(z), top - 0.004), h = s - y0;
    return [[w * 0.93, y0], [w * 0.985, y0 + h * 0.3], [w, y0 + h * 0.66], [w * 0.975, s], [w * 0.88, s + (top - s) * 0.72], [w * 0.52, top], [0, top + 0.0022]];
  };
  g.add(patch(body, [-half, half], [0, 1], color, 0, 34, 14), cap(body, half, color), cap(body, -half, color));
  const [z0, z1, z2, z3] = c.cabin, waist = (z: number) => c.belt(z) + 0.001;
  const cabin: Section = z => {
    const top = Math.max(c.roof(z), waist(z) + 0.0005), rise = (top - waist(z)) / (c.roof((z1 + z2) / 2) - waist(z)), low = c.wide * 0.93 * c.plan(z), up = low + (c.inset - low) * rise;
    return [[low, waist(z)], [low + (up - low) * 0.42, waist(z) + (top - waist(z)) * 0.5], [up, top - 0.0085 * rise], [up * 0.86, top - 0.0012 * rise], [0, top + 0.003 * rise]];
  };
  g.add(patch(cabin, [z0, z3], [0, 1], color, 0, 30, 10));
  // Glass: the windscreens, then the side windows between the pillars.
  const PANE = 0.0007;
  g.add(patch(cabin, [z2 + 0.004, z3 - 0.004], [0.73, 1], GLASS, PANE), patch(cabin, [z0 + 0.004, z1 - 0.003], [0.74, 1], GLASS, PANE));
  // The sky in the glass, wipers, a sunroof, the lines of the bonnet and the boot.
  const sky = (a: number, b: number, v0: number, v1: number, lean = 0) => g.add(patch(cabin, [a, b], [v0, v1], SKY, 0.0011, 12, 4, lean));
  sky(z2 + 0.007, z2 + 0.007 + (z3 - z2) * 0.2, 0.78, 0.99); sky(z1 - 0.006 - (z1 - z0) * 0.16, z1 - 0.006, 0.79, 0.99);
  for (const x of [-0.022, 0.026]) { const w = slab(0.04, 0.0012, 0.0016, SEAM, x, c.deck(z3) + 0.0045, z3 - 0.007, 0.0003); w.rotation.z = 0.04; g.add(w); }
  if (c.sunroof) g.add(patch(cabin, [z2 - (z2 - z1) * (c.tall ? 0.7 : 0.5), z2 - 0.012], [0.84, 1], GLASS, 0.0009, 12, 6));
  g.add(patch(body, [z3 - 0.004, half - 0.014], [0.71, 0.733], LINE, 0.0008, 24, 2), patch(body, [half - 0.0172, half - 0.014], [0.715, 1], LINE, 0.0008, 2, 14));
  g.add(patch(body, [-half + 0.012, z0 + 0.004], [0.718, 0.742], LINE, 0.0008, 12, 2));
  const edges = [c.glassFrom ?? z0 + (z1 - z0) * 0.42, ...c.pillars, z3 - (z3 - z2) * 0.2];
  for (let i = 1; i < edges.length; i++) g.add(patch(cabin, [edges[i - 1]! + 0.0022, edges[i]! - 0.0022], [0.07, 0.44], GLASS, PANE));
  g.add(patch(cabin, [edges[0]!, edges.at(-1)!], [0.46, 0.485], c.tall ? TRIM : CHROME, 0.0012, 12, 1)); // and over them
  for (const z of c.pillars) g.add(patch(cabin, [z - 0.0024, z + 0.0024], [0.05, 0.46], DARK, 0.001, 1, 6));
  for (let i = 1; i < edges.length; i++) sky(edges[i - 1]! + 0.004, edges[i]! - 0.004, 0.36, 0.42);
  g.add(patch(cabin, [edges[0]!, edges.at(-1)!], [0.01, 0.045], c.tall ? TRIM : CHROME, 0.0009, 12, 1)); // the strip under them
  // Door lines, handles, the sill.
  for (const z of c.doors) g.add(patch(body, [z - 0.0013, z + 0.0013], [0.1, 0.5], LINE, 0.0008, 2, 14));
  for (const z of c.doors.slice(1)) g.add(patch(body, [z + 0.008, z + 0.023], [0.405, 0.43], c.tall ? DARK : CHROME, 0.0016, 4, 2));
  g.add(patch(body, [-half + 0.001, half - 0.001], [0, c.tall ? 0.13 : 0.07], TRIM, 0.0009, 24, 4));
  // The crease along its shoulder catches the light, a dark hem lies under the doors, and the bonnet has two folds.
  g.add(patch(body, [-half + 0.034, half - 0.04], [0.452, 0.482], shade(color, 1.45), 0.0009, 24, 2), patch(body, [c.wheels[0] + c.radius * 1.3, c.wheels[1] - c.radius * 1.3], [0.17, 0.2], shade(color, 0.6), 0.0009, 12, 2));
  g.add(patch(body, [z3 + 0.004, half - 0.022], [0.83, 0.85], shade(color, 1.35), 0.0009, 10, 2));
  if (c.tall) g.add(slab(c.wide * 1.1, 0.012, 0.006, 0xb4b9bf, 0, c.base - 0.002, half + 0.0004, 0.002), slab(c.wide * 1.1, 0.012, 0.006, 0xb4b9bf, 0, c.base - 0.002, -half - 0.0004, 0.002)); // its guards
  // The nose: a grille between the lamps, an intake, fog lamps, a plate. The tail likewise.
  const nose = c.deck(half), w = c.wide * c.plan(half), low = c.base;
  g.add(slab(w * 0.98, (nose - low) * 0.34, 0.004, DARK, 0, low + (nose - low) * 0.46, half));
  for (let i = 0; i < 3; i++) g.add(slab(w * 0.94, 0.0016, 0.005, CHROME, 0, low + (nose - low) * (0.52 + i * 0.1), half + 0.0004, 0.0005));
  g.add(slab(0.009, 0.009, 0.006, CHROME, 0, low + (nose - low) * 0.6, half + 0.0006, 0.003));
  g.add(slab(w * 1.5, (nose - low) * 0.2, 0.004, DARK, 0, low + (nose - low) * 0.08, half), slab(0.036, 0.011, 0.005, PLATE, 0, low + (nose - low) * 0.2, half + 0.001, 0.001));
  g.add(slab(0.036, 0.011, 0.005, PLATE, 0, low + (c.deck(-half) - low) * 0.36, -half - 0.001, 0.001), slab(w * 1.5, (nose - low) * 0.18, 0.004, TRIM, 0, low + 0.001, -half));
  g.add(both(s => slab(0.016, 0.006, 0.006, CHROME, s * w * 0.6, low + 0.003, -half - 0.001, 0.002)));
  // Lamps wrap round the corners.
  g.add(patch(body, [half - 0.036, half - 0.0003], [0.36, 0.63], SEAM, 0.0009, 12, 8), patch(body, [half - 0.029, half - 0.0004], [0.42, 0.58], LENS, 0.0015, 12, 8), patch(body, [half - 0.034, half - 0.03], [0.42, 0.56], AMBER, 0.0015, 3, 6));
  g.add(patch(body, [-half + 0.0003, -half + 0.035], [0.35, 0.64], SEAM, 0.0009, 12, 8), patch(body, [-half + 0.0004, -half + 0.03], [0.4, 0.59], TAIL, 0.0015, 12, 8));
  g.add(both(s => slab(w * 0.58, (nose - low) * 0.28, 0.0024, SEAM, s * w * 0.7, low + (c.deck(-half) - low) * 0.59, -half - 0.0002, 0.002)));
  g.add(both(s => slab(w * 0.5, (nose - low) * 0.3, 0.0024, SEAM, s * w * 0.74, low + (nose - low) * 0.57, half + 0.0002, 0.002)));
  g.add(both(s => slab(w * 0.24, (nose - low) * 0.12, 0.003, CHROME, s * w * 0.82, low + (nose - low) * 0.12, half + 0.0006, 0.002)));
  g.add(both(s => slab(w * 0.4, (nose - low) * 0.18, 0.004, LENS, s * w * 0.76, low + (nose - low) * 0.62, half + 0.0002, 0.002)));
  g.add(slab(w * 1.9, 0.0012, 0.0024, SEAM, 0, low + (c.deck(-half) - low) * 0.3, -half - 0.0002, 0.0003));
  g.add(both(s => slab(w * 0.5, (nose - low) * 0.2, 0.003, TAIL, s * w * 0.7, low + (c.deck(-half) - low) * 0.62, -half - 0.0002, 0.002)));
  // Mirrors, wheels.
  g.add(both(s => group(slab(0.015, 0.013, 0.011, c.tall ? TRIM : color, s * (c.wide + 0.006), waist(z2) + 0.002, z3 - (z3 - z2) * 0.42, 0.003), slab(0.011, 0.008, 0.0015, GLASS, s * (c.wide + 0.006), waist(z2) + 0.0035, z3 - (z3 - z2) * 0.42 - 0.005, 0.001))));
  for (const z of c.wheels) g.add(both(s => group(arch(c.wide * c.plan(z), z, c.radius, s, c.tall ? TRIM : color), wheel(c.wide * c.plan(z) + 0.0045, z, c.radius, s))));
  if (c.rails) g.add(both(s => slab(0.0035, 0.004, (z2 - z1) * 0.9, CHROME, s * c.inset * 0.86, c.roof((z1 + z2) / 2) + 0.004, (z1 + z2) / 2, 0.001)));
  g.add(slab(0.003, 0.006, 0.01, DARK, 0, c.roof(z1) + 0.0022, z1 + 0.008, 0.001)); // the aerial
  return g;
}

const SEDAN: Car = {
  long: 0.43, wide: 0.0925, base: 0.022,
  deck: shape([-0.215, 0.07], [-0.2, 0.083], [-0.14, 0.087], [0.1, 0.084], [0.17, 0.076], [0.2, 0.067], [0.215, 0.054]),
  belt: shape([-0.215, 0.062], [-0.19, 0.077], [0.09, 0.075], [0.18, 0.062], [0.215, 0.046]),
  plan: shape([-0.215, 0.8], [-0.205, 0.89], [-0.18, 0.96], [-0.1, 1], [0.1, 1], [0.17, 0.96], [0.2, 0.89], [0.215, 0.78]),
  roof: shape([-0.165, 0.076], [-0.09, 0.128], [-0.05, 0.136], [0.0, 0.137], [0.035, 0.131], [0.115, 0.074]),
  cabin: [-0.165, -0.09, 0.035, 0.115], inset: 0.067, pillars: [-0.018], doors: [-0.093, -0.016, 0.074],
  wheels: [-0.128, 0.132], radius: 0.034, sunroof: true,
};
const HATCHBACK: Car = {
  long: 0.385, wide: 0.09, base: 0.024,
  deck: shape([-0.1925, 0.078], [-0.182, 0.09], [-0.14, 0.093], [0.09, 0.088], [0.15, 0.08], [0.18, 0.069], [0.1925, 0.056]),
  belt: shape([-0.1925, 0.07], [-0.175, 0.082], [0.08, 0.079], [0.16, 0.065], [0.1925, 0.048]),
  plan: shape([-0.1925, 0.84], [-0.183, 0.92], [-0.16, 0.97], [-0.09, 1], [0.09, 1], [0.15, 0.96], [0.18, 0.89], [0.1925, 0.78]),
  roof: shape([-0.188, 0.082], [-0.15, 0.136], [-0.1, 0.145], [-0.01, 0.147], [0.025, 0.14], [0.103, 0.078]),
  cabin: [-0.188, -0.15, 0.025, 0.103], inset: 0.068, pillars: [-0.03], doors: [-0.098, -0.028, 0.062],
  wheels: [-0.12, 0.118], radius: 0.034,
};
const SPORTS: Car = {
  long: 0.42, wide: 0.096, base: 0.018,
  deck: shape([-0.21, 0.066], [-0.195, 0.08], [-0.15, 0.083], [0.05, 0.076], [0.14, 0.07], [0.19, 0.057], [0.21, 0.042]),
  belt: shape([-0.21, 0.058], [-0.185, 0.072], [0.05, 0.066], [0.16, 0.056], [0.21, 0.035]),
  plan: shape([-0.21, 0.84], [-0.2, 0.92], [-0.15, 1], [-0.1, 1], [0.0, 0.95], [0.1, 0.98], [0.16, 0.96], [0.195, 0.86], [0.21, 0.72]),
  roof: shape([-0.17, 0.074], [-0.085, 0.108], [-0.045, 0.114], [-0.015, 0.113], [0.01, 0.108], [0.095, 0.067]),
  cabin: [-0.17, -0.085, 0.01, 0.095], inset: 0.062, pillars: [], doors: [-0.058, 0.052],
  wheels: [-0.128, 0.128], radius: 0.036,
};
const SUV: Car = {
  long: 0.425, wide: 0.098, base: 0.032,
  deck: shape([-0.2125, 0.1], [-0.202, 0.114], [-0.15, 0.118], [0.09, 0.117], [0.16, 0.113], [0.198, 0.105], [0.2125, 0.09]),
  belt: shape([-0.2125, 0.092], [-0.19, 0.104], [0.09, 0.104], [0.17, 0.098], [0.2125, 0.079]),
  plan: shape([-0.2125, 0.84], [-0.203, 0.92], [-0.18, 0.97], [-0.1, 1], [0.1, 1], [0.17, 0.97], [0.198, 0.91], [0.2125, 0.82]),
  roof: shape([-0.21, 0.105], [-0.186, 0.176], [-0.13, 0.186], [-0.02, 0.188], [0.03, 0.182], [0.098, 0.106]),
  cabin: [-0.21, -0.186, 0.03, 0.098], inset: 0.078, pillars: [-0.108, -0.025], doors: [-0.1, -0.023, 0.068],
  wheels: [-0.128, 0.13], radius: 0.041, tall: true, rails: true, sunroof: true,
};
// Squarer and longer in the cabin than the SUV.
const LARGE_SUV: Car = {
  ...SUV, long: 0.44, wide: 0.102, base: 0.036,
  deck: shape([-0.22, 0.112], [-0.212, 0.122], [-0.15, 0.125], [0.1, 0.125], [0.17, 0.123], [0.208, 0.116], [0.22, 0.1]),
  belt: shape([-0.22, 0.104], [-0.2, 0.112], [0.1, 0.112], [0.18, 0.108], [0.22, 0.09]),
  plan: shape([-0.22, 0.9], [-0.213, 0.95], [-0.19, 0.99], [-0.1, 1], [0.12, 1], [0.185, 0.98], [0.21, 0.94], [0.22, 0.88]),
  roof: shape([-0.219, 0.114], [-0.207, 0.194], [-0.15, 0.203], [0.0, 0.204], [0.05, 0.199], [0.1, 0.114]),
  cabin: [-0.219, -0.207, 0.05, 0.1], inset: 0.087, pillars: [-0.115, -0.02], doors: [-0.108, -0.018, 0.074], wheels: [-0.136, 0.14], radius: 0.044,
};
// A panel van: a stub of a bonnet, blank sides, a sliding door.
const VAN: Car = {
  long: 0.44, wide: 0.099, base: 0.03,
  deck: shape([-0.22, 0.098], [-0.214, 0.104], [0.12, 0.104], [0.175, 0.099], [0.205, 0.088], [0.22, 0.072]),
  belt: shape([-0.22, 0.09], [-0.2, 0.096], [0.12, 0.094], [0.19, 0.081], [0.22, 0.062]),
  plan: shape([-0.22, 0.93], [-0.212, 0.975], [-0.19, 1], [0.12, 1], [0.18, 0.97], [0.207, 0.89], [0.22, 0.79]),
  roof: shape([-0.2195, 0.1], [-0.212, 0.205], [-0.15, 0.213], [0.03, 0.213], [0.085, 0.203], [0.165, 0.095]),
  cabin: [-0.2195, -0.212, 0.085, 0.165], inset: 0.087, pillars: [], glassFrom: 0.045, doors: [-0.075, 0.04, 0.128],
  wheels: [-0.135, 0.142], radius: 0.036,
};
// The low bed is part of the body; its walls stand on it (pickup).
const PICKUP: Car = {
  long: 0.44, wide: 0.098, base: 0.034, tall: true, tail: 0.112,
  deck: shape([-0.22, 0.066], [-0.05, 0.066], [-0.035, 0.114], [0.1, 0.114], [0.165, 0.11], [0.206, 0.102], [0.22, 0.087]),
  belt: shape([-0.22, 0.062], [-0.05, 0.062], [-0.035, 0.103], [0.1, 0.102], [0.18, 0.096], [0.22, 0.077]),
  plan: shape([-0.22, 0.93], [-0.212, 0.97], [-0.19, 1], [0.12, 1], [0.18, 0.97], [0.206, 0.91], [0.22, 0.82]),
  roof: shape([-0.05, 0.106], [-0.04, 0.172], [-0.01, 0.182], [0.03, 0.183], [0.055, 0.177], [0.112, 0.104]),
  cabin: [-0.05, -0.04, 0.055, 0.112], inset: 0.08, pillars: [0.008], doors: [-0.03, 0.01, 0.086],
  wheels: [-0.135, 0.14], radius: 0.042,
};

export const sedan = (color: number) => car(SEDAN, color);
export const suv = (color: number) => {
  const g = car(SUV, color);
  for (const z of [-0.12, -0.02]) g.add(slab(0.128, 0.004, 0.008, DARK, 0, 0.1935, z, 0.001)); // bars across the roof
  return g;
};
function hatchback(color: number): THREE.Group { // a black roof with a lip over the back window
  const g = car(HATCHBACK, color);
  return g.add(slab(0.118, 0.003, 0.118, 0x26292e, 0, 0.1468, -0.064, 0.012), slab(0.112, 0.005, 0.026, 0x26292e, 0, 0.1405, -0.156, 0.002), slab(0.05, 0.003, 0.004, 0xc4262b, 0, 0.141, -0.1695, 0.001));
}
function largeSuv(color: number): THREE.Group { // a rack on the roof, a step along the side, its spare wheel behind
  const g = car(LARGE_SUV, color), y = 0.2075;
  g.add(both(s => group(slab(0.004, 0.012, 0.2, DARK, s * 0.07, y, -0.06, 0.001), slab(0.014, 0.005, 0.15, 0xb4b9bf, s * 0.101, 0.034, 0.0, 0.002))));
  for (let i = 0; i < 6; i++) g.add(slab(0.14, 0.003, 0.006, DARK, 0, y + 0.004, -0.15 + i * 0.036, 0.001));
  g.add(slab(0.09, 0.022, 0.07, 0x7d6a4e, 0.012, y + 0.007, -0.118, 0.006), slab(0.05, 0.016, 0.05, 0x3d5a6c, -0.02, y + 0.007, -0.03, 0.005));
  return g;
}

function sportsCar(color: number): THREE.Group {
  const g = car(SPORTS, color);
  g.add(slab(0.17, 0.004, 0.026, color, 0, 0.1, -0.194, 0.002), both(s => slab(0.004, 0.02, 0.014, DARK, s * 0.055, 0.081, -0.19, 0.001)));
  g.add(both(s => slab(0.012, 0.0014, 0.07, SEAM, s * 0.018, 0.0775, 0.12, 0.0005))); // vents in the bonnet
  g.add(both(s => group(slab(0.016, 0.0016, 0.1, 0xf0f1ef, s * 0.012, 0.1138, -0.045, 0.0006), slab(0.004, 0.012, 0.05, SEAM, s * 0.0925, 0.044, -0.05, 0.001), slab(0.012, 0.009, 0.008, 0x9aa0a8, s * 0.03, 0.02, -0.2105, 0.004))), slab(0.15, 0.004, 0.02, SEAM, 0, 0.017, 0.204, 0.001)); // stripes, intakes, pipes, a splitter
  return g;
}

function pickup(color: number, work = false): THREE.Group {
  const g = car(PICKUP, color), w = PICKUP.wide;
  g.add(slab(w * 1.9, 0.002, 0.168, DARK, 0, 0.0672, -0.133, 0.001));
  for (let i = -3; i <= 3; i++) g.add(slab(0.006, 0.0016, 0.166, TRIM, i * 0.022, 0.0688, -0.133, 0.0005));
  g.add(both(s => group(slab(0.009, 0.052, 0.172, color, s * (w - 0.0045), 0.062, -0.133, 0.003), slab(0.0095, 0.002, 0.172, DARK, s * (w - 0.0045), 0.1138, -0.133, 0.0006))));
  g.add(slab(w * 1.86, 0.05, 0.008, color, 0, 0.062, -0.2165, 0.003), slab(0.03, 0.006, 0.003, DARK, 0, 0.1, -0.2205, 0.001), slab(w * 1.8, 0.048, 0.006, color, 0, 0.064, -0.05, 0.002));
  g.add(both(s => slab(0.013, 0.03, 0.004, TAIL, s * (w - 0.012), 0.074, -0.2203, 0.002)));
  if (work) { // a rack with ladders, a tool chest
    g.add(slab(w * 1.75, 0.03, 0.036, CHROME, 0, 0.07, -0.076, 0.003));
    for (const z of [-0.2, -0.06]) g.add(both(s => slab(0.005, 0.076, 0.005, DARK, s * (w - 0.006), 0.112, z, 0.001)), slab(w * 1.9, 0.005, 0.005, DARK, 0, 0.187, z, 0.001));
    for (const x of [0.03, 0.062]) g.add(slab(0.004, 0.005, 0.24, CHROME, x, 0.193, -0.09, 0.001));
    for (let i = 0; i < 9; i++) g.add(slab(0.034, 0.003, 0.004, CHROME, 0.046, 0.194, -0.198 + i * 0.027, 0.0008));
    g.add(slab(0.05, 0.008, 0.008, 0xf09a2a, 0, 0.183, 0.02, 0.002));
  }
  return g;
}

function van(color: number): THREE.Group { // a trade's: its stripe, its word, a rack with a ladder
  const g = car(VAN, color), pale = color === COLOURS.white, mark = pale ? 0x2f6fb0 : 0xf0f1ef;
  g.add(both(s => slab(0.0016, 0.012, 0.15, mark, s * 0.0905, 0.131, -0.115, 0.0004)), both(s => slab(0.0016, 0.034, 0.05, mark, s * 0.0905, 0.153, -0.115, 0.0004)));
  g.add(both(s => slab(0.004, 0.008, 0.2, DARK, s * 0.07, 0.213, -0.09, 0.001)), ...[-0.17, -0.09, -0.01].map(z => slab(0.146, 0.004, 0.006, DARK, 0, 0.221, z, 0.001)));
  g.add(...[0.012, 0.05].map(x => slab(0.005, 0.006, 0.22, 0xc9ced4, x, 0.225, -0.09, 0.001)), ...Array.from({ length: 8 }, (_, i) => slab(0.038, 0.004, 0.005, 0xc9ced4, 0.031, 0.226, -0.19 + i * 0.028, 0.0008)));
  for (const x of [-0.003]) g.add(slab(0.0012, 0.16, 0.002, SEAM, x, 0.034, -0.2205, 0.0003)); // the back doors
  g.add(slab(0.004, 0.02, 0.004, DARK, 0.006, 0.09, -0.2212, 0.001));
  g.add(both(s => group(slab(0.002, 0.003, 0.11, SEAM, s * 0.0985, 0.1, -0.12, 0.0004), slab(0.0012, 0.07, 0.0014, SEAM, s * 0.0935, 0.112, -0.074, 0.0003))));
  return g;
}

function taxi(color: number): THREE.Group {
  const g = car({ ...SEDAN, sunroof: false }, color);
  g.add(slab(0.05, 0.014, 0.02, 0xf7f3df, 0, 0.1385, -0.012, 0.003), slab(0.052, 0.003, 0.022, SEAM, 0, 0.1375, -0.012, 0.001));
  for (let i = 0; i < 14; i++) g.add(both(s => slab(0.0016, 0.007, 0.0085, SEAM, s * 0.0927, 0.05 + (i % 2) * 0.007, -0.066 + i * 0.0088, 0.0002)));
  g.add(slab(0.044, 0.007, 0.0215, SEAM, 0, 0.142, -0.012, 0.001), slab(0.036, 0.004, 0.023, 0xf7b32a, 0, 0.1435, -0.012, 0.0006));
  return g;
}

// Its white is not quite LENS, or it would count as a headlight (lampsOf).
const lightBar = (y: number, z: number, w: number) => group(slab(w, 0.007, 0.016, DARK, 0, y, z, 0.002), slab(w * 0.42, 0.009, 0.014, 0x2a62d8, -w * 0.27, y + 0.004, z, 0.003), slab(w * 0.42, 0.009, 0.014, 0xd8252a, w * 0.27, y + 0.004, z, 0.003), slab(w * 0.1, 0.009, 0.014, 0xf4f7f8, 0, y + 0.004, z, 0.002));

function police(): THREE.Group {
  const g = car({ ...SEDAN, sunroof: false }, 0x202329), WHITE = 0xf0f1ef;
  g.add(both(s => group(slab(0.0016, 0.044, 0.076, WHITE, s * 0.0925, 0.03, 0.028, 0.0006), slab(0.0016, 0.044, 0.05, WHITE, s * 0.0922, 0.03, -0.046, 0.0006), slab(0.002, 0.005, 0.12, 0x2a62d8, s * 0.0927, 0.052, -0.008, 0.0004), slab(0.0024, 0.013, 0.011, 0xd9a92e, s * 0.0927, 0.056, -0.05, 0.001))));
  g.add(slab(0.11, 0.0016, 0.06, WHITE, 0, 0.1385, -0.03, 0.0006), lightBar(0.14, -0.005, 0.11), words('POLICE', 0.017, 0.0935, 0.033, 0.018, 0x1b3f86), slab(0.07, 0.022, 0.006, DARK, 0, 0.03, 0.219, 0.002));
  return g;
}

// The cab every truck shares: a short nose, facing +z, its front at `front`.
const CAB = 0.173; // from its nose to its back
function cab(color: number, front: number): THREE.Group {
  const g = new THREE.Group(), tip = 0.285;
  const plan = shape([0.12, 1], [0.24, 0.98], [0.272, 0.92], [0.285, 0.82]), deck = shape([0.12, 0.118], [0.205, 0.114], [0.255, 0.1], [0.285, 0.078]);
  const body: Section = z => { const w = 0.094 * plan(z), t = deck(z), b = 0.034; return [[w * 0.95, b], [w, b + (t - b) * 0.35], [w, b + (t - b) * 0.75], [w * 0.95, t - 0.007], [w * 0.8, t], [0, t + 0.002]]; };
  const roof = shape([0.112, 0.206], [0.155, 0.208], [0.185, 0.2], [0.232, 0.108]);
  const top: Section = z => { const t = Math.max(roof(z), 0.108), rise = (t - 0.107) / 0.1, low = 0.091 * plan(z), up = low - 0.013 * rise; return [[low, 0.107], [(low + up) / 2, (0.107 + t) / 2], [up, t - 0.01 * rise], [up * 0.86, t - 0.001], [0, t + 0.003 * rise]]; };
  g.add(patch(body, [0.112, tip], [0, 1], color, 0, 20, 12), cap(body, tip, color), patch(top, [0.112, 0.232], [0, 1], color, 0, 20, 10), cap(top, 0.112, color), cap(body, 0.112, color));
  g.add(patch(top, [0.191, 0.199], [0.78, 0.99], SKY, 0.0012, 4, 3), patch(top, [0.136, 0.18], [0.37, 0.42], SKY, 0.0012, 6, 2));
  g.add(patch(top, [0.189, 0.228], [0.73, 1], GLASS, 0.0008), patch(top, [0.132, 0.214], [0.08, 0.44], GLASS, 0.0008));
  g.add(patch(body, [0.1295, 0.131], [0.1, 0.62], DARK, 0.0006, 1, 6), patch(body, [0.215, 0.2165], [0.3, 0.62], DARK, 0.0006, 1, 6), patch(body, [0.136, 0.152], [0.55, 0.58], DARK, 0.0016, 2, 1));
  g.add(slab(0.1, 0.02, 0.004, DARK, 0, 0.052, tip), slab(0.168, 0.014, 0.012, TRIM, 0, 0.031, tip - 0.003, 0.004), slab(0.034, 0.01, 0.004, PLATE, 0, 0.033, tip + 0.005, 0.001));
  for (let i = 0; i < 3; i++) g.add(slab(0.096, 0.0016, 0.005, CHROME, 0, 0.0555 + i * 0.0055, tip + 0.0005, 0.0005));
  g.add(both(s => slab(0.024, 0.015, 0.004, LENS, s * 0.062, 0.054, tip + 0.0002, 0.003)));
  g.add(patch(body, [tip - 0.026, tip - 0.0003], [0.36, 0.66], SEAM, 0.0008, 5, 4), patch(body, [tip - 0.018, tip - 0.0004], [0.42, 0.6], LENS, 0.0014, 5, 4), patch(body, [tip - 0.023, tip - 0.018], [0.42, 0.6], AMBER, 0.0012, 2, 4));
  g.add(both(s => group(slab(0.006, 0.028, 0.008, DARK, s * 0.108, 0.125, 0.222, 0.002), slab(0.014, 0.003, 0.003, DARK, s * 0.1, 0.137, 0.222, 0.001))));
  for (const x of [-0.05, 0, 0.05]) g.add(slab(0.008, 0.004, 0.005, AMBER, x, 0.2075, 0.172, 0.001));
  g.add(both(s => group(arch(0.0935, 0.2, 0.04, s, color), wheel(0.099, 0.2, 0.04, s, 'steel'))));
  g.add(slab(0.13, 0.005, 0.016, DARK, 0, 0.196, 0.196, 0.002), patch(body, [0.115, 0.272], [0.42, 0.47], shade(color, 1.45), 0.0009, 12, 2), slab(0.076, 0.012, 0.0035, 0xf4f7f8, 0, 0.083, tip - 0.002, 0.002)); // a visor, the crease, the maker's plate
  g.add(slab(0.12, 0.016, 0.036, color, 0, 0.206, 0.134, 0.007), slab(0.1, 0.007, 0.002, shade(color, 0.5), 0, 0.211, 0.153, 0.0006), both(s => slab(0.02, 0.006, 0.034, 0xb4b9bf, s * 0.088, 0.03, 0.142, 0.001))); // the hump on its roof, steps
  g.position.z = front - tip;
  return g;
}

// A truck of this length: the cab, the frame, its back wheels, lamps, tanks. Its load goes on at FLOOR.
export const FLOOR = 0.062;
export function truck(color: number, long: number, axles: number[]): { g: THREE.Group; from: number; to: number } {
  const g = new THREE.Group(), front = long / 2, back = -front, to = front - CAB - 0.012;
  g.add(cab(color, front), slab(0.09, 0.026, long - 0.12, TRIM, 0, 0.036, back + (long - 0.12) / 2 + 0.004));
  for (const z of axles) g.add(both(s => group(wheel(0.099, z, 0.04, s, 'steel'), slab(0.034, 0.004, 0.09, DARK, s * 0.082, 0.0805, z, 0.002))));
  g.add(slab(0.19, 0.01, 0.012, DARK, 0, 0.036, back + 0.004, 0.002));
  g.add(both(s => group(slab(0.018, 0.012, 0.004, TAIL, s * 0.082, 0.049, back - 0.001, 0.002), slab(0.007, 0.012, 0.0045, AMBER, s * 0.066, 0.049, back - 0.001, 0.001))), slab(0.034, 0.01, 0.004, PLATE, 0, 0.049, back - 0.002, 0.001));
  g.add(slab(0.046, 0.022, 0.06, CHROME, 0.072, 0.034, to - 0.05, 0.006), slab(0.02, 0.018, 0.08, TRIM, -0.086, 0.036, to - 0.06, 0.004));
  g.add(cylinderUp(0.0085, 0.135, 0.078, 0.07, to + 0.002, CHROME, 10), cylinderUp(0.0065, 0.02, 0.078, 0.2, to + 0.002, DARK, 8)); // the pipe behind the cab
  g.add(both(s => group(slab(0.036, 0.034, 0.003, DARK, s * 0.08, 0.012, axles.at(-1)! - 0.05 < back + 0.006 ? back + 0.006 : axles.at(-1)! - 0.05, 0.0005), slab(0.003, 0.022, Math.max(0.02, to - axles[0]! - 0.2), 0xb4b9bf, s * 0.094, 0.036, (to + axles[0]!) / 2 - 0.03, 0.001)))); // flaps behind the wheels, a guard before them
  return { g, from: back, to };
}

function deliveryTruck(color: number, load = 0xf1f2ef): THREE.Group {
  const word = color === COLOURS.red ? 'PIZZA' : color === COLOURS.green ? 'GROCER' : 'PARCELS';
  const { g, from, to } = truck(color, 0.57, [-0.17]), wide = 0.1, long = to - from, mid = (to + from) / 2;
  g.add(slab(wide * 2, 0.008, long, TRIM, 0, FLOOR, mid), slab(wide * 2, 0.19, long - 0.004, load, 0, FLOOR + 0.008, mid, 0.006), slab(wide * 2 + 0.0015, 0.03, long - 0.012, color, 0, FLOOR + 0.032, mid, 0.004));
  g.add(slab(wide * 2 - 0.004, 0.003, long - 0.01, 0xd9dcda, 0, FLOOR + 0.198, mid, 0.004));
  for (const z of [from + 0.005, to - 0.005]) g.add(both(s => slab(0.004, 0.186, 0.006, CHROME, s * wide, FLOOR + 0.01, z, 0.001)));
  g.add(slab(wide * 2 + 0.002, 0.016, long - 0.012, shade(color, 1.7), 0, FLOOR + 0.064, mid, 0.003), words(word, 0.05, wide + 0.0012, FLOOR + 0.102, mid, color));
  g.add(slab(0.12, 0.008, 0.07, 0xc3c8cd, 0, FLOOR + 0.2, mid + long * 0.28, 0.003), both(s => slab(0.012, 0.006, 0.02, AMBER, s * 0.08, FLOOR + 0.198, from + 0.014, 0.001)));
  for (let i = 1; i < 7; i++) g.add(both(s => slab(0.0012, 0.12, 0.0012, 0xc9cdca, s * (wide + 0.0004), FLOOR + 0.068, from + i * long / 7, 0.0003)));
  g.add(slab(wide * 1.72, 0.158, 0.003, 0xcfd3d1, 0, FLOOR + 0.016, from + 0.0015, 0.001), slab(0.03, 0.004, 0.006, DARK, 0, FLOOR + 0.022, from - 0.001, 0.001));
  for (let i = 1; i < 8; i++) g.add(slab(wide * 1.72, 0.0016, 0.004, 0x9da2a0, 0, FLOOR + 0.016 + i * 0.0197, from + 0.001, 0.0004));
  return g;
}

function flatbed(color: number, loaded = true): THREE.Group {
  const { g, from, to } = truck(color, 0.57, [-0.17]), long = to - from, mid = (to + from) / 2, WOOD = 0x9b7a55;
  g.add(slab(0.2, 0.009, long, TRIM, 0, FLOOR, mid, 0.002), slab(0.2, 0.09, 0.006, TRIM, 0, FLOOR + 0.009, to - 0.004, 0.002));
  for (let i = 0; i < 9; i++) g.add(slab(0.02, 0.003, long - 0.012, i % 2 ? WOOD : 0x8d6e4b, -0.088 + i * 0.022, FLOOR + 0.0085, mid - 0.004, 0.0004));
  if (!loaded) return g;
  for (const [x, y] of [[-0.05, 0], [0.005, 0], [0.058, 0], [-0.022, 1], [0.032, 1]] as const) { // pipes, strapped down
    const pipe = cylinderAlong(0.024, long * 0.82, x, FLOOR + 0.036 + y * 0.042, mid - 0.01, 0xb4b9bd); g.add(pipe);
  }
  for (const z of [mid - 0.1, mid + 0.07]) g.add(slab(0.165, 0.004, 0.006, 0xe08a1e, 0, FLOOR + 0.1, z, 0.001), both(s => { const b = slab(0.003, 0.092, 0.006, 0xe08a1e, s * 0.089, FLOOR + 0.01, z, 0.001); return b; }));
  return g;
}
// A tube lying along z.
export function cylinderAlong(r: number, long: number, x: number, y: number, z: number, color: number, sides = 12): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, long, sides), materialOf(color));
  m.rotation.x = Math.PI / 2; m.position.set(x, y, z);
  return m;
}

function rubbishTruck(color: number): THREE.Group {
  const { g, from, to } = truck(0xf0f1ef, 0.6, [-0.2, -0.11]), body = to - 0.006, tail = from + 0.09;
  const skin: Section = () => [[0.094, FLOOR], [0.1, FLOOR + 0.05], [0.1, FLOOR + 0.12], [0.092, FLOOR + 0.168], [0.05, FLOOR + 0.182], [0, FLOOR + 0.184]];
  g.add(patch(skin, [tail, body], [0, 1], color, 0, 2, 12), cap(skin, body, color), cap(skin, tail, color));
  for (let i = 0; i <= 5; i++) g.add(patch(skin, [tail + 0.004 + i * 0.044, tail + 0.011 + i * 0.044], [0.02, 1], 0x2c4a3a, 0.003, 1, 10));
  // The hopper at the back, sloping, with its opening and rams.
  const hopper = new THREE.Shape([[0, 0.05], [-0.088, 0.05], [-0.088, 0.1], [-0.05, 0.236], [0, 0.246]].map(([z, y]) => new THREE.Vector2(z, y))), q = new THREE.ExtrudeGeometry(hopper, { depth: 0.19, bevelEnabled: false });
  q.rotateY(-Math.PI / 2); // drawn along z
  const m = new THREE.Mesh(q, materialOf(color)); m.position.set(0.095, 0, tail); g.add(m);
  g.add(slab(0.15, 0.07, 0.004, DARK, 0, 0.092, tail - 0.0885, 0.002), slab(0.17, 0.012, 0.012, 0xf09a2a, 0, 0.07, tail - 0.088, 0.002));
  g.add(both(s => { const ram = cylinderAlong(0.006, 0.13, s * 0.099, 0.2, tail - 0.02, CHROME, 8); ram.rotation.x = Math.PI / 2 + 0.5; return ram; }));
  g.add(both(s => slab(0.002, 0.022, body - tail - 0.03, 0xf0f1ef, s * 0.1035, FLOOR + 0.052, (tail + body) / 2, 0.0004)), words('CLEAN', 0.05, 0.104, FLOOR + 0.084, (tail + body) / 2, 0xf0f1ef));
  return g;
}

function tanker(color: number): THREE.Group {
  const { g, from, to } = truck(color, 0.62, [-0.215, -0.125]), long = to - from - 0.02, mid = (to + from) / 2, STEEL = 0xd3d8dc;
  const tank = cylinderAlong(0.083, long - 0.04, 0, FLOOR + 0.092, mid, STEEL, 24); tank.scale.x = 1.16;
  g.add(slab(0.12, 0.02, long, TRIM, 0, FLOOR, mid, 0.002), tank);
  for (const s of [-1, 1]) { const end = new THREE.Mesh(new THREE.SphereGeometry(0.083, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), materialOf(STEEL)); end.scale.set(1.16, 0.3, 1); end.rotation.x = s * Math.PI / 2; end.position.set(0, FLOOR + 0.092, mid + s * (long / 2 - 0.02)); g.add(end); }
  for (const k of [-0.36, -0.12, 0.12, 0.36]) { const hoop = cylinderAlong(0.0845, 0.006, 0, FLOOR + 0.092, mid + k * long, 0x9aa1a8, 24); hoop.scale.x = 1.16; g.add(hoop); }
  const band = cylinderAlong(0.0838, long * 0.2, 0, FLOOR + 0.092, mid, color, 24); band.scale.x = 1.16; g.add(band);
  g.add(slab(0.05, 0.004, long * 0.8, 0x8b9299, 0, FLOOR + 0.174, mid, 0.001));
  for (const k of [-0.24, 0, 0.24]) g.add(cylinderUp(0.017, 0.012, 0, FLOOR + 0.176, mid + k * long, TRIM));
  g.add(both(s => slab(0.004, 0.13, 0.004, CHROME, s * 0.02, FLOOR + 0.02, from + 0.004, 0.001)));
  for (let i = 0; i < 5; i++) g.add(slab(0.04, 0.003, 0.004, CHROME, 0, FLOOR + 0.035 + i * 0.024, from + 0.004, 0.0008));
  g.add(words('FUEL', 0.05, 0.0975, FLOOR + 0.066, mid, 0xf0f1ef), both(s => slab(0.003, 0.003, long * 0.8, CHROME, s * 0.032, FLOOR + 0.186, mid, 0.0008)), slab(0.03, 0.03, 0.002, 0xf08a1f, 0.05, FLOOR + 0.03, from + 0.002, 0.0004), chevrons(0.17, FLOOR - 0.004, 0.02, from - 0.003));
  return g;
}
export const cylinderUp = (r: number, h: number, x: number, y: number, z: number, color: number, sides = 12) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, sides), materialOf(color)); m.position.set(x, y + h / 2, z); return m; };

function containerTruck(color: number, box = 0xb5562f): THREE.Group {
  const { g, from, to } = truck(color, 0.66, [-0.24, -0.15]), long = to - from - 0.012, mid = (to + from) / 2 - 0.004, wide = 0.098, high = 0.185;
  g.add(slab(0.15, 0.012, long, TRIM, 0, FLOOR, mid, 0.002), slab(wide * 2 - 0.006, high - 0.006, long - 0.006, box, 0, FLOOR + 0.015, mid, 0.001));
  const n = 26, dark = new THREE.Color(box).multiplyScalar(0.72).getHex();
  for (let i = 0; i < n; i++) g.add(both(s => slab(0.003, high - 0.024, long / n * 0.5, box, s * (wide - 0.0015), FLOOR + 0.024, from + 0.02 + (i + 0.5) * (long - 0.024) / n, 0.0004)));
  for (let i = 0; i < 16; i++) g.add(slab(wide * 1.86, 0.002, long / 32, dark, 0, FLOOR + 0.0145 + high - 0.006, from + 0.024 + (i + 0.5) * (long - 0.03) / 16, 0.0004));
  for (const y of [FLOOR + 0.012, FLOOR + high + 0.002]) { g.add(both(s => slab(0.007, 0.009, long, dark, s * (wide - 0.0035), y, mid, 0.001))); for (const z of [mid - long / 2 + 0.0035, mid + long / 2 - 0.0035]) g.add(slab(wide * 2, 0.009, 0.007, dark, 0, y, z, 0.001)); }
  for (const z of [mid - long / 2 + 0.0035, mid + long / 2 - 0.0035]) g.add(both(s => slab(0.008, high, 0.008, dark, s * (wide - 0.004), FLOOR + 0.012, z, 0.001)));
  for (const x of [-0.06, -0.022, 0.022, 0.06]) g.add(slab(0.003, high - 0.024, 0.004, CHROME, x, FLOOR + 0.022, mid - long / 2 - 0.001, 0.0008)); // the lock bars
  g.add(both(s => slab(0.0012, 0.046, 0.15, 0xf0f1ef, s * (wide + 0.0012), FLOOR + 0.094, mid, 0.0004)));
  g.add(both(s => slab(0.002, 0.026, 0.05, 0xd9722a, s * (wide + 0.0022), FLOOR + 0.104, mid + 0.04, 0.0004)), both(s => slab(0.02, 0.018, 0.0024, 0xf0f1ef, s * 0.05, FLOOR + 0.13, mid - long / 2 - 0.002, 0.0004)));
  return g;
}

function ambulance(): THREE.Group {
  const WHITE = 0xf3f4f2, RED = 0xc4242b, { g, from, to } = truck(WHITE, 0.5, [-0.13]), long = to - from, mid = (to + from) / 2, wide = 0.1;
  g.add(slab(wide * 2, 0.16, long, WHITE, 0, FLOOR, mid, 0.008), slab(wide * 2 + 0.002, 0.026, long - 0.012, RED, 0, FLOOR + 0.038, mid, 0.004), slab(wide * 2 + 0.002, 0.005, long - 0.012, 0xe08a1e, 0, FLOOR + 0.07, mid, 0.003));
  g.add(both(s => group(slab(0.0016, 0.034, 0.011, RED, s * (wide + 0.0004), FLOOR + 0.1, mid - 0.02, 0.0004), slab(0.0016, 0.011, 0.034, RED, s * (wide + 0.0004), FLOOR + 0.1115, mid - 0.02, 0.0004), slab(0.0016, 0.036, 0.06, GLASS, s * (wide + 0.0002), FLOOR + 0.1, mid + 0.075, 0.0006))));
  g.add(slab(0.0016, 0.13, 0.002, SEAM, 0, FLOOR + 0.012, from - 0.0004, 0.0003), both(s => slab(0.05, 0.034, 0.002, GLASS, s * 0.042, FLOOR + 0.1, from - 0.0006, 0.002)));
  g.add(lightBar(FLOOR + 0.16, to - 0.02, 0.17), slab(0.14, 0.008, 0.01, 0xd8252a, 0, FLOOR + 0.16, from + 0.012, 0.002), slab(0.1, 0.012, 0.09, 0xd9dcda, 0, FLOOR + 0.158, mid, 0.004));
  g.add(slab(0.17, 0.007, 0.002, RED, 0, 0.088, 0.244, 0.001));
  for (let i = 0; i < 10; i++) g.add(both(s => slab(0.0022, 0.013, long / 20, i % 2 ? 0xf2c21f : 0x2f9a57, s * (wide + 0.0012), FLOOR + 0.0445 + 0, from + 0.012 + (i + 0.5) * (long - 0.024) / 10, 0.0003)));
  g.add(chevrons(0.19, FLOOR + 0.004, 0.034, from - 0.0014), slab(0.05, 0.012, 0.05, 0xc3c8cd, 0.03, FLOOR + 0.168, mid + 0.05, 0.004), slab(0.012, 0.003, 0.05, RED, -0.05, FLOOR + 0.1605, mid - 0.06, 0.0005), slab(0.05, 0.003, 0.012, RED, -0.05, FLOOR + 0.1605, mid - 0.06, 0.0005));
  return g;
}

// A salt hopper with its spreader behind, a curved blade in front, set a little askew so the snow rolls off to the kerb.
function snowplough(color: number): THREE.Group {
  const { g, from, to } = truck(color, 0.5, [-0.13]), long = to - from - 0.02, mid = (to + from) / 2 + 0.004, front = 0.25, STEEL = 0xc3c8cd, SALT = 0xe9ecee;
  const side = new THREE.Shape([[-0.06, 0], [0.06, 0], [0.098, 0.1], [-0.098, 0.1]].map(([x, y]) => new THREE.Vector2(x, y))), bin = new THREE.Mesh(new THREE.ExtrudeGeometry(side, { depth: long, bevelEnabled: false }), materialOf(color));
  bin.position.set(0, FLOOR + 0.012, mid - long / 2);
  g.add(slab(0.18, 0.012, to - from, TRIM, 0, FLOOR, (to + from) / 2, 0.002), bin, slab(0.168, 0.006, long - 0.024, SALT, 0, FLOOR + 0.109, mid, 0.003), slab(0.12, 0.014, long - 0.06, SALT, 0, FLOOR + 0.111, mid, 0.006));
  g.add(both(s => slab(0.006, 0.01, long, STEEL, s * 0.098, FLOOR + 0.108, mid, 0.001)), slab(0.2, 0.01, 0.006, STEEL, 0, FLOOR + 0.108, mid - long / 2, 0.001), slab(0.2, 0.01, 0.006, STEEL, 0, FLOOR + 0.108, mid + long / 2, 0.001));
  for (const k of [-0.25, 0.25]) g.add(both(s => { const rib = slab(0.004, 0.106, 0.008, 0xf4c531, s * 0.082, FLOOR + 0.01, mid + k * long, 0.001); rib.rotation.z = -s * 0.36; return rib; }));
  g.add(slab(0.05, 0.05, 0.03, STEEL, 0, 0.05, from - 0.012, 0.003), cylinderUp(0.032, 0.006, 0, 0.042, from - 0.016, DARK));
  const blade = new THREE.Group();
  for (let i = 0; i < 5; i++) { const a = -0.5 + i * 0.27, part = slab(0.25, 0.02, 0.006, i === 0 ? DARK : i === 4 ? 0xf4c531 : color, 0, 0, 0, 0.001); part.position.set(0, 0.012 + i * 0.0165, 0.012 - Math.cos(a - 0.05) * 0.014); part.rotation.x = -a * 0.8; blade.add(part); }
  for (const x of [-0.08, 0, 0.08]) blade.add(slab(0.008, 0.07, 0.008, DARK, x, 0.016, -0.012, 0.001));
  blade.position.z = front + 0.052; blade.rotation.y = 0.16;
  g.add(blade, both(s => slab(0.01, 0.012, 0.05, DARK, s * 0.045, 0.036, front + 0.018, 0.001)));
  g.add(slab(0.12, 0.007, 0.016, DARK, 0, 0.2, 0.09, 0.002), slab(0.1, 0.012, 0.014, 0xf6a21c, 0, 0.206, 0.09, 0.004)); // its amber lights
  return g;
}

// ---------- buses, and other big bodies all in one piece ----------

const coach = (wide: number, high: number, back: number, front: number, nose = 0.9): Section => {
  const plan = shape([back, 0.95], [back + 0.012, 1], [front - 0.03, 1], [front - 0.01, 0.965], [front, nose]);
  return z => { const w = wide * plan(z); return [[w * 0.97, 0.03], [w, 0.055], [w, high * 0.52], [w * 0.985, high * 0.86], [w * 0.93, high * 0.965], [w * 0.6, high], [0, high + 0.003]]; };
};

function bus(color: number, stripe: number): THREE.Group {
  const g = new THREE.Group(), front = 0.35, back = -0.35, wide = 0.105, high = 0.205, skin = coach(wide, high, back, front);
  g.add(patch(skin, [back, front], [0, 1], color, 0, 26, 14), cap(skin, front, color), cap(skin, back, color));
  g.add(patch(skin, [back + 0.014, front - 0.008], [0.34, 0.545], GLASS, 0.0007, 24, 5), patch(skin, [back + 0.012, front - 0.012], [0.15, 0.185], shade(stripe, 1.9), 0.0016, 20, 2), patch(skin, [back + 0.004, front - 0.004], [0, 0.07], TRIM, 0.0007, 12, 2));
  g.add(patch(skin, [back + 0.002, front - 0.004], [0.07, 0.3], stripe, 0.001, 24, 4), patch(skin, [back + 0.012, front - 0.012], [0.555, 0.6], stripe, 0.0009, 20, 2), patch(skin, [back + 0.03, back + 0.17], [0.31, 0.6], stripe, 0.0013, 6, 6));
  g.add(slab(0.184, 0.03, 0.0036, stripe, 0, 0.05, front - 0.0012, 0.004), both(s => slab(0.004, 0.004, 0.56, 0xc3c8cd, s * 0.075, high + 0.001, -0.02, 0.001)));
  for (let i = 1; i < 9; i++) { const z = back + 0.014 + i * 0.076; g.add(patch(skin, [z - 0.0018, z + 0.0018], [0.34, 0.545], SEAM, 0.0012, 1, 5), patch(skin, [z + 0.006, z + 0.068], [0.5, 0.525], SKY, 0.0011, 3, 1)); }
  for (const z of [0.262, -0.02]) for (const d of [-0.0185, 0.0185]) g.add(slab(0.0022, 0.138, 0.034, GLASS, -wide, 0.036, z + d, 0.0006), slab(0.003, 0.138, 0.002, CHROME, -wide, 0.036, z + d - 0.0175, 0.0004), slab(0.003, 0.138, 0.002, CHROME, -wide, 0.036, z + d + 0.0175, 0.0004)); // the doors, on the right
  g.add(slab(0.17, 0.088, 0.003, GLASS, 0, 0.086, front, 0.004), slab(0.15, 0.016, 0.0036, SKY, 0, 0.154, front + 0.0004, 0.002), slab(0.13, 0.017, 0.004, 0x17191c, 0, 0.1795, front - 0.0008, 0.002));
  for (let i = 0; i < 9; i++) g.add(slab(0.007, 0.008, 0.004, 0xf4a52a, -0.048 + i * 0.012, 0.184, front + 0.0006, 0.0004)); // where it goes, in lamps
  g.add(slab(0.0014, 0.086, 0.0042, SEAM, 0, 0.087, front + 0.0004, 0.0003), slab(0.17, 0.014, 0.008, TRIM, 0, 0.032, front, 0.003), slab(0.036, 0.011, 0.004, PLATE, 0, 0.046, front + 0.001, 0.001));
  g.add(both(s => group(slab(0.03, 0.013, 0.004, LENS, s * 0.068, 0.062, front, 0.004), slab(0.013, 0.034, 0.004, TAIL, s * 0.084, 0.07, back - 0.0004, 0.002), slab(0.005, 0.03, 0.012, DARK, s * 0.117, 0.13, front - 0.006, 0.002))));
  g.add(slab(0.15, 0.05, 0.003, GLASS, 0, 0.126, back, 0.003), slab(0.13, 0.034, 0.003, TRIM, 0, 0.06, back - 0.0002, 0.002), slab(0.036, 0.011, 0.004, PLATE, 0, 0.044, back - 0.001, 0.001));
  for (const [z, l] of [[-0.2, 0.13], [0.02, 0.1], [0.2, 0.09]] as const) g.add(slab(0.13, 0.013, l, 0xd9dcda, 0, high, z, 0.005), slab(0.09, 0.002, l * 0.6, 0x9aa1a8, 0, high + 0.013, z, 0.001));
  for (const z of [-0.215, 0.205]) g.add(both(s => group(arch(wide, z, 0.04, s, color), wheel(wide + 0.0035, z, 0.04, s, 'steel'))));
  return g;
}

function schoolBus(color: number): THREE.Group {
  const g = new THREE.Group(), back = -0.325, box = 0.215, wide = 0.102, high = 0.215, skin = coach(wide, high, back, box, 0.96), BLACK = 0x1f2124;
  const plan = shape([0.2, 0.88], [0.29, 0.86], [0.315, 0.78], [0.325, 0.66]), deck = shape([0.2, 0.122], [0.28, 0.114], [0.312, 0.1], [0.325, 0.078]);
  const nose: Section = z => { const w = wide * plan(z), t = deck(z); return [[w * 0.95, 0.036], [w, 0.06], [w, t * 0.8], [w * 0.95, t - 0.005], [w * 0.75, t], [0, t + 0.003]]; };
  g.add(patch(skin, [back, box], [0, 1], color, 0, 22, 14), cap(skin, box, color), cap(skin, back, color), patch(nose, [0.205, 0.325], [0, 1], color, 0, 14, 12), cap(nose, 0.325, color));
  for (let i = 0; i < 8; i++) g.add(patch(skin, [back + 0.02 + i * 0.058, back + 0.068 + i * 0.058], [0.37, 0.52], GLASS, 0.0008, 2, 4), patch(skin, [back + 0.024 + i * 0.058, back + 0.064 + i * 0.058], [0.485, 0.505], SKY, 0.0012, 2, 1));
  for (const v of [0.1, 0.2, 0.31]) g.add(patch(skin, [back + 0.006, box - 0.006], [v, v + 0.02], BLACK, 0.001, 16, 1));
  g.add(slab(0.0024, 0.142, 0.05, GLASS, -wide, 0.036, 0.178, 0.0006), slab(0.003, 0.142, 0.002, BLACK, -wide, 0.036, 0.178, 0.0004), slab(0.17, 0.062, 0.003, GLASS, 0, 0.128, box, 0.004), slab(0.0014, 0.06, 0.004, SEAM, 0, 0.129, box + 0.0004, 0.0003), slab(0.15, 0.01, 0.0036, SKY, 0, 0.176, box + 0.0004, 0.002));
  g.add(slab(0.11, 0.013, 0.0036, BLACK, 0, 0.193, box, 0.002), both(s => group(slab(0.012, 0.011, 0.005, 0xd8252a, s * 0.074, 0.194, box, 0.003), slab(0.012, 0.011, 0.005, 0xd8252a, s * 0.074, 0.194, back, 0.003), slab(0.005, 0.03, 0.01, BLACK, s * 0.096, 0.115, 0.3, 0.002), slab(0.016, 0.003, 0.003, BLACK, s * 0.088, 0.118, 0.3, 0.001))));
  g.add(slab(0.09, 0.036, 0.004, BLACK, 0, 0.054, 0.3255, 0.002), slab(0.18, 0.013, 0.01, BLACK, 0, 0.032, 0.327, 0.003), slab(0.034, 0.01, 0.004, PLATE, 0, 0.034, 0.333, 0.001), both(s => slab(0.017, 0.017, 0.005, LENS, s * 0.056, 0.064, 0.3255, 0.005)));
  g.add(both(s => slab(0.014, 0.018, 0.004, TAIL, s * 0.08, 0.09, back - 0.0004, 0.003)), slab(0.07, 0.13, 0.003, color, 0, 0.044, back - 0.0004, 0.002), slab(0.056, 0.05, 0.0034, GLASS, 0, 0.118, back - 0.001, 0.002), slab(0.19, 0.013, 0.01, BLACK, 0, 0.032, back - 0.002, 0.003));
  g.add(both(s => slab(0.05, 0.036, 0.003, GLASS, s * 0.062, 0.13, back - 0.0004, 0.002)), slab(0.05, 0.003, 0.05, 0xf0f1ef, 0, high + 0.002, -0.05, 0.001));
  g.add(slab(0.003, 0.026, 0.026, 0xc4242b, wide + 0.003, 0.088, 0.13, 0.008)); // its stop sign, on the left
  for (const z of [-0.19, 0.262]) { const x = z > 0 ? wide * 0.88 : wide; g.add(both(s => group(arch(x, z, 0.041, s, BLACK), wheel(x + 0.004, z, 0.041, s, 'steel')))); }
  g.add(words('SCHOOL', 0.021, wide * 0.99, 0.177, -0.05, BLACK), slab(0.12, 0.004, 0.42, 0xf0f1ef, 0, high + 0.0015, -0.06, 0.01), ...[-0.2, 0.08].map(z => slab(0.05, 0.007, 0.05, 0xd9dcda, 0, high + 0.004, z, 0.003)), chevrons(0.18, 0.04, 0.012, back - 0.008, 0xf2b41f, BLACK));
  return g;
}

function fireEngine(color: number): THREE.Group {
  const g = new THREE.Group(), front = 0.33, back = -0.33, wide = 0.105, STEEL = 0xc3c8cd, WHITE = 0xf0f1ef;
  const cabSkin = coach(wide, 0.2, 0.1, front, 0.92), rear = coach(wide, 0.178, back, 0.09, 1);
  g.add(patch(cabSkin, [0.1, front], [0, 1], color, 0, 14, 14), cap(cabSkin, front, color), cap(cabSkin, 0.1, color), patch(rear, [back, 0.09], [0, 1], color, 0, 8, 12), cap(rear, back, color), cap(rear, 0.09, color));
  g.add(patch(cabSkin, [0.12, 0.2], [0.36, 0.53], GLASS, 0.0008, 3, 4), patch(cabSkin, [0.212, 0.316], [0.36, 0.53], GLASS, 0.0008, 4, 4), patch(cabSkin, [0.13, 0.31], [0.49, 0.515], SKY, 0.0012, 6, 1));
  for (const z of [0.112, 0.206]) g.add(patch(cabSkin, [z, z + 0.0016], [0.06, 0.55], SEAM, 0.0006, 1, 6));
  g.add(slab(0.18, 0.07, 0.003, GLASS, 0, 0.108, front, 0.004), slab(0.16, 0.012, 0.0036, SKY, 0, 0.162, front + 0.0004, 0.002), slab(0.0016, 0.068, 0.004, SEAM, 0, 0.109, front + 0.0004, 0.0003), slab(0.08, 0.034, 0.004, STEEL, 0, 0.058, front, 0.003), slab(0.196, 0.02, 0.026, STEEL, 0, 0.03, front + 0.004, 0.004));
  for (let i = 0; i < 3; i++) g.add(slab(0.07, 0.003, 0.005, DARK, 0, 0.064 + i * 0.009, front + 0.0004, 0.0006));
  g.add(both(s => group(slab(0.03, 0.016, 0.004, LENS, s * 0.068, 0.066, front, 0.003), slab(0.014, 0.03, 0.004, TAIL, s * 0.084, 0.06, back - 0.0004, 0.002), slab(0.005, 0.03, 0.01, DARK, s * 0.118, 0.13, front - 0.004, 0.002))));
  g.add(patch(cabSkin, [0.104, front - 0.004], [0.245, 0.3], WHITE, 0.0009, 10, 1), patch(rear, [back + 0.004, 0.086], [0.2, 0.25], WHITE, 0.0009, 8, 1));
  for (const [z, l] of [[-0.262, 0.09], [-0.075, 0.075], [0.03, 0.085]] as const) { g.add(both(s => slab(0.003, 0.074, l, STEEL, s * wide, 0.08, z, 0.001))); for (let i = 1; i < 7; i++) g.add(both(s => slab(0.004, 0.001, l, 0x969da4, s * wide, 0.08 + i * 0.0105, z, 0.0002))); }
  g.add(slab(0.15, 0.09, 0.003, STEEL, 0, 0.062, back, 0.002), slab(0.19, 0.01, 0.022, STEEL, 0, 0.034, back - 0.006, 0.002), lightBar(0.2, 0.235, 0.18), slab(0.12, 0.012, 0.05, STEEL, 0, 0.178, 0.05, 0.003));
  // The ladder on its turntable.
  g.add(cylinderUp(0.036, 0.016, 0, 0.18, -0.2, STEEL, 16));
  const ladder = new THREE.Group();
  for (const x of [-0.032, 0.032]) ladder.add(slab(0.005, 0.012, 0.47, WHITE, x, 0, 0, 0.001), slab(0.004, 0.004, 0.47, STEEL, x, 0.017, 0, 0.001));
  for (let i = 0; i < 17; i++) ladder.add(slab(0.062, 0.003, 0.004, STEEL, 0, 0.004, -0.225 + i * 0.028, 0.0006));
  ladder.position.set(0, 0.204, 0.005); ladder.rotation.x = -0.035; g.add(ladder);
  for (const z of [-0.17, 0.185]) g.add(both(s => group(arch(wide, z, 0.042, s, color), wheel(wide + 0.0035, z, 0.042, s, 'steel', STEEL))));
  g.add(chevrons(0.2, 0.046, 0.05, back - 0.0024), words('FIRE', 0.028, wide + 0.001, 0.15, -0.09, 0xf2c21f), both(s => slab(0.003, 0.008, 0.62, 0xf2c21f, s * (wide + 0.0006), 0.066, 0, 0.0005)));
  for (const x of [-0.07, 0.07]) { const reel = cylinderAlong(0.02, 0.03, x, 0.196, 0.055, 0xe9b53a, 14); g.add(reel, cylinderAlong(0.012, 0.034, x, 0.196, 0.055, STEEL, 12)); } // hoses, rolled up
  g.add(both(s => slab(0.012, 0.01, 0.2, 0x3b3f46, s * 0.085, 0.18, -0.16, 0.003)));
  return g;
}

// ---------- the farms ----------

function tyreTread(x: number, z: number, r: number, side: 1 | -1, w: number, rim: number): THREE.Group {
  const g = group(wheel(x, z, r, side, 'plain', rim, w));
  for (let i = 0; i < 18; i++) { const lug = slab(w * 0.95, r * 0.07, r * 0.09, TYRE, 0, 0, 0, 0.0006), arm = new THREE.Group(); lug.position.y = r * 0.985; lug.rotation.y = i % 2 ? 0.45 : -0.45; arm.add(lug); arm.position.set(side * (x - w / 2), r, z); arm.rotation.x = i * Math.PI / 9; g.add(arm); }
  return g;
}
// A glazed cabin: glass all round, posts, a roof.
function booth(color: number, w: number, d: number, y: number, h: number, z: number): THREE.Group {
  const g = group(slab(w, h, d, GLASS, 0, y, z, 0.004), slab(w + 0.012, 0.012, d + 0.016, color, 0, y + h, z, 0.005), slab(w * 0.7, 0.006, d * 0.6, 0xd9dcda, 0, y + h + 0.011, z, 0.003));
  for (const s of [-1, 1]) for (const e of [-1, 1]) g.add(slab(0.006, h, 0.006, DARK, s * w / 2, y, z + e * d / 2, 0.001));
  g.add(both(s => slab(0.001, h * 0.14, d * 0.7, SKY, s * (w / 2 + 0.0006), y + h * 0.78, z, 0.0004)), slab(w * 0.76, h * 0.14, 0.001, SKY, 0, y + h * 0.78, z + d / 2 + 0.0006, 0.0004));
  g.add(slab(0.01, 0.007, 0.01, 0xf09a2a, w * 0.3, y + h + 0.012, z - d * 0.35, 0.003));
  return g;
}

function tractor(color: number, shovel = false): THREE.Group {
  const g = new THREE.Group(), RIMS = shovel ? 0xe2c12f : 0xe9e4d4;
  const hood = shape([-0.02, 0.112], [0.1, 0.108], [0.142, 0.098], [0.15, 0.084]), skin: Section = z => { const w = 0.036, t = hood(z); return [[w, 0.05], [w * 1.02, 0.07], [w, t - 0.012], [w * 0.8, t], [0, t + 0.004]]; };
  g.add(patch(skin, [-0.02, 0.15], [0, 1], color, 0, 12, 8), cap(skin, 0.15, DARK), slab(0.05, 0.028, 0.29, DARK, 0, 0.034, 0, 0.003), patch(skin, [0.03, 0.125], [0.3, 0.55], DARK, 0.0008, 6, 2), patch(skin, [0.0, 0.14], [0.6, 0.66], 0xf0f1ef, 0.001, 8, 1));
  g.add(both(s => slab(0.016, 0.014, 0.004, LENS, s * 0.022, 0.078, 0.151, 0.003)), slab(0.06, 0.02, 0.018, DARK, 0, 0.038, 0.155, 0.004));
  g.add(booth(color, 0.1, 0.092, 0.096, 0.082, -0.062), slab(0.104, 0.05, 0.1, color, 0, 0.05, -0.062, 0.006), cylinderUp(0.0045, 0.062, 0.026, 0.108, 0.036, DARK, 8), cylinderUp(0.006, 0.012, 0.026, 0.166, 0.036, CHROME, 8));
  g.add(both(s => group(tyreTread(0.12, -0.085, 0.068, s, 0.038, RIMS), tyreTread(0.1, 0.108, 0.041, s, 0.028, RIMS), slab(0.04, 0.005, 0.1, color, s * 0.1, 0.138, -0.085, 0.003), slab(0.018, 0.012, 0.004, TAIL, s * 0.1, 0.124, -0.136, 0.002), slab(0.05, 0.012, 0.012, DARK, s * 0.055, 0.036, 0.108, 0.002))));
  if (!shovel) { g.add(both(s => slab(0.005, 0.005, 0.07, CHROME, s * 0.03, 0.045, -0.16, 0.001)), slab(0.07, 0.006, 0.006, CHROME, 0, 0.045, -0.193, 0.001)); return g; }
  g.add(both(s => { const arm = slab(0.009, 0.014, 0.17, color, 0, 0, 0, 0.002); arm.position.set(s * 0.05, 0.068, 0.13); arm.rotation.x = 0.28; const ram = cylinderAlong(0.004, 0.1, s * 0.05, 0.06, 0.12, CHROME, 8); ram.rotation.x = Math.PI / 2 + 0.55; return group(arm, ram, slab(0.012, 0.05, 0.014, color, s * 0.05, 0.05, 0.052, 0.002)); }));
  const scoop = new THREE.Shape([[0, 0.004], [0.05, 0.004], [0.053, 0.009], [0.014, 0.016], [0.007, 0.05], [0.0, 0.055]].map(([a, b]) => new THREE.Vector2(a, b))), q = new THREE.ExtrudeGeometry(scoop, { depth: 0.21, bevelEnabled: false });
  q.rotateY(-Math.PI / 2);
  const m = new THREE.Mesh(q, materialOf(color)); m.position.set(0.105, 0.004, 0.2); g.add(m, both(s => slab(0.004, 0.046, 0.046, color, s * 0.103, 0.01, 0.222, 0.002)));
  for (let i = 0; i < 7; i++) g.add(slab(0.007, 0.004, 0.012, CHROME, -0.09 + i * 0.03, 0.007, 0.255, 0.0008));
  return g;
}

function harvester(color: number): THREE.Group {
  const g = new THREE.Group(), CREAM = 0xe9e4d4;
  const top = shape([-0.24, 0.13], [-0.2, 0.168], [-0.02, 0.178], [0.03, 0.17]), skin: Section = z => { const t = top(z), w = 0.084; return [[w * 0.9, 0.066], [w, 0.09], [w, t * 0.78], [w * 0.94, t - 0.006], [w * 0.7, t], [0, t + 0.002]]; };
  g.add(patch(skin, [-0.24, 0.03], [0, 1], color, 0, 16, 10), cap(skin, -0.24, color), cap(skin, 0.03, color), patch(skin, [-0.2, 0.0], [0.24, 0.42], CREAM, 0.0009, 6, 2), patch(skin, [-0.21, -0.13], [0.46, 0.6], DARK, 0.0009, 4, 2));
  g.add(slab(0.14, 0.034, 0.12, color, 0, 0.176, -0.075, 0.006), slab(0.12, 0.004, 0.1, 0xd9b04a, 0, 0.21, -0.075, 0.002), booth(color, 0.12, 0.075, 0.12, 0.085, 0.075), slab(0.13, 0.05, 0.08, color, 0, 0.074, 0.072, 0.005));
  const auger = cylinderAlong(0.011, 0.24, 0.092, 0.196, -0.12, color, 10); auger.rotation.x = Math.PI / 2 - 0.06; g.add(auger, slab(0.024, 0.03, 0.024, DARK, 0.092, 0.17, -0.24, 0.004));
  g.add(both(s => group(tyreTread(0.128, 0.06, 0.062, s, 0.04, 0xe2c12f), tyreTread(0.104, -0.18, 0.038, s, 0.026, 0xe2c12f), slab(0.016, 0.012, 0.004, LENS, s * 0.045, 0.1, 0.114, 0.003), slab(0.016, 0.012, 0.004, TAIL, s * 0.06, 0.1, -0.2415, 0.002), slab(0.004, 0.026, 0.004, DARK, s * 0.082, 0.16, 0.108, 0.001))));
  // The header: a trough, a reel with its bats, a row of dividers.
  const feeder = slab(0.07, 0.04, 0.1, color, 0, 0, 0, 0.004); feeder.position.set(0, 0.052, 0.14); feeder.rotation.x = 0.32; g.add(feeder);
  g.add(slab(0.29, 0.046, 0.008, color, 0, 0.014, 0.178, 0.002), slab(0.29, 0.005, 0.06, TRIM, 0, 0.012, 0.205, 0.001), both(s => slab(0.005, 0.046, 0.085, color, s * 0.1455, 0.012, 0.212, 0.002)));
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.28, 8), materialOf(CHROME)); reel.rotation.z = Math.PI / 2; reel.position.set(0, 0.06, 0.218); g.add(reel);
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.add(slab(0.276, 0.004, 0.005, 0xd8252a, 0, 0.058 + Math.sin(a) * 0.029, 0.218 + Math.cos(a) * 0.029, 0.0008)); }
  for (let i = 0; i < 9; i++) g.add(slab(0.005, 0.006, 0.026, CHROME, -0.136 + i * 0.034, 0.01, 0.245, 0.001));
  return g;
}

const COLOURS: Record<Paint, number> = { white: 0xf0f1ef, silver: 0xa9b0b8, graphite: 0x474d55, black: 0x24272c, blue: 0x2a5489, red: 0xa62a2a, green: 0x365c47, sand: 0xb7a88c, yellow: 0xf2b41f, orange: 0xd9722a };
const MAKE: Record<string, (color: number, paint: Paint) => THREE.Group> = {
  sedan, hatchback, sports: sportsCar, suv, 'suv-large': largeSuv, van, pickup: c => pickup(c), 'pickup-work': c => pickup(c, true), taxi,
  delivery: c => deliveryTruck(c), flatbed: c => flatbed(c), 'flatbed-empty': c => flatbed(c, false), rubbish: rubbishTruck, tanker, container: (c, p) => containerTruck(c, p === 'blue' ? 0xb5562f : p === 'red' ? 0x2f6d7d : 0x4c7a4f),
  tractor: c => tractor(c), 'tractor-shovel': c => tractor(c, true), harvester,
  bus: c => bus(0xf0f1ef, c), 'bus-school': schoolBus, police, ambulance, 'fire-engine': fireEngine, snowplough,
  tipper: () => tipper('empty'), 'tipper-full': () => tipper('full'), mixer: () => mixer(),
};

// Where a vehicle's lamps are, in road units: beside its middle, up, and at its end.
type Spot3 = [number, number, number];
export type Lamps = { head: Spot3; tail: Spot3 };
function lampsOf(parts: { color: number; at: THREE.BufferAttribute }[]): Lamps {
  const [head, tail] = [LENS, TAIL].map(color => {
    const b = new THREE.Box3(), p = new THREE.Vector3();
    for (const part of parts) if (part.color === color) for (let i = 0; i < part.at.count; i++) { p.fromBufferAttribute(part.at, i); b.expandByPoint(p.set(Math.abs(p.x), p.y, p.z)); }
    return [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, color === LENS ? b.max.z : b.min.z] as Spot3;
  });
  return { head: head!, tail: tail! };
}

// All of a vehicle's parts as one mesh for each kind of surface, their colours in the corners: a few
// things to draw instead of a hundred, and no paint is ever taken for a window (windows.ts).
type Baked = { meshes: { geometry: THREE.BufferGeometry; material: THREE.Material }[]; lamps: Lamps };
const baked = new Map<string, Baked>();
function bake(model: THREE.Group, lit = false): Baked { // lit: its windows stay parts of their own, for the light at night
  const surfaces = new Map<string, { material: THREE.Material; list: THREE.BufferGeometry[] }>(), parts: { color: number; at: THREE.BufferAttribute }[] = [];
  model.updateMatrixWorld(true);
  model.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const { color, roughness, metalness } = mesh.material as THREE.MeshStandardMaterial, shine = roughness > 0.6 ? [0.85, 0] : metalness > 0.3 ? [0.28, 0.5] : roughness < 0.25 ? [0.14, 0.3] : [0.38, 0.12];
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    g.clearGroups();
    g.applyMatrix4(mesh.matrixWorld);
    const count = g.attributes.position!.count, colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([color.r, color.g, color.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push({ color: color.getHex(), at: g.attributes.position as THREE.BufferAttribute });
    const pane = lit && [GLASS, SKY].includes(color.getHex()), name = pane ? 'pane' + color.getHex() : shine.join();
    let s = surfaces.get(name);
    if (!s) surfaces.set(name, s = pane ? { material: materialOf(color.getHex()), list: [] } : { material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: shine[0]!, metalness: shine[1]!, side: THREE.DoubleSide }), list: [] });
    s.list.push(g);
  });
  return { meshes: [...surfaces.values()].map(({ material, list }) => ({ material, geometry: mergeGeometries(list)! })), lamps: lampsOf(parts) };
}

for (const { id, paints } of VEHICLES) for (const paint of paints) {
  const name = vehicleModel(id, paint);
  MADE[name] = () => {
    let b = baked.get(name);
    if (!b) baked.set(name, b = bake(MAKE[id]!(COLOURS[paint], paint), id.startsWith('bus')));
    const g = new THREE.Group();
    for (const { geometry, material } of b.meshes) g.add(new THREE.Mesh(geometry, material));
    g.userData.lamps = b.lamps;
    return g;
  };
}

// The designs of the new cities were drawn with the car kit's cars: what stands there instead.
const INSTEAD: Record<string, string[]> = {
  sedan: ['sedan-white', 'sedan-blue', 'hatchback-red', 'sedan-silver', 'sedan-black'],
  suv: ['suv-graphite', 'suv-white', 'suv-large-black', 'suv-sand', 'suv-blue'],
  'sedan-sports': ['hatchback-graphite', 'sports-red', 'hatchback-white', 'sedan-red', 'hatchback-orange'],
  van: ['van-white', 'pickup-silver', 'van-graphite', 'pickup-red', 'suv-large-silver'],
  taxi: ['taxi-yellow'], police: ['police-black'], ambulance: ['ambulance-white'], firetruck: ['fire-engine-red'],
  delivery: ['delivery-blue', 'delivery-red'], 'delivery-flat': ['flatbed-graphite'], truck: ['pickup-work-white', 'pickup-green'],
};
export function ourCars(pieces: Piece[]): Piece[] {
  const seen: Record<string, number> = {};
  return pieces.map(p => {
    if (p.kit === 'made' && p.model === 'bus-blue') return { ...p, model: 'car-bus-blue' };
    if (p.kit !== 'cars') return p;
    const list = INSTEAD[p.model];
    if (!list) throw new Error(`no vehicle of ours for the kit's ${p.model}`);
    const n = seen[p.model] = (seen[p.model] ?? -1) + 1;
    return { ...p, kit: 'made', model: 'car-' + list[n % list.length]! };
  });
}
