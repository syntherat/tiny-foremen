// The stations a young city has (shared/city/stations.ts, stages 0 to 2): a wooden halt, then a
// brick station with iron canopies. In each world's own colours, so none is quite like another's.
// Units are road cells; tracks run along x, a house's doors are on +z.
import * as THREE from 'three';
import { LOOKS, type StationLook } from '../../shared/city/stations.ts';
import { box, cylinder, group, MADE, prism } from './made.ts';
import { add, barrel, crates, house, roof, window } from './starterModels.ts';
import { bush, letters, planter, wallLamp } from './details.ts';
import { PLATFORM } from './stationModels.ts';
import { BOARDS, BRICK, of, TILES as TILED } from './surfaces.ts';

const trim = 0xf2ecdd, plank = 0xa27a50, dark = 0x5e4430, gravel = 0xb8ab93, stone = 0xb9b3a5, iron = 0x3c4a50, glass = 0x5f83a0, lamp = 0xfff2b0, slate = 0x5b626b;
const BRICKS = [0x9c5442, 0xa9604a, 0x8d4b3f, 0xb37452], WOODS = [0xe2d3b0, 0xb9c6b4, 0xc9a178, 0xb7c2c8], TILES = [0x7a4a3c, 0x5d5a56, 0x86523f, 0x56616b];
const DEEP = 1.3; // a platform's width: it reaches out to a single track in the middle of its land
// Bricks, boards and tiles each go round at their own pace, so two worlds rarely share all three.
const by = (list: readonly number[], look: StationLook) => { const i = LOOKS.indexOf(look); return list[(list === TILES ? i + (i >> 1) : i + (i >> 2)) % list.length]!; };

function sign(g: THREE.Group, look: StationLook, x: number, y: number, z: number) {
  for (const s of [-1, 1]) g.add(box(0.014, y + 0.07, 0.014, iron, x + s * 0.14, 0, z, 0.002));
  g.add(box(0.34, 0.075, 0.016, look.accent, x, y, z, 0.002), box(0.36, 0.01, 0.022, trim, x, y + 0.072, z, 0), box(0.36, 0.01, 0.022, trim, x, y - 0.006, z, 0)); letters(g, 'STATION', x, y + 0.019, z + 0.004, 0.036, 0xffffff);
}
function basket(g: THREE.Group, x: number, y: number, z: number) { g.add(cylinder(0.02, 0.022, dark, x, y, z, 8)); bush(g, x, z, 0.03, y + 0.014, 0xd86a6f); bush(g, x + 0.018, z, 0.022, y + 0.01, 0x4f9a56); } // flowers that hang
const pail = (g: THREE.Group, x: number, z: number) => g.add(cylinder(0.022, 0.062, iron, x, PLATFORM, z, 10), cylinder(0.024, 0.008, trim, x, PLATFORM + 0.062, z, 10));
function post(g: THREE.Group, x: number, y: number, z: number, high: number) { // a lantern on a post
  g.add(cylinder(0.011, high, iron, x, y, z, 8), box(0.05, 0.06, 0.05, lamp, x, y + high, z, 0.006), box(0.066, 0.014, 0.066, iron, x, y + high + 0.06, z, 0.004));
}
function seat(g: THREE.Group, x: number, y: number, z: number) { g.add(box(0.22, 0.016, 0.07, plank, x, y + 0.055, z, 0.003), box(0.22, 0.05, 0.012, plank, x, y + 0.075, z - 0.035, 0.002)); for (const s of [-1, 1]) g.add(box(0.016, 0.055, 0.06, iron, x + s * 0.08, y, z, 0.002)); }

// ---------- platforms ----------

function planks(): THREE.Group {
  const g = group(box(1, 0.022, DEEP, plank, 0, PLATFORM - 0.022, 0, 0.002));
  for (let i = 0; i < 10; i++) g.add(box(0.006, 0.003, DEEP, dark, i / 10 - 0.45, PLATFORM, 0, 0.0005));
  for (const s of [-1, 1]) { g.add(box(1, 0.03, 0.03, dark, 0, PLATFORM - 0.05, s * (DEEP / 2 - 0.02), 0.002)); for (const x of [-0.4, 0, 0.4]) g.add(box(0.04, PLATFORM - 0.02, 0.04, dark, x, 0, s * (DEEP / 2 - 0.04), 0.003)); }
  return g;
}
function flags(look: StationLook): THREE.Group {
  const g = group(of(BRICK, box(1, PLATFORM - 0.02, DEEP - 0.05, by(BRICKS, look), 0, 0, 0, 0.002)), box(1, 0.02, DEEP - 0.04, gravel, 0, PLATFORM - 0.02, 0, 0.002));
  for (const s of [-1, 1]) { g.add(box(1, 0.004, 0.022, 0xf7f4ea, 0, PLATFORM + 0.003, s * (DEEP / 2 - 0.13), 0)); g.add(box(1, 0.026, 0.12, stone, 0, PLATFORM - 0.022, s * (DEEP / 2 - 0.05), 0.003)); for (const x of [-0.25, 0, 0.25]) g.add(box(0.006, 0.004, 0.12, 0x918b7e, x, PLATFORM + 0.002, s * (DEEP / 2 - 0.05), 0.0005)); }
  return g;
}

function woodOpen(look: StationLook) { const g = planks(); post(g, 0.32, PLATFORM, -0.2, 0.3); add(g, crates(), -0.25, -0.2, 0, PLATFORM); return g; }
function woodRoofed(look: StationLook) { // a shelter open to both sides
  const g = planks(), wall = by(WOODS, look);
  g.add(of(BOARDS, box(0.78, 0.26, 0.02, wall, 0, PLATFORM, 0, 0.002)), box(0.8, 0.02, 0.03, trim, 0, PLATFORM + 0.26, 0, 0));
  for (const s of [-1, 1]) { basket(g, s * 0.39, PLATFORM + 0.2, 0.225); g.add(box(0.12, 0.09, 0.026, 0xf3eedf, s * 0.27, PLATFORM + 0.13, 0, 0), box(0.09, 0.02, 0.03, look.accent, s * 0.27, PLATFORM + 0.19, 0, 0)); } // the times
  g.add(box(0.05, 0.03, 0.05, 0xfff2b0, 0, PLATFORM + 0.27, 0.1, 0));
  for (const s of [-1, 1]) for (const z of [-0.2, 0.2]) g.add(box(0.022, 0.29, 0.022, trim, s * 0.39, PLATFORM, z, 0.002));
  g.add(roof(0.84, 0.44, 0.1, by(TILES, look), PLATFORM + 0.29));
  seat(g, 0, PLATFORM, 0.09);
  const board = group(); sign(board, look, 0, 0.18, 0); add(g, board, 0, 0.42, 0, PLATFORM);
  return g;
}
function brickOpen(look: StationLook) { const g = flags(look); post(g, 0.3, PLATFORM, 0, 0.36); basket(g, 0.33, PLATFORM + 0.25, 0); seat(g, -0.2, PLATFORM, 0.05); pail(g, -0.37, 0.04); planter(g, 0.08, 0, 0.18, PLATFORM); return g; }
function brickRoofed(look: StationLook) { // an iron canopy, glazed along its ridge, a cut edge all round
  const g = flags(look), y = PLATFORM + 0.4, w = 1.04;
  g.add(of(TILED, prism([[-w / 2, 0], [0, 0.13], [w / 2, 0], [w / 2, 0.02], [0, 0.15], [-w / 2, 0.02]], 1, by(TILES, look), y)));
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const bar = box(0.01, 0.01, 0.175, trim, (i + 0.5) / 6 - 0.5, y + 0.137, s * 0.083, 0); bar.rotation.x = s * 0.27; g.add(bar); } // the glass's bars
  g.add(box(1, 0.014, 0.03, trim, 0, y + 0.158, 0, 0), box(0.07, 0.05, 0.07, 0xfff2b0, 0, y - 0.05, 0, 0), box(0.09, 0.012, 0.09, iron, 0, y, 0, 0)); pail(g, 0.2, 0.06);
  g.add(prism([[-0.16, 0.112], [0, 0.152], [0.16, 0.112], [0.16, 0.118], [0, 0.162], [-0.16, 0.118]], 1, 0xb4d2dc, y + 0.004));
  for (const s of [-1, 1]) {
    g.add(box(1, 0.02, 0.016, look.accent, 0, y - 0.008, s * w / 2, 0.001));
    for (let i = 0; i < 12; i++) g.add(box(0.058, i % 2 ? 0.05 : 0.036, 0.01, trim, (i + 0.5) / 12 - 0.5, y - (i % 2 ? 0.052 : 0.038), s * w / 2, 0.001));
  }
  for (const x of [-0.34, 0.34]) {
    g.add(cylinder(0.018, 0.42, look.accent, x, PLATFORM, 0, 10), cylinder(0.034, 0.035, iron, x, PLATFORM, 0, 10), box(0.02, 0.018, 0.94, iron, x, y - 0.01, 0, 0.002));
    for (const s of [-1, 1]) { const arm = box(0.014, 0.22, 0.014, iron, x, y - 0.17, s * 0.075, 0.001); arm.rotation.x = s * 0.75; g.add(arm); }
  }
  seat(g, 0, PLATFORM, 0.06);
  return g;
}

// Between two lines: as wide as the gap, with a narrow canopy in the middle.
function brickIsland(look: StationLook, kind: 'open' | 'roofed' | 'stairs'): THREE.Group {
  const w = 0.35, g = group(of(BRICK, box(1, PLATFORM - 0.02, w - 0.03, by(BRICKS, look), 0, 0, 0, 0.002)), box(1, 0.02, w - 0.02, gravel, 0, PLATFORM - 0.02, 0, 0.002));
  for (const s of [-1, 1]) g.add(box(1, 0.026, 0.06, stone, 0, PLATFORM - 0.022, s * (w / 2 - 0.03), 0.002));
  if (kind === 'stairs') {
    g.add(box(0.46, 0.006, 0.14, dark, 0, PLATFORM + 0.002, 0, 0.001));
    for (const s of [-1, 1]) { g.add(box(0.5, 0.012, 0.012, iron, 0, PLATFORM + 0.12, s * 0.085, 0.001)); for (const x of [-0.24, -0.08, 0.08, 0.24]) g.add(cylinder(0.007, 0.13, iron, x, PLATFORM, s * 0.085, 6)); }
  } else seat(g, -0.2, PLATFORM, 0);
  if (kind === 'open') { post(g, 0.25, PLATFORM, 0, 0.34); return g; }
  const y = PLATFORM + 0.36;
  g.add(of(TILED, prism([[-0.27, 0.02], [0, 0.1], [0.27, 0.02], [0.27, 0.038], [0, 0.12], [-0.27, 0.038]], 1, by(TILES, look), y)), box(1, 0.012, 0.024, trim, 0, y + 0.113, 0, 0), box(0.05, 0.04, 0.05, 0xfff2b0, 0, y - 0.02, 0, 0));
  for (const s of [-1, 1]) g.add(box(1, 0.02, 0.012, look.accent, 0, y + 0.012, s * 0.27, 0.001));
  for (const x of [-0.32, 0.32]) g.add(cylinder(0.014, 0.44, look.accent, x, PLATFORM, 0, 8), cylinder(0.026, 0.03, iron, x, PLATFORM, 0, 8), box(0.014, 0.014, 0.46, iron, x, y + 0.02, 0, 0.001));
  return g;
}

// ---------- houses ----------

function woodHall(look: StationLook): THREE.Group {
  const g = group(box(1.9, 0.016, 0.94, gravel, 0, 0, 0, 0.03), box(1.66, 0.04, 0.9, plank, 0, 0, -0.03, 0.004)), wall = by(WOODS, look), cover = by(TILES, look);
  add(g, house({ w: 1.12, d: 0.46, wall, cover, floors: 1 }), 0, -0.04, 0, 0.03);
  // Its roof runs on over the deck at both ends, on posts; a name board over the doors.
  for (const s of [-1, 1]) {
    add(g, roof(0.2, 0.46, 0.18, cover, 0), s * 0.68, -0.04, 0, 0.362);
    for (const z of [-0.24, 0.16]) g.add(box(0.022, 0.32, 0.022, trim, s * 0.76, 0.04, z, 0.002));
  }
  g.add(box(0.46, 0.075, 0.02, look.accent, 0, 0.305, 0.215, 0.003), box(0.48, 0.01, 0.026, trim, 0, 0.377, 0.215, 0), box(0.48, 0.01, 0.026, trim, 0, 0.299, 0.215, 0)); letters(g, 'STATION', 0, 0.32, 0.219, 0.046, 0xffffff);
  for (const s of [-1, 1]) { wallLamp(g, s * 0.13, 0.196, 0.2); basket(g, s * 0.76, 0.27, 0.185); planter(g, s * 0.36, 0.25, 0.22, 0.04); }
  const steps = [0.026, 0.013]; steps.forEach((h, i) => g.add(box(0.3, h, 0.03, dark, 0, 0, 0.435 + i * 0.024, 0)));
  add(g, barrel(), -0.72, 0.3, 0, 0.04); add(g, crates(), 0.62, 0.28, 0, 0.04);
  post(g, 0.9, 0, 0.4, 0.34);
  return g;
}

// Brick walls with stone corners and tall round-headed windows.
function brickBlock(w: number, d: number, h: number, color: number): THREE.Group {
  const g = group(box(w + 0.03, 0.05, d + 0.03, stone, 0, 0, 0, 0.004), of(BRICK, box(w, h, d, color, 0, 0, 0, 0.004)), box(w + 0.02, 0.016, d + 0.02, trim, 0, h * 0.86, 0, 0), box(w + 0.05, 0.035, d + 0.05, trim, 0, h - 0.01, 0, 0.004));
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(box(0.05, h, 0.05, trim, x * (w / 2 - 0.012), 0, z * (d / 2 - 0.012), 0.004));
  return g;
}
function tall(g: THREE.Group, x: number, y: number, z: number, h = 0.17) {
  const arch = (r: number, color: number, deep: number) => { const m = cylinder(r, deep, color, 0, 0, 0, 20); m.rotation.x = Math.PI / 2; m.position.set(x, y + h, z - deep / 2); return m; };
  g.add(arch(0.062, trim, 0.012), box(0.124, h, 0.012, trim, x, y, z, 0.001), arch(0.045, glass, 0.02), box(0.09, h - 0.012, 0.02, glass, x, y + 0.012, z, 0.001), box(0.008, h + 0.04, 0.024, trim, x, y + 0.01, z, 0.001), box(0.15, 0.016, 0.03, stone, x, y - 0.012, z, 0.002));
}
function doors(g: THREE.Group, x: number, z: number, look: StationLook) { g.add(box(0.2, 0.25, 0.016, trim, x, 0.02, z, 0.002), box(0.16, 0.225, 0.022, look.accent, x, 0.02, z, 0.002), box(0.05, 0.1, 0.026, glass, x - 0.038, 0.125, z, 0.001), box(0.05, 0.1, 0.026, glass, x + 0.038, 0.125, z, 0.001)); }
function clock(g: THREE.Group, x: number, y: number, z: number, r: number) {
  const ring = cylinder(r * 1.2, 0.014, iron, 0, 0, 0, 24), face = cylinder(r, 0.02, 0xfffdf5, 0, 0, 0, 24);
  for (const m of [ring, face]) { m.rotation.x = Math.PI / 2; m.position.set(x, y, z - 0.005); g.add(m); }
  g.add(box(0.009, r * 0.75, 0.006, iron, x, y, z + 0.018, 0.001), box(r * 0.55, 0.009, 0.006, iron, x + r * 0.25, y - 0.004, z + 0.018, 0.001));
}
function awning(g: THREE.Group, w: number, z: number, y: number, look: StationLook) { // along the front, on iron posts
  const lid = of(TILED, box(w, 0.018, 0.26, by(TILES, look), 0, y, z + 0.13, 0.002)); lid.rotation.x = 0.16; g.add(lid, box(w, 0.03, 0.012, look.accent, 0, y - 0.035, z + 0.255, 0.001));
  const n = Math.max(2, Math.round(w / 0.5)); for (let i = 0; i < n; i++) g.add(cylinder(0.011, y - 0.03, iron, w * ((i + 0.5) / n - 0.5), 0.02, z + 0.24, 8), box(0.04, 0.03, 0.04, 0xfff2b0, w * ((i + 0.5) / n - 0.5), y - 0.045, z + 0.12, 0));
  for (let i = 0, k = Math.round(w / 0.07); i < k; i++) g.add(box(w / k * 0.8, i % 2 ? 0.034 : 0.022, 0.01, trim, w * ((i + 0.5) / k - 0.5), y - (i % 2 ? 0.066 : 0.054), z + 0.256, 0)); // its cut edge
}
function stack(g: THREE.Group, x: number, y: number, z: number, color: number) { g.add(of(BRICK, box(0.08, 0.24, 0.08, color, x, y, z, 0.003)), ...[-1, 1].map(s => cylinder(0.014, 0.05, 0xb0664a, x + s * 0.022, y + 0.26, z, 8)), box(0.1, 0.025, 0.1, stone, x, y + 0.24, z, 0.003)); }

function brickHall(look: StationLook): THREE.Group {
  const g = group(box(1.94, 0.022, 0.96, stone, 0, 0, 0, 0.004)), color = by(BRICKS, look), cover = by(TILES, look), z = 0.2;
  add(g, brickBlock(1.6, 0.52, 0.36, color), 0, -0.06, 0, 0.02);
  add(g, roof(1.62, 0.54, 0.24, cover, 0), 0, -0.06, 0, 0.4);
  g.add(of(BRICK, prism([[-0.27, 0], [0, 0.24], [0.27, 0]], 1.58, color, 0.4)).translateZ(-0.06));
  for (const s of [-1, 1]) for (const t of [-1, 1]) { const b = box(0.02, 0.034, 0.4, trim, s * 0.862, 0.505, -0.06 + t * 0.155, 0); b.rotation.x = t * 0.727; g.add(b); } // boards along the gables
  g.add(box(0.5, 0.075, 0.016, look.accent, 0, 0.3, z + 0.272, 0), box(0.52, 0.01, 0.022, trim, 0, 0.373, z + 0.272, 0)); letters(g, 'STATION', 0, 0.315, z + 0.276, 0.046, 0xffffff);
  for (const s of [-1, 1]) { wallLamp(g, s * 0.15, z + 0.008, 0.18); planter(g, s * 0.6, 0.41, 0.26, 0.022); basket(g, s * 0.88, 0.25, 0.41); }
  for (const x of [-0.62, -0.38, 0.38, 0.62]) { tall(g, x, 0.11, z + 0.004, 0.13); }
  for (const s of [-1, 1]) window(g, s * 0.803, 0.15, -0.06, true);
  const back = group(); for (const x of [-0.6, -0.3, 0.3, 0.6]) tall(back, x, 0.11, 0, 0.13); doors(back, 0, 0.002, look); add(g, back, 0, -0.324, 2);
  doors(g, 0, z + 0.006, look);
  // A gable over the doors with a clock in it.
  const gable = of(BRICK, prism([[-0.24, 0], [0, 0.22], [0.24, 0]], 0.3, color, 0.4)); gable.rotation.y = Math.PI / 2; gable.position.z = 0.055; g.add(gable);
  const lid = roof(0.27, 0.48, 0.2, cover, 0); add(g, lid, 0, 0.07, 1, 0.405);
  clock(g, 0, 0.475, z + 0.012, 0.042);
  awning(g, 1.1, z, 0.33, look);
  stack(g, -0.58, 0.5, -0.12, color); stack(g, 0.58, 0.5, -0.12, color);
  post(g, 0.88, 0.02, 0.38, 0.32); post(g, -0.88, 0.02, 0.38, 0.32);
  return g;
}

function brickCentral(look: StationLook): THREE.Group {
  const g = group(box(3.96, 0.022, 0.97, stone, 0, 0, 0, 0.004)), color = by(BRICKS, look), cover = by(TILES, look), z = 0.22;
  // Two long wings, a taller middle, a clock tower.
  for (const s of [-1, 1]) {
    add(g, brickBlock(1.28, 0.54, 0.4, color), s * 1.2, -0.06, 0, 0.02);
    add(g, roof(1.26, 0.56, 0.22, cover, 0), s * 1.2, -0.06, 0, 0.44);
    g.add(of(BRICK, prism([[-0.28, 0], [0, 0.22], [0.28, 0]], 1.24, color, 0.44)).translateX(s * 1.2).translateZ(-0.06));
    for (const x of [0.78, 1.04, 1.3, 1.56]) tall(g, s * x, 0.12, z - 0.004, 0.16);
    const back = group(); for (const x of [-0.42, -0.14, 0.14, 0.42]) tall(back, x, 0.12, 0, 0.16); add(g, back, s * 1.2, -0.334, 2);
    window(g, s * 1.843, 0.17, -0.06, true);
    stack(g, s * 1.5, 0.54, -0.14, color);
  }
  add(g, brickBlock(1.2, 0.68, 0.72, color), 0, -0.05, 0, 0.02);
  const gable = of(BRICK, prism([[-0.6, 0], [0, 0.36], [0.6, 0]], 0.66, color, 0.75)); gable.rotation.y = Math.PI / 2; gable.position.z = -0.05; g.add(gable);
  add(g, roof(0.66, 1.2, 0.36, cover, 0), 0, -0.05, 1, 0.755);
  for (const x of [-0.4, 0.4]) tall(g, x, 0.12, z + 0.074, 0.16);
  for (const x of [-0.36, -0.12, 0.12, 0.36]) tall(g, x, 0.44, z + 0.074, 0.16);
  for (const x of [-0.12, 0.12]) doors(g, x, z + 0.076, look);
  clock(g, 0, 0.88, z + 0.066, 0.075);
  g.add(box(0.6, 0.06, 0.02, look.accent, 0, 0.375, z + 0.078, 0.002), box(0.64, 0.012, 0.026, trim, 0, 0.434, z + 0.078, 0), box(0.64, 0.012, 0.026, trim, 0, 0.368, z + 0.078, 0)); letters(g, 'STATION', 0, 0.385, z + 0.082, 0.044, 0xffffff);
  for (const s of [-1, 1]) { const b = box(0.7, 0.04, 0.024, trim, s * 0.3, 0.926, z + 0.082, 0); b.rotation.z = -s * 0.54; g.add(b); wallLamp(g, s * 0.26, z + 0.074, 0.2); planter(g, s * 0.98, 0.44, 0.3, 0.022); planter(g, s * 1.5, 0.44, 0.3, 0.022); }
  for (const s of [-1, 1]) { const a = group(); awning(a, 1.14, 0, 0.36, look); add(g, a, s * 1.2, z - 0.01); }
  const t = -0.78, top = 1.36;
  add(g, brickBlock(0.3, 0.3, top, color), t, -0.1, 0, 0.02);
  for (const turn of [0, 1, 3]) { const f = group(); clock(f, 0, top - 0.14, 0.155, 0.075); add(g, f, t, -0.1, turn); }
  for (const y of [0.5, 0.95]) g.add(box(0.33, 0.024, 0.33, trim, t, y, -0.1, 0)); for (const turn of [0, 1, 3]) { const f = group(); tall(f, 0, 0.98, 0.15, 0.1); add(g, f, t, -0.1, turn); }
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.34, 4).rotateY(Math.PI / 4).translate(0, 0.17, 0), new THREE.MeshStandardMaterial({ color: cover, roughness: 0.85 }));
  add(g, cap, t, -0.1, 0, top + 0.04);
  g.add(cylinder(0.008, 0.14, iron, t, top + 0.36, -0.1, 6));
  for (const x of [-1.86, 1.86, -0.66, 0.66]) post(g, x, 0.02, 0.42, 0.34);
  return g;
}

// The brick house's wings run on: arched windows to the street, the platform inside, open to the trains.
function brickWing(look: StationLook): THREE.Group {
  const color = by(BRICKS, look), cover = by(TILES, look), h = 0.4, z = 0.22;
  const g = group(box(1, 0.022, 0.97, stone, 0, 0, 0, 0.002), of(BRICK, box(1, PLATFORM - 0.04, 0.6, color, 0, 0.02, -0.16, 0.002)), box(1, 0.02, 0.62, gravel, 0, PLATFORM - 0.02, -0.16, 0.002), box(1, 0.026, 0.1, stone, 0, PLATFORM - 0.022, -0.42, 0.002));
  g.add(of(BRICK, box(1, h, 0.05, color, 0, 0.02, z - 0.035, 0.002)), box(1, 0.05, 0.07, stone, 0, 0.02, z - 0.035, 0.002), box(1, 0.035, 0.08, trim, 0, h + 0.01, z - 0.035, 0.002));
  for (const x of [-0.375, -0.125, 0.125, 0.375]) tall(g, x, 0.12, z - 0.01, 0.16);
  for (const x of [-0.25, 0.25]) wallLamp(g, x, z - 0.004, 0.2); planter(g, 0, 0.42, 0.3, 0.022); g.add(box(0.06, 0.04, 0.06, 0xfff2b0, 0, h + 0.02, -0.2, 0));
  g.add(of(TILED, prism([[-0.4, 0], [0, 0.22], [0.36, 0], [0.36, 0.025], [0, 0.25], [-0.4, 0.025]], 1, cover, h + 0.03)).translateZ(-0.08), prism([[-0.24, 0.092], [-0.08, 0.182], [-0.08, 0.212], [-0.24, 0.122]], 1, 0xb4d2dc, h + 0.034).translateZ(-0.08));
  for (let i = 0; i < 6; i++) { const bar = box(0.01, 0.012, 0.19, trim, (i + 0.5) / 6 - 0.5, h + 0.034 + 0.166, -0.24, 0); bar.rotation.x = -0.51; g.add(bar); }
  g.add(box(1, 0.02, 0.016, look.accent, 0, h + 0.025, -0.47, 0.001));
  for (const x of [-0.25, 0.25]) g.add(cylinder(0.016, h - 0.09, look.accent, x, PLATFORM, -0.3, 10), cylinder(0.03, 0.03, iron, x, PLATFORM, -0.3, 10), box(0.018, 0.018, 0.5, iron, x, h + 0.02, -0.2, 0.002));
  seat(g, 0, PLATFORM, 0.06);
  return g;
}

// A covered way from the house to a platform further off, along z.
function brickWay(look: StationLook): THREE.Group {
  const g = group(box(0.44, PLATFORM - 0.01, 1, stone, 0, 0, 0, 0.002), box(0.36, 0.012, 1, gravel, 0, PLATFORM - 0.012, 0, 0.002)), y = PLATFORM + 0.33;
  const cover = group(of(TILED, prism([[-0.3, 0], [0, 0.12], [0.3, 0], [0.3, 0.02], [0, 0.14], [-0.3, 0.02]], 1, by(TILES, look), y)), box(1, 0.02, 0.014, look.accent, 0, y - 0.006, 0.3, 0.001), box(1, 0.02, 0.014, look.accent, 0, y - 0.006, -0.3, 0.001));
  add(g, cover, 0, 0, 1);
  for (const x of [-0.19, 0.19]) for (const z of [-0.3, 0.3]) g.add(cylinder(0.013, 0.34, look.accent, x, PLATFORM - 0.005, z, 8));
  return g;
}

// ---------- in front, and between house and track ----------

const yard = () => group(box(1, 0.01, 1, gravel, 0, 0, 0, 0.002), ...[[-0.3, -0.2], [0.2, 0.3], [0.35, -0.3], [-0.15, 0.25]].map(([x, z]) => box(0.05, 0.004, 0.035, 0xa3967e, x, 0.01, z, 0.01)));
function cart(): THREE.Group { // a wagon waiting, with its load
  const g = yard();
  g.add(box(0.44, 0.02, 0.2, plank, 0, 0.1, 0.1, 0.002), box(0.44, 0.05, 0.012, dark, 0, 0.115, 0.2, 0.002), box(0.44, 0.05, 0.012, dark, 0, 0.115, 0, 0.002), box(0.24, 0.014, 0.016, dark, 0.32, 0.09, 0.1, 0.001));
  for (const x of [-0.14, 0.14]) for (const z of [-0.02, 0.22]) { const w = cylinder(0.065, 0.016, dark, 0, 0, 0, 14), hub = cylinder(0.045, 0.02, plank, 0, 0, 0, 14); for (const m of [w, hub]) { m.rotation.x = Math.PI / 2; m.position.set(x, 0.07, z - 0.008); g.add(m); } }
  add(g, crates(), -0.08, 0.1, 0, 0.12); add(g, barrel(), 0.14, 0.1, 0, 0.12);
  return g;
}
const path = () => group(box(0.34, 0.012, 1, gravel, 0, 0, 0, 0.002)); // across the tracks' land, along z

for (const l of LOOKS) Object.assign(MADE, {
  [`station-${l.id}-wood-hall`]: () => woodHall(l), [`station-${l.id}-wood-open`]: () => woodOpen(l), [`station-${l.id}-wood-roofed`]: () => woodRoofed(l),
  [`station-${l.id}-brick-hall`]: () => brickHall(l), [`station-${l.id}-brick-central`]: () => brickCentral(l), [`station-${l.id}-brick-island`]: () => brickIsland(l, 'open'), [`station-${l.id}-brick-island-roofed`]: () => brickIsland(l, 'roofed'), [`station-${l.id}-brick-island-stairs`]: () => brickIsland(l, 'stairs'), [`station-${l.id}-brick-way`]: () => brickWay(l), [`station-${l.id}-brick-wing`]: () => brickWing(l), [`station-${l.id}-brick-open`]: () => brickOpen(l), [`station-${l.id}-brick-roofed`]: () => brickRoofed(l),
});
Object.assign(MADE, { 'station-old-yard': yard, 'station-old-cart': cart, 'station-old-path': path });
