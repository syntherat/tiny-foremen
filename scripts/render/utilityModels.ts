// Power stations, water works, recycling centres and substations (docs/utilities.md). cityBuildings.ts makes
// models of them, by the catalogue. One unit is a road cell.
import * as THREE from 'three';
import { bays, canopy, gable, mast, panels, place, ribbon, sawtooth } from './districts.ts';
import { box, cylinder, group } from './made.ts';
import { chalk, copper, glass, ink, lawn, sand, slate, teal, vents } from './scale.ts';
import { masonry, tree } from './styles.ts';

const brick = 0xa45642, red = 0xc74337, gold = 0xf2ac3e, steel = 0x99adba, water = 0x5aa9cf, blue = 0x3985bc, green = 0x408673;
type Builder = (g: THREE.Group, v: number) => void;

const paint = (color: number) => new THREE.MeshStandardMaterial({ color, flatShading: true, side: THREE.DoubleSide });
// A round shape from its outline: how wide it is at each height.
const turned = (outline: [r: number, y: number][], color: number, sides = 28) => new THREE.Mesh(new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), sides), paint(color));

function wire(g: THREE.Group, a: [number, number, number], b: [number, number, number]) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), line = box(0.018, 0.018, from.distanceTo(to), ink);
  line.position.copy(from).add(to).multiplyScalar(0.5);
  line.lookAt(to);
  g.add(line);
}

function pylon(g: THREE.Group, x: number, z: number, h = 1.7) {
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const leg = box(0.035, h, 0.035, steel, x + a * 0.09, 0, z + b * 0.09);
    leg.rotation.set(-b * 0.05, 0, a * 0.05);
    g.add(leg);
  }
  for (const y of [0.45, 0.85, 1.2]) g.add(box(0.2, 0.03, 0.2, steel, x, h * y / 1.7, z));
  for (const y of [h * 0.72, h * 0.92]) {
    g.add(box(0.05, 0.05, 0.72, steel, x, y, z));
    for (const s of [-1, 1]) g.add(cylinder(0.03, 0.1, teal, x, y - 0.1, z + s * 0.32, 8));
  }
}

function transformer(g: THREE.Group, x: number, z: number, size = 1) {
  g.add(box(0.5 * size, 0.06, 0.42 * size, sand, x, 0, z), box(0.36 * size, 0.34 * size, 0.26 * size, green, x, 0.06, z));
  for (let i = -2; i <= 2; i++) g.add(box(0.035 * size, 0.27 * size, 0.36 * size, slate, x + i * 0.07 * size, 0.08, z));
  for (let i = -1; i <= 1; i++) g.add(cylinder(0.028 * size, 0.18 * size, copper, x + i * 0.11 * size, 0.06 + 0.34 * size, z, 8), cylinder(0.04 * size, 0.03, chalk, x + i * 0.11 * size, 0.06 + 0.5 * size, z, 8));
}

function fence(g: THREE.Group, w: number, d: number, gate = 0.7) {
  const rail = (x: number, z: number, long: number, alongX: boolean) => {
    for (const y of [0.1, 0.24]) g.add(box(alongX ? long : 0.02, 0.02, alongX ? 0.02 : long, slate, x, y, z));
    const n = Math.max(1, Math.round(long / 0.4));
    for (let i = 0; i <= n; i++) g.add(box(0.03, 0.3, 0.03, slate, x + (alongX ? (i / n - 0.5) * long : 0), 0, z + (alongX ? 0 : (i / n - 0.5) * long)));
  };
  rail(0, -d / 2, w, true);
  for (const s of [-1, 1]) { rail(s * w / 2, 0, d, false); rail(s * (w + gate) / 4, d / 2, (w - gate) / 2, true); }
}

function chimney(g: THREE.Group, x: number, z: number, h: number, wall: number, band: number) {
  g.add(cylinder(0.2, h, wall, x, 0, z, 20), cylinder(0.215, 0.16, band, x, h - 0.32, z, 20), cylinder(0.215, 0.16, band, x, h - 0.72, z, 20), cylinder(0.225, 0.06, slate, x, h, z, 20));
}

function windmill(g: THREE.Group, x: number, z: number, h: number, turn: number) {
  g.add(cylinder(0.13, 0.05, sand, x, 0, z), cylinder(0.045, h, chalk, x, 0, z, 12), box(0.13, 0.12, 0.3, chalk, x, h - 0.03, z), cylinder(0.055, 0.1, steel, x, h - 0.02, z + 0.18, 10));
  for (let i = 0; i < 3; i++) {
    const blade = group(box(0.075, 0.82, 0.025, chalk, 0, 0.04), box(0.075, 0.09, 0.027, red, 0, 0.77));
    blade.position.set(x, h + 0.03, z + 0.24);
    blade.rotation.z = turn + i * Math.PI * 2 / 3;
    g.add(blade);
  }
}

function basin(g: THREE.Group, x: number, z: number, r: number, turn = 0) {
  g.add(cylinder(r, 0.22, chalk, x, 0, z, 36), cylinder(r - 0.07, 0.012, water, x, 0.215, z, 36), cylinder(r * 0.42, 0.01, 0x7cc3de, x, 0.226, z, 28), cylinder(0.09, 0.32, slate, x, 0.1, z));
  const arm = group(box(r * 2, 0.045, 0.1, steel, 0, 0.33), box(r * 2, 0.02, 0.02, gold, 0, 0.45, 0.05), box(r * 2, 0.02, 0.02, gold, 0, 0.45, -0.05));
  arm.position.set(x, 0, z);
  arm.rotation.y = turn;
  g.add(arm);
}

function pond(g: THREE.Group, x: number, z: number, w: number, d: number) {
  g.add(box(w, 0.16, d, chalk, x, 0, z), box(w - 0.12, 0.012, d - 0.12, water, x, 0.155, z));
}

function heap(g: THREE.Group, x: number, z: number, color: number, r = 0.3) {
  const pile = new THREE.Mesh(new THREE.ConeGeometry(r, r * 0.95, 9), paint(color));
  place(g, pile, x, z, r * 0.475);
}

function skip(g: THREE.Group, x: number, z: number, color: number) {
  g.add(box(0.36, 0.24, 0.58, color, x, 0.03, z), box(0.3, 0.02, 0.52, ink, x, 0.262, z));
  for (const s of [-0.18, 0, 0.18]) g.add(box(0.38, 0.22, 0.025, slate, x, 0.04, z + s));
}

const bales = (g: THREE.Group, x: number, z: number, color: number) => { for (const [a, y] of [[-0.13, 0], [0.13, 0], [0, 0.19]] as const) g.add(box(0.24, 0.18, 0.22, color, x + a, y, z), box(0.25, 0.02, 0.23, ink, x + a, y + 0.08, z)); };

const power: Builder = (g, v) => {
  if (!v) { // a brick turbine hall with its two chimneys
    place(g, masonry(3.5, 1.6, 4, brick, sand), -0.75, -0.55);
    place(g, sawtooth(3.5, 1.6, 4, brick), -0.75, -0.55, 1.57);
    for (const x of [-1.75, 0.25]) chimney(g, x, -2.05, 3.9, brick, chalk);
    g.add(box(2.9, 0.75, 0.72, slate, -0.75, 0, -1.76));
    place(g, ribbon(1.2, 0.85, 2, gold), -1.95, 1.05);
    for (const z of [-1.9, -0.9]) g.add(cylinder(0.52, 0.72, chalk, 2.05, 0, z, 30), cylinder(0.54, 0.07, teal, 2.05, 0.62, z, 30));
    for (const z of [0.55, 1.35]) transformer(g, 1.15, z, 1.15);
    pylon(g, 2.2, 0.55); pylon(g, 2.2, 1.9);
    for (const s of [-1, 1]) for (const y of [1.22, 1.56]) wire(g, [2.2, y - 0.1, 0.55 + s * 0.3], [2.2, y - 0.1, 1.9 + s * 0.3]);
    for (const x of [-1.1, -0.4, 0.3]) g.add(tree(x, 2.35));
  } else if (v === 1) { // sun and wind, with batteries
    for (let i = 0; i < 3; i++) {
      const row = group();
      panels(row, 7, 0, 0, 0.62);
      for (const x of [-1.5, 0, 1.5]) g.add(box(0.05, 0.3, 0.05, slate, x - 0.65, 0, i * 0.98 - 0.98));
      row.rotation.x = 0.42;
      place(g, row, -0.65, i * 0.98 - 0.98, 0.24);
    }
    windmill(g, -1.7, -2.2, 2.7, 0.3); windmill(g, 0.1, -2.2, 2.7, 1.1); windmill(g, 1.95, -2.05, 2.7, 0.75);
    for (let i = 0; i < 4; i++) g.add(box(0.95, 0.44, 0.36, chalk, 2.12, 0, i * 0.52 - 1.05), box(0.97, 0.07, 0.38, green, 2.12, 0.3, i * 0.52 - 1.05), box(0.1, 0.26, 0.02, slate, 1.85, 0.05, i * 0.52 - 0.86));
    place(g, ribbon(1.35, 0.8, 1, teal), -1.75, 1.95);
    g.add(box(1.2, 0.03, 0.65, lawn, -1.75, 0.43, 1.95));
    transformer(g, 0.2, 1.95); transformer(g, 0.95, 1.95);
    pylon(g, 2.2, 1.85);
    for (const x of [-0.75, -0.45]) g.add(tree(x, 2.4));
  } else { // two cooling towers
    for (const x of [-1.6, 0.35]) {
      place(g, turned([[0.86, 0], [0.76, 0.55], [0.63, 1.25], [0.56, 1.9], [0.57, 2.3], [0.62, 2.65]], chalk, 36), x, -1.75);
      place(g, turned([[0.57, 1.86], [0.565, 2.02], [0.572, 2.18]], red, 36), x, -1.75);
      g.add(cylinder(0.55, 0.03, 0xdfe7ea, x, 2.46, -1.75, 30), cylinder(0.9, 0.09, sand, x, 0, -1.75, 36));
    }
    g.add(box(3.3, 1.05, 1.25, steel, -0.85, 0, 0.35), box(3.36, 0.16, 1.31, blue, -0.85, 0.66, 0.35), box(3.4, 0.08, 1.35, slate, -0.85, 1.05, 0.35));
    for (const x of [-2, -1.15, -0.3]) vents(g, 1.13, x, 0.25);
    const doors = group();
    bays(doors, 3, 0, blue, 0.62);
    place(g, doors, -0.85, 1);
    chimney(g, 1.35, -0.1, 2.7, steel, red);
    g.add(cylinder(0.58, 0.8, chalk, 2.05, 0, -1.85, 30), cylinder(0.6, 0.08, blue, 2.05, 0.68, -1.85, 30));
    for (const x of [0.95, 1.6]) transformer(g, x, 1.2, 1.1);
    pylon(g, 2.35, 0.25); pylon(g, 2.35, 1.95);
    for (const s of [-1, 1]) for (const y of [1.22, 1.56]) wire(g, [2.35, y - 0.1, 0.25 + s * 0.3], [2.35, y - 0.1, 1.95 + s * 0.3]);
    for (const x of [-2.2, -1.6, -1]) g.add(tree(x, 2.3));
  }
  fence(g, 5.7, 5.7, 1.1);
};

const waterworks: Builder = (g, v) => {
  if (!v) { // a brick pump house and its water tower
    place(g, masonry(1.9, 1.15, 3, brick, chalk), -1.05, -1.25);
    place(g, gable(1.98, 1.22, teal, brick), -1.05, -1.25, 1.18);
    for (const a of [0.785, 2.356, 3.927, 5.498]) g.add(box(0.07, 1.62, 0.07, slate, 1.3 + Math.cos(a) * 0.4, 0, -1.3 + Math.sin(a) * 0.4));
    g.add(cylinder(0.08, 1.6, steel, 1.3, 0, -1.3), cylinder(0.64, 0.72, chalk, 1.3, 1.6, -1.3, 30), cylinder(0.66, 0.1, blue, 1.3, 1.92, -1.3, 30));
    place(g, new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.36, 30), paint(teal)), 1.3, -1.3, 2.5);
    for (const [x, z] of [[-1.3, 0.35], [0.15, 0.35], [-1.3, 1.45], [0.15, 1.45]] as const) pond(g, x, z, 1.25, 0.9);
    g.add(box(0.2, 0.05, 2.1, steel, -0.57, 0.18, 0.9));
    for (const z of [0.2, 0.75, 1.3]) g.add(tree(1.6, z));
  } else if (v === 1) { // round basins with turning arms
    basin(g, -1.12, -1.12, 0.94, 0.5); basin(g, 1.12, -1.12, 0.94, 1.2); basin(g, -1.12, 1.0, 0.94, 2.2);
    g.add(box(0.13, 0.1, 2.3, blue, 0, 0.02, -0.1), box(2.1, 0.1, 0.13, blue, 0, 0.02, -0.05));
    place(g, ribbon(1.4, 0.95, 2, blue), 1.2, 0.62);
    g.add(cylinder(0.27, 0.85, steel, 0.68, 0, 1.75, 24), cylinder(0.285, 0.07, blue, 0.68, 0.7, 1.75, 24), cylinder(0.27, 0.85, steel, 1.32, 0, 1.75, 24), cylinder(0.285, 0.07, blue, 1.32, 0.7, 1.75, 24));
    g.add(tree(1.95, 1.55), tree(1.95, 1.9));
  } else { // under a green roof, with a glass filter hall
    g.add(box(3.9, 0.5, 1.7, sand, 0, 0, -1.15), box(3.95, 0.07, 1.75, chalk, 0, 0.5, -1.15), box(3.75, 0.04, 1.55, lawn, 0, 0.56, -1.15));
    for (let i = 0; i < 5; i++) g.add(tree(i * 0.8 - 1.6, i % 2 ? -1.55 : -0.85, 0.6), cylinder(0.07, 0.17, steel, i * 0.8 - 1.2, 0.6, -1.2));
    g.add(box(2.2, 0.72, 0.95, glass, -0.85, 0, 0.45), box(2.3, 0.07, 1.05, chalk, -0.85, 0.72, 0.45));
    for (let i = 0; i <= 6; i++) g.add(box(0.04, 0.72, 0.99, chalk, -1.95 + i * 0.367, 0, 0.45));
    for (let i = 0; i < 4; i++) g.add(cylinder(0.2, 0.92, blue, 0.72 + i * 0.42, 0, 0.35, 22), cylinder(0.21, 0.05, chalk, 0.72 + i * 0.42, 0.78, 0.35, 22));
    g.add(box(1.75, 0.05, 0.07, steel, 1.35, 0.96, 0.35));
    pond(g, -0.4, 1.65, 3.1, 0.75);
    for (const x of [-1.4, -0.4, 0.6]) g.add(cylinder(0.025, 0.3, 0xd7eef6, x, 0.16, 1.65, 8), cylinder(0.09, 0.02, 0xd7eef6, x, 0.17, 1.65));
    canopy(g, -0.85, 1.05, 0.7, teal, 0.45);
    for (const z of [1.35, 1.8]) g.add(tree(1.8, z));
  }
  fence(g, 4.7, 4.7, 0.9);
};

const recycling: Builder = (g, v) => {
  if (!v) { // an open yard with a bay for each thing
    for (let i = 0; i < 4; i++) {
      const x = i * 0.86 - 1.29;
      g.add(box(0.07, 0.42, 0.95, sand, x - 0.43, 0, -1.2), box(0.86, 0.42, 0.07, sand, x, 0, -1.65));
      heap(g, x, -1.2, [blue, gold, green, copper][i]!, 0.33);
    }
    g.add(box(0.07, 0.42, 0.95, sand, 1.72, 0, -1.2));
    place(g, masonry(1.25, 0.72, 1, brick, chalk), -0.95, 0.45);
    place(g, gable(1.32, 0.78, green, brick), -0.95, 0.45, 0.44);
    for (const [i, c] of [blue, gold, green].entries()) skip(g, 0.35 + i * 0.52, 0.35, c);
    g.add(box(0.95, 0.03, 0.5, steel, 0.6, 0, 1.3), box(0.2, 0.4, 0.2, chalk, 1.35, 0, 1.3)); // the weighbridge
    for (const x of [-1.5, -1.1]) g.add(tree(x, 1.45));
  } else if (v === 1) { // a sorting hall fed by a belt
    g.add(box(2.35, 0.95, 1.35, chalk, 0.35, 0, -0.85), box(2.41, 0.2, 1.41, green, 0.35, 0.6, -0.85), box(2.45, 0.07, 1.45, slate, 0.35, 0.95, -0.85));
    vents(g, 1.02, -0.25, -0.9); vents(g, 1.02, 0.75, -0.9);
    const doors = group();
    bays(doors, 3, 0, green, 0.58);
    place(g, doors, 0.35, -0.13);
    const belt = group(box(1.25, 0.06, 0.24, slate), box(1.25, 0.05, 0.03, gold, 0, 0.05, 0.12), box(1.25, 0.05, 0.03, gold, 0, 0.05, -0.12));
    belt.position.set(-1.25, 0.42, -0.85);
    belt.rotation.z = 0.6;
    g.add(belt, box(0.05, 0.36, 0.2, steel, -1.25, 0, -0.85));
    heap(g, -1.62, -0.25, steel, 0.27);
    for (const [i, c] of [blue, gold, copper].entries()) bales(g, i * 0.68 - 1.3, 0.85, c);
    skip(g, 1.05, 0.95, blue); skip(g, 1.55, 0.95, gold);
    for (const x of [-1.4, -1, 1.5]) g.add(tree(x, 1.55));
  } else { // a hall under trees, its colours on the wall
    g.add(box(3.1, 0.82, 1.5, sand, 0, 0, -0.85), box(3.16, 0.08, 1.56, chalk, 0, 0.82, -0.85), box(2.95, 0.04, 1.35, lawn, 0, 0.89, -0.85));
    for (let i = 0; i < 9; i++) g.add(box(0.24, 0.6, 0.05, [blue, gold, green, copper, teal][i % 5]!, i * 0.34 - 1.36, 0.12, -0.09));
    for (const [x, z] of [[-1.15, -1.15], [-0.45, -0.6], [0.35, -1.15], [1.1, -0.65]] as const) g.add(tree(x, z, 0.93));
    const row = group();
    panels(row, 2, 0, 0, 0.55);
    place(g, row, 0, -0.85, 0.93);
    canopy(g, 0, 0.12, 1.1, teal, 0.6);
    for (const [i, c] of [blue, gold, green, copper].entries()) skip(g, i * 0.6 - 0.9, 0.95, c);
    for (const x of [-1.55, 1.55]) g.add(tree(x, 0.8), tree(x, 1.4));
  }
  fence(g, 3.75, 3.75, 0.9);
};

const substation: Builder = (g, v) => {
  if (!v) { // open to the sky
    for (const z of [-0.45, 0.2]) transformer(g, -0.4, z);
    pylon(g, 0.5, -0.45, 1.35);
    g.add(box(0.05, 0.75, 0.05, steel, 0.3, 0, 0.35), box(0.05, 0.75, 0.05, steel, 0.75, 0, 0.35), box(0.55, 0.05, 0.05, steel, 0.52, 0.72, 0.35));
    for (const s of [-1, 1]) wire(g, [0.5, 0.88, -0.45 + s * 0.28], [0.52, 0.74, 0.35]);
    fence(g, 1.75, 1.75, 0.5);
  } else if (v === 1) { // in a brick switch house
    place(g, masonry(1.2, 0.85, 2, brick, sand), 0, -0.3);
    place(g, gable(1.26, 0.9, slate, brick), 0, -0.3, 0.81);
    g.add(box(0.34, 0.2, 0.03, gold, 0.42, 0.45, 0.14));
    transformer(g, -0.42, 0.55, 0.8);
    g.add(tree(0.6, 0.6));
  } else { // behind a planted wall, with batteries
    for (const s of [-1, 1]) g.add(box(0.09, 0.5, 1.5, chalk, s * 0.75, 0, -0.05), box(0.12, 0.09, 1.5, lawn, s * 0.75, 0.5, -0.05));
    g.add(box(1.59, 0.5, 0.09, chalk, 0, 0, -0.8), box(1.59, 0.09, 0.12, lawn, 0, 0.5, -0.8));
    transformer(g, -0.33, -0.3, 0.95);
    for (const z of [-0.5, -0.12]) g.add(box(0.5, 0.4, 0.28, chalk, 0.33, 0, z), box(0.52, 0.06, 0.3, teal, 0.33, 0.28, z));
    mast(g, 0.5, 0.35, 0);
    g.add(tree(-0.55, 0.62), tree(0.1, 0.62));
  }
};

export const utilityBuilders = { power, waterworks, recycling, substation };
