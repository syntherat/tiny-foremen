// The taller buildings in the middle of a grown city (shared/city/towers.ts). Units are road cells;
// the street is on +z. Glass and brick by turns, set back as they rise, with a proper way in.
import type { Group } from 'three';
import { TOWERS, type Tower } from '../../shared/city/towers.ts';
import { place, ribbon } from './districts.ts';
import { MADE, box, cylinder } from './made.ts';
import { chalk, copper, glass, ink, lawn, plot, sand, slate, teal } from './scale.ts';
import { wallLamp } from './details.ts';
import { masonry, tree } from './styles.ts';

const brick = 0xa45642, clay = 0xc98a5e, steel = 0x99adba, aqua = 0x7fb0c4, jade = 0x408673;
const HEIGHT = { mid: [4, 5, 6, 7], high: [9, 11, 14, 16] }; // floors, by how much ground it has

function entrance(g: Group, z: number, w: number, color: number) {
  g.add(box(w + 0.3, 0.02, 0.3, 0xe7e3d6, 0, 0, z + 0.12, 0), box(w + 0.22, 0.09, 0.02, color, 0, 0.385, z + 0.17, 0), box(w * 0.7, 0.03, 0.024, 0xfff2b0, 0, 0.415, z + 0.172, 0)); // a step, and its name in lights
  for (const s of [-1, 1]) { g.add(cylinder(0.018, 0.34, chalk, s * (w / 2 + 0.07), 0, z + 0.15, 8)); wallLamp(g, s * (w / 2 + 0.12), z + 0.02, 0.24); }
  g.add(box(w + 0.1, 0.34, 0.05, color, 0, 0, z), box(w, 0.28, 0.06, glass, 0, 0.01, z), box(0.02, 0.28, 0.07, ink, 0, 0.01, z), box(w + 0.22, 0.045, 0.2, color, 0, 0.34, z + 0.08));
}

// What stands on a roof: a plant room, vents, and on the high ones a mast.
function rooftop(g: Group, w: number, d: number, y: number, z: number, mast: boolean) {
  const a = Math.min(0.62, w * 0.44), b = Math.min(0.5, d * 0.42);
  g.add(box(a, 0.2, b, chalk, 0, y, z), box(a + 0.06, 0.03, b + 0.06, slate, 0, y + 0.2, z), box(a * 0.5, 0.07, 0.02, ink, 0, y + 0.09, z + b / 2)); // slats
  if (mast) g.add(cylinder(0.018, 0.75, steel, 0, y + 0.23, z, 8), cylinder(0.03, 0.04, 0xc74337, 0, y + 0.97, z, 8));
}

function shaft(t: Tower, w: number, d: number, floors: number): Group {
  const glassy = (t.family === 'office') === (t.n === 0);
  if (glassy) return ribbon(w, d, floors, t.family === 'office' ? chalk : sand, t.family === 'office' ? glass : aqua);
  return masonry(w, d, floors, t.family === 'office' ? sand : t.n ? brick : clay, chalk, false);
}
const storeyOf = (t: Tower) => { const one = shaft(t, 0.7, 0.7, 1), three = shaft(t, 0.7, 0.7, 3); return (top(three) - top(one)) / 2; };
function top(g: Group): number { let y = 0; g.traverse(o => { const m = o as unknown as { geometry?: { computeBoundingBox(): void; boundingBox: { max: { y: number } } } }; if (m.geometry) { m.geometry.computeBoundingBox(); y = Math.max(y, o.position.y + m.geometry.boundingBox.max.y); } }); return y; }

export function tower(t: Tower): Group {
  const { w, d, step, family, n } = t, g = plot(w, d), high = step === 'high', cells = w * d;
  const floors = HEIGHT[step][cells <= 1 ? 0 : cells <= 2 ? 1 : cells <= 4 ? 2 : 3]!, storey = storeyOf(t);
  const front = 0.24, W = w - 0.2, D = d - 0.14 - front, z = -front / 2 + 0.02;
  // A wider foot, then the shaft, then (on the high ones) a set back top.
  const foot = cells <= 1 ? 1 : 2, cap = high ? Math.max(2, Math.round(floors * 0.22)) : 0, middle = floors - foot - cap;
  const inset = cells <= 2 ? 0.07 : 0.3, sw = W - inset, sd = D - inset, a = foot * storey + 0.03, b = a + middle * storey + 0.03;
  place(g, shaft(t, W, D, foot), 0, z);
  place(g, shaft(t, sw, sd, middle), 0, z - (cells > 2 ? 0.06 : 0), a);
  const cw = sw * 0.74, cd = sd * 0.74, back = z - (cells > 2 ? 0.06 : 0);
  if (cap) place(g, shaft(t, cw, cd, cap), 0, back, b);
  const y = (cap ? b + cap * storey : b) + 0.03;
  rooftop(g, cap ? cw : sw, cap ? cd : sd, y, back, high && n === 0);
  if (n === 0) for (const s of [-1, 1]) { // fins up the front corners
    g.add(box(0.05, middle * storey, 0.07, family === 'office' ? copper : teal, s * (sw / 2 + 0.015), a, back + sd / 2));
  }
  if (family === 'office' && n === 1 || family === 'flats' && n === 1) { // stone at the foot, up the corners and under each step
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.1, middle * storey, 0.1, chalk, sx * (sw / 2 - 0.02), a, back + sz * (sd / 2 - 0.02), 0));
    for (const s of [-1, 1]) g.add(box(W + 0.05, 0.05, 0.03, chalk, 0, storey - 0.03, z + s * D / 2, 0), box(0.03, 0.05, D, chalk, s * W / 2, storey - 0.03, z, 0));
    for (let i = 0, k = Math.max(3, Math.round(sw / 0.2)); i <= k; i++) g.add(box(0.045, 0.07, 0.05, chalk, (i / k - 0.5) * (sw - 0.1), b - 0.1, back + sd / 2 + 0.03, 0)); // brackets
  }
  if (family === 'flats') { // balconies up the front, under each floor
    const bays = Math.max(1, Math.round(sw / 0.9));
    for (let f = 0; f < middle; f++) for (let i = 0; i < bays; i++) {
      const x = sw * ((i + 0.5) / bays - 0.5), bw = Math.min(0.46, sw / bays * 0.62), by = a + f * storey + 0.02;
      g.add(box(bw, 0.03, 0.13, chalk, x, by, back + sd / 2 + 0.06), box(bw, 0.1, 0.012, n ? ink : jade, x, by + 0.03, back + sd / 2 + 0.118));
    }
  }
  if (cells > 2) { // a garden on the foot's roof
    for (const s of [-1, 1]) g.add(box(0.1, 0.03, D - 0.2, lawn, s * (W / 2 - 0.08), a, z));
  }
  entrance(g, z + D / 2 + 0.01, Math.min(0.34, W * 0.4), family === 'office' ? teal : copper);
  const edge = d / 2 - 0.14;
  if (w > 1) for (const s of [-1, 1]) g.add(tree(s * (w / 2 - 0.2), edge));
  else g.add(box(0.14, 0.07, 0.1, sand, w / 2 - 0.16, 0, edge), box(0.12, 0.09, 0.08, jade, w / 2 - 0.16, 0.05, edge));
  return g;
}

for (const t of TOWERS) MADE[t.id] = () => tower(t);
