// Approved compact geometry. Units and floor heights follow the gallery.
import { Box3, type Group } from 'three';
import { MADE, box, cylinder } from './made.ts';
import { plot, chalk, sand, slate, ink, glass, teal, copper, lawn } from './scale.ts';
import { tree, masonry } from './styles.ts';
import { place, ribbon, gable, bays, panels } from './districts.ts';
import { compact } from '../../shared/city/compact.ts';

const brick = 0xa45642, gold = 0xf2ac3e, red = 0xc74337, jade = 0x408673, steel = 0x99adba;

function entry(g: Group, x: number, z: number, color: number) {
  g.add(box(0.27, 0.32, 0.05, color, x, 0, z), box(0.19, 0.26, 0.06, glass, x, 0.02, z),
    box(0.02, 0.26, 0.07, ink, x, 0.02, z), box(0.39, 0.045, 0.18, color, x, 0.31, z+0.075));
}

function planter(g: Group, x: number, z: number, y: number, w: number) {
  g.add(box(w, 0.085, 0.14, sand, x, y, z), box(w-0.03, 0.095, 0.12, jade, x, y+0.075, z));
}

function shop(g: Group, w: number, d: number, z: number, paint: number) {
  const front = z+d/2;
  g.add(box(w, 0.4, d, ink, 0, 0, z), box(w+0.045, 0.055, d+0.045, chalk, 0, 0.4, z));
  for (const s of [-1, 1]) {
    g.add(box(0.055, 0.4, d+0.025, sand, s*(w/2-0.03), 0, z),
      box(0.025, 0.25, d-0.12, glass, s*w/2, 0.06, z));
  }
  for (let i=0;i<9;i++) {
    const x = (i-4)*w/9;
    g.add(box(w/9, 0.05, 0.22, i%2 ? chalk : paint, x, 0.325, front+0.1),
      box(w/9, 0.08, 0.035, i%2 ? chalk : paint, x, 0.27, front+0.19));
  }
  entry(g, 0, front, paint);
}

function shed(g: Group, w: number, d: number, front: number, wall: number) {
  const z = front-d/2;
  g.add(box(w, 0.74, d, wall, 0, 0, z), box(w+0.04, 0.055, d+0.04, slate, 0, 0.72, z));
  for (const s of [-1, 1]) {
    g.add(box(0.03, 0.18, d-0.14, ink, s*w/2, 0.42, z));
    for (let i=1;i<d/0.24;i++) g.add(box(0.05, 0.69, 0.035, wall, s*w/2, 0, front-i*0.24));
    g.add(box(w*0.32, 0.19, 0.03, glass, s*w*0.23, 0.38, front-d));
  }
}

const builders: Record<typeof compact[number][1][number][0], (g: Group) => void> = {
  ledger(g) {
    place(g, masonry(0.76, 0.62, 2, brick, sand), 0, -0.1);
    place(g, masonry(0.58, 0.44, 1, sand, chalk, false), 0, -0.16, 0.83);
    g.add(box(0.44, 0.06, 0.36, teal, 0, 1.29, -0.16));
    for (const s of [-1, 1]) g.add(box(0.05, 0.74, 0.05, sand, s*0.36, 0, 0.22));
    entry(g, 0, 0.25, teal);
    planter(g, 0.32, 0.38, 0, 0.23);
  },
  fin(g) {
    place(g, ribbon(0.73, 1.38, 4), 0, -0.16);
    for (const s of [-1, 1]) for (let i=0;i<5;i++)
      g.add(box(0.09, 1.72, 0.05, copper, s*0.4, 0, 0.49-i*0.305));
    g.add(box(0.46, 0.28, 0.51, slate, 0, 1.63, -0.48));
    panels(g, 1, 0.19, 1.63, 0.54);
    entry(g, 0, 0.56, copper);
    g.add(tree(-0.33, 0.79));
    planter(g, 0.34, 0.68, 0, 0.22);
  },
  grove(g) {
    for (let i=0;i<3;i++) {
      const w = 1.65-i*0.34, d = 1.42-i*0.31, y = i*0.83;
      place(g, ribbon(w, d, 2, chalk, teal), -i*0.135, -0.16-i*0.12, y);
      g.add(box(w-0.06, 0.025, d-0.06, lawn, -i*0.135, y+0.83, -0.16-i*0.12));
      for (let j=0;j<3;j++) g.add(tree(0.66-i*0.305, -0.65+j*0.3, y+0.855));
      planter(g, -0.32, 0.41-i*0.275, y+0.855, 0.75);
    }
    entry(g, 0, 0.58, jade);
    g.add(tree(-0.72, 0.76), tree(0.72, 0.76));
  },
  lane(g) {
    shed(g, 0.77, 0.54, 0.1, steel);
    bays(g, 1, 0.1, red, 0.52);
    g.add(box(0.86, 0.06, 0.19, red, 0, 0.7, 0.17), box(0.39, 0.18, 0.16, chalk, 0, 0.775, -0.13));
    for (const s of [-1, 1]) g.add(box(0.032, 0.012, 0.26, gold, s*0.29, 0.005, 0.34));
    for (let j=-1;j<=1;j++) g.add(box(0.065, 0.09, 0.02, red, j*0.095, 0.82, -0.045));
  },
  kiln(g) {
    shed(g, 0.78, 1.19, 0.51, brick);
    bays(g, 1, 0.51, teal, 0.56);
    place(g, gable(0.81, 1.19, slate, brick), 0, -0.085, 0.775);
    g.add(cylinder(0.102, 1.29, brick, 0.29, 0, -0.82), cylinder(0.12, 0.08, sand, 0.29, 1.28, -0.82),
      cylinder(0.074, 0.018, ink, 0.29, 1.36, -0.82));
    for (const z of [-0.34, 0.14]) g.add(box(0.22, 0.105, 0.29, glass, 0, 0.94, z));
    for (const x of [-0.34, 0.34]) g.add(cylinder(0.032, 0.21, gold, x, 0, 0.69));
  },
  fold(g) {
    shed(g, 1.65, 1.17, 0.35, slate);
    bays(g, 2, 0.35, gold, 0.56);
    for (let i=-1;i<=1;i++) {
      const x = i*0.55;
      g.add(box(0.49, 0.18, 1.14, glass, x, 0.775, -0.235));
      const blade = box(0.55, 0.055, 1.22, steel, x, 0.956, -0.235);
      blade.rotation.z = 0.31;
      g.add(blade);
    }
    for (const x of [-0.76, 0, 0.76]) g.add(box(0.045, 0.012, 0.48, chalk, x, 0.002, 0.71));
    for (const x of [-0.8, 0.8]) g.add(cylinder(0.065, 1.22, steel, x, 0, -0.87), cylinder(0.085, 0.07, red, x, 1.19, -0.87));
  },
  loft(g) {
    shop(g, 0.76, 0.61, -0.12, red);
    place(g, masonry(0.72, 0.57, 1, sand, brick, false), 0, -0.12, 0.455);
    place(g, gable(0.74, 0.59, teal, sand), 0, -0.12, 0.91);
    g.add(box(0.115, 0.37, 0.14, brick, 0.24, 0.91, -0.24));
    planter(g, -0.31, 0.37, 0, 0.19);
  },
  balcony(g) {
    shop(g, 0.79, 1.35, -0.13, teal);
    for (let i=0;i<3;i++) {
      const y=0.455+i*0.41;
      g.add(box(0.73, 0.4, 1.18, sand, 0, y, -0.2), box(0.76, 0.23, 1.03, glass, 0, y+0.07, -0.2),
        box(0.59, 0.3, 0.05, ink, 0, y+0.04, 0.39), box(0.88, 0.05, 1.54, chalk, 0, y, -0.055));
      for (const x of [-0.36, 0.36]) g.add(box(0.04, 0.4, 0.04, teal, x, y, 0.68));
      planter(g, 0, 0.626, y+0.05, 0.67);
    }
    g.add(box(0.87, 0.07, 1.59, chalk, 0, 1.685, -0.065));
    panels(g, 1, -0.14, 1.755, 1.06);
    g.add(tree(-0.34, 0.858));
  },
  court(g) {
    shop(g, 1.64, 0.88, -0.41, gold);
    place(g, masonry(1.53, 0.8, 3, brick, sand, false), 0, -0.41, 0.455);
    for (const s of [-1, 1]) {
      place(g, ribbon(0.46, 0.81, 2, teal), s*0.61, 0.47);
      g.add(box(0.5, 0.06, 0.84, teal, s*0.61, 0.83, 0.47));
      g.add(box(0.24, 0.31, 0.045, gold, s*0.61, 0, 0.9));
      g.add(tree(s*0.23, 0.54));
    }
    g.add(box(0.86, 0.22, 0.45, teal, 0, 1.655, -0.4));
    for (let i=-2;i<=2;i++) g.add(box(0.32, 0.012, 0.09, chalk, 0, 0.004, 0.62+i*0.15));
  },
};

for (const [, row] of compact) for (const [key, , w, d] of row) {
  const id = 'compact-' + key;
  if (id in MADE) throw Error('Duplicate model ' + key);
  MADE[id] = () => {
    const g = plot(w, d);
    builders[key](g);
    const { min, max } = new Box3().setFromObject(g, true);
    if (Math.max(-min.x, max.x)>w/2+0.0001 || Math.max(-min.z, max.z)>d/2+0.0001)
      throw Error(key + ' exceeds its footprint');
    return g;
  };
}
