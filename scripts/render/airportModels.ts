// The airport's buildings and the vehicles on its apron (docs/airport.md). Units are road cells; +z is the
// street, -z the apron. Where each stands: shared/city/airport.ts. The planes: planeModels.ts.
//
// Every city has its own airport, in the look of its stations (shared/city/stations.ts): one of four shapes, in one
// of two colourings. Each look has the same pieces, airport-<look>-...:
//   barn, shelter, hut, gate   level 1: a village airfield of old wood (villageModels.ts)
//   house      level 2: a small terminal                         lookout   its tower
//   terminal   level 3: a glass hall                             tower     a slim one
//   great      level 4: a longer hall, higher                    high      a tall one
//   hangar     from level 3, its doors to the apron              cargo     from level 3
//   bridge     a covered way from the terminal to a plane's door
//   skywalk1.. over the street, that many cells long, down to the pavement in a glass lift tower
// and in every city apron-...: tugs, carts, a fuel truck, steps, a belt loader, masts, tanks, a windsock, a radar.
import * as THREE from 'three';
import { materialOf, slab, wheel, GLASS, TYRE, CHROME, DARK, words } from './carModels.ts';
import { box, cylinder, group, MADE } from './made.ts';
import { LOOKS, type StationLook } from '../../shared/city/stations.ts';
import { WING_REACH } from '../../shared/city/airport.ts';
import { carpark, disc, grown, linkway, pier, skyway, TERMINALS, wing, type TerminalShape } from './terminalModels.ts';
import { GRAND_PARTS } from './grandModels.ts';
import { barn, gate, hut, shelter } from './villageModels.ts';
import { bush, letters, wallLamp } from './details.ts';
import { clear, curve, rod, sheet, solid } from './stationModels.ts';
import { of, SHEET } from './surfaces.ts';

// The city's own colours while one of its pieces is made (dressed(), at the end).
let look: StationLook = LOOKS[2]!, FRAME = look.frame, BLUE = look.accent, PALE = look.soffit, TINT = look.tint, WALL = look.wall;
const WHITE = 0xf1f0ea, STEEL = 0x99adba, INK = 0x26323f, WARM = 0xf6dfa6, TIMBER = 0xb07b4f, STONE = 0xd8d2c4, PLANT = 0x4f8d55, YELLOW = 0xf0b92e, ORANGE = 0xe2672a, PANEL = 0x3d6382, GREY = 0x8d939b;
type Point = [number, number];
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, turn = 0): T => { o.position.set(x, y, z); o.rotation.y = turn; return o; };
const many = (n: number, make: (i: number, x: number) => THREE.Object3D, wide = 1) => group(...Array.from({ length: n }, (_, i) => make(i, ((i + 0.5) / n - 0.5) * wide)));

// ---------- shared pieces ----------

// A glass wall w wide facing z, bars before it and light behind.
function curtain(w: number, h: number, y: number, z: number, bars: number, frame = FRAME > 0x808080 ? FRAME : 0xe4e7ea, rails: number[] = [0.5]): THREE.Group {
  const s = Math.sign(z) || 1, pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012).translate(0, y + h / 2, z), clear(TINT, 0.7));
  return group(box(w, h, 0.012, WARM, 0, y, z - s * 0.05, 0.001), pane, many(bars + 1, (_, x) => box(0.014, h, 0.034, frame, x, y, z + s * 0.008, 0.002), w * (bars + 1) / bars), ...rails.map(k => box(w, 0.014, 0.03, frame, 0, y + h * k, z + s * 0.004, 0.002)));
}
// A small plane seen from above, for signs.
function mark(size: number, color: number): THREE.Mesh {
  const s = new THREE.Shape(([[0, 1], [0.1, 0.8], [0.12, 0.35], [1, -0.18], [1, -0.36], [0.12, -0.12], [0.09, -0.66], [0.36, -0.86], [0.36, -0.98], [0, -0.88]] as Point[]).flatMap(p => [p]).concat(([[0.36, -0.98], [0.36, -0.86], [0.09, -0.66], [0.12, -0.12], [1, -0.36], [1, -0.18], [0.12, 0.35], [0.1, 0.8]] as Point[]).map(([x, y]): Point => [-x, y])).map(([x, y]) => new THREE.Vector2(x * size, y * size)));
  return new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: false }), materialOf(color));
}
function sign(x: number, y: number, z: number, h: number): THREE.Group { // a blue square, the plane on it flying up to the right
  const m = mark(h * 0.34, 0xffffff); m.rotation.z = -Math.PI / 4;
  return at(group(box(h, h, 0.03, BLUE, 0, 0, 0, 0.004), at(m, 0, h / 2, 0.012)), x, y, z);
}
const doors = (x: number, z: number, n: number) => at(many(n, (_, k) => group(box(0.17, 0.21, 0.02, INK, k, 0.02, 0, 0.002), ...[-1, 1].map(s => box(0.07, 0.185, 0.028, 0xbfe0e8, k + s * 0.038, 0.02, 0, 0.001))), n * 0.24), x, 0, z);
const LAMP = 0xfff2b0;
// In front of an airport building, w wide, z: where its pavement ends: tall lamps, benches, flags and trolleys.
const front = (w: number, z: number) => { const g = group(), n = Math.max(2, Math.round(w / 1.2)); for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * w; g.add(cylinder(0.009, 0.44, STEEL, x + 0.32, 0.015, z, 8), box(0.12, 0.012, 0.04, INK, x + 0.32, 0.45, z, 0), box(0.1, 0.008, 0.03, LAMP, x + 0.32, 0.443, z, 0), box(0.2, 0.014, 0.055, TIMBER, x, 0.066, z - 0.02, 0), box(0.15, 0.048, 0.035, INK, x, 0.018, z - 0.02, 0)); }
  for (let i = 0; i < 3; i++) g.add(box(0.05, 0.035, 0.075, 0xb9c0c6, -w / 2 + 0.16 + i * 0.06, 0.03, z - 0.02, 0)); return g; };
const planter = (x: number, z: number, w = 0.3) => at(group(box(w, 0.045, 0.09, STONE, 0, 0, 0, 0.004), ...Array.from({ length: Math.round(w / 0.075) }, (_, i, a = Math.round(w / 0.075)) => { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.036, 1), solid(i % 3 ? PLANT : 0x6ba35c)); b.position.set(((i + 0.5) / a - 0.5) * w * 0.9, 0.062, 0); return b; })), x, 0, z);
const cooler = (x: number, y: number, z: number, w = 0.26) => at(group(box(w, 0.075, 0.18, 0xb9c0c6, 0, 0, 0, 0.004), ...[-1, 1].map(s => cylinder(0.042, 0.008, 0x4a525b, s * w * 0.24, 0.075, 0, 14))), x, y, z);
const cloth = (color: number, x: number, z: number) => at(group(cylinder(0.008, 1, CHROME, 0, 0, 0, 8), new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.006).translate(0.125, 0.9, 0), solid(color)), box(0.24, 0.05, 0.008, WHITE, 0.125, 0.875, 0, 0.001)), x, 0, z);

// An arched hangar, its doors to -z, one leaf slid open.
function hangar(w: number, d: number, high: number, wall: number, trim: number, open = 0.5): THREE.Group {
  const foot = high * 0.42, arch = curve(t => look.shape === 'fold' ? [(2 * t - 1) * w / 2, foot + (1 - Math.abs(2 * t - 1)) * (high - foot)] : look.shape === 'wing' ? [(2 * t - 1) * w / 2, foot + (high - foot) * (0.25 + 0.75 * Math.sin(Math.PI * (0.18 + t * 0.5)) ** 2)] : [-Math.cos(Math.PI * t) * w / 2, foot + Math.sin(Math.PI * t) * (high - foot)], 30), g = group(box(w + 0.1, 0.012, d + 0.1, 0xaeb0ae, 0, 0, 0, 0.004));
  const end = (z: number, color: number, hole = 0, tall = 0) => { const s = new THREE.Shape(); s.moveTo(-w / 2 + 0.01, 0); for (const [x, y] of arch) s.lineTo(x * 0.985, y - 0.01); s.lineTo(w / 2 - 0.01, 0); s.closePath(); if (hole) { const h = new THREE.Path(); h.moveTo(-hole / 2, 0.001); h.lineTo(-hole / 2, tall); h.lineTo(hole / 2, tall); h.lineTo(hole / 2, 0.001); h.closePath(); s.holes.push(h); } const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }), solid(color)); m.position.z = z; return m; };
  const wide = w * 0.84, tall = high * 0.66;
  g.add(sheet(arch, 0.025, -d / 2, d / 2, solid(FRAME > 0x808080 ? 0xc3cad0 : 0x7d8894), 'z'), of(SHEET, end(d / 2 - 0.05, wall)), of(SHEET, end(-d / 2 + 0.02, wall, wide, tall)), box(w * 0.96, 0.004, d * 0.94, 0x6e7378, 0, 0.012, 0, 0.002));
  for (const s of [-1, 1]) g.add(of(SHEET, box(0.03, foot, d, wall, s * (w / 2 - 0.015), 0, 0, 0.003)), box(0.045, 0.05, d + 0.01, 0x8d939b, s * (w / 2 - 0.015), 0, 0, 0), ...[-0.3, 0, 0.3].map(k => box(0.02, foot * 0.8, 0.03, 0x8d939b, s * (w / 2 + 0.006), 0, k * d, 0)), box(0.036, foot * 0.16, d + 0.004, trim, s * (w / 2 - 0.015), foot * 0.84, 0, 0.003));
  const ribs = Math.round(d / 0.1); for (let i = 0; i <= ribs; i++) { const z = -d / 2 + 0.01 + (d - 0.02) * i / ribs; g.add(sheet(arch.map(([a, b]): Point => [a * 1.004, b + 0.009]), 0.012, z - 0.006, z + 0.006, solid(FRAME > 0x808080 ? 0xd3d9de : 0x8b96a2), 'z')); }
  g.add(sheet(arch.map(([a, b]): Point => [a * 1.012, b + 0.014]), 0.045, -d / 2 - 0.012, -d / 2 + 0.03, solid(trim), 'z'), sheet(arch.map(([a, b]): Point => [a * 1.012, b + 0.014]), 0.045, d / 2 - 0.03, d / 2 + 0.012, solid(trim), 'z'));
  // The doors: ribbed leaves on a rail, a row of panes along the top.
  const leaves = 6, one = wide / leaves;
  for (let i = 0; i < leaves; i++) {
    const side = i < leaves / 2 ? -1 : 1, k = side < 0 ? i : leaves - 1 - i, x = side * (wide / 2 - one / 2 - k * one * (1 - open)), z = -d / 2 - 0.006 - k * 0.012;
    g.add(box(one - 0.01, tall, 0.012, k % 2 ? 0xe3e6e6 : 0xd5dada, x, 0.005, z, 0.002), ...[-0.3, 0, 0.3].map(q => box(0.008, tall * 0.74, 0.018, 0xbfc6c8, x + q * one, 0.01, z, 0.001)), box(one * 0.8, tall * 0.13, 0.018, 0x6295b8, x, tall * 0.8, z, 0.001));
  }
  g.add(box(wide + 0.16, 0.025, 0.07, trim, 0, tall, -d / 2 - 0.02, 0.003));
  // Behind: windows, a door, a lamp; on the roof, skylights.
  const span = Math.floor(w / 0.42); g.add(many(span, (i, x) => i === (span >> 1) ? group(box(0.14, 0.24, 0.02, INK, x, 0.01, d / 2 - 0.012, 0.002), box(0.11, 0.21, 0.03, trim, x, 0.01, d / 2 - 0.012, 0.002)) : group(box(0.27, 0.15, 0.02, WHITE, x, foot * 0.55, d / 2 - 0.012, 0.002), box(0.235, 0.115, 0.03, 0x6295b8, x, foot * 0.55 + 0.018, d / 2 - 0.012, 0.001)), w * 0.9));
  letters(g, 'HANGAR', 0, high * 0.485, d / 2 - 0.014, high * 0.085, trim);
  for (const s of [-1, 1]) { wallLamp(g, s * 0.13, d / 2 - 0.004, 0.2); g.add(box(0.1, 0.03, 0.06, INK, s * wide * 0.3, tall + 0.05, -d / 2 - 0.03, 0), box(0.085, 0.012, 0.05, LAMP, s * wide * 0.3, tall + 0.043, -d / 2 - 0.034, 0)); }
  const ridge = Math.max(...arch.map(p => p[1])), crown = arch.find(p => p[1] === ridge)![0]; for (let k = 0; k < 3; k++) g.add(cylinder(0.035, 0.05, 0x9aa3ab, crown, ridge + 0.012, (k - 1) * d * 0.28, 10), cylinder(0.055, 0.016, 0xc3cad0, crown, ridge + 0.058, (k - 1) * d * 0.28, 12)); // vents along the ridge
  const m = mark(high * 0.17, trim); m.rotation.z = -Math.PI / 4; g.add(at(m, 0, high * 0.77, d / 2 - 0.02));
  for (const t of [0.36, 0.64]) { const i = Math.round(t * 30), top = arch.slice(i - 2, i + 3).map(([a, b]): Point => [a * 1.012, b + 0.018]); for (let k = 0; k < Math.round(d / 0.5); k++) { const z = (k + 0.5) * d / Math.round(d / 0.5) - d / 2; g.add(sheet(top, 0.01, z - 0.13, z + 0.13, solid(0x6295b8), 'z')); } }
  return g;
}

// ---------- level 2 ----------

function house(): THREE.Group { // 3.2 by 1.4
  const g = group(box(3.16, 0.02, 1.36, STONE, 0, 0, 0, 0.004), box(2.9, 0.4, 0.84, WHITE, 0, 0.02, 0, 0.006), box(2.91, 0.07, 0.85, WALL, 0, 0.02, 0, 0.006));
  for (const z of [0.43, -0.43]) for (const s of [-1, 1]) g.add(at(curtain(0.92, 0.24, 0.1, z, 7, WHITE), s * 0.93, 0, 0));
  // Low wings, and a taller middle whose roof has the city's own shape, glazed to both sides.
  const { shape } = look, roof = shape === 'vault' || shape === 'wing' ? FRAME : BLUE;
  g.add(box(3.1, 0.03, 1.04, WHITE, 0, 0.42, 0, 0.004));
  for (const s of [-1, 1]) g.add(sheet(shape === 'fold' ? [[-0.54, 0.45], [0, 0.66], [0.54, 0.45]] : shape === 'wing' ? curve(t => [-0.54 + t * 1.08, 0.46 + 0.15 * t ** 1.6], 12) : curve(t => [-0.54 + t * 1.08, 0.45 + 0.13 * Math.sin(Math.PI * t)], 14), 0.03, s > 0 ? 0.4 : -1.58, s > 0 ? 1.58 : -0.4, solid(roof)));
  { // seams and skylights on the low wings
    const low: Point[] = shape === 'fold' ? [[-0.54, 0.45], [0, 0.66], [0.54, 0.45]] : shape === 'wing' ? curve(t => [-0.54 + t * 1.08, 0.46 + 0.15 * t ** 1.6], 12) : curve(t => [-0.54 + t * 1.08, 0.45 + 0.13 * Math.sin(Math.PI * t)], 14), rib = solid(new THREE.Color(roof).multiplyScalar(0.87).getHex());
    for (const s of [-1, 1]) { for (let x = 0.62; x < 1.56; x += 0.11) g.add(sheet(low.map(([a, b]): Point => [a, b + 0.007]), 0.0078, s * x - 0.004, s * x + 0.004, rib)); if (shape !== 'fold') g.add(sheet(low.slice(-6, -2).map(([a, b]): Point => [a, b + 0.012]), 0.0078, s * 1.06 - 0.24, s * 1.06 + 0.24, solid(0xe4e7ea)), sheet(low.slice(-6, -2).map(([a, b]): Point => [a * 0.99, b + 0.017]), 0.0078, s * 1.06 - 0.21, s * 1.06 + 0.21, solid(0x6295b8))); }
  }
  if (shape === 'fold') for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([[-0.5, 0.44], [0.5, 0.44], [0, 0.64]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: 0.02, bevelEnabled: false }), solid(WALL)); m.rotation.y = Math.PI / 2; m.position.x = s * 1.46 - 0.01; g.add(m); }
  const crown: Point[] = shape === 'fold' ? [[-0.5, 0.44], [0, 0.94], [0.5, 0.44]] : shape === 'vault' ? curve(t => [-Math.cos(Math.PI * t) * 0.47, 0.46 + 0.42 * Math.sin(Math.PI * t)]) : shape === 'wave' ? curve(t => [(2 * t - 1) * 0.56, 0.72 + 0.09 * Math.cos((2 * t - 1) * Math.PI * 1.1)]) : curve(t => [(2 * t - 1) * 0.56, 0.72 + 0.14 * (2 * t - 1) ** 2]);
  const wall = (z: number) => { const m = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([[-0.42, 0.02], ...crown.filter(q => Math.abs(q[0]) < 0.42).map(([a, b]): Point => [a, b - 0.02]), [0.42, 0.02]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: 0.03, bevelEnabled: false }), solid(WHITE)); m.position.z = z; return m; };
  g.add(sheet(crown, 0.035, -0.58, 0.58, solid(roof), 'z'), sheet(crown.map(([a, b]): Point => [a, b + 0.006]), 0.045, 0.575, 0.59, solid(BLUE), 'z'), sheet(crown.map(([a, b]): Point => [a, b + 0.006]), 0.045, -0.59, -0.575, solid(BLUE), 'z'), wall(0.5), wall(-0.53), box(0.84, 0.44, 1.0, WHITE, 0, 0.02, 0, 0.003));
  for (const z of [0.532, -0.532]) { const s = Math.sign(z), dial = cylinder(0.07, 0.012, 0xfffdf5, 0, 0.66, z, 22), ring = cylinder(0.082, 0.009, INK, 0, 0.66, z, 22); dial.rotation.x = ring.rotation.x = Math.PI / 2; dial.position.z += s > 0 ? 0 : -0.012; g.add(dial, ring, box(0.007, 0.045, 0.004, INK, 0, 0.66, z + s * 0.016, 0.001), box(0.034, 0.007, 0.004, INK, 0.014, 0.657, z + s * 0.016, 0.001), at(curtain(0.62, 0.3, 0.24, z * 0.985, 5, WHITE, []), 0, 0, 0)); }
  g.add(doors(0, 0.54, 2), doors(0, -0.54, 2), box(0.9, 0.022, 0.22, BLUE, 0, 0.245, 0.6, 0.003), box(0.9, 0.022, 0.2, BLUE, 0, 0.245, -0.6, 0.003), ...[-0.4, 0.4].flatMap(x => [cylinder(0.01, 0.23, STEEL, x, 0.015, 0.68, 8), cylinder(0.01, 0.23, STEEL, x, 0.015, -0.68, 8)]));
  for (const z of [0.6, -0.6]) g.add(box(0.7, 0.008, 0.05, LAMP, 0, 0.239, z, 0)); g.add(box(0.62, 0.075, 0.02, INK, 0, 0.268, 0.7, 0)); letters(g, 'AIRPORT', 0, 0.284, 0.704, 0.045, 0xffffff);
  for (const s of [-1, 1]) wallLamp(g, s * 0.38, 0.532, 0.16);
  g.add(sign(-1.32, 0.2, 0.445, 0.17), planter(-0.95, 0.58, 0.6), planter(0.95, 0.58, 0.6), cloth(BLUE, 1.44, 0.58), cooler(1.0, 0.56, -0.28, 0.24));
  for (const x of [-1.05, -0.8, 0.8, 1.05]) g.add(box(0.18, 0.014, 0.06, TIMBER, x, 0.07, -0.58, 0.003), box(0.03, 0.055, 0.05, INK, x, 0.015, -0.58, 0.002)); // benches by the planes
  return g;
}

// ---------- towers ----------

// The glass room on top: panes leaning out, desks inside, a roof with aerials. y: its floor.
function cab(y: number, r: number, h: number, sides: number, accent: number, dish: boolean): THREE.Group {
  const glassy = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.16, r, h, sides, 1, true), clear(TINT, 0.62)); glassy.position.y = y + h / 2;
  const g = group(cylinder(r * 0.7, 0.012, LAMP, 0, y + h - 0.016, 0, sides), ...Array.from({ length: 6 }, (_, i) => { const a = i * Math.PI / 3; return box(0.05, 0.03, 0.05, 0x9aa3ab, Math.sin(a) * r * 0.66, y + h + 0.06, Math.cos(a) * r * 0.66, 0); }), cylinder(r * 0.99, 0.02, INK, 0, y, 0, sides), cylinder(r * 0.5, h * 0.4, 0x5b4636, 0, y, 0, sides), cylinder(r * 0.86, h * 0.26, 0x39424d, 0, y, 0, sides), glassy);
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.5; g.add(box(0.03, 0.05, 0.03, [0x3a6ea5, 0xd8d2c4, 0x8c4a3a, BLUE][i]!, Math.cos(a) * r * 0.66, y + h * 0.26, Math.sin(a) * r * 0.66, 0.006), box(0.02, 0.02, 0.02, 0xd9a37a, Math.cos(a) * r * 0.66, y + h * 0.26 + 0.05, Math.sin(a) * r * 0.66, 0.006)); } // those who watch
  for (let i = 0; i < sides; i++) { const a = (i / sides) * Math.PI * 2, c = Math.sin(a), s = Math.cos(a); g.add(rod([c * r, y, s * r], [c * r * 1.16, y + h, s * r * 1.16], 0.0085, FRAME)); }
  g.add(cylinder(r * 1.05, 0.03, WHITE, 0, y - 0.02, 0, sides), cylinder(r * 1.27, 0.035, WHITE, 0, y + h, 0, sides), cylinder(r * 1.285, 0.014, accent, 0, y + h + 0.01, 0, sides), cylinder(r * 0.9, 0.03, 0xc3cad0, 0, y + h + 0.035, 0, sides), cylinder(r * 0.42, 0.07, 0xb9c0c6, 0, y + h + 0.06, 0, sides));
  const top = y + h + 0.13;
  g.add(rod([r * 0.6, top - 0.07, 0], [r * 0.6, top + 0.3, 0], 0.005, STEEL), rod([-r * 0.5, top - 0.07, r * 0.4], [-r * 0.5, top + 0.2, r * 0.4], 0.004, STEEL), rod([-r * 0.3, top - 0.07, -r * 0.6], [-r * 0.3, top + 0.24, -r * 0.6], 0.004, STEEL));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), materialOf(0xd8262c)); lamp.position.set(r * 0.6, top + 0.31, 0); g.add(lamp);
  if (dish) g.add(cylinder(0.012, 0.08, STEEL, 0, top, 0, 8), at(sheet(curve(t => [(2 * t - 1) * 0.17, 0.05 * (1 - (2 * t - 1) ** 2)], 12), 0.01, 0, 0.06, solid(ORANGE), 'x'), 0, top + 0.08, 0, 0.5)); // the radar's sail
  const rail = r * 1.32; for (let i = 0; i < sides * 2; i++) { const a = (i / sides) * Math.PI; g.add(rod([Math.sin(a) * rail, y - 0.03, Math.cos(a) * rail], [Math.sin(a) * rail, y + 0.045, Math.cos(a) * rail], 0.003, STEEL)); }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(rail, 0.0045, 5, sides * 3), materialOf(CHROME)); ring.rotation.x = Math.PI / 2; ring.position.y = y + 0.045; g.add(ring, cylinder(rail + 0.01, 0.025, 0xc9ced4, 0, y - 0.05, 0, sides * 2));
  return g;
}
function lookout(): THREE.Group { // 1 by 1, 1.75 high
  const g = group(box(0.94, 0.02, 0.94, STONE, 0, 0, 0, 0.004), box(0.5, 1.0, 0.5, WHITE, 0, 0.02, 0, 0.01), box(0.51, 0.08, 0.51, WALL, 0, 0.02, 0, 0.01), box(0.78, 0.3, 0.6, WHITE, 0, 0.02, 0.05, 0.006), box(0.84, 0.03, 0.66, BLUE, 0, 0.32, 0.05, 0.006));
  for (let f = 0; f < 3; f++) for (const s of [-1, 1]) g.add(box(0.2, 0.12, 0.512, 0x6295b8, 0, 0.44 + f * 0.2, 0, 0.001), box(0.512, 0.12, 0.2, 0x6295b8, 0, 0.44 + f * 0.2, 0, 0.001), box(0.012, 0.12, 0.52, WHITE, s * 0.035, 0.44 + f * 0.2, 0, 0.001), box(0.52, 0.12, 0.012, WHITE, 0, 0.44 + f * 0.2, s * 0.035, 0.001));
  g.add(box(0.14, 0.22, 0.02, BLUE, 0, 0.02, 0.355, 0.002), ...[-0.25, 0.25].map(x => box(0.14, 0.12, 0.02, 0x6295b8, x, 0.12, 0.352, 0.001)), box(0.6, 0.04, 0.6, 0xc9ced4, 0, 1.02, 0, 0.006), cab(1.12, 0.29, 0.3, 8, WALL, false));
  return g;
}
// Its shaft goes with the city's shape: a flared stem, one that narrows in the middle, a folded one, or two fins.
function slim(high: number, r: number): THREE.Group { // 1.2 by 1.2
  const { shape } = look, accent = BLUE, g = group(box(1.14, 0.02, 1.14, STONE, 0, 0, 0, 0.004)), sides = shape === 'fold' ? 6 : shape === 'wing' ? 24 : 40;
  const stops: Point[] = shape === 'vault' ? [[0.72, 0], [0.5, 0.22], [0.42, 0.55], [0.46, 0.78], [0.8, 0.93], [1.12, 0.985]] : shape === 'wave' ? [[0.95, 0], [0.72, 0.18], [0.5, 0.42], [0.44, 0.6], [0.56, 0.78], [0.86, 0.92], [1.1, 0.985]] : shape === 'fold' ? [[0.62, 0], [0.56, 0.5], [0.52, 0.8], [1.16, 0.985]] : [[0.4, 0], [0.4, 0.88], [1.1, 0.985]];
  const fine = shape === 'fold' || shape === 'wing' ? stops : Array.from({ length: 25 }, (_, i): Point => { const k = i / 24 * 0.985, j = Math.min(stops.length - 2, stops.findLastIndex(q => q[1] <= k)), [a, p] = stops[j]!, [b, q] = stops[j + 1]!, t = (k - p) / (q - p); return [a + (b - a) * t * t * (3 - 2 * t), k]; });
  const radius = (k: number) => { const j = Math.max(0, Math.min(fine.length - 2, fine.findLastIndex(q => q[1] <= k))), [a, p] = fine[j]!, [b, q] = fine[j + 1]!; return r * (a + (b - a) * (k - p) / (q - p)); };
  const skin = solid(shape === 'vault' && FRAME < 0x808080 ? 0xcfd4d8 : WHITE); skin.flatShading = shape === 'fold';
  g.add(new THREE.Mesh(new THREE.LatheGeometry(fine.map(([a, b]) => new THREE.Vector2(a * r, b * high)), sides, shape === 'fold' ? Math.PI / 6 : 0), skin));
  g.add(box(1.0, 0.26, 0.62, WHITE, 0, 0.02, 0.12, 0.02), at(curtain(0.8, 0.17, 0.06, 0.435, 8), 0, 0, 0), box(1.08, 0.028, 0.7, 0xc3cad0, 0, 0.28, 0.12, 0.02), box(0.8, 0.008, 0.45, 0x7fa65a, 0, 0.306, 0.12, 0.01), doors(0, 0.44, 1), box(0.3, 0.016, 0.1, accent, 0, 0.235, 0.48, 0), box(0.24, 0.008, 0.05, LAMP, 0, 0.229, 0.48, 0), box(1.09, 0.03, 0.02, WHITE, 0, 0.3, 0.462, 0));
  for (let i = 0; i < 7; i++) bush(g, -0.36 + i * 0.12, 0.3, 0.034, 0.312, i % 2 ? 0x6ba35c : PLANT); for (const s of [-1, 1]) g.add(planter(s * 0.34, 0.51, 0.24));
  if (shape === 'wing') { // two fins that lean out to hold the room on top, glass between
    for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(([[0.16, 0], [0.3, 0], [0.24, 0.5], [0.3, 0.86], [0.42, 0.97], [0.1, 0.97], [0.12, 0.5]] as Point[]).map(([a, b]) => new THREE.Vector2(a * r / 0.32, b * high))), { depth: 0.24, bevelEnabled: false }), solid(FRAME > 0x808080 ? FRAME : 0xe4e7ea)); f.position.z = s > 0 ? -0.12 : 0.12; f.rotation.y = s > 0 ? 0 : Math.PI; g.add(f); }
    for (let y = 0.34; y < high * 0.86; y += 0.1) g.add(box(0.2, 0.08, r * 0.86, 0x6295b8, 0, y, 0, 0.004));
    g.add(...[-1, 1].map(s => box(0.012, high * 0.62, 0.246, accent, s * r * 0.86, high * 0.16, 0, 0.001)));
  } else {
    const turn = shape === 'fold' ? 0.5 : 0; // the glass strips where the lift runs
    for (let y = 0.36; y < high * 0.78; y += 0.11) { const k = radius((y + 0.04) / high) * (shape === 'fold' ? 0.9 : 0.985); for (const s of [-1, 1]) g.add(box(0.11, 0.085, 0.02, 0x6295b8, 0, y, s * k, 0.001), box(0.02, 0.085, 0.11, 0x6295b8, s * k * (turn ? 1.09 : 1), y, 0, 0.001)); }
    const rings = shape === 'wave' ? [0.3, 0.38, 0.46, 0.54, 0.62, 0.7, 0.78, 0.86] : shape === 'fold' ? [] : [0.8, 0.835, 0.87];
    for (const k of rings) { const t = new THREE.Mesh(new THREE.TorusGeometry(radius(k) + 0.004, shape === 'wave' ? 0.007 : 0.009, 6, 40), materialOf(shape === 'wave' && k < 0.85 ? 0xd5d8d8 : accent)); t.rotation.x = Math.PI / 2; t.position.y = k * high; g.add(t); }
    if (shape === 'fold') for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6, q = [0.02, 0.8, 0.975].map((k): [number, number, number] => [Math.sin(a) * radius(k) * 1.005, k * high, Math.cos(a) * radius(k) * 1.005]); g.add(rod(q[0]!, q[1]!, 0.008, accent), rod(q[1]!, q[2]!, 0.008, accent)); }
  }
  g.add(cab(high + 0.02, r * (shape === 'wing' ? 1.2 : 1.08), 0.33, shape === 'fold' ? 6 : shape === 'wing' ? 20 : 12, accent, true));
  return g;
}

// ---------- levels 3 and 4 ----------

// What a terminal shares: floors behind glass on both sides, solid ends, an upper floor, and the way in.
function hall(w: number, d: number, h: number, bars: number): THREE.Group {
  const g = group(box(w + 0.16, 0.02, d + 0.24, STONE, 0, 0, 0, 0.004), box(w - 0.04, h, d - 0.1, 0xe9dcc0, 0, 0.02, 0, 0.004));
  g.add(curtain(w, h - 0.02, 0.02, d / 2, bars, FRAME, [0.44, 0.52]), curtain(w, h - 0.02, 0.02, -d / 2, bars, FRAME, [0.44, 0.52]));
  for (const s of [-1, 1]) { const e = curtain(d, h - 0.02, 0.02, 0.0001, Math.round(d / 0.16), FRAME, [0.44, 0.52]); e.rotation.y = s * Math.PI / 2; e.position.x = s * w / 2; g.add(e); }
  for (const z of [d / 2 + 0.012, -d / 2 - 0.012]) g.add(box(w + 0.03, 0.045, 0.02, 0xc9ced4, 0, 0.02 + h * 0.455, z, 0.002));
  return g;
}
// A roof whose height is f(x, z): a sheet with thick edges, or a thin tile on it (off: how far above).
type Roof = (x: number, z: number) => number;
function spread(f: Roof, [x0, x1]: Point, [z0, z1]: Point, nx: number, nz: number, thick: number, material: THREE.MeshStandardMaterial, off = 0): THREE.Mesh {
  const at: number[] = [], index: number[] = [], X = (i: number) => x0 + (x1 - x0) * i / nx, Z = (j: number) => z0 + (z1 - z0) * j / nz;
  const quad = (...q: [number, number, number][]) => { const n = at.length / 3; for (const [x, z, down] of q) at.push(x, f(x, z) + off - down, z); index.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (const down of thick > 0.012 ? [0, thick] : [0]) { const n = at.length / 3; for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { at.push(X(i), f(X(i), Z(j)) + off - down, Z(j)); if (i && j) { const a = n + i * (nz + 1) + j, b = a - nz - 1; index.push(...(down ? [b - 1, b, a, b - 1, a, a - 1] : [b - 1, a, b, b - 1, a - 1, a])); } } }
  for (let i = 0; i < nx; i++) for (const z of [z0, z1]) quad([X(i), z, 0], [X(i + 1), z, 0], [X(i + 1), z, thick], [X(i), z, thick]);
  for (let j = 0; j < nz; j++) for (const x of [x0, x1]) quad([x, Z(j), 0], [x, Z(j + 1), 0], [x, Z(j + 1), thick], [x, Z(j), thick]);
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); q.setIndex(index); q.computeVertexNormals();
  return new THREE.Mesh(q, material);
}

// The terminal: w long, its roof in n parts. h: up to the roof's lowest edge.
function terminal(w: number, n: number, h: number): THREE.Group {
  const d = 1.16, { shape } = look, part = w / n, g = hall(w, d, h, Math.round(w / 0.165)), over = 0.17, grand = n > 2 ? 1 : 0.86;
  const u = (x: number) => { const k = (x + w / 2) / part; return k - Math.floor(Math.min(n - 1, Math.max(0, k))); }; // 0 to 1 along its part
  const rise = (z: number) => (z + 0.74) / 1.56; //  0 over the planes, 1 over the street
  const f: Roof = shape === 'wave' ? (x, z) => h + 0.16 + 0.1 * grand * Math.cos((u(x) - 0.5) * Math.PI * 2) + 0.05 * rise(z)
    : shape === 'vault' ? x => h + 0.05 + 0.42 * grand * Math.sin(Math.PI * Math.min(1, Math.max(0, u(x)))) ** 0.75
    : shape === 'fold' ? (x, z) => h + 0.06 + (1 - Math.abs(2 * Math.min(1, Math.max(0, u(x))) - 1)) * (0.2 + 0.26 * rise(z)) * grand
    : (x, z) => h + 0.05 + 0.24 * grand * Math.max(0, rise(z)) ** 1.7 + 0.2 * grand * (2 * x / w) ** 2;
  const fine = shape === 'fold' ? n * 2 : n * 26, X: Point = [-w / 2 - (shape === 'vault' ? 0.02 : over), w / 2 + (shape === 'vault' ? 0.02 : over)], Z: Point = [-0.74, 0.83], main = solid(FRAME), under = solid(PALE), panes = solid(0x6295b8);
  const flat = (m: THREE.MeshStandardMaterial) => { m.flatShading = shape === 'fold'; return m; };
  if (shape === 'vault' || shape === 'fold') for (let i = 0; i < n; i++) { const a = -w / 2 + i * part, halves: Point[] = shape === 'fold' ? [[a, a + part / 2], [a + part / 2, a + part]] : [[a, a + part]]; for (const q of halves) g.add(spread(f, [q[0] + 1e-4, q[1] - 1e-4], Z, shape === 'fold' ? 1 : 26, shape === 'fold' ? 1 : 2, 0.045, flat(main)), spread(f, [q[0] + 0.004, q[1] - 0.004], [Z[0] + 0.02, Z[1] - 0.02], shape === 'fold' ? 1 : 26, 1, 0.008, flat(under), -0.05)); }
  else g.add(spread(f, X, Z, fine, 12, 0.045, main), spread(f, [X[0] + 0.02, X[1] - 0.02], [Z[0] + 0.02, Z[1] - 0.02], fine, 12, 0.008, under, -0.05));
  // A line of the city's colour along both edges, standing seams, and skylights.
  for (const z of [Z[0] - 0.006, Z[1] + 0.001]) for (let i = 0; i < n; i++) { const a = i ? -w / 2 + i * part : X[0], b = i === n - 1 ? X[1] : -w / 2 + (i + 1) * part; if (shape === 'fold') for (const [p, q] of [[a, (a + b) / 2], [(a + b) / 2, b]] as const) { const lo = Math.max(p, -w / 2 + i * part) + 1e-3, hi = Math.min(q, -w / 2 + (i + 1) * part) - 1e-3; g.add(spread(f, [lo, hi], [z, z + 0.012], 1, 1, 0.02, solid(BLUE), -0.012)); } else g.add(spread(f, [a + 1e-3, b - 1e-3], [z, z + 0.012], 26, 1, 0.02, solid(BLUE), -0.012)); }
  const seams = Math.round(w / (shape === 'fold' ? 0.2 : 0.17)); for (let i = 1; i < seams; i++) { const x = (i / seams - 0.5) * w; g.add(spread(f, [x - 0.0035, x + 0.0035], [Z[0] + 0.01, Z[1] - 0.01], 1, shape === 'wing' ? 12 : 2, 0.008, solid(new THREE.Color(FRAME).multiplyScalar(0.9).getHex()), 0.007)); }
  for (let i = 0; i < n; i++) {
    const c = -w / 2 + (i + 0.5) * part, spots: [number, number][] = shape === 'vault' ? [[0, 0.3]] : shape === 'fold' ? [[-part * 0.25, 0.34], [part * 0.25, 0.34]] : shape === 'wave' ? [[-0.46, 0.26], [0, 0.26], [0.46, 0.26]] : [[-0.9, 0.34], [0, 0.34], [0.9, 0.34]];
    for (const [o, wide] of spots) { if (shape === 'wing' && Math.abs(c + o) < 0.75) continue; const x = c + o; g.add(spread(f, [x - wide / 2 - 0.015, x + wide / 2 + 0.015], [-0.52, 0.56], shape === 'fold' ? 1 : 6, 6, 0.02, flat(solid(0xe4e7ea)), 0.014)); for (const z of [-0.38, -0.115, 0.15, 0.415]) g.add(spread(f, [x - wide / 2, x + wide / 2], [z - 0.11, z + 0.11], shape === 'fold' ? 1 : 6, 3, 0.006, flat(panes), 0.021)); }
    if (shape === 'vault') for (const o of [-0.72, 0.72]) g.add(spread(f, [c + o - 0.1, c + o + 0.1], [-0.6, 0.7], 6, 1, 0.012, solid(BLUE), 0.01));
  }
  // Glass between the walls and the roof, all the way round, with light behind it.
  const fill = (points: Point[], turn: boolean, spot: number, inner: number, bars: number) => {
    const s = new THREE.Shape(points.map(([a, b]) => new THREE.Vector2(a, b))), back = new THREE.Mesh(new THREE.ShapeGeometry(s), solid(WARM)), pane = new THREE.Mesh(new THREE.ShapeGeometry(s), clear(TINT, 0.7)), q = group(back, pane); back.position.z = inner;
    const lo = points[0]![0], hi = points.at(-1)![0], top = points.slice(1, -1); for (let i = 0; i <= bars; i++) { const x = lo + (hi - lo) * i / bars, k = top.reduce((a, b) => Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a)[1]; if (k - h > 0.02) q.add(box(0.012, k - h, 0.026, FRAME > 0x808080 ? FRAME : 0xe4e7ea, x, h, 0, 0.001)); }
    if (turn) { q.rotation.y = Math.PI / 2; q.position.x = spot; } else q.position.z = spot; g.add(q);
  };
  for (const z of [d / 2 - 0.004, -d / 2 + 0.004]) for (let i = 0; i < n; i++) { const a = -w / 2 + i * part; fill([[a, h - 0.01], ...Array.from({ length: 33 }, (_, k): Point => { const x = a + part * (k + 0.001) / 32.002; return [x, f(x, z) - 0.05]; }), [a + part, h - 0.01]], false, z, -Math.sign(z) * 0.05, Math.round(part / 0.165)); }
  for (const s of [-1, 1]) fill([[-d / 2, h - 0.01], ...Array.from({ length: 13 }, (_, k): Point => { const z = -d / 2 + d * k / 12; return [z, f(s * (w / 2 - 0.004), -z) - 0.05]; }), [d / 2, h - 0.01]], true, s * (w / 2 - 0.004), -s * 0.05, 7);
  // What carries it over the pavement.
  const legs = Math.round(w / 0.825); for (let i = 0; i < legs; i++) { const x = ((i + 0.5) / legs - 0.5) * w, top = (k: number) => f(x + k, 0.74) - 0.05; if (shape === 'fold') g.add(rod([x, 0.02, 0.62], [x - 0.12, top(-0.12), 0.75], 0.012, FRAME), rod([x, 0.02, 0.62], [x + 0.12, top(0.12), 0.75], 0.012, FRAME)); else if (shape === 'vault') g.add(rod([x, 0.02, 0.74], [x, top(0), 0.74], 0.016, FRAME)); else g.add(cylinder(0.018, 0.34, FRAME, x, 0.02, 0.73, 10), ...[-0.2, 0, 0.2].map(k => rod([x, 0.35, 0.73], [x + k, top(k), 0.74], 0.009, FRAME))); }
  if (shape === 'wing') { // a round glass hall in the middle, under a disc of its own
    const R = 0.52, high = h + 0.42 * grand, drum = new THREE.Mesh(new THREE.CylinderGeometry(R, R, high, 44, 1, true).translate(0, 0.02 + high / 2, 0.12), clear(TINT, 0.75)), glow = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.05, R - 0.05, high, 44, 1, true).translate(0, 0.02 + high / 2, 0.12), solid(WARM)); g.add(glow, drum);
    for (let i = 0; i < 26; i++) { const a = i / 13 * Math.PI; g.add(box(0.014, high, 0.014, FRAME, Math.sin(a) * R, 0.02, 0.12 + Math.cos(a) * R, 0.002)); }
    for (const y of [0.3, 0.6]) { const t = new THREE.Mesh(new THREE.TorusGeometry(R + 0.004, 0.008, 5, 44), materialOf(FRAME)); t.rotation.x = Math.PI / 2; t.position.set(0, y, 0.12); g.add(t); }
    g.add(cylinder(R + 0.16, 0.045, FRAME, 0, high + 0.02, 0.12, 52), cylinder(R + 0.167, 0.016, BLUE, 0, high + 0.034, 0.12, 52), cylinder(R * 0.62, 0.05, 0xe4e7ea, 0, high + 0.065, 0.12, 36), cylinder(R * 0.55, 0.012, 0x6295b8, 0, high + 0.113, 0.12, 36));
  }
  // The ways in, the signs, planters.
  const entries = n > 2 ? [-part, 0, part] : [-part / 2, part / 2], z = d / 2 + 0.02;
  g.add(front(w, 0.755)); letters(g, 'AIRPORT', entries[n > 2 ? 1 : 0]!, 0.3, z + 0.045 + (n > 2 && shape === 'wing' ? 0.09 : 0), 0.085, BLUE);
  for (const x of entries) { const out = shape === 'wing' && x === 0 ? 0.08 : 0; g.add(box(n > 2 ? 1.1 : 0.86, 0.008, 0.05, LAMP, x, 0.244, z + 0.08 + out, 0), doors(x, z + out, n > 2 ? 4 : 3), box(n > 2 ? 1.24 : 1, 0.02, 0.18, BLUE, x, 0.25, z + 0.05 + out, 0.003)); }
  const signs = n > 2 ? [-part / 2, part / 2] : [shape === 'wing' ? part * 0.95 : 0]; for (const x of signs) g.add(sign(x, 0.33, d / 2 + 0.03, 0.24));
  for (let i = 0; i < n * 2; i++) { const x = ((i + 0.5) / (n * 2) - 0.5) * w + (i % 2 ? 0.28 : -0.28); if (entries.every(e => Math.abs(e - x) > 0.85)) g.add(planter(x, 0.73, 0.45)); }
  return g;
}

// ---------- a covered way to a plane's door: from the terminal's wall (0, 0) to the door at (-DX, -DZ) ----------

export const BRIDGE = { from: 0.8, door: 0.66 }; // how far to the side of the plane it starts, and how far before the wall the door is
function bridge(): THREE.Group {
  const y = 0.27, high = 0.185, g = group(), dx = BRIDGE.from - 0.3, dz = BRIDGE.door - 0.16, long = Math.hypot(dx, dz), turn = Math.atan2(-dx, -dz);
  const tunnel = (len: number, wide: number, tall: number, color: number) => { const t = group(box(wide, 0.02, len, GREY, 0, 0, 0, 0.002), box(wide, tall, len, color, 0, 0.02, 0, 0.003), box(wide + 0.006, tall * 0.42, len - 0.05, 0x6295b8, 0, 0.02 + tall * 0.36, 0, 0.001), box(wide + 0.012, 0.016, len, BLUE, 0, tall + 0.008, 0, 0.002)); for (let i = 1; i < len / 0.09; i++) t.add(box(wide + 0.012, tall * 0.44, 0.008, color, 0, 0.02 + tall * 0.35, -len / 2 + i * 0.09, 0.001)); return t; };
  g.add(at(tunnel(0.2, 0.16, high, WHITE), 0, y, -0.08), cylinder(0.115, high + 0.03, WHITE, 0, y, -0.18, 24), cylinder(0.125, 0.016, BLUE, 0, y + high + 0.026, -0.18, 24), cylinder(0.034, y, GREY, 0, 0, -0.18, 12), cylinder(0.07, 0.02, GREY, 0, 0, -0.18, 14));
  g.add(at(tunnel(long * 0.62, 0.165, high, WHITE), -dx * 0.32, y, -0.18 - dz * 0.32, turn), at(tunnel(long * 0.6, 0.14, high - 0.02, 0xe3e6e6), -dx * 0.7, y + 0.006, -0.18 - dz * 0.7, turn));
  const x = -dx, z = -0.18 - dz; // the head, square to the plane, with its hood
  g.add(at(group(box(0.2, high + 0.01, 0.2, WHITE, 0, 0, 0, 0.02), box(0.207, 0.08, 0.13, 0x6295b8, 0, 0.09, 0, 0.002), box(0.05, high - 0.005, 0.19, DARK, -0.115, 0.004, 0, 0.004), box(0.21, 0.014, 0.21, BLUE, 0, high + 0.008, 0, 0.02)), x, y, z));
  for (const s of [-1, 1]) g.add(rod([x * 0.72 + s * 0.06, 0.05, z * 0.76], [x * 0.72 + s * 0.06, y, z * 0.76], 0.012, YELLOW), at(group(wheel(0.02, 0, 0.034, s > 0 ? 1 : -1, 'plain')), x * 0.72 + s * 0.07, 0, z * 0.76));
  g.add(box(0.2, 0.024, 0.03, YELLOW, x * 0.72, 0.05, z * 0.76, 0.003));
  return g;
}

// ---------- cargo ----------

function cargo(): THREE.Group { // 3.8 by 1.5
  const w = 3.6, d = 1.16, h = 0.58, g = group(box(w + 0.16, 0.014, d + 0.26, 0xaeb0ae, 0, 0, 0, 0.004), of(SHEET, box(w, h, d, 0xdfe3e4, 0, 0.014, 0, 0.004)), box(w + 0.01, 0.1, d + 0.01, BLUE, 0, h - 0.13, 0, 0.004), box(w + 0.05, 0.03, d + 0.05, 0xc3cad0, 0, h + 0.014, 0, 0.004));
  letters(g, 'CARGO', -1.38, h - 0.115, d / 2 + 0.002, 0.07, 0xffffff); for (const s of [-1, 1]) g.add(box(w + 0.05, 0.045, 0.03, 0xaeb6bc, 0, h + 0.044, s * (d / 2 + 0.01), 0), box(0.03, 0.045, d + 0.05, 0xaeb6bc, s * (w / 2 + 0.01), h + 0.044, 0, 0), box(0.06, h - 0.14, 0.06, 0xaeb6bc, s * (w / 2 - 0.01), 0.014, d / 2 - 0.01, 0));
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) g.add(box(0.12, 0.012, 0.05, LAMP, (i - 2.5) * 0.56, 0.412, s * (d / 2 + 0.12), 0), box(0.4, 0.004, 0.02, YELLOW, (i - 2.5) * 0.56, 0.014, s * (d / 2 + 0.11), 0));
  for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 0.56; for (const z of [d / 2, -d / 2]) { const s = Math.sign(z), lifted = i === 2 || i === 4; g.add(box(0.4, 0.34, 0.03, INK, x, 0.014, z, 0.002)); if (lifted) g.add(box(0.34, 0.05, 0.036, 0xe8e4d8, x, 0.29, z, 0.001), box(0.16, 0.1, 0.04, 0xb07b4f, x - 0.06, 0.016, z, 0.002), box(0.1, 0.08, 0.042, 0x4f7fb0, x + 0.09, 0.016, z, 0.002)); else for (let k = 0; k < 5; k++) g.add(box(0.35, 0.055, 0.036, k === 3 ? 0x6295b8 : 0xe8e4d8, x, 0.02 + k * 0.062, z, 0.001)); g.add(box(0.02, 0.1, 0.05, YELLOW, x - 0.22, 0.014, z + s * 0.02, 0.002), box(0.02, 0.1, 0.05, YELLOW, x + 0.22, 0.014, z + s * 0.02, 0.002)); } }
  g.add(...[-1.3, -0.4, 0.5, 1.4].map(x => cooler(x, h + 0.044, 0.2, 0.3)), ...[-1.35, -0.75, -0.15, 0.45, 1.05].map(x => at(group(box(0.4, 0.03, 0.2, FRAME, 0, 0, 0, 0.003), box(0.36, 0.036, 0.16, 0x6295b8, 0, 0, 0, 0.002)), x, h + 0.044, -0.28)));
  g.add(box(w + 0.1, 0.02, 0.24, 0xc3cad0, 0, 0.42, d / 2 + 0.12, 0.003), box(w + 0.1, 0.02, 0.24, 0xc3cad0, 0, 0.42, -d / 2 - 0.12, 0.003));
  // Crates and a plane's rounded containers by the wall.
  const ulds = (x: number, z: number, n: number) => many(n, (i, k) => { const s = new THREE.Shape([[-0.075, 0], [0.05, 0], [0.09, 0.05], [0.09, 0.14], [-0.075, 0.14]].map(([a, b]) => new THREE.Vector2(a, b))), m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.13, bevelEnabled: false }), materialOf(CHROME)); m.position.set(x + k, 0.026, z); return group(m, box(0.12, 0.05, 0.136, [0x2b5c9e, 0xe2672a, 0x3f8f6b][i % 3]!, x + k, 0.09, z + 0.065, 0.001)); }, n * 0.21);
  g.add(ulds(1.2, -d / 2 - 0.2, 3), ulds(-1.35, -d / 2 - 0.2, 2));
  return g;
}

// ---------- on the apron ----------

const wheels = (x: number, zs: number[], r: number) => group(...zs.flatMap(z => [wheel(x, z, r, 1, 'steel'), wheel(x, z, r, -1, 'steel')]));
function tug(): THREE.Group { // a low push-back tug
  return group(slab(0.26, 0.055, 0.44, YELLOW, 0, 0.03, 0, 0.02), slab(0.24, 0.03, 0.42, 0xd9a421, 0, 0.085, 0, 0.02), slab(0.13, 0.07, 0.12, WHITE, 0.045, 0.115, 0.12, 0.01), slab(0.135, 0.045, 0.1, GLASS, 0.045, 0.125, 0.12, 0.004), slab(0.14, 0.012, 0.13, WHITE, 0.045, 0.185, 0.12, 0.008), slab(0.262, 0.014, 0.442, DARK, 0, 0.034, 0, 0.02), ...[-1, 1].map(s => slab(0.04, 0.02, 0.006, 0xf4f7fa, s * 0.09, 0.06, 0.221, 0.002)), slab(0.03, 0.02, 0.05, STEEL, 0, 0.045, 0.24, 0.002), (() => { const l = cylinder(0.01, 0.016, ORANGE, 0.045, 0.197, 0.12, 10); return l; })(), wheels(0.13, [-0.13, 0.13], 0.042), slab(0.05, 0.012, 0.014, 0xf6a21c, 0.045, 0.197, 0.12, 0.003), ...[-1, 1].flatMap(e => Array.from({ length: 6 }, (_, i) => slab(0.026, 0.026, 0.003, i % 2 ? DARK : 0xf6c945, -0.0975 + i * 0.039, 0.05, e * 0.2205, 0.0005))), slab(0.08, 0.004, 0.16, 0xb98a1c, -0.06, 0.114, -0.08, 0.003), ...[0, 1, 2, 3].map(i => slab(0.07, 0.003, 0.012, DARK, -0.06, 0.118, -0.13 + i * 0.032, 0.0006)), ...[-1, 1].map(e => slab(0.03, 0.014, 0.004, 0xf4f7f8, e * 0.09, 0.075, 0.22, 0.002)));
}
function carts(): THREE.Group { // a small tractor and two carts of bags
  const g = group(slab(0.12, 0.05, 0.17, WHITE, 0, 0.025, 0.36, 0.008), slab(0.1, 0.03, 0.07, WHITE, 0, 0.07, 0.41, 0.006), slab(0.09, 0.05, 0.04, DARK, 0, 0.065, 0.31, 0.004), slab(0.12, 0.01, 0.13, BLUE, 0, 0.165, 0.34, 0.004), ...[-1, 1].flatMap(s => [cylinder(0.004, 0.1, STEEL, s * 0.05, 0.07, 0.285, 6), cylinder(0.004, 0.1, STEEL, s * 0.05, 0.07, 0.395, 6)]), wheels(0.062, [0.3, 0.42], 0.026));
  [0.12, -0.13].forEach((z, k) => { g.add(slab(0.13, 0.014, 0.2, GREY, 0, 0.04, z, 0.002), rod([0, 0.045, z + 0.1], [0, 0.045, z + 0.15], 0.005, STEEL), wheels(0.066, [z - 0.065, z + 0.065], 0.02), slab(0.136, 0.01, 0.2, BLUE, 0, 0.17, z, 0.004), ...[-1, 1].flatMap(s => [-1, 1].map(t => cylinder(0.004, 0.12, STEEL, s * 0.06, 0.054, z + t * 0.092, 6)))); [0x8c4a3a, 0x33506e, BLUE, 0xc98a3a, 0x2b2f36, 0x9a3f5c].forEach((c, i) => g.add(slab(0.05, 0.034, 0.045, c, (i % 2 - 0.5) * 0.06, 0.054 + (i > 3 ? 0.035 : 0), z + (i % 4 < 2 ? -0.045 : 0.03) + k * 0.01, 0.005))); });
  return g;
}
function fuel(): THREE.Group {
  const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.36, 6, 20), materialOf(WHITE)); tank.rotation.x = Math.PI / 2; tank.scale.set(1.12, 1, 0.95); tank.position.set(0, 0.155, -0.08);
  return group(slab(0.18, 0.03, 0.74, DARK, 0, 0.045, 0, 0.004), tank, slab(0.206, 0.02, 0.44, ORANGE, 0, 0.145, -0.08, 0.004), slab(0.2, 0.14, 0.15, ORANGE, 0, 0.05, 0.3, 0.014), slab(0.19, 0.065, 0.152, GLASS, 0, 0.115, 0.303, 0.006), slab(0.2, 0.02, 0.15, WHITE, 0, 0.18, 0.3, 0.014), slab(0.08, 0.02, 0.24, STEEL, 0, 0.24, -0.08, 0.004), slab(0.22, 0.05, 0.1, STEEL, 0, 0.05, 0.16, 0.004), ...[-1, 1].map(s => slab(0.035, 0.018, 0.006, 0xf4f7fa, s * 0.07, 0.07, 0.376, 0.002)), wheels(0.1, [-0.27, -0.17, 0.28], 0.042), words('FUEL', 0.055, 0.1015, 0.158, -0.08, 0x2b3038), slab(0.06, 0.012, 0.014, 0xf6a21c, 0, 0.2, 0.3, 0.003), ...[-1, 1].flatMap(e => [slab(0.004, 0.02, 0.05, 0xb3161d, e * 0.104, 0.1, -0.3, 0.001), slab(0.03, 0.014, 0.004, 0xf4f7f8, e * 0.07, 0.075, 0.376, 0.002)]), slab(0.002, 0.11, 0.002, DARK, 0, 0.13, 0.3765, 0.0002));
}
function steps(): THREE.Group { // to a plane's door, on wheels; the top at -x
  const g = group(slab(0.42, 0.02, 0.15, GREY, 0.05, 0.035, 0, 0.002), wheels(0, [], 0.02));
  for (let i = 0; i < 9; i++) g.add(slab(0.035, 0.008, 0.13, 0xc9ced4, 0.24 - i * 0.036, 0.055 + i * 0.024, 0, 0.001));
  g.add(slab(0.11, 0.012, 0.14, 0xc9ced4, -0.11, 0.258, 0, 0.001), ...[-1, 1].flatMap(s => [rod([0.25, 0.05, s * 0.07], [-0.06, 0.255, s * 0.07], 0.007, WHITE), rod([0.25, 0.13, s * 0.07], [-0.06, 0.335, s * 0.07], 0.005, BLUE), rod([-0.06, 0.335, s * 0.07], [-0.16, 0.335, s * 0.07], 0.005, BLUE), rod([0.25, 0.05, s * 0.07], [0.25, 0.13, s * 0.07], 0.005, BLUE), rod([-0.16, 0.26, s * 0.07], [-0.16, 0.335, s * 0.07], 0.005, BLUE), rod([-0.1, 0.05, s * 0.06], [-0.1, 0.258, s * 0.06], 0.008, STEEL), rod([0.09, 0.16, s * 0.07], [0.09, 0.24, s * 0.07], 0.004, BLUE)]), ...[-0.1, 0.2].flatMap(x => [-1, 1].map(s => { const t = cylinder(0.024, 0.02, TYRE, x, 0.024, s * 0.08, 12); t.rotation.x = Math.PI / 2; return t; })));
  g.add(slab(0.12, 0.006, 0.15, BLUE, -0.11, 0.425, 0, 0.003), ...[-1, 1].flatMap(e => [-0.16, -0.06].map(x => rod([x, 0.26, e * 0.07], [x, 0.425, e * 0.07], 0.004, WHITE))), slab(0.1, 0.02, 0.152, 0xf6c945, 0.2, 0.036, 0, 0.002));
  return g;
}
function loader(): THREE.Group { // a belt up to the hold; the high end at +z
  const g = group(slab(0.12, 0.05, 0.34, YELLOW, 0, 0.03, -0.04, 0.008), slab(0.05, 0.06, 0.07, DARK, 0.035, 0.08, -0.12, 0.004), wheels(0.066, [-0.15, 0.08], 0.026)), belt = group(slab(0.075, 0.018, 0.56, 0x3a4048, 0, 0, 0, 0.003), slab(0.09, 0.01, 0.56, YELLOW, 0, -0.008, 0, 0.003), ...[-0.18, 0.02, 0.2].map((z, i) => slab(0.05, 0.032, 0.045, [0x8c4a3a, 0x33506e, 0xc98a3a][i]!, 0, 0.018, z, 0.005)));
  belt.rotation.x = -0.3; belt.position.set(-0.012, 0.155, 0.05); g.add(belt, rod([0, 0.07, 0.1], [0, 0.17, 0.12], 0.008, STEEL));
  g.add(slab(0.014, 0.012, 0.014, 0xf6a21c, 0.045, 0.14, -0.14, 0.003));
  return g;
}
function windsock(): THREE.Group { // the wind from -x
  const g = group(cylinder(0.05, 0.02, GREY, 0, 0, 0, 14), cylinder(0.009, 0.72, WHITE, 0, 0, 0, 8));
  for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.058 - (i + 1) * 0.007, 0.058 - i * 0.007, 0.075, 14, 1, true), solid(i % 2 ? WHITE : ORANGE)); m.rotation.z = -Math.PI / 2 - 0.1 - i * 0.05; m.position.set(0.05 + i * 0.073, 0.685 - i * i * 0.004, 0); g.add(m); }
  return g;
}
const mast = (high = 1.15) => group(cylinder(0.04, 0.03, GREY, 0, 0, 0, 12), cylinder(0.013, high, STEEL, 0, 0, 0, 8), box(0.3, 0.018, 0.03, STEEL, 0, high, 0, 0.002), many(4, (_, x) => group(at(box(0.052, 0.035, 0.022, INK, 0, 0, 0, 0.003), x, high + 0.012, -0.018), box(0.042, 0.026, 0.012, 0xfff2b0, x, high + 0.016, -0.032, 0.002)), 0.28));
const tanks = () => group(box(1.1, 0.03, 0.62, 0xb9bab6, 0, 0, 0, 0.006), ...[-0.29, 0.25].flatMap(x => { const t = cylinder(0.2, 0.34, WHITE, x, 0.03, 0, 30), top = new THREE.Mesh(new THREE.ConeGeometry(0.205, 0.05, 30), solid(0xe4e7ea)); top.position.set(x, 0.395, 0); return [t, top, cylinder(0.2025, 0.035, ORANGE, x, 0.25, 0, 30), rod([x + 0.14, 0.03, 0.15], [x + 0.14, 0.38, 0.15], 0.005, STEEL), rod([x + 0.17, 0.03, 0.12], [x + 0.17, 0.38, 0.12], 0.005, STEEL)]; }), rod([-0.29, 0.06, 0.24], [0.45, 0.06, 0.24], 0.012, ORANGE), box(0.1, 0.1, 0.07, YELLOW, 0.46, 0.03, 0.22, 0.004), ...[-1, 1].map(s => box(1.1, 0.07, 0.016, 0xc9cac5, 0, 0.03, s * 0.3, 0.003)), ...[-1, 1].map(s => box(0.016, 0.07, 0.62, 0xc9cac5, s * 0.54, 0.03, 0, 0.003)));
function radar(): THREE.Group { // a ball on a lattice
  const g = group(), h = 0.7; for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { g.add(rod([x * 0.13, 0, z * 0.13], [x * 0.09, h, z * 0.09], 0.01, WHITE)); }
  for (let i = 0; i < 4; i++) { const y = i * h / 4, r = 0.13 - i * 0.01, q = 0.12 - i * 0.01; for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]] as const) g.add(rod([a[0] * r, y, a[1] * r], [b[0] * q, y + h / 4, b[1] * q], 0.005, ORANGE)); }
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.19, 2), new THREE.MeshStandardMaterial({ color: 0xf4f5f3, flatShading: true, roughness: 0.6 })); ball.position.y = h + 0.18; g.add(box(0.26, 0.03, 0.26, GREY, 0, h, 0, 0.003), ball);
  return g;
}
const cones = () => many(4, (_, x) => group(cylinder(0.016, 0.004, INK, x, 0, 0, 10), (() => { const c = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.045, 10), solid(ORANGE)); c.position.set(x, 0.025, 0); return c; })()), 0.5);

const PIECES: Record<string, () => THREE.Group> = {
  barn, shelter, hut, gate, house, lookout, hangar: () => hangar(3.1, 1.7, 1.02, 0xdfe3e4, BLUE, 0.6),
  terminal: () => terminal(6.7, 2, 0.52), tower: () => slim(2.0, 0.32), cargo, great: () => terminal(9.7, 3, 0.6), high: () => slim(3.1, 0.36), bridge,
  ...Object.fromEntries(Object.entries(TERMINALS).map(([id, make]) => [id, () => make(look)])),
  ...Object.fromEntries(Object.entries(GRAND_PARTS).map(([id, make]) => [id, () => make(look)])),
  disc: () => disc(look), pier: () => pier(look), ...Object.fromEntries((Object.keys(TERMINALS) as TerminalShape[]).flatMap(id => WING_REACH.flatMap((reach, i) => [true, false].map(right => [`${id}-${right ? 'r' : 'l'}${i}`, () => wing(id, reach, right, look)])))), skywalk: () => skyway(look), link3: () => linkway(3, look), park0: () => carpark(look), park1: () => carpark(look, 1), park2: () => carpark(look, 2),
};
const dressed = (l: StationLook, make: () => THREE.Group) => () => { look = l; FRAME = l.frame; BLUE = l.accent; PALE = l.soffit; TINT = l.tint; WALL = l.wall; return make(); };
for (const l of LOOKS) for (const [id, make] of Object.entries(PIECES)) MADE[`airport-${l.id}-${id}`] = dressed(l, make);
Object.assign(MADE, { 'apron-tree-large': () => grown(true), 'apron-tree-small': () => grown(false), 'apron-tug': tug, 'apron-carts': dressed(LOOKS[2]!, carts), 'apron-fuel': fuel, 'apron-steps': dressed(LOOKS[2]!, steps), 'apron-loader': loader, 'apron-mast': () => mast(), 'apron-tanks': tanks, 'apron-radar': radar, 'apron-windsock': windsock, 'apron-cones': cones });
