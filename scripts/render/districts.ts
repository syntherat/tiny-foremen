// Preview geometry for the second group of scale sheets. One unit is a road cell.
import * as THREE from 'three';
import { box, cylinder, group, MADE } from './made.ts';
import { plot, vents, chalk, sand, slate, ink, glass, teal, copper, lawn } from './scale.ts';
import { tree, masonry } from './styles.ts';
import { districts } from './districtSheet.ts';
import { gabled, gableWall, wallLamp, LIGHT } from './details.ts';
import { TILES } from './surfaces.ts';

const red = 0xc74337, gold = 0xf2ac3e, brick = 0xa45642, steel = 0x99adba, blue = 0x345587, mint = 0x91d3cb;
type Site = { g: THREE.Group; w: number; d: number; v: number };
type Builder = (site: Site) => void;

function place(g: THREE.Group, model: THREE.Object3D, x: number, z: number, y = 0) {
  model.position.set(x, y, z);
  g.add(model);
}

function ribbon(w: number, d: number, floors: number, trim = chalk, pane = glass) {
  const g = group();
  for (let i = 0; i < floors; i++) {
    const y = i * 0.4;
    g.add(box(w, 0.32, d, i ? pane : ink, 0, y), box(w + 0.08, 0.08, d + 0.08, trim, 0, y + 0.32));
    for (let j = 1; j < w / 0.38; j++) g.add(box(0.026, 0.32, d + 0.03, slate, j * 0.38 - w / 2, y));
    for (let j = 1; j < d / 0.42; j++) g.add(box(w + 0.03, 0.32, 0.026, slate, 0, y, j * 0.42 - d / 2));
  }
  const high = floors * 0.4, nx = Math.ceil(w / 0.38), nz = Math.ceil(d / 0.42), light = trim === chalk || trim === sand, bright = light ? 0x86bfe0 : 0xb9d3e2;
  g.add(box(w - 0.12, 0.03, d - 0.12, slate, 0, high));
  // Posts at the corners, piers along the street, and a plain or a lighter panel here and there among the panes.
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(box(0.075, high - 0.08, 0.075, trim, x * (w / 2 - 0.015), 0, z * (d / 2 - 0.015), 0));
  for (let j = 1; j < nx; j++) for (const s of [-1, 1]) g.add(box(0.05, 0.32, 0.05, trim, j * 0.38 - w / 2, 0, s * (d / 2 + 0.01), 0));
  for (let j = 1; j < nz; j++) for (const s of [-1, 1]) g.add(box(0.05, 0.32, 0.05, trim, s * (w / 2 + 0.01), 0, j * 0.42 - d / 2, 0));
  for (let i = 1; i < floors; i++) for (const s of [-1, 1]) {
    for (let j = 0; j < nx; j++) if ((j * 5 + i * 3 + s) % 11 === 0) { const a = j * 0.38 + 0.013, b = Math.min(w, (j + 1) * 0.38) - 0.013; if (b - a > 0.2) g.add(box(b - a, 0.32, 0.012, (i + j) % 2 && light ? trim : bright, (a + b) / 2 - w / 2, i * 0.4, s * d / 2, 0)); }
    for (let j = 0; j < nz; j++) if ((j * 5 + i * 3 + s + 4) % 11 === 0) { const a = j * 0.42 + 0.013, b = Math.min(d, (j + 1) * 0.42) - 0.013; if (b - a > 0.2) g.add(box(0.012, 0.32, b - a, (i + j) % 2 && light ? trim : bright, s * w / 2, i * 0.4, (a + b) / 2 - d / 2, 0)); }
  }
  return g;
}

function canopy(g: THREE.Group, x: number, z: number, w: number, color: number, y = 0.44) {
  g.add(box(w, 0.075, 0.46, color, x, y, z));
  g.add(box(w + 0.02, 0.022, 0.48, chalk, x, y + 0.022, z, 0)); // its edge
  for (const s of [-1, 1]) { g.add(cylinder(0.027, y, slate, x + s * (w / 2 - 0.07), 0, z + 0.17)); wallLamp(g, x + s * (w / 2 - 0.07), z + 0.2, y * 0.62); }
}

// A pitched roof, its ridge along z. wall: what closes its ends.
function gable(w: number, d: number, color: number, wall = chalk) {
  const clear = color === glass || color === 0xa3dbdc, rise = 0.23 * w + 0.05, long = d - 0.04, roof = gabled(long, w, rise, color, gableWall(long - 0.02, w - 0.02, rise, clear ? color : wall), chalk, 0.05, 1, clear || color === chalk ? 0 : TILES);
  if (clear) for (let i = 1, n = Math.round(d / 0.3); i < n; i++) for (const s of [-1, 1]) { // bars between its panes
    const bar = box(0.02, 0.034, Math.hypot(rise, w / 2) + 0.05, chalk, 0, 0, 0, 0); bar.rotation.x = s * Math.atan2(rise, w / 2); bar.position.set((i / n - 0.5) * long, rise / 2 - 0.01, s * (w / 4 + 0.02)); roof.add(bar);
  }
  roof.rotation.y = Math.PI / 2; return group(roof);
}

function pool(g: THREE.Group, x: number, z: number, w: number, d: number) {
  g.add(box(w, 0.055, d, chalk, x, 0, z), box(w - 0.13, 0.065, d - 0.13, 0x47b7c5, x, 0, z));
}

function mast(g: THREE.Group, x: number, z: number, y: number) {
  g.add(cylinder(0.024, 0.98, slate, x, y, z), cylinder(0.042, 0.08, red, x, y + 0.98, z));
  for (let j = 0; j < 3; j++) g.add(box(0.38 - j * 0.07, 0.03, 0.03, chalk, x, y + 0.51 + j * 0.16, z));
}

function clock(g: THREE.Group, x: number, z: number, y: number) {
  for (const side of [0, 1]) {
    const face = group(cylinder(0.23, 0.04, gold), cylinder(0.195, 0.05, chalk),
      box(0.023, 0.018, 0.155, ink, 0, 0.05, -0.065), box(0.116, 0.018, 0.024, ink, 0.053, 0.05));
    face.rotation.order = 'YXZ';
    face.rotation.x = Math.PI / 2;
    face.rotation.y = side * Math.PI / 2;
    place(g, face, x + side * 0.34, z + (1 - side) * 0.34, y);
  }
}

const hotel: Builder = ({ g, w, v }) => {
  if (!v) {
    g.add(masonry(2.52, 1.33, 4, sand, brick));
    const roof = gable(1.32, 2.55, brick, sand);
    roof.rotation.y = Math.PI / 2;
    place(g, roof, 0, 0, 1.55);
    for (const x of [-0.94, 0.94]) g.add(box(0.17, 0.58, 0.21, brick, x, 1.52, -0.23));
  } else if (v === 1) {
    place(g, ribbon(4.28, 1.23, 5, chalk, teal), 0, -1.1);
    place(g, ribbon(1.15, 2.04, 3, sand), -1.55, 0.58);
    pool(g, 0.62, 0.75, 2.38, 1.33);
    for (const x of [-0.5, 0.55, 1.65]) g.add(tree(x, 1.69), tree(x, -0.18));
    for (let j = 1; j <= 4; j++) g.add(box(4.35, 0.05, 0.23, chalk, 0, j * 0.4, -0.4));
  } else {
    g.add(ribbon(w - 0.52, 2.08, 2, gold));
    for (let i = 0; i < 12; i++) {
      const a = i < 8 ? 2.32 : 1.84;
      const level = ribbon(a, 1.62, 1, i % 4 ? copper : gold);
      place(g, level, i % 4 < 2 ? -0.21 : 0.21, 0, 0.83 + i * 0.42);
    }
    g.add(box(1.22, 0.31, 1.02, gold, 0, 5.87));
    canopy(g, 0, 1.22, 1.58, red);
  }
};

const mall: Builder = ({ g, w, d, v }) => {
  if (!v) {
    for (const x of [-1.23, 1.23]) place(g, masonry(1.17, 2.44, 2, brick, sand), x, 0);
    place(g, gable(1.42, 2.46, glass), 0, 0, 0.79);
    for (const s of [-1, 1]) canopy(g, s * 1.23, 1.31, 1.1, gold);
  } else if (v === 1) {
    g.add(ribbon(w - 0.6, d - 0.95, 3));
    for (let j = -3; j <= 3; j++) g.add(box(0.54, 0.22, 1.25, glass, j * 0.59, 1.22));
    for (let j = -2; j <= 2; j++) canopy(g, j * 1.06, 1.72, 1, j % 2 ? teal : copper);
    vents(g, 1.23, -2.28, -1.11);
  } else {
    for (const s of [-1, 1]) {
      place(g, ribbon(1.82, 3.91, 2, sand), 2.26 * s, 0);
      for (let i = -2; i <= 2; i++) g.add(tree(s * 1.02, 0.84 * i));
      g.add(box(1.61, 0.04, 3.6, lawn, s * 2.26, 0.83));
    }
    place(g, ribbon(2.68, 1.15, 3, teal), 0, -1.49);
    pool(g, 0, 0.64, 1.11, 2.38);
    g.add(box(2.78, 0.12, 0.52, copper, 0, 0.65, 1.41));
  }
};

const food: Builder = ({ g, v }) => {
  if (!v) {
    g.add(masonry(1.44, 1.22, 2, sand, brick));
    place(g, gable(1.47, 1.27, copper, sand), 0, 0, 0.8);
    for (let i = -4; i <= 4; i++) g.add(box(0.16, 0.07, 0.32, i % 2 ? chalk : red, i * 0.16, 0.34, 0.74));
  } else {
    place(g, ribbon(v === 1 ? 2.58 : 3.32, 0.88, 1, teal), 0, -0.43);
    if (v === 2) for (let j = -3; j <= 3; j++) {
      const roof = box(0.51, 0.08, 2.25, j % 2 ? chalk : sand, j * 0.48, 0.81 + 0.045 * Math.abs(j));
      roof.rotation.z = Math.sign(j) * 0.1;
      g.add(roof, cylinder(0.028, 0.91, slate, j * 0.48, 0, -0.8));
    }
    for (const x of [-0.91, 0, 0.91]) {
      g.add(cylinder(0.18, 0.14, sand, x, 0, 0.5), cylinder(0.018, 0.44, ink, x, 0, 0.5));
      if (v === 1) g.add(cylinder(0.34, 0.06, x ? gold : red, x, 0.44, 0.5, 8));
      for (const s of [-1, 1]) g.add(box(0.14, 0.13, 0.14, copper, x + 0.24 * s, 0, 0.5));
    }
    if (v === 2) pool(g, 0, 1.14, 3.6, 0.53);
  }
};

const hospital: Builder = ({ g, w, d, v }) => {
  const height = 3 + v * 2;
  place(g, ribbon(w - 0.6, d - 1.4, height, chalk, 0x6db6bc), 0, -0.41);
  const front = d / 2 - 1.11;
  canopy(g, -w / 4, front + 0.17, w * 0.4, teal, 0.52);
  g.add(box(0.82, height * 0.4 + 0.19, 0.22, chalk, 0, 0, front),
    box(0.51, 0.15, 0.06, teal, 0, height * 0.4 - 0.24, front + 0.12),
    box(0.15, 0.51, 0.06, teal, 0, height * 0.4 - 0.41, front + 0.12));
  if (v) {
    place(g, ribbon(1.45, d - 0.6, height - 1, mint), w / 2 - 1, 0);
    const h = height * 0.4 + 0.04;
    g.add(cylinder(0.68, 0.05, teal, -1, h, -0.45, 32), box(0.45, 0.02, 0.11, chalk, -1, h + 0.05, -0.45));
    for (const x of [-1.2, -0.8]) g.add(box(0.1, 0.02, 0.69, chalk, x, h + 0.05, -0.45));
    if (v === 2) place(g, ribbon(2.35, 1.53, 5, chalk), 1.51, -1.05, h);
    vents(g, h, -0.18, -0.57);
  } else vents(g, 1.23, -0.38, -0.42);
};

function portico(g: THREE.Group, w: number, z: number, h: number) {
  for (let i = 0; i < 6; i++) g.add(cylinder(0.095, h, chalk, w * (i / 5 - 0.5), 0, z));
  g.add(box(w + 0.45, 0.12, 0.67, sand, 0, h, z));
  place(g, gable(w + 0.29, 0.53, chalk), 0, z, h + 0.12);
  for (let i = 0; i < 3; i++) g.add(box(w + 0.6 - 0.11 * i, 0.069, 0.97 - 0.19 * i, chalk, 0, i * 0.067, z));
}

const school: Builder = ({ g, w, v }) => {
  if (!v) {
    g.add(masonry(2.55, 1.26, 2, brick, sand), box(0.68, 1.65, 0.69, brick, 0, 0, 0.54));
    clock(g, 0, 0.54, 1.27);
    place(g, gable(0.79, 0.73, slate, brick), 0, 0.54, 1.65);
    g.add(box(0.33, 0.46, 0.04, ink, 0, 0, 0.89));
  } else {
    for (let j = -1; j <= 1; j++) {
      const x = j * (w - 0.58) / 3;
      place(g, ribbon((w - 0.72) / 3, 1.37, j ? 2 : 3, j < 0 ? teal : j ? copper : gold), x, v === 1 ? -0.45 : -1.47);
      g.add(tree(x, v === 1 ? 1.02 : -0.48));
    }
    if (v === 2) {
      g.add(box(4.8, 0.04, 2.42, copper, 0, 0, 1), box(4.26, 0.05, 1.93, lawn, 0, 0, 1),
        cylinder(0.34, 0.06, chalk, 0, 0, 1), cylinder(0.3, 0.07, lawn, 0, 0, 1), box(0.04, 0.08, 1.93, chalk, 0, 0, 1));
      for (const s of [-1, 1]) g.add(box(0.15, 0.31, 0.72, chalk, s * 2.09, 0, 1));
    } else canopy(g, 0, 0.4, 1.33, red);
  }
};

const university: Builder = ({ g, w, v }) => {
  if (v === 1) {
    place(g, ribbon(2.43, 3.81, 5, chalk, teal), -1.33, -0.21);
    place(g, ribbon(2.05, 2.12, 7, slate), 1.47, -0.85);
    g.add(box(1.1, 0.37, 0.65, gold, 0, 1.2, -0.46));
    for (let i = 0; i < 8; i++) g.add(cylinder(Math.sqrt(1 - (i / 8) ** 2), 0.13, chalk, 1.45, 2.84 + i * 0.12, -0.85, 32));
    pool(g, 1.41, 1.24, 2, 1.22);
  } else {
    const z = v ? -1.72 : -0.44;
    place(g, masonry(w - 0.83, 1.54, 4, brick, chalk), 0, z);
    portico(g, 2.1, z + 1.11, 1.58);
    if (v) {
      for (const s of [-1, 1]) {
        place(g, masonry(1.42, 3.26, 3, brick, sand), s * 2.89, 0.99);
        for (let i = 0; i < 4; i++) g.add(tree(s * 1.84, 0.32 + i * 0.72));
      }
      g.add(box(3.25, 0.03, 2.75, lawn, 0, 0, 1.22), cylinder(0.64, 0.12, chalk, 0, 0, 1.16), cylinder(0.56, 0.13, glass, 0, 0, 1.16));
    }
  }
};

function bays(g: THREE.Group, n: number, z: number, paint: number, width = 0.64) {
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * (width + 0.18);
    g.add(box(width + 0.08, 0.68, 0.08, ink, x, 0, z), box(width, 0.63, 0.04, paint, x, 0, z + 0.05));
    for (let j = -1; j <= 1; j++) g.add(box(width * 0.25, 0.12, 0.03, glass, x + j * width * 0.3, 0.36, z + 0.08));
  }
}

const police: Builder = ({ g, w, d, v }) => {
  const front = d / 2 - 0.93;
  place(g, v ? ribbon(w - 0.52, d - 1.14, v === 1 ? 3 : 5, blue) : masonry(1.61, 0.86, 2, sand, blue), 0, -0.36);
  canopy(g, 0, front + 0.13, w * 0.55, blue);
  g.add(box(0.39, 0.23, 0.04, blue, 0, 0.56, front), cylinder(0.05, 0.86, blue, w / 2 - 0.29, 0, d / 2 - 0.29));
  if (v) {
    place(g, ribbon(0.86, 1.58, v === 2 ? 8 : 4, chalk), w / 2 - 0.72, -0.22);
    mast(g, w / 2 - 0.72, -0.22, v === 2 ? 3.22 : 1.62);
  }
  const badge = cylinder(0.14, 0.045, gold, 0, 0.71, front + 0.04, 6);
  badge.rotation.x = Math.PI / 2;
  g.add(badge, box(0.24, 0.23, 0.08, blue, w / 2 - 0.29, 0.72, d / 2 - 0.29),
    box(0.2, 0.055, 0.1, gold, w / 2 - 0.29, 0.8, d / 2 - 0.29));
  if (v === 2) {
    vents(g, 2.04, -1.7, -0.48);
    place(g, ribbon(1.38, 1.29, 2, blue), -1.46, -0.7, 2.05);
    mast(g, -1.64, -1.06, 2.9);
  }
};

const fire: Builder = ({ g, w, d, v }) => {
  const front = d / 2 - 0.96;
  place(g, v ? ribbon(w - 0.42, d - 1.19, 3, red) : masonry(2.52, 0.81, 3, brick), 0, -0.365);
  bays(g, 2 + v, front, red, 0.71);
  const x = w / 2 - 0.56;
  if (v !== 1) {
    g.add(box(0.66, 2.21 + v * 0.46, 0.71, v ? sand : brick, x, 0, -0.45),
      box(0.77, 0.12, 0.81, slate, x, 2.2 + v * 0.46, -0.45));
    for (let i = 0; i < 3 + v; i++) g.add(box(0.33, 0.21, 0.74, ink, x, i * 0.4 + 1.32, -0.45));
    mast(g, x, -0.45, 2.32 + v * 0.46);
  } else place(g, gable(3.64, 1.85, slate), 0, -0.36, 1.22);
};

function tank(g: THREE.Group, x: number, z: number, h: number, r = 0.44) {
  g.add(cylinder(r, h, steel, x, 0, z, 32), cylinder(r + 0.02, 0.1, gold, x, h * 0.73, z, 32),
    cylinder(r * 0.87, 0.08, chalk, x, h, z, 32), cylinder(0.11, 0.08, slate, x, h + 0.08, z));
}

function panels(g: THREE.Group, n: number, z: number, y: number, length: number) {
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.52;
    g.add(box(0.5, 0.07, length, steel, x, y, z), box(0.45, 0.03, length - 0.08, blue, x, y + 0.07, z));
    for (let j = -1; j <= 1; j++) g.add(box(0.48, 0.01, 0.024, steel, x, y + 0.1, z + j * length / 4));
  }
}

// A factory's sawtooth roof: each tooth a wall that rises to a row of windows, under seamed metal.
function sawtooth(w: number, d: number, teeth: number, wall: number) {
  const g = group(), t = w / teeth, rise = t * 0.44, tilt = Math.atan2(rise, t), long = Math.hypot(rise, t);
  for (let i = 0; i < teeth; i++) {
    const x = (i - (teeth - 1) / 2) * t, slope = group();
    for (let k = 0; k < 14; k++) g.add(box(t / 14, (k + 0.5) / 14 * rise, d, wall, x + ((k + 0.5) / 14 - 0.5) * t, 0));
    slope.add(box(long + 0.03, 0.035, d + 0.06, steel));
    for (const s of [-1, 1]) slope.add(box(long + 0.05, 0.075, 0.05, slate, 0, -0.02, s * (d / 2 + 0.035))); // the trim along both ends
    slope.add(box(0.05, 0.06, d + 0.12, slate, long / 2, -0.005)); // and along the ridge
    const seams = Math.round(d / 0.17);
    for (let k = 1; k < seams; k++) slope.add(box(long, 0.03, 0.018, 0x7f929e, 0, 0.03, (k / seams - 0.5) * d));
    slope.rotation.z = tilt;
    place(g, slope, x, 0, rise / 2);
    g.add(box(0.03, rise * 0.72, d - 0.08, glass, x + t / 2 + 0.005, rise * 0.12));
    const panes = Math.max(2, Math.round(d / 0.3));
    for (let k = 0; k <= panes; k++) g.add(box(0.045, rise * 0.8, 0.028, chalk, x + t / 2 + 0.008, rise * 0.08, (k / panes - 0.5) * (d - 0.08)));
  }
  return g;
}

function industry(kind: 'factory' | 'warehouse' | 'campus'): Builder {
  return ({ g, w, d, v }) => {
    const campus = kind === 'campus', freight = kind === 'warehouse';
    const yard = campus ? 2.32 : 0.94, front = d / 2 - yard;
    const processing = v === 2 && !freight;
    const a = w - (processing ? 2.98 : 0.63), b = d - yard - 0.29;
    const x = processing ? -1.18 : 0, z = front - b / 2;
    const shed = group(box(a, 1.04, b, !v ? brick : freight ? steel : slate),
      box(a + 0.07, 0.14, b + 0.06, v === 1 ? teal : gold, 0, 0.79),
      box(a + 0.11, 0.09, b + 0.1, v === 1 ? chalk : slate, 0, 1.02));
    for (let i = 0.22; i < b; i += 0.39) shed.add(box(a + 0.025, 0.27, 0.26, glass, 0, 0.42, i - b / 2));
    bays(shed, Math.max(1, Math.floor(a / 0.98)), b / 2, !v ? slate : chalk, 0.73);
    place(g, shed, x, z);
    if (!v && freight) place(g, gable(a, b, slate, brick), x, z, 1.1);
    else if (!v) {
      // The slanted panels stop short of the chimneys, which stand on the flat roof behind them.
      const back = -d / 2 + 0.86;
      place(g, sawtooth(a, front - back, 4, brick), 0, (front + back) / 2, 1.1);
      for (const j of [-1, 1]) {
        g.add(cylinder(0.17, 2.51, brick, j * a * 0.39, 0, -d / 2 + 0.58),
          cylinder(0.19, 0.16, chalk, j * a * 0.39, 2.31, -d / 2 + 0.58));
      }
    } else if (v === 1 && freight) {
      for (const i of [-1, 0, 1]) vents(g, 1.12, i * 1.29 - 0.29, z);
    } else {
      const solar = group();
      panels(solar, Math.floor(a / 0.52), 0, 1.12, b - 0.23);
      place(g, solar, x, z);
    }
    if (processing) {
      for (const i of [-1, 1]) for (let j = 0; j < (campus ? 3 : 2); j++) {
        tank(g, w / 2 - 1.49 + i * 0.61, -d / 2 + 0.94 + 1.37 * j, 1.55 + 0.37 * i + 0.35 * j, 0.54);
      }
      g.add(box(2.53, 0.13, 0.19, gold, w / 2 - 1.99, 1.24, front - 0.66));
    }
    if (campus) {
      place(g, ribbon(2.08, 1.12, v + 2, v ? teal : sand), -w / 2 + 1.36, d / 2 - 0.84);
      if (v === 1) {
        for (const i of [-1, 1]) g.add(cylinder(0.04, 0.79, slate, 1.28 + i * 1.53, 0, d / 2 - 1));
        panels(g, 8, d / 2 - 1, 0.78, 1.52);
      } else for (let i = 0; i < 3; i++) tank(g, w / 2 - 0.68 - i * 0.82, d / 2 - 0.83, 0.86, 0.36);
    }
  };
}

const museum: Builder = ({ g, v }) => {
  if (!v) {
    g.add(box(3.51, 1.27, 1.69, sand, 0, 0, -0.36));
    portico(g, 2.81, 0.81, 1.28);
    g.add(box(0.78, 0.85, 0.1, ink, 0, 0, 0.52), box(3.63, 0.12, 1.78, chalk, 0, 1.24, -0.36));
    for (let i = -2; i <= 2; i++) g.add(box(3.56, 0.68, 0.14, slate, 0, 0.35, i * 0.3 - 0.36));
  } else if (v === 1) {
    for (let i = 0; i < 10; i++) {
      const r = 1.16 + i * 0.066, x = 0.29 * Math.cos(i * 0.54);
      g.add(cylinder(r, 0.18, chalk, x, i * 0.23, 0, 48), cylinder(r, 0.05, teal, x, i * 0.23 + 0.18, 0, 48));
    }
    g.add(cylinder(1.01, 0.09, glass, 0, 2.3, 0, 32));
    canopy(g, 0, 1.39, 1.11, copper);
  } else {
    pool(g, 0, 0, 5.59, 4.57);
    for (let i = 0; i < 3; i++) {
      const p = group(box(1.51, 0.72, 2.87, teal), box(1.69, 1.08, 3.22, i === 1 ? copper : chalk, 0, 0.69));
      for (let j = -2; j <= 2; j++) p.add(box(0.09, 0.81, 0.035, i === 1 ? sand : slate, j * 0.27, 0.82, 1.61));
      p.add(box(1.71, 0.19, 2.38, glass, 0, 1.33));
      p.rotation.y = (i - 1) * 0.31;
      p.rotation.x = 0.18 * (i - 1);
      place(g, p, (i - 1) * 1.62, -0.11, 0.22);
    }
    g.add(box(1.22, 0.24, 1.32, sand, 0, 0, 1.79));
  }
};

function arch(g: THREE.Group, r: number, tube: number, color: number, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 10, 48, Math.PI), new THREE.MeshStandardMaterial({ color }));
  place(g, mesh, x, z, y);
}

const theatre: Builder = ({ g, v }) => {
  if (v === 2) {
    g.add(ribbon(4.95, 3.11, 2, slate, teal));
    for (let i = -2; i <= 2; i++) {
      const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: i % 2 ? 0xc2d6db : chalk }));
      shell.scale.set(0.73, 1.71 - Math.abs(i) * 0.24, 1.62);
      shell.geometry.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, i * 0.15, 0, 0, 0));
      place(g, shell, i * 0.89, 0, 0.81);
    }
    canopy(g, 0, 1.72, 3.32, teal);
  } else {
    place(g, masonry(v ? 3.48 : 2.48, v ? 1.88 : 1.12, v ? 5 : 3, v ? brick : slate, sand), 0, -0.21);
    if (v) {
      portico(g, 2.44, 1, 1.47);
      for (const side of [-1, 1]) g.add(cylinder(0.41, 2.19, brick, side * 1.44, 0, 0.72), cylinder(0.44, 0.19, gold, side * 1.44, 2.19, 0.72));
    } else {
      g.add(box(2.37, 0.25, 0.52, red, 0, 0.54, 0.58), box(2.32, 0.14, 0.54, chalk, 0, 0.59, 0.58),
        box(0.37, 1.54, 0.18, red, -0.88, 0.61, 0.42));
      for (let j = 0; j < 5; j++) g.add(box(0.21, 0.13, 0.08, LIGHT, -0.88, 0.97 + j * 0.24, 0.52));
    }
  }
};

const expo: Builder = ({ g, v, w, d }) => {
  if (!v) {
    g.add(ribbon(4.45, 2.13, 2, brick));
    for (const i of [-1, 0, 1]) place(g, gable(1.46, 2.11, teal), i * 1.49, 0, 0.84);
  } else if (v === 1) {
    for (const i of [-1, 0, 1]) {
      place(g, ribbon(1.98, 3.82, 3, chalk), i * 2.17, 0);
      for (let j = 0; j < 6; j++) g.add(box(2.07 - j * 0.29, 0.09, 3.98, j === 5 ? glass : steel, i * 2.17, 1.21 + j * 0.09));
    }
  } else {
    for (const side of [-1, 1]) place(g, ribbon(2.27, 4.88, 4, chalk), side * 2.47, 0);
    g.add(box(2.77, 1.69, 4.75, glass));
    for (let i = -8; i <= 8; i++) arch(g, 1.39, 0.155, i % 4 ? glass : chalk, 0, 1.59, i * 0.29);
  }
  canopy(g, 0, d / 2 - 0.36, w * 0.47, gold);
};

function parking(garage: boolean): Builder {
  return ({ g, w, d, v }) => {
    const a = garage && v === 2 ? w - 2 : w;
    const x = (a - w) / 2, levels = garage ? 3 + v : 0, top = levels * 0.43;
    for (let i = 0; i <= levels; i++) {
      const y = i * 0.43;
      g.add(box(a - 0.11, garage ? 0.08 : 0.025, d - 0.11, slate, x, y));
      if (!garage) continue;
      for (const s of [-1, 1]) {
        g.add(box(a - 0.07, 0.11, 0.11, v === 1 && i % 2 ? lawn : chalk, x, y, s * (d / 2 - 0.07)));
        g.add(box(0.1, 0.13, d - 0.14, v === 1 && i % 2 ? lawn : chalk, x + s * (a / 2 - 0.05), y, 0, 0));
        if (i) for (let j = 0; j <= d; j++) g.add(box(0.08, 0.35, 0.08, chalk, x + s * (a / 2 - 0.09), y - 0.35, (d - 0.3) * (j / d - 0.5), 0), box(0.02, 0.02, 0.22, 0xfff2b0, x + s * (a / 2 - 0.2), y - 0.03, (d - 0.3) * (j / d - 0.5), 0));
        if (i) for (let j = 0; j <= a; j++) g.add(box(0.09, 0.43, 0.09, steel, x + (a - 0.28) * (j / a - 0.5), y - 0.42, s * (d / 2 - 0.21)));
      }
    }
    for (const s of [-1, 1]) {
      for (let j = 0; j < a * 2; j++) g.add(box(0.022, 0.012, 0.69, chalk, -w / 2 + 0.25 + j * 0.5, top + (garage ? 0.08 : 0.026), s * (d / 2 - 0.53)));
      if (!garage && v === 1) for (const z of [-1, 0, 1]) g.add(tree(s * 2.33, z, 0.03));
      if (!garage && v === 2) {
        for (const j of [-2, 0, 2]) g.add(cylinder(0.04, 0.62, steel, j, 0, s * 1.15));
        panels(g, 11, s * 1.15, 0.61, 1.12);
      }
    }
    if (garage && v === 2) {
      g.add(cylinder(0.43, top, steel, 1.97, 0, 0));
    for (let i = 0; i <= levels; i++) {
      g.add(box(0.66, 0.08, 0.54, chalk, 1.18, 0.43 * i, 0));
    }
      for (let i = 0; i < levels * 48; i++) {
        const angle = Math.PI * i / 24 - Math.PI / 2, r = 0.67;
        const step = box(0.14, 0.07, 0.48, chalk, 1.97 + r * Math.sin(angle), top * i / (levels * 48), r * Math.cos(angle));
        step.rotation.y = angle;
        g.add(step);
      }
    }
    if (garage) {
      g.add(box(0.42, top + 0.24, 0.49, blue, -w / 2 + 0.22, 0, 0));
      canopy(g, x, d / 2 - 0.14, 0.86, gold, 0.37);
    }
  };
}

const icon: Builder = ({ g, v }) => {
  if (!v) {
    g.add(box(1.42, 0.41, 1.42, sand), box(0.68, 3.22, 0.68, brick));
    for (const h of [0.42, 1.91, 2.49, 3.15]) g.add(box(0.81, 0.1, 0.81, sand, 0, h));
    for (const i of [-1, 1]) for (const j of [-1, 1]) g.add(box(0.09, 2.71, 0.09, sand, i * 0.32, 0.44, j * 0.32));
    clock(g, 0, 0, 2.86);
    for (const x of [-0.13, 0.13]) {
      g.add(box(0.09, 1.15, 0.71, slate, x, 0.62), box(0.71, 1.15, 0.09, slate, 0, 0.62, x));
    }
    for (let j = 0; j < 9; j++) g.add(box(0.89 - 0.09 * j, 0.115, 0.89 - 0.09 * j, teal, 0, 3.25 + 0.11 * j));
    g.add(cylinder(0.046, 0.44, gold, 0, 4.21));
  } else if (v === 1) {
    pool(g, 0, 0, 3.15, 2.65);
    g.add(box(0.55, 0.13, 2.81, sand));
    for (const s of [-1, 1]) {
      const span = group();
      arch(span, 1.98, 0.135, s < 0 ? chalk : copper, 0, 0, 0);
      span.scale.y = 1.71;
      span.rotation.x = -s * 0.22;
      place(g, span, 0, 0.72 * s, 0.14);
      g.add(box(0.61, 0.27, 2.12, slate, s * 1.97, 0));
    }
  } else {
    g.add(cylinder(0.36, 5.47, chalk, 0, 0, 0, 12));
    for (let i = 0; i < 5; i++) {
      const y = 1.17 + i * 1.04, r = i === 4 ? 1.39 : 0.85;
      const x = i === 4 ? 0 : Math.sin(i * 1.7) * 0.72, z = i === 4 ? 0 : Math.cos(i * 1.7) * 0.72;
      g.add(cylinder(r, 0.16, teal, x, y, z, 32), cylinder(r - 0.07, 0.07, lawn, x, y + 0.16, z, 32));
      for (let k = 0; k < 7; k++) g.add(tree(x + (r - 0.27) * Math.cos(k * 0.9), z + (r - 0.27) * Math.sin(k * 0.9), y + 0.2));
    }
    g.add(box(0.19, 5.31, 0.14, teal, 0.34, 0, 0), cylinder(0.77, 0.17, slate));
    mast(g, 0, 0, 5.62);
  }
};

const builders: Record<string, Builder> = {
  hotel, mall, food, hospital, school, university, police, fire,
  factory: industry('factory'), warehouse: industry('warehouse'), campus: industry('campus'),
  museum, theatre, expo, garage: parking(true), lot: parking(false), icon,
};

for (const [, , rows] of districts) for (const [key, , , ...variants] of rows) {
  variants.forEach(([, w, d, v]) => {
    MADE[key + v] = () => {
      const g = plot(w, d);
      builders[key]!({ g, w, d, v });
      return g;
    };
  });
}

export { place, ribbon, canopy, gable, pool, mast, clock, portico, bays, panels, sawtooth };
