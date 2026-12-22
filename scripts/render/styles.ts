// Alternative silhouettes for the scale study. These are only registered on the review page.
import { box, cylinder, group, MADE } from './made.ts';
import { plot, vents, chalk, sand, slate, ink, glass, teal, copper, lawn } from './scale.ts';

const brick = 0x9f4c3d, gold = 0xe5a444, jade = 0x408673;
const floor = 0.37;

function tree(x: number, z: number, y = 0) {
  return group(cylinder(0.024, 0.28, 0x835e42, x, y, z), cylinder(0.12, 0.26, 0x43835b, x, y + 0.18, z, 8),
    cylinder(0.086, 0.07, 0x80b45b, x, y + 0.44, z, 8));
}

// Recessed windows on all four walls, with a heavier horizontal cornice.
function masonry(w: number, d: number, n: number, wall: number, trim = chalk, streetEntry = true) {
  const g = group(box(w, floor * n, d, wall), box(w + 0.07, 0.07, d + 0.07, trim, 0, n * floor),
    box(w - 0.12, 0.02, d - 0.12, slate, 0, n * floor + 0.07));
  for (let i = 0; i < n; i++) {
    for (const side of [-1, 1]) {
      const count = Math.round(w / 0.35), depth = Math.round(d / 0.35);
      for (let j = 0; j < count; j++) {
        const x = w * ((j + 0.5) / count - 0.5);
        g.add(box(0.19, 0.235, 0.025, ink, x, floor * i + 0.06, side * d / 2),
          box(0.21, 0.027, 0.055, trim, x, floor * i + 0.05, side * d / 2));
      }
      for (let j = 0; j < depth; j++) g.add(box(0.025, 0.235, 0.19, ink, side * w / 2, floor * i + 0.06, d * ((j + 0.5) / depth - 0.5)));
    }
  }
  if (streetEntry) g.add(box(0.34, 0.33, 0.05, teal, 0, 0, d / 2), box(0.46, 0.045, 0.17, trim, 0, 0.32, d / 2 + 0.08));
  return g;
}

function shop(style: 'bakery' | 'market' | 'diner') {
  const bakery = style === 'bakery', diner = style === 'diner';
  const g = plot(2, bakery ? 1 : 2);
  if (bakery) {
    g.add(masonry(1.72, 0.61, 2, brick, sand));
    for (let i = -5; i <= 5; i++) {
      const awning = box(0.149, 0.055, 0.19, i % 2 ? chalk : copper, i * 0.149, 0.32, 0.39);
      awning.rotation.x = 0.21;
      g.add(awning);
    }
  } else {
    const trim = diner ? 0xd94331 : teal;
    g.add(box(1.66, 0.13, 1.22, trim), box(1.66, 0.33, 1.22, glass, 0, 0.13),
      box(1.8, 0.094, 1.41, chalk, 0, 0.46), box(1.83, 0.048, 1.47, trim, 0, 0.55),
      box(0.29, 0.41, 0.04, ink, 0, 0, 0.61));
    for (let i = -3; i <= 3; i++) g.add(box(0.035, 0.36, 1.24, chalk, 0.25 * i, 0.12));
    if (diner) {
      g.add(cylinder(0.035, 1.1, slate, 0.8, 0, 0.8), box(0.57, 0.24, 0.08, trim, 0.8, 0.98, 0.8),
        box(0.45, 0.085, 0.09, 0xffdd7d, 0.8, 1.06, 0.8));
    } else {
      for (const x of [-0.48, 0.48]) g.add(box(0.55, 0.065, 0.95, slate, x, 0.59));
      g.add(tree(-0.8, 0.8), tree(0.8, 0.8));
    }
  }
  return g;
}

function terrace(n: number, w: number, d: number) {
  const g = plot(w, d);
  for (let i = 0; i < n; i++) {
    const x = i % 4 < 2 ? -0.19 : 0.19, y = i * floor;
    const a = w - 0.93, b = d - 0.78;
    g.add(box(a, floor, b, i % 3 ? 0x417382 : teal, x, y),
      box(a + 0.34, 0.075, b + 0.36, chalk, x, y + 0.30),
      box(0.36, 0.31, b + 0.01, 0xa46c46, x - 0.25, y));
    for (const side of [-1, 1]) {
      g.add(box(a * 0.42, 0.08, 0.14, lawn, x + side * a / 4, y + floor, b / 2 + 0.09));
      for (let k = -1; k <= 1; k++) g.add(box(0.04, 0.31, 0.05, slate, x + side * a / 2, y, k * b / 3));
    }
  }
  g.add(box(w - 1.25, 0.03, d - 1, lawn, 0, floor * n), tree(-0.28, 0, floor * n), tree(0.3, 0.21, floor * n));
  g.add(box(0.56, 0.31, 0.09, ink, 0, 0, (d - 0.78) / 2), box(0.72, 0.055, 0.32, gold, 0, 0.31, (d - 0.78) / 2 + 0.12));
  return g;
}

function offices(curved: boolean) {
  const g = plot(4, 3);
  if (curved) {
    for (let i = -4; i <= 4; i++) {
      const bay = group(), angle = i * 0.162;
      for (let j = 0; j < 8; j++) {
        bay.add(box(0.46, floor, 1.18, 0x418682, 0, j * floor, -2.05),
          box(0.47, 0.07, 1.36, chalk, 0, j * floor + 0.309, -2.05));
      }
      bay.add(box(0.056, 3, 1.37, 0xae7151, 0, 0, -2.05));
      bay.rotation.y = angle;
      bay.position.z = 1.74;
      g.add(bay);
    }
    g.add(box(1.21, 0.34, 0.38, ink, 0, 0, 0.42), box(1.32, 0.07, 0.54, copper, 0, 0.34, 0.43));
    for (const side of [-1, 1]) g.add(tree(1.25 * side, 1.01));
  } else {
    const back = masonry(3.52, 1.09, 7, brick, sand);
    back.position.z = -0.74;
    g.add(back);
    vents(back, 7 * floor + 0.09, 0.45, 0);
    for (const side of [-1, 1]) {
      const wing = masonry(0.93, 1.31, 4, brick, sand);
      wing.position.set(side * 1.295, 0, 0.48);
      g.add(wing, tree(0.53 * side, 0.86));
    }
    g.add(cylinder(0.38, 0.06, chalk, 0, 0, 0.58), cylinder(0.31, 0.07, glass, 0, 0, 0.58));
  }
  return g;
}

function drum(n: number, cells: number, twist = false) {
  const g = plot(cells, cells);
  const r = cells * 0.38;
  for (let i = 0; i < n; i++) {
    const y = i * floor;
    if (twist) {
      const slab = group(box(2.14, floor, 1.58, 0x337a82), box(2.36, 0.066, 1.83, chalk, 0, floor - 0.06));
      for (let j = -3; j <= 3; j++) slab.add(box(0.036, 0.31, 1.6, ink, j * 0.28));
      slab.rotation.y = i * 0.088;
      slab.position.y = y;
      g.add(slab);
    } else {
      g.add(cylinder(r, floor, i % 4 ? 0x497697 : 0x376281, 0, y, 0, 32),
        cylinder(r + 0.08, 0.055, chalk, 0, y + 0.32, 0, 32));
    }
  }
  if (!twist) for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    g.add(cylinder(0.023, n * floor, slate, Math.cos(a) * r, 0, Math.sin(a) * r, 6));
  }
  g.add(box(0.68, 0.36, 0.21, ink, 0, 0, twist ? 0.82 : r), box(0.9, 0.06, 0.44, copper, 0, 0.36, twist ? 0.86 : r));
  g.add(cylinder(r * 0.48, 0.18, slate, 0, n * floor), cylinder(r * 0.38, 0.11, teal, 0, n * floor + 0.18));
  return g;
}

function twins() {
  const g = plot(5, 3);
  g.add(masonry(4.43, 2.26, 2, slate, sand));
  for (const side of [-1, 1]) {
    const x = side * 1.31, n = side > 0 ? 22 : 26;
    for (let i = 2; i < n; i++) {
      g.add(box(1.49, floor, 1.72, 0x31506b, x, floor * i),
        box(1.53, 0.055, 1.75, 0x7595ab, x, floor * i + 0.31));
    }
    for (const j of [-1, 1]) for (const k of [-1, 1]) {
      g.add(box(0.095, (n - 2) * floor + 0.32, 0.095, gold, x + j * 0.74, floor * 2, k * 0.85));
    }
    g.add(box(1.52, 0.16, 1.76, slate, x, floor * n));
    vents(g, floor * n + 0.16, x - 0.38, 0);
  }
  for (const i of [9, 18]) g.add(box(1.21, 0.44, 0.66, glass, 0, i * floor), box(1.24, 0.09, 0.72, gold, 0, i * floor + 0.44));
  return g;
}

function campus(local: boolean) {
  const g = plot(local ? 4 : 5, 3);
  for (const side of [-1, 1]) {
    const stage = masonry(local ? 1.5 : 1.85, 1.96, 3, local ? brick : slate);
    stage.position.x = side * (local ? 0.95 : 1.17);
    g.add(stage);
    if (local) {
      for (const x of [-0.5, 0, 0.5]) {
        const roof = box(0.53, 0.06, 1.96, 0x759ab0, x, 1.31);
        roof.rotation.z = 0.36;
        stage.add(roof);
      }
    } else vents(stage, 1.21, -0.34, -0.4);
    g.add(tree(stage.position.x + 0.5, 1.23));
  }
  if (local) g.add(cylinder(0.14, 2.36, brick, -1.68, 0, -1.21), cylinder(0.18, 0.1, sand, -1.68, 2.35, -1.21));
  else g.add(box(4.69, 0.12, 0.58, gold, 0, 0.66, 1.12), box(0.75, 0.64, 0.56, glass, 0, 0, 0.97));
  return g;
}

function hall(round: boolean) {
  const g = plot(6, 4);
  g.add(box(5.42, 1.26, 3.34, round ? ink : brick), box(5.62, 0.15, 3.45, sand, 0, 1.21));
  for (const side of [-1, 1]) {
    for (let j = -8; j <= 8; j++) g.add(box(0.12, 1.24, 0.17, round ? jade : sand, j * 0.3, 0, side * 1.67));
    g.add(box(2.25, 0.57, 0.18, glass, 0, 0, side * 1.78), box(2.48, 0.09, 0.41, round ? jade : sand, 0, 0.57, side * 1.78));
  }
  if (round) {
    for (let j = -11; j <= 11; j++) g.add(box(0.25, 0.33 + Math.cos(j * 0.41) * 0.24, 3.63, j % 3 ? chalk : jade, j * 0.248, 1.33));
  } else {
    for (let j = 0; j < 7; j++) g.add(box(5.46, 0.09, 3.4 - j * 0.41, slate, 0, 1.36 + j * 0.085));
    for (const x of [-2.56, 2.56]) for (const z of [-1.55, 1.55]) g.add(masonryPier(x, z));
  }
  return g;
}

function masonryPier(x: number, z: number) {
  return group(box(0.45, 1.94, 0.45, brick, x, 0, z), box(0.53, 0.14, 0.53, sand, x, 1.94, z));
}

Object.assign(MADE, {
  longPlot: () => plot(2, 1, true), broadPlot: () => plot(3, 2, true),
  bakery: () => shop('bakery'), market: () => shop('market'), diner: () => shop('diner'),
  tenement: () => group(plot(3, 2), masonry(2.6, 1.53, 5, sand, brick)),
  gardenFlats: () => terrace(7, 2, 3), courtOffice: () => offices(false),
  crescent: () => offices(true), roundTower: () => drum(16, 3), gardenTower: () => terrace(17, 3, 3),
  twins, twist: () => drum(28, 4, true), mill: () => campus(true), broadcast: () => campus(false),
  fieldHouse: () => hall(false), wave: () => hall(true),
});

function sportsGround(oval: boolean) {
  const g = plot(oval ? 9 : 7, oval ? 7 : 5);
  g.add(box(5.2, 0.08, 3.08, 0x569551), box(0.04, 0.01, 2.8, chalk, 0, 0.08),
    cylinder(0.47, 0.01, chalk, 0, 0.08, 0, 36), cylinder(0.43, 0.02, 0x569551, 0, 0.08, 0, 36));
  for (const side of [-1, 1]) {
    g.add(box(4.85, 0.02, 0.04, chalk, 0, 0.08, 1.38 * side), box(0.04, 0.02, 2.8, chalk, 2.4 * side, 0.08),
      box(0.15, 0.29, 0.83, chalk, side * 2.51, 0.08), box(0.04, 0.02, 1.33, chalk, side * 1.83, 0.08));
    for (const z of [-0.65, 0.65]) g.add(box(0.57, 0.02, 0.04, chalk, side * 2.12, 0.08, z));
  }
  if (oval) {
    g.add(cylinder(2.4, 0.04, 0x478353, 0, 0, 0, 64));
    const bowl = group();
    for (let i = 0; i < 64; i++) {
      const a = i * Math.PI / 32, entry = i % 8 === 0;
      const section = group();
      for (let j = 0; j < 7; j++) {
        const r = 2.37 + 0.127 * j;
        section.add(box(r * 0.1, 0.23 + j * 0.16, 0.135, entry ? slate : j === 3 ? chalk : teal, 0, 0, r));
      }
      section.add(box(0.331, 1.42, 0.12, entry ? ink : glass, 0, 0, 3.24),
        box(0.061, 1.55, 0.19, chalk, 0, 0, 3.32),
        box(0.35, 0.1, 0.72, i % 4 ? chalk : 0xb3d8d5, 0, 1.5 + 0.14 * Math.cos(4 * a), 3.03));
      section.rotation.y = a;
      bowl.add(section);
    }
    bowl.scale.x = 1.3;
    g.add(bowl);
  } else {
    for (const side of [-1, 1]) {
      for (let j = 0; j < 6; j++) g.add(box(5.88, 0.2 + 0.13 * j, 0.139, j % 3 ? copper : sand, 0, 0, side * (1.61 + 0.133 * j)));
      for (let i = -5; i <= 5; i++) g.add(box(0.09, 1.25, 0.11, ink, 0.55 * i, 0, side * 2.38));
      g.add(box(6.02, 0.1, 0.78, slate, 0, 1.25, side * 2.05));
    }
    g.add(box(0.1, 0.75, 1.46, ink, -3.16, 0.58));
    for (const z of [-0.56, 0.56]) g.add(box(0.07, 0.62, 0.07, slate, -3.16, 0, z));
  }
  return g;
}

Object.assign(MADE, { oval: () => sportsGround(true), stands: () => sportsGround(false) });

export { tree, masonry };
