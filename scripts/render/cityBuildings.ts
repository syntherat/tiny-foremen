// Approved step 8.6C geometry for the city gallery. One unit is a road cell.
import { utilityBuilders } from './utilityModels.ts';
import './houseModels.ts';
import './compactModels.ts';
import './parkingModels.ts';
import './parkingPaved.ts';
import './parkingDirt.ts';
import * as THREE from 'three';
import { ballpark, football, grounds } from './stadiumModels.ts';
import { additions, works } from '../../shared/city/designs.ts';
import { box, cylinder, group, MADE } from './made.ts';
import { plot, vents, chalk, sand, slate, ink, glass, teal, copper, lawn } from './scale.ts';
import { tree, masonry } from './styles.ts';
import { place, ribbon, canopy, gable, pool, mast, clock, portico, bays, panels, sawtooth } from './districts.ts';

const brick = 0xa45642, red = 0xc74337, gold = 0xf2ac3e, steel = 0x99adba, jade = 0x408673;
type Builder = (g: THREE.Group, v: number) => void;

function cap(g: THREE.Group, x: number, z: number, y: number, r: number, h: number, color: number, sides = 16) {
  const roof = new THREE.Mesh(new THREE.ConeGeometry(r, h, sides),
    new THREE.MeshStandardMaterial({ color, flatShading: true }));
  place(g, roof, x, z, y + h / 2);
}

function dome(g: THREE.Group, y: number, r: number, color: number) {
  g.add(cylinder(r + 0.06, 0.12, chalk, 0, y));
  place(g, new THREE.Mesh(new THREE.SphereGeometry(r, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color, flatShading: true })), 0, 0, y + 0.12);
}

function flag(g: THREE.Group, x: number, z: number, y = 0) {
  g.add(cylinder(0.018, 0.89, steel, x, y, z), box(0.32, 0.2, 0.035, red, x + 0.16, y + 0.65, z));
}

function stacks(g: THREE.Group, x: number, z: number, y: number) {
  for (let i = 0; i < 3; i++) {
    g.add(cylinder(0.07, 0.55, steel, x, y, z), cylinder(0.09, 0.08, teal, x, y + 0.5, z));
    z += 0.26;
  }
}

const lab: Builder = (g, v) => {
  if (!v) {
    place(g, masonry(2.3, 1.6, 3, brick), 0, -0.32);
    for (const x of [-0.73, 0, 0.73]) place(g, gable(0.65, 1.2, glass), x, -0.32, 1.2);
    stacks(g, 0.98, -0.9, 1.2);
    canopy(g, 0, 0.68, 0.84, teal);
  } else if (v === 1) {
    for (const s of [-1, 1]) {
      place(g, ribbon(1.16, 2.15, 4 - s), s * 1.06, -0.2);
      stacks(g, s * 1.35, -0.95, (4 - s) * 0.4 + 0.03);
      vents(g, (4 - s) * 0.4 + 0.03, s * 1.06 - 0.29, 0.48);
    }
    place(g, ribbon(1, 0.59, 1, gold), 0, 0.58, 0.76);
  } else {
    place(g, ribbon(3.35, 1.75, 2, chalk, teal), 0, -0.52);
    g.add(cylinder(0.94, 1.45, sand), cylinder(0.95, 0.32, ink, 0, 1.15));
    dome(g, 1.47, 0.91, steel);
    g.add(box(0.18, 0.95, 1, slate, 0, 1.61, 0.25));
    g.add(box(0.48, 0.45, 0.12, ink, 0, 0, 0.94));
    canopy(g, 0, 1.13, 1, teal);
  }
  g.add(tree(-1.14, 1.14), tree(1.14, 1.14));
};

const library: Builder = (g, v) => {
  if (!v) {
    place(g, masonry(2.35, 1.54, 3, brick), 0, -0.43);
    portico(g, 1.45, 0.62, 1.05);
    place(g, gable(2.45, 1.64, slate, brick), 0, -0.43, 1.2);
  } else if (v === 1) {
    for (let i = 0; i < 3; i++) {
      const r = 1.16 - i * 0.23;
      g.add(cylinder(r, 0.51, glass, 0, i * 0.54), cylinder(r + 0.09, 0.08, chalk, 0, i * 0.54 + 0.46));
      for (let j = 0; j < 20; j++) {
        const a = j * Math.PI / 10;
        g.add(cylinder(0.036, 0.46, copper, Math.cos(a) * r, i * 0.54, Math.sin(a) * r));
      }
    }
    g.add(cylinder(0.5, 0.06, teal, 0, 1.62));
    canopy(g, 0, 1.24, 0.68, copper);
  } else {
    place(g, masonry(3.3, 1.6, 4, sand), 0, -0.87);
    place(g, ribbon(2.6, 1.25, 2), 0, 0.54);
    g.add(box(2.45, 0.06, 1.12, lawn, 0, 0.83, 0.54));
    for (let i = -3; i <= 3; i++) g.add(tree(i * 0.33, 0.32, 0.89));
    for (let i = 0; i < 7; i++) g.add(box(0.18, 0.89 + i % 3 * 0.13, 0.2,
      [teal, gold, copper][i % 3]!, -1.35 + i * 0.21, 0, 1.35));
  }
  g.add(tree(1.23, 1.23), tree(-1.23, 1.23));
};

const data: Builder = (g, v) => {
  const n = v ? 2 : 1, w = [2.25, 1.38, 1.98][v]!, d = v ? 2.7 : 1.85;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * (w + 0.55), h = v === 1 ? 1.5 : 1;
    g.add(box(w, h, d, v ? steel : slate, x, 0, -0.3), box(w + 0.06, 0.08, d + 0.06, ink, x, h, -0.3));
    for (let j = 1; j < d / 0.32; j++) g.add(box(w + 0.04, h * 0.8, 0.18, slate, x, 0.1, j * 0.32 - d / 2 - 0.3));
    for (let j = 0; j < 4; j++) g.add(box(w - 0.14, 0.076, 0.04, j ? ink : 0x52d6db, x, h - 0.2 - j * 0.13, d / 2 - 0.3));
    for (let j = 0; j < (v === 2 ? 1 : 3); j++) vents(g, h + 0.08, x - 0.29, 0.15 - j * 0.47);
    if (v === 2) {
      const rack = group();
      panels(rack, 3, -0.95, h + 0.08, 1.18);
      place(g, rack, x, 0);
    }
  }
  if (!v) mast(g, -0.81, -0.83, 1.08);
  if (v === 1) for (let i = 0; i < 4; i++) g.add(cylinder(0.24, 1.67, teal, 0, 0, i * 0.57 - 1.28));
  place(g, ribbon(1.06, 0.47, 1, teal), 0, v ? 1.29 : 0.85);
};

const workshop: Builder = (g, v) => {
  const w = v ? 2.56 : 1.58, d = v === 2 ? 1.58 : 1;
  g.add(box(w, 0.78, d, v ? steel : brick, 0, 0, 0.2 - d / 2));
  bays(g, v ? 3 : 2, 0.2, [teal, red, gold][v]!);
  if (v === 1) {
    g.add(box(2.72, 0.08, 1.16, slate, 0, 0.78, -0.3));
    canopy(g, 0, 0.37, 2.68, red, 0.68);
    vents(g, 0.86, -1, -0.57);
  } else if (!v) place(g, gable(w, d, slate, brick), 0, -0.3, 0.78);
  else for (let i = -1; i <= 1; i++) {
    g.add(box(0.8, 0.31, d, glass, i * 0.85, 0.78, 0.2 - d / 2));
    const pane = box(0.92, 0.07, d + 0.1, slate, i * 0.85, 1.1, 0.2 - d / 2);
    pane.rotation.z = 0.32;
    g.add(pane);
  }
  for (let i = 0; i < 3; i++) g.add(cylinder(0.15, 0.1, ink, w / 2 - 0.12, i * 0.11, 0.73));
};

const admin: Builder = (g, v) => {
  if (!v) place(g, masonry(1.42, 1.12, 2, brick), 0, -0.21);
  if (v === 1) {
    place(g, masonry(2.41, 1.7, 3, sand), 0, -0.25);
    for (let i = -3; i <= 3; i++) g.add(box(0.08, 1.22, 0.27, chalk, i * 0.35, 0, 0.69));
  }
  if (v === 2) for (let i = 0; i < 3; i++) {
    place(g, ribbon(3.18 - i * 0.65, 1.77 - i * 0.37, 2, chalk, teal), 0, -0.18 - i * 0.18, i * 0.8);
    if (i < 2) for (let j = -2; j <= 2; j++) g.add(tree(j * 0.41, 0.56 - i * 0.37, i * 0.8 + 0.83));
  }
  canopy(g, 0, v ? 0.91 : 0.54, 0.78, teal);
  flag(g, v ? -1.19 : -0.8, v ? 1.13 : 0.73);
};

const hall: Builder = (g, v) => {
  if (!v) {
    place(g, masonry(2.44, 1.37, 3, brick), 0, -0.31);
    place(g, gable(2.47, 1.48, teal, brick), 0, -0.31, 1.2);
    g.add(box(0.68, 2.19, 0.68, sand, 0, 0, 0.45), box(0.78, 0.1, 0.78, chalk, 0, 2.19, 0.45));
    clock(g, 0, 0.45, 1.85);
    cap(g, 0, 0.45, 2.29, 0.53, 0.59, teal, 8);
    g.add(box(0.43, 0.45, 0.06, teal, 0, 0, 0.79));
    canopy(g, 0, 0.98, 0.89, copper);
  } else if (v === 1) {
    place(g, masonry(3.44, 2.24, 4, sand), 0, -0.33);
    portico(g, 1.92, 1.07, 1.35);
    g.add(cylinder(0.75, 0.64, chalk, 0, 1.57));
    dome(g, 2.21, 0.79, teal);
    flag(g, 0, 0, 3.09);
  } else {
    place(g, ribbon(4, 2.3, 2), 0, -0.24);
    for (let i = 0; i < 3; i++) place(g, ribbon(1.18, 1.66, 6 + i * 3, slate, glass), (i - 1) * 1.24, -0.41, 0.8);
    g.add(box(0.3, 5.82, 0.32, gold, 1.24, 0, 0.49));
    mast(g, 1.24, -0.4, 5.63);
    canopy(g, 0, 1.11, 1.55, gold);
  }
  for (const s of [-1, 1]) g.add(tree(s * (v ? 1.68 : 1.2), v ? 1.57 : 1.19));
};

function fence(g: THREE.Group, x: number, z: number, length: number) {
  for (const y of [0.06, 0.17]) g.add(box(length, 0.04, 0.04, chalk, x, y, z));
  for (const s of [-0.5, 0, 0.5]) g.add(box(0.05, 0.26, 0.05, chalk, x + s * length, 0, z));
}

const barn: Builder = (g, v) => {
  const w = [1.21, 1.52, 2.25][v]!, d = [1.24, 1.86, 1.48][v]!, z = v ? 0.61 : 0.4;
  g.add(box(w, 0.77, d, [red, brick, sand][v]!, 0, 0, z - d / 2));
  place(g, gable(w, d, v === 1 ? jade : slate, [red, brick, sand][v]), 0, z - d / 2, 0.77);
  for (const s of [-1, 1]) {
    g.add(box(0.06, 0.78, 0.06, chalk, s * w / 2, 0, z),
      box(0.06, 0.78, 0.06, chalk, s * w / 2, 0, z - d),
      box(0.34, 0.58, 0.04, v ? copper : brick, s * 0.18, 0, z + 0.02),
      box(0.05, 0.63, 0.05, chalk, s * 0.36, 0, z + 0.05));
    const brace = box(0.85, 0.047, 0.04, chalk, 0, 0.28, z + 0.06);
    brace.rotation.z = s * 0.68;
    g.add(brace);
    for (let i = 1; i < 5; i++) g.add(box(0.04, 0.23, 0.2, ink, s * w / 2, 0.4, z - i * d / 5));
  }
  g.add(box(0.8, 0.05, 0.07, chalk, 0, 0.62, z + 0.04), box(0.73, 0.012, 0.35, sand, 0, 0, z + 0.22));
  if (v === 1) {
    for (let i = 0; i < 4; i++) g.add(box(0.066, 0.69, 0.066, sand, 1.24, 0, z - i * 0.57));
    const leanTo = box(0.66, 0.065, 1.94, jade, 1.01, 0.72, -0.32);
    leanTo.rotation.z = -0.22;
    g.add(leanTo);
  }
  if (v === 2) {
    const rack = group();
    panels(rack, 2, 0, 0, 1.24);
    rack.rotation.z = -0.44;
    place(g, rack, 0.56, z - d / 2, 1.11);
  } else {
    g.add(box(0.28, 0.27, 0.28, chalk, 0, 0.76 + w * 0.22, -0.3));
    cap(g, 0, -0.3, 1.03 + w * 0.22, 0.24, 0.18, slate, 8);
  }
  for (let i = 0; i < 3; i++) g.add(box(0.36, 0.19, 0.24, gold, v ? 0.91 : 0.71,
    i === 2 ? 0.2 : 0, z + (i === 2 ? 0.18 : i * 0.26)));
  fence(g, v ? -0.93 : -0.67, v ? 1.22 : 0.83, v ? 0.86 : 0.52);
};

const silo: Builder = (g, v) => {
  const n = v + 1, r = v ? 0.39 : 0.62, h = [1.05, 1.62, 1.32][v]!;
  for (let i = 0; i < n; i++) {
    const x = (i - v / 2) * 0.89;
    g.add(cylinder(r, h, v === 1 ? chalk : steel, x, 0, -0.12));
    for (let j = 0; j < 5; j++) g.add(cylinder(r + 0.016, 0.036, v === 1 ? brick : slate, x, h * j / 5, -0.12));
    cap(g, x, -0.12, h, r + 0.04, 0.32, [red, teal, slate][v]!);
    g.add(cylinder(0.08, 0.1, slate, x, h + 0.28, -0.12), box(0.22, 0.29, 0.1, ink, x, 0, r - 0.12));
  }
  if (v === 2) {
    g.add(box(0.68, 2.55, 0.7, brick, 0, 0, -0.85), box(0.73, 0.35, 0.76, sand, 0, 2.34, -0.85),
      box(0.21, 0.13, 0.83, slate, 0, 2.12, -0.42), box(2.25, 0.14, 0.21, gold, 0, 2.12, -0.12));
    for (const x of [-0.89, 0, 0.89]) g.add(cylinder(0.05, 0.45, slate, x, 1.69, -0.12));
    place(g, gable(0.78, 0.78, slate, sand), 0, -0.85, 2.69);
  }
  g.add(box(v === 2 ? 2.6 : 1.77, 0.02, 0.38, sand, 0, 0, v === 2 ? 0.56 : 0.72));
};

const farmhouse: Builder = (g, v) => {
  const w = v ? 1.8 : 1.14, h = v === 1 ? 0.83 : 0.46;
  place(g, masonry(w, 0.95, v === 1 ? 2 : 1, [chalk, brick, sand][v]!), 0, -0.28);
  place(g, gable(w, 0.96, [teal, slate, copper][v]!, [chalk, brick, sand][v]), 0, -0.28, h);
  g.add(box(0.16, 0.52, 0.18, brick, -w * 0.28, h, -0.5), box(0.42, 0.015, 1, sand, 0, 0, 0.49));
  canopy(g, 0, 0.38, w * 0.83, v ? chalk : copper, 0.35);
  if (v === 2) for (const s of [-1, 1]) {
    place(g, masonry(0.65, 1.31, 1, sand), s * 0.95, 0.32);
    place(g, gable(0.69, 1.34, copper, sand), s * 0.95, 0.32, 0.46);
  }
  if (v === 1) for (const x of [-1.19, 1.19]) for (const z of [-1, -0.4, 0.2, 0.8]) {
    g.add(tree(x, z), cylinder(0.05, 0.08, red, x + 0.08, 0.32, z + 0.08));
  }
  for (const s of [-1, 1]) {
    fence(g, s * (v ? 0.88 : 0.63), v ? 1.24 : 0.81, v ? 0.92 : 0.58);
    if (!v) g.add(tree(s * 0.8, 0.31));
  }
};

const greenhouse: Builder = (g, v) => {
  const n = v ? 3 : 2, d = v ? 2.08 : 1.36;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.87, h = v === 2 && i === 1 ? 0.96 : v ? 0.42 : 0.28;
    const frame = v === 2 ? teal : chalk;
    g.add(box(0.79, h, d, 0x83c7be, x, 0, -0.13), box(0.81, 0.12, d + 0.02, jade, x, 0, -0.13));
    if (v !== 1) place(g, gable(0.8, d, 0xa3dbdc), x, -0.13, h);
    else {
      const tube = cylinder(0.398, d, 0xa3dbdc, x, h, -0.13 - d / 2);
      tube.rotation.x = Math.PI / 2;
      g.add(tube);
    }
    for (let j = 0; j <= 5; j++) {
      const z = d * (j / 5 - 0.5) - 0.13;
      for (const side of [-1, 1]) g.add(box(0.036, h + 0.02, 0.038, frame, x + side * 0.4, 0, z));
      if (v === 1) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.02, 6, 16, Math.PI),
          new THREE.MeshStandardMaterial({ color: frame }));
        place(g, rib, x, z, h);
      } else for (const s of [-1, 1]) {
        const rib = box(0.46, 0.04, 0.04, frame, x + s * 0.2, h + 0.16, z);
        rib.rotation.z = -s * 0.44;
        g.add(rib);
      }
    }
    g.add(box(0.23, Math.min(h, 0.39), 0.06, ink, x, 0, d / 2 - 0.1));
    for (const s of [-1, 1]) g.add(box(0.028, h, 0.03, frame, x + s * 0.14, 0, d / 2 - 0.13));
  }
  if (v === 2) dome(g, 1.17, 0.36, glass);
  for (const s of [-1, 1]) g.add(box(0.54, 0.12, 0.19, jade, s * (v ? 0.96 : 0.51), 0, v ? 1.17 : 0.81));
};

const church: Builder = (g, v) => {
  const w = v ? 1.18 : 0.66, x = v ? 0.54 : 0, color = v === 1 ? sand : chalk;
  g.add(box(w, 0.73, 1.23, color, -x / 2, 0, -0.25));
  if (v === 2) {
    for (const s of [-1, 1]) {
      const wing = box(1.65, 0.08, 1.43, teal, -0.27 + s * 0.31, 0.81, -0.25);
      wing.rotation.z = -s * 1.16;
      g.add(wing);
    }
    for (let i = -3; i <= 3; i++) g.add(box(0.12, 1.45 - Math.abs(i) * 0.31, 0.05,
      [glass, gold, copper][Math.abs(i) % 3]!, -0.27 + i * 0.13, 0, 0.38));
  } else place(g, gable(w, 1.24, v ? copper : slate, color), -x / 2, -0.25, 0.73);
  for (let j = 0; j < 4; j++) g.add(box(w + 0.03, 0.41, 0.13, glass, -x / 2, 0.19, j * 0.27 - 0.67));
  g.add(box(0.4, 1.32, 0.4, color, x, 0, 0.46), box(0.22, 0.37, 0.04, brick, x, 0, 0.67),
    box(0.43, 0.27, 0.2, ink, x, 0.97, 0.46), box(0.2, 0.27, 0.43, ink, x, 0.97, 0.46));
  const top = [2, 1.65, 1.36][v]!;
  cap(g, x, 0.46, 1.32, 0.33, top - 1.32, v ? teal : slate, 8);
  g.add(box(0.04, 0.31, 0.04, gold, x, top, 0.46), box(0.21, 0.04, 0.04, gold, x, top + 0.19, 0.46));
  if (v) g.add(tree(-0.73, 0.71), tree(0.77, -0.63));
};

const motel: Builder = (g, v) => {
  const paint = [red, 0x3985bc, teal][v]!;
  for (let i = 0; i < (v === 1 ? 2 : 1); i++) {
    const y = i * 0.43;
    g.add(box(1.8, 0.4, 0.62, sand, 0, y, -0.59), box(1.9, 0.067, 0.97, paint, 0, y + 0.39, -0.46));
    for (let j = -2; j <= 2; j++) {
      const x = j * 0.35;
      g.add(box(0.13, 0.3, 0.04, paint, x - 0.08, y, -0.27), box(0.14, 0.16, 0.04, ink, x + 0.08, y + 0.13, -0.27),
        cylinder(0.022, 0.39, chalk, x - 0.15, y, -0.04));
    }
    if (i) g.add(box(1.84, 0.045, 0.04, chalk, 0, y + 0.18, 0.01));
  }
  if (v === 2) {
    pool(g, 0.14, 0.5, 0.89, 0.61);
    place(g, masonry(0.48, 0.77, 1, chalk), -0.64, 0.31);
    g.add(tree(0.8, 0.49), tree(0.8, 0.78));
  } else for (let j = -2; j <= 2; j++) g.add(box(0.022, 0.012, 0.62, chalk, j * 0.34, 0, 0.47));
  g.add(cylinder(0.031, 0.87, slate, -0.78, 0, 0.7), box(0.42, 0.25, 0.08, paint, -0.75, 0.69, 0.7));
  for (let j = -1; j <= 1; j++) g.add(box(0.06, 0.12, 0.02, gold, -0.75 + j * 0.1, 0.75, 0.75));
};

// Where a farm's harvest becomes food (docs/goods.md): a mill, a creamery, a cannery.
const foodPlant: Builder = (g, v) => {
  const crates = (x: number, z: number, color: number) => { for (let i = 0; i < 3; i++) g.add(box(0.19, 0.16, 0.19, color, x + (i === 2 ? 0.1 : i * 0.21), i === 2 ? 0.16 : 0, z)); };
  if (!v) {
    place(g, masonry(0.98, 0.94, 4, brick, chalk), -0.27, -0.24);
    place(g, gable(1, 0.98, slate, brick), -0.27, -0.24, 1.6);
    g.add(box(0.26, 0.3, 0.3, sand, -0.27, 1.5, 0.27), box(0.03, 0.5, 0.03, ink, -0.27, 0.95, 0.38)); // the sack hoist
    g.add(cylinder(0.29, 1.32, steel, 0.6, 0, -0.42));
    for (let j = 0; j < 4; j++) g.add(cylinder(0.305, 0.035, slate, 0.6, 0.2 + j * 0.3, -0.42));
    cap(g, 0.6, -0.42, 1.32, 0.33, 0.25, gold);
    const chute = box(0.62, 0.08, 0.1, gold, 0.3, 1.42, -0.42);
    chute.rotation.z = -0.25;
    g.add(chute);
    canopy(g, -0.27, 0.46, 0.88, copper, 0.42);
    crates(0.44, 0.33, sand);
  } else if (v === 1) {
    g.add(box(1.72, 0.74, 1.02, chalk, -0.42, 0, -0.27), box(1.76, 0.14, 1.06, teal, -0.42, 0.5, -0.27), box(1.8, 0.07, 1.1, slate, -0.42, 0.74, -0.27));
    vents(g, 0.81, -1, -0.42);
    const doors = group();
    bays(doors, 2, 0, teal, 0.58);
    place(g, doors, -0.42, 0.26);
    for (const [x, h] of [[0.78, 1.26], [1.17, 1.04]] as const) {
      g.add(cylinder(0.185, h, 0xe9eef0, x, 0, -0.44, 24), cylinder(0.195, 0.09, teal, x, h * 0.66, -0.44, 24));
      cap(g, x, -0.44, h, 0.19, 0.11, steel, 24);
    }
    g.add(box(1.05, 0.05, 0.05, steel, 0.78, 0.92, -0.44));
    for (let i = 0; i < 5; i++) g.add(cylinder(0.055, 0.17, steel, 0.68 + i * 0.14, 0, 0.12), cylinder(0.035, 0.05, slate, 0.68 + i * 0.14, 0.17, 0.12)); // milk churns
    g.add(box(0.5, 0.3, 0.05, teal, 0.95, 0.35, 0.62), cylinder(0.03, 0.36, slate, 0.78, 0, 0.62), cylinder(0.03, 0.36, slate, 1.12, 0, 0.62));
  } else {
    g.add(box(2.24, 0.82, 1.5, sand, -0.2, 0, -0.42), box(2.28, 0.12, 1.54, red, -0.2, 0.62, -0.42));
    place(g, sawtooth(2.2, 1.42, 4, sand), -0.2, -0.42, 0.82);
    const doors = group();
    bays(doors, 3, 0, red, 0.5);
    place(g, doors, -0.2, 0.35);
    g.add(cylinder(0.13, 1.96, brick, 1.19, 0, -1.08), cylinder(0.15, 0.12, chalk, 1.19, 1.84, -1.08));
    for (const z of [-0.62, -0.08]) { g.add(cylinder(0.21, 1.1, steel, 1.19, 0, z, 24), cylinder(0.22, 0.08, gold, 1.19, 0.74, z, 24)); cap(g, 1.19, z, 1.1, 0.22, 0.15, slate, 24); }
    canopy(g, -0.2, 0.62, 2.1, red, 0.7);
    crates(0.98, 0.62, red); crates(0.98, 0.92, gold);
    for (const x of [-1.2, -0.85]) g.add(tree(x, 1.22));
  }
};

const builders = { lab, library, data, workshop, admin, hall, barn, silo, farmhouse, greenhouse, church, motel, foodPlant, grounds, wingl: () => {}, wingr: () => {}, sidel: () => {}, sider: () => {}, frontl: () => {}, frontr: () => {}, midl: () => {}, midr: () => {}, ballpark, football, ...utilityBuilders }; // the last eight: drawn by parkingPaved.ts
for (const [sheet, , rows] of [...additions, ...works]) for (const [key, , , ...variants] of rows) {
  variants.forEach(([, w, d, v]) => {
    const model = key + v;
    if (model in MADE) throw new Error('Duplicate model ' + model);
    MADE[model] = () => {
      const g = plot(w, d, sheet === 'farm' || sheet === 'goods' || key === 'church' || key === 'greenhouse');
      builders[key](g, v);
      const { min, max } = new THREE.Box3().setFromObject(g, true);
      if (Math.max(-min.x, max.x) > w / 2 + 0.0001 || Math.max(-min.z, max.z) > d / 2 + 0.0001) {
        throw new Error(model + ' exceeds its plot');
      }
      return g;
    };
  });
}
