// Preview only. The scale sheet loads these factories in its own render page.
// Distances are road cells, including height. The plot stays at ground level.
import * as THREE from 'three';
import { box, cylinder, group, floodlight, MADE } from './made.ts';

const chalk = 0xf3eedf, sand = 0xe0c59c, slate = 0x364657, ink = 0x23364b;
const glass = 0x6295b8, teal = 0x267879, copper = 0xca6745, lawn = 0x9ec477;

// Its paving, flat on the ground: anything lower would be painted over the kerb of the street in front.
function plot(w: number, d: number, green = false) {
  const g = group(box(w, 0.006, d, green ? lawn : 0xd3d6ca, 0, -0.006));
  if (!green) {
    for (let x = 1; x < w; x++) g.add(box(0.012, 0.002, d, 0xb4bcb5, x - w / 2));
    for (let z = 1; z < d; z++) g.add(box(w, 0.002, 0.012, 0xb4bcb5, 0, 0, z - d / 2));
  }
  return g;
}

function vents(g: THREE.Group, y: number, x: number, z: number) {
  for (let i = 0; i < 3; i++) {
    const u = x + i * 0.29;
    g.add(box(0.24, 0.12, 0.36, 0x95a2a9, u, y, z), cylinder(0.085, 0.012, slate, u, y + 0.12, z));
  }
}

// A terracotta apartment block, an office and two distinct downtown profiles.
// Each band is one visible storey, including the street lobby.
function block(kind: 'flats' | 'office' | 'tower' | 'landmark') {
  const flats = kind === 'flats', landmark = kind === 'landmark', tower = kind === 'tower';
  const floors = { flats: 6, office: 10, tower: 18, landmark: 30 }[kind];
  const w = flats ? 2 : landmark ? 4 : 3, d = landmark ? 4 : 3;
  const g = plot(w, d);
  const trim = flats ? copper : tower ? sand : landmark ? 0xb9dce1 : chalk;
  const height = 0.37;
  let a = 0, b = 0;
  for (let i = 0; i < floors; i++) {
    const y = i * height;
    const setback = landmark ? (i < 3 ? 0 : i < 21 ? 0.48 : 0.66)
      : tower ? (i < 4 ? 0 : i < 14 ? 0.28 : 0.54) : 0;
    a = w - 0.56 - 2 * setback;
    b = d - 0.72 - 2 * setback;
    const band = flats ? 0.14 : landmark ? 0.044 : 0.08;
    const pane = landmark ? [0x487f9d, 0x5089a4, 0x5f9eb5][Math.floor(i / 3) % 3]! : tower ? 0x365772 : glass;
    g.add(box(a, height - band, b, i ? pane : ink, 0, y),
      box(a + 0.05, band, b + 0.05, trim, 0, y + height - band));
    for (const sign of [-1, 1]) {
      const n = flats ? 4 : landmark ? 8 : 6;
      for (let j = 0; j <= n; j++) {
        const u = j / n - 0.5, rib = flats ? 0.105 : tower ? 0.068 : 0.028;
        const color = tower || flats || j === 0 || j === n ? trim : slate;
        g.add(box(rib, height - 0.003, 0.055, color, u * a, y, sign * b / 2),
          box(0.055, height - 0.003, rib, color, sign * a / 2, y, u * b));
      }
      if (flats && i) {
        g.add(box(0.58, 0.04, 0.24, chalk, sign * 0.37, y, b / 2 + 0.09),
          box(0.58, 0.105, 0.032, teal, sign * 0.37, y + 0.04, b / 2 + 0.2));
      }
    }
    if (landmark && i >= 3 && i < 21) {
      g.add(box(0.18, height, 0.16, ink, a / 2, y, 0),
        box(0.05, height, 0.04, 0x7acccf, a / 2 + 0.09, y, 0));
    }
  }
  const top = floors * height;
  g.add(box(a - 0.14, 0.04, b - 0.14, slate, 0, top));
  vents(g, top + 0.04, -a / 2 + 0.24, -b / 2 + 0.33);
  if (landmark) {
    g.add(cylinder(0.68, 0.06, chalk, 0, top + 0.04, 0.14, 40),
      cylinder(0.62, 0.065, teal, 0, top + 0.04, 0.14, 40),
      box(0.4, 0.01, 0.09, chalk, 0, top + 0.105, 0.14));
    for (const x of [-0.2, 0.2]) g.add(box(0.1, 0.01, 0.62, chalk, x, top + 0.105, 0.14));
    for (const x of [-0.88, 0.88]) {
      g.add(cylinder(0.04, 0.86, slate, x, top, -0.77), cylinder(0.046, 0.09, 0xf14d32, x, top + 0.86, -0.77));
    }
  } else if (tower) {
    g.add(box(0.84, 0.38, 0.68, sand, 0, top), box(0.56, 0.21, 0.44, slate, 0, top + 0.38),
      cylinder(0.043, 0.92, chalk, 0, top + 0.59));
  } else g.add(box(0.52, 0.24, 0.54, chalk, 0.16, top + 0.04, 0.31));
  g.add(box(0.82, 0.045, 0.31, flats ? teal : copper, 0, 0.34, (d - 0.72) / 2 + 0.14),
    box(0.46, 0.34, 0.1, teal, 0, 0, (d - 0.72) / 2),
    box(0.025, 0.34, 0.12, chalk, 0, 0, (d - 0.72) / 2));
  return g;
}

function arena() {
  const g = plot(5, 5);
  g.add(cylinder(2.19, 0.48, ink, 0, 0, 0, 48), cylinder(2.27, 0.12, copper, 0, 0.46, 0, 48),
    cylinder(2.16, 0.82, glass, 0, 0.57, 0, 48));
  for (let i = 0; i < 48; i++) {
    const angle = i * Math.PI / 24;
    const fin = box(0.065, 1.4, 0.16, i % 4 ? chalk : copper, 2.18 * Math.sin(angle), 0, 2.18 * Math.cos(angle));
    fin.rotation.y = angle;
    g.add(fin);
  }
  for (let i = 0; i < 7; i++) g.add(cylinder(2.31 - i * 0.24, 0.09, i === 0 ? copper : 0xe1e7e9, 0, 1.38 + i * 0.085, 0, 48));
  g.add(cylinder(0.72, 0.07, teal, 0, 1.97, 0, 48), box(1.55, 0.085, 0.55, copper, 0, 0.5, 2.17));
  return g;
}

function studio() {
  const g = plot(5, 4);
  for (const x of [-1.1, 1.1]) {
    g.add(box(1.91, 1.33, 2.14, 0x5e7585, x, 0, -0.64), box(2, 0.08, 2.22, slate, x, 1.33, -0.64),
      box(0.95, 0.91, 0.06, ink, x, 0, 0.44), box(1.16, 0.07, 0.26, copper, x, 0.95, 0.49));
    for (let i = -2; i <= 2; i++) g.add(box(0.14, 0.055, 1.7, 0x94bac8, x + i * 0.35, 1.41, -0.64));
  }
  g.add(box(2.45, 0.64, 0.72, glass, -0.8, 0, 1.33), box(2.54, 0.08, 0.82, chalk, -0.8, 0.64, 1.33));
  for (let i = 0; i < 9; i++) g.add(box(0.055, 0.64, 0.78, chalk, -2 + 0.3 * i, 0, 1.33));
  for (const x of [1.36, 1.86]) for (const z of [1.1, 1.6]) g.add(cylinder(0.041, 1.53, slate, x, 0, z));
  g.add(cylinder(0.47, 0.78, copper, 1.61, 1.5, 1.35), cylinder(0.51, 0.07, chalk, 1.61, 2.28, 1.35));
  return g;
}

function stadium() {
  const g = plot(8, 6);
  g.add(box(7.52, 0.42, 5.54, slate), box(5.6, 0.03, 3.6, 0x459555, 0, 0.42));
  for (let i = -2; i <= 2; i++) g.add(box(0.52, 0.01, 3.6, 0x5ca64e, i * 1.04, 0.45));
  g.add(cylinder(0.46, 0.01, chalk, 0, 0.46, 0, 40), cylinder(0.42, 0.012, 0x5ca64e, 0, 0.46, 0, 40),
    box(0.035, 0.012, 3.22, chalk, 0, 0.474));
  for (const s of [-1, 1]) {
    g.add(box(5.14, 0.02, 0.035, chalk, 0, 0.46, s * 1.59), box(0.035, 0.02, 3.2, chalk, s * 2.55, 0.46),
      box(0.035, 0.02, 1.56, chalk, s * 1.86, 0.46), box(0.15, 0.25, 0.88, chalk, s * 2.65, 0.46));
    for (const z of [-0.77, 0.77]) g.add(box(0.7, 0.02, 0.035, chalk, s * 2.2, 0.46, z));
    for (let i = 0; i < 7; i++) {
      const color = [0x25668a, 0x398eb1, 0xf6f2df, 0xdb5a3c, 0xac3f37, 0x25668a, 0x398eb1][i]!;
      const edge = 1.85 + i * 0.13, h = 0.56 + i * 0.126;
      g.add(box(2 + 2 * edge, h, 0.14, color, 0, 0, s * edge), box(0.14, h, 2 * edge, color, s * (1 + edge), 0));
    }
    g.add(box(7.34, 1.4, 0.08, chalk, 0, 0, s * 2.76), box(0.08, 1.4, 5.58, chalk, s * 3.76, 0),
      box(7.56, 0.08, 0.78, 0xc2d3d9, 0, 1.56, s * 2.48));
    for (let i = -8; i <= 8; i++) g.add(box(0.075, 1.55, 0.17, slate, i * 0.42, 0, s * 2.79));
    for (let i = -6; i <= 6; i++) g.add(box(0.17, 1.44, 0.075, slate, s * 3.79, 0, i * 0.42));
    for (const z of [-2.68, 2.68]) {
      const lamp = floodlight(0, 0, 0.65);
      lamp.scale.setScalar(3.85);
      lamp.position.set(s * 3.64, 0, z);
      lamp.rotation.y = Math.atan2(-s * 3.64, -z);
      g.add(lamp);
    }
  }
  for (const side of [-1, 1]) {
    g.add(box(1.9, 0.55, 0.12, ink, 0, 0, side * 2.88), box(2.08, 0.09, 0.28, copper, 0, 0.55, side * 2.86),
      box(0.12, 0.55, 1.9, ink, side * 3.88, 0), box(0.28, 0.09, 2.08, copper, side * 3.86, 0));
    for (let i = -3; i <= 3; i++) {
      g.add(box(0.04, 0.55, 0.14, chalk, i * 0.28, 0, side * 2.88),
        box(0.14, 0.55, 0.04, chalk, side * 3.88, 0, i * 0.28));
    }
  }
  return g;
}

Object.assign(MADE, {
  cottagePlot: () => plot(1, 1, true), villaPlot: () => plot(2, 2, true),
  flats: () => block('flats'), office: () => block('office'), tower: () => block('tower'),
  landmark: () => block('landmark'), arena, studio, scaleStadium: stadium,
});

export { plot, vents, chalk, sand, slate, ink, glass, teal, copper, lawn };
