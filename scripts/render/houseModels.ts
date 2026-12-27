// The houses and villas of the cities, all our own (before 2026-12-27 they came from a free kit). Six designs, each with a few looks,
// so a street isn't one house over and over: which one a house has is in shared/city/houseLooks.ts.
// One unit is a road cell; the street is on +z. Doors stay where the paths of the city lead (shared/city/doorways.ts).
import { planted } from './trees.ts';
import type { Group, Object3D } from 'three';
import { box, cylinder, group, MADE } from './made.ts';
import { chalk, glass, plot, teal } from './scale.ts';
import { bush, chimney, DARK, gabled, gableWall, GOLD, hipped, LEAF, LEAF2, pane, solar, STONE, wallLamp } from './details.ts';
import { HOUSE_LOOKS } from '../../shared/city/houseLooks.ts';
import { BOARDS, BRICK, of } from './surfaces.ts';

const RED = 0xc74337, BRICK_RED = 0xad5a45, NAVY = 0x33485e, JADE = 0x408673;
type Paint = { wall: number; made?: number; low?: number; lowMade?: number; roof: number; door: number; shutter?: number; trim?: number; brick?: number };
const PAINTS = {
  brick: { wall: BRICK_RED, made: BRICK, roof: 0xe08a55, door: teal, shutter: NAVY },
  white: { wall: 0xf3eedf, made: BOARDS, low: 0xe9dfca, roof: 0x44a673, door: RED, shutter: JADE },
  cream: { wall: 0xecd9b4, low: BRICK_RED, lowMade: BRICK, roof: 0xa8553f, door: 0x345587, shutter: 0x7e5738 },
  blue: { wall: 0x9dbccb, made: BOARDS, low: 0xd8d3c6, roof: 0x5b6b80, door: GOLD, shutter: chalk },
  sage: { wall: 0xb9c9a3, made: BOARDS, low: 0xe5decb, roof: 0x8a5d49, door: 0x7e3d33, shutter: 0x55705a },
  clay: { wall: 0xc98a5e, made: BRICK, roof: 0x4d5f73, door: chalk, shutter: 0x38536b },
  sun: { wall: 0xe9c37a, low: 0xf0e6d0, roof: 0xc9674a, door: teal, shutter: 0x38717a },
  grey: { wall: 0xb7bcc4, made: BOARDS, low: 0x7f8b99, lowMade: BRICK, roof: 0x3f4a59, door: 0xca6745, shutter: 0x566577 },
} satisfies Record<string, Paint>;
export type PaintName = keyof typeof PAINTS;

type Body = { x?: number; z: number; w: number; d: number; floors: number; roof: 'front' | 'side' | 'hip'; rise?: number }; // z: its middle; front: the gable looks at the street
const FLOOR = 0.255, FOOT = 0.035;
export const topOf = (floors: number) => FOOT + floors * FLOOR;

function walls(g: Group, b: Body, p: Paint): void {
  const { x = 0, z, w, d, floors, roof } = b, h = floors * FLOOR, trim = p.trim ?? chalk, top = FOOT + h, made = (kind: number | undefined, o: Object3D) => kind ? of(kind, o) : o;
  g.add(box(w + 0.045, FOOT, d + 0.045, STONE, x, 0, z, 0), made(p.made, box(w, h, d, p.wall, x, FOOT, z, 0)));
  if (p.low !== undefined && floors > 1) g.add(made(p.lowMade, box(w + 0.01, FLOOR - 0.01, d + 0.01, p.low, x, FOOT, z, 0)));
  if (floors > 1) g.add(box(w + 0.028, 0.02, d + 0.028, trim, x, FOOT + FLOOR - 0.01, z, 0));
  for (const i of [-1, 1]) for (const j of [-1, 1]) g.add(box(0.032, h - (roof === 'hip' ? 0.05 : 0), 0.032, trim, x + i * (w / 2 - 0.006), FOOT, z + j * (d / 2 - 0.006), 0));
  const rise = b.rise ?? (roof === 'hip' ? 0.2 : (roof === 'front' ? w : d) * 0.44), along = roof === 'front' ? d : w, across = roof === 'front' ? w : d;
  const cover = roof === 'hip' ? hipped(w, d, rise, p.roof, trim) : gabled(along, across, rise, p.roof, made(p.made, gableWall(along, across, rise, p.wall)), trim);
  if (roof === 'front') cover.rotation.y = Math.PI / 2;
  cover.position.set(x, top, z); g.add(cover);
  if (roof === 'front') { // a round window under the ridge
    const eye = group(cylinder(0.05, 0.018, trim, 0, 0, 0, 14), cylinder(0.038, 0.024, glass, 0, 0, 0, 14)); eye.rotation.x = Math.PI / 2; eye.position.set(x, top + rise * 0.36, z + d / 2 - 0.004); g.add(eye);
  }
}
// Windows of one wall, evenly. skip: the places where something else is, along the wall.
function windows(g: Group, b: Body, p: Paint, way: number, floor: number, n: number, skip: readonly number[] = [], w = 0.09, h = 0.115): void {
  const { x = 0, z } = b, long = way % 2 ? b.d : b.w, y = FOOT + floor * FLOOR + 0.075;
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) / n - 0.5) * (long - 0.04); if (skip.some(s => Math.abs(s - (way % 2 ? u : x + u)) < 0.115)) continue;
    const at = way % 2 ? [x + (way === 1 ? 1 : -1) * b.w / 2, z + u] : [x + u, z + (way ? -1 : 1) * b.d / 2];
    pane(g, at[0]!, y, at[1]!, way, w, h, floor || b.floors === 1 ? p.shutter : undefined, p.trim);
  }
}
function door(g: Group, p: Paint, x: number, f: number, porch: 'small' | 'none' = 'small'): void {
  g.add(box(0.125, 0.205, 0.02, p.trim ?? chalk, x, FOOT, f + 0.003, 0), box(0.095, 0.185, 0.026, p.door, x, FOOT, f + 0.005, 0), box(0.05, 0.045, 0.03, glass, x, FOOT + 0.12, f + 0.005, 0), box(0.012, 0.014, 0.036, GOLD, x + 0.032, FOOT + 0.085, f + 0.006, 0), box(0.18, 0.028, 0.1, STONE, x, 0, f + 0.055, 0));
  wallLamp(g, x + 0.085, f + 0.012, 0.165);
  if (porch === 'none') return;
  const top = box(0.22, 0.018, 0.14, p.roof, x, 0.262, f + 0.062, 0); top.rotation.x = 0.22; g.add(top);
  for (const s of [-1, 1]) g.add(box(0.015, 0.225, 0.015, p.trim ?? chalk, x + s * 0.09, 0.028, f + 0.11, 0));
}
// A porch along the front, with posts and a rail.
function veranda(g: Group, p: Paint, x0: number, x1: number, f: number, gap: number, deep = 0.13): void {
  const w = x1 - x0, x = (x0 + x1) / 2, trim = p.trim ?? chalk, n = Math.max(2, Math.round(w / 0.2));
  g.add(box(w, FOOT, deep, 0xb58a60, x, 0, f + deep / 2, 0));
  const top = box(w + 0.05, 0.02, deep + 0.05, p.roof, x, 0.268, f + deep / 2 + 0.005, 0); top.rotation.x = 0.2; g.add(top);
  for (let i = 0; i <= n; i++) g.add(box(0.017, 0.225, 0.017, trim, x0 + 0.012 + i * (w - 0.024) / n, FOOT, f + deep - 0.012, 0));
  for (let i = 0; i < n; i++) { const u = x0 + (i + 0.5) * w / n; if (Math.abs(u - gap) > w / n * 0.62) g.add(box(w / n, 0.012, 0.01, trim, u, FOOT + 0.075, f + deep - 0.012, 0), box(w / n, 0.01, 0.01, trim, u, FOOT + 0.03, f + deep - 0.012, 0)); }
}
// y: where the big roof is at its front.
function dormer(g: Group, p: Paint, x: number, y: number, z: number, w = 0.15): void {
  const h = 0.12, d = 0.22, top = gabled(d, w, w * 0.42, p.roof, gableWall(d, w, w * 0.42, p.wall), p.trim ?? chalk, 0.022, 0.6);
  g.add(box(w, h, d, p.wall, x, y, z - d / 2, 0)); top.rotation.y = Math.PI / 2; top.position.set(x, y + h, z - d / 2); g.add(top);
  pane(g, x, y + 0.022, z, 0, w * 0.55, 0.08, undefined, p.trim);
}
function bay(g: Group, p: Paint, x: number, f: number, w = 0.19): void { // a window that stands out from the wall
  g.add(box(w, 0.06, 0.07, p.low ?? p.wall, x, FOOT, f + 0.035, 0), box(w - 0.016, 0.115, 0.06, glass, x, FOOT + 0.06, f + 0.03, 0), box(w + 0.02, 0.022, 0.09, p.roof, x, FOOT + 0.175, f + 0.035, 0));
  for (const s of [-1, 0, 1]) g.add(box(0.016, 0.115, 0.066, p.trim ?? chalk, x + s * (w / 2 - 0.012), FOOT + 0.06, f + 0.032, 0));
}
function garage(g: Group, p: Paint, x: number, f: number, w = 0.3): void {
  g.add(box(w + 0.03, 0.215, 0.016, p.trim ?? chalk, x, 0, f + 0.002, 0), box(w, 0.2, 0.022, 0xe4e0d4, x, 0, f + 0.004, 0));
  for (let i = 1; i < 4; i++) g.add(box(w, 0.006, 0.026, 0xb9b5aa, x, i * 0.05, f + 0.005, 0));
}

// ---------- the garden ----------

const hues = [GOLD, 0xe0604f, chalk, 0xd77fb0];
function path(g: Group, x: number, from: number, to: number, w = 0.115): void { for (let z = from + 0.03; z < to - 0.03; z += 0.075) g.add(box(w, 0.01, 0.058, STONE, x, 0, z, 0)); }
function flowers(g: Group, x0: number, x1: number, z: number): void { for (let x = x0, i = 0; x < x1; x += 0.042, i++) { bush(g, x, z, 0.025, 0, LEAF, 0); bush(g, x + 0.006, z + 0.012, 0.014, 0.028, hues[i % 4]!, 0); } }
function pickets(g: Group, x0: number, x1: number, z: number, gaps: readonly (readonly [number, number])[]): void { // gaps: middle, half as wide
  const open = (x: number) => gaps.some(([m, h]) => Math.abs(x - m) < h); let from = x0;
  for (let x = x0; x <= x1 + 1e-6; x += 0.05) if (!open(x)) g.add(box(0.019, 0.08, 0.01, chalk, x, 0, z, 0));
  for (const [m, h] of [...gaps].sort((a, b) => a[0] - b[0])) { if (m - h > from) g.add(box(m - h - from, 0.012, 0.01, chalk, (from + m - h) / 2, 0.046, z - 0.006, 0)); from = m + h; }
  if (x1 > from) g.add(box(x1 - from, 0.012, 0.01, chalk, (from + x1) / 2, 0.046, z - 0.006, 0));
}
function hedge(g: Group, x: number, z0: number, z1: number, step = 0.125): void { for (let z = z0, i = 0; z <= z1; z += step, i++) bush(g, x, z, 0.058, -0.006, i % 2 ? LEAF : LEAF2); }
function letterbox(g: Group, x: number, z: number): void { g.add(box(0.014, 0.09, 0.014, DARK, x, 0, z, 0), box(0.045, 0.035, 0.03, RED, x, 0.085, z, 0)); }

// ---------- one cell: a town house or a cottage ----------

const DOOR = -0.043; // where the path from the pavement ends
type Small = { paint: PaintName; w: number; d: number; floors: number; roof: Body['roof']; front?: 'porch' | 'veranda'; bay?: true; dormers?: number; chimney?: readonly [number, number]; fence?: true };
function small(l: Small): Group {
  const g = plot(1, 1, true), p: Paint = PAINTS[l.paint], z = -0.07, b: Body = { z, w: l.w, d: l.d, floors: l.floors, roof: l.roof }, f = z + l.d / 2, top = topOf(l.floors), half = l.w / 2;
  walls(g, b, p);
  const across = l.w > 0.58 ? 3 : 2;
  for (let i = 0; i < l.floors; i++) {
    if (i) windows(g, b, p, 0, i, across);
    windows(g, b, p, 2, i, across); for (const way of [1, 3]) windows(g, b, p, way, i, 2);
  }
  // By the door: a window on each side with room for one.
  if (l.bay) bay(g, p, (DOOR + 0.085 + half) / 2 + 0.01, f); else pane(g, (DOOR + 0.075 + half) / 2, FOOT + 0.07, f, 0, 0.11, 0.12, undefined, p.trim);
  if (half + DOOR > 0.24) pane(g, (DOOR - 0.075 - half) / 2, FOOT + 0.07, f, 0, 0.09, 0.12, undefined, p.trim);
  door(g, p, DOOR, f, l.front === 'veranda' ? 'none' : 'small');
  if (l.front === 'veranda') veranda(g, p, -half, half, f, DOOR);
  for (let i = 0; i < (l.dormers ?? 0); i++) dormer(g, p, ((i + 0.5) / l.dormers! - 0.5) * l.w * 0.9, top + 0.05, f - 0.05);
  const [cx, cz] = l.chimney ?? [0.14, -0.12]; chimney(g, cx, z + cz, top, 0.33, p.brick ?? 0xa45642);
  const out = l.front === 'veranda' ? 0.13 : 0.1;
  path(g, DOOR, f + out, 0.49);
  if (l.fence) pickets(g, -0.47, 0.47, 0.47, [[DOOR, 0.085]]);
  for (const s of [-1, 1]) hedge(g, s * 0.44, -0.43, 0.4);
  if (l.front !== 'veranda') flowers(g, DOOR + 0.13, half + 0.02, f + (l.bay ? 0.1 : 0.045));
  letterbox(g, DOOR + 0.13, 0.43);
  return g;
}
const TOWN: Small[] = [ // cottagePlot-k
  { paint: 'brick', w: 0.54, d: 0.62, floors: 2, roof: 'front', fence: true },
  { paint: 'cream', w: 0.62, d: 0.54, floors: 2, roof: 'side', bay: true, chimney: [0.2, -0.05], fence: true },
  { paint: 'clay', w: 0.6, d: 0.58, floors: 2, roof: 'hip', chimney: [0.16, -0.13] },
  { paint: 'blue', w: 0.54, d: 0.6, floors: 2, roof: 'front', front: 'veranda', fence: true },
  { paint: 'brick', w: 0.64, d: 0.52, floors: 2, roof: 'side', dormers: 2, chimney: [-0.22, -0.08] },
];
const COTTAGE: Small[] = [ // cottagePlot-a
  { paint: 'white', w: 0.64, d: 0.5, floors: 2, roof: 'side', fence: true, chimney: [0.17, -0.09] },
  { paint: 'sage', w: 0.68, d: 0.54, floors: 1, roof: 'side', dormers: 2, front: 'veranda', chimney: [0.24, -0.09], fence: true },
  { paint: 'sun', w: 0.62, d: 0.52, floors: 1, roof: 'hip', bay: true, fence: true, chimney: [0.17, -0.1] },
  { paint: 'white', w: 0.56, d: 0.58, floors: 2, roof: 'front', front: 'veranda' },
];

// ---------- more room: the cottage with a garage, and the villas ----------

// Two cells along the street, one deep.
function solarHouse(paint: PaintName): Group {
  const g = plot(2, 1, true), p: Paint = PAINTS[paint], main: Body = { x: -0.36, z: -0.08, w: 0.86, d: 0.52, floors: 2, roof: 'side' }, wing: Body = { x: 0.42, z: -0.05, w: 0.7, d: 0.5, floors: 1, roof: 'side', rise: 0.2 }, f = main.z + main.d / 2, e = wing.z + wing.d / 2;
  walls(g, wing, p); walls(g, main, p);
  windows(g, main, p, 0, 1, 4); windows(g, main, p, 0, 0, 4, [-0.46]); for (const i of [0, 1]) { windows(g, main, p, 2, i, 4); windows(g, main, p, 3, i, 2); } windows(g, main, p, 1, 1, 2);
  windows(g, wing, p, 2, 0, 3); windows(g, wing, p, 1, 0, 2);
  door(g, p, -0.46, f); garage(g, p, 0.543, e, 0.32); pane(g, 0.2, FOOT + 0.075, e, 0, 0.1, 0.11, undefined, p.trim);
  chimney(g, -0.66, -0.16, topOf(2), 0.32, 0xa45642);
  // Panels on the slope to the street.
  const tilt = Math.atan2(main.d * 0.44, main.d / 2), panels = group(); solar(panels, 0, 0, -0.045, 3, 1); panels.rotation.x = tilt - 0.26; panels.position.set(-0.3, topOf(2) + main.d * 0.22 + 0.03, f - 0.13); g.add(panels);
  g.add(box(0.34, 0.012, 0.5 - e, 0xc3bfb3, 0.543, 0, (0.5 + e) / 2, 0));
  path(g, -0.46, f + 0.1, 0.49); pickets(g, -0.95, 0.95, 0.47, [[-0.46, 0.085], [0.543, 0.21]]);
  for (const s of [-1, 1]) hedge(g, s * 0.93, -0.42, 0.38); flowers(g, -0.33, 0.02, f + 0.05); letterbox(g, -0.33, 0.43);
  for (const x of [0.02, 0.14, 0.26]) bush(g, x, 0.36, 0.06, 0, LEAF2);
  return g;
}

function lawnAndTrees(g: Group, w: number, d: number, front: readonly (readonly [number, number])[], trees: readonly (readonly [number, number])[]): void {
  pickets(g, -w / 2 + 0.04, w / 2 - 0.04, d / 2 - 0.04, front);
  for (const s of [-1, 1]) hedge(g, s * (w / 2 - 0.07), -d / 2 + 0.1, d / 2 - 0.12, 0.14);
  trees.forEach(([x, z], i) => g.add(planted(0.5, x, z, 0, i)));
}
// Two by two: a villa with dormers and a porch all along.
function dormerVilla(paint: PaintName, turned: boolean): Group {
  const g = plot(2, 2, true), p: Paint = PAINTS[paint], main: Body = { x: 0, z: -0.14, w: 1.42, d: 0.84, floors: 2, roof: 'side', rise: 0.34 }, f = main.z + main.d / 2, top = topOf(2), at = 0.46;
  walls(g, main, p);
  windows(g, main, p, 0, 0, 6, [-0.543, at], 0.1, 0.125); windows(g, main, p, 0, 1, 6, [], 0.1, 0.125);
  for (const i of [0, 1]) { windows(g, main, p, 2, i, 6, [], 0.1, 0.12); for (const way of [1, 3]) windows(g, main, p, way, i, 4, [], 0.1, 0.12); }
  if (turned) { // a gable to the street over the door
    const wing: Body = { x: at, z: f - 0.05, w: 0.42, d: 0.36, floors: 2, roof: 'front' }, e = wing.z + wing.d / 2;
    walls(g, wing, p); windows(g, wing, p, 0, 1, 2); door(g, p, at, e); veranda(g, p, -0.71, at - 0.23, f, -0.543, 0.17); path(g, at, e + 0.1, 0.99);
    for (const x of [-0.42, -0.05]) dormer(g, p, x, top + 0.085, f - 0.1, 0.19);
  } else {
    door(g, p, at, f, 'none'); veranda(g, p, -0.71, 0.71, f, at, 0.17); path(g, at, f + 0.17, 0.99);
    for (const x of [-0.43, 0, 0.43]) dormer(g, p, x, top + 0.085, f - 0.1, 0.19);
  }
  chimney(g, -0.5, -0.24, top, 0.45, p.brick ?? 0xa45642); chimney(g, 0.52, -0.3, top, 0.42, p.brick ?? 0xa45642);
  lawnAndTrees(g, 2, 2, [[at, 0.09]], [[-0.72, 0.68], [0.76, 0.6]]); flowers(g, -0.62, 0.2, f + 0.22); letterbox(g, at + 0.14, 0.92);
  g.add(cylinder(0.13, 0.012, STONE, -0.2, 0, 0.7, 14), cylinder(0.03, 0.12, STONE, -0.2, 0, 0.7, 10), cylinder(0.085, 0.02, STONE, -0.2, 0.12, 0.7, 14), cylinder(0.07, 0.024, 0x6fb7e8, -0.2, 0.12, 0.7, 14));
  return g;
}
// Two by two: hipped roofs, a garage at the side.
function hippedVilla(paint: PaintName): Group {
  const g = plot(2, 2, true), p: Paint = PAINTS[paint], main: Body = { x: -0.24, z: -0.12, w: 1.06, d: 0.92, floors: 2, roof: 'hip', rise: 0.32 }, wing: Body = { x: 0.52, z: -0.06, w: 0.6, d: 0.72, floors: 1, roof: 'hip', rise: 0.19 }, f = main.z + main.d / 2, e = wing.z + wing.d / 2;
  walls(g, wing, p); walls(g, main, p);
  windows(g, main, p, 0, 1, 4, [], 0.11, 0.125); windows(g, main, p, 0, 0, 4, [-0.543], 0.11, 0.125);
  for (const i of [0, 1]) { windows(g, main, p, 2, i, 5, [], 0.1, 0.12); windows(g, main, p, 3, i, 4, [], 0.1, 0.12); } windows(g, main, p, 1, 1, 4, [], 0.1, 0.12); windows(g, wing, p, 1, 0, 3); windows(g, wing, p, 2, 0, 2);
  door(g, p, -0.543, f); garage(g, p, 0.52, e, 0.4); chimney(g, 0.06, -0.3, topOf(2), 0.42, 0xa45642);
  g.add(box(0.42, 0.012, 1 - e, 0xc3bfb3, 0.52, 0, (1 + e) / 2, 0));
  path(g, -0.543, f + 0.1, 0.99); lawnAndTrees(g, 2, 2, [[-0.543, 0.09], [0.52, 0.24]], [[0.06, 0.72], [-0.82, 0.55]]); flowers(g, -0.4, 0.26, f + 0.05); letterbox(g, -0.4, 0.92);
  return g;
}
// Three along the street, two deep: two houses that lie across each other, and a wide garage.
function splitVilla(paint: PaintName): Group {
  const g = plot(3, 2, true), p: Paint = PAINTS[paint], main: Body = { x: -0.05, z: -0.2, w: 1.2, d: 0.86, floors: 2, roof: 'side', rise: 0.34 }, left: Body = { x: -0.86, z: 0.02, w: 0.66, d: 1.02, floors: 1, roof: 'front', rise: 0.27 }, right: Body = { x: 0.84, z: -0.08, w: 0.72, d: 0.8, floors: 1, roof: 'side', rise: 0.26 };
  for (const b of [left, right, main]) walls(g, b, p);
  const f = main.z + main.d / 2, l = left.z + left.d / 2, r = right.z + right.d / 2;
  windows(g, main, p, 0, 1, 5, [], 0.11, 0.125); windows(g, main, p, 0, 0, 5, [DOOR], 0.11, 0.125); for (const i of [0, 1]) windows(g, main, p, 2, i, 5, [], 0.1, 0.12); for (const way of [1, 3]) windows(g, main, p, way, 1, 3);
  windows(g, left, p, 0, 0, 2, [], 0.15, 0.13); windows(g, left, p, 3, 0, 4); windows(g, left, p, 2, 0, 2); windows(g, right, p, 1, 0, 3); windows(g, right, p, 2, 0, 3);
  door(g, p, DOOR, f); garage(g, p, 0.84, r, 0.5); chimney(g, 0.36, -0.32, topOf(2), 0.44, 0x7f8b99);
  for (const x of [-0.33, 0.3]) dormer(g, p, x, topOf(2) + 0.082, f - 0.1, 0.19);
  g.add(box(0.54, 0.012, 1 - r, 0xc3bfb3, 0.84, 0, (1 + r) / 2, 0));
  path(g, DOOR, f + 0.1, 0.99); lawnAndTrees(g, 3, 2, [[DOOR, 0.09], [0.84, 0.3]], [[-0.44, 0.72], [0.36, 0.7], [-1.28, -0.6]]); flowers(g, 0.1, 0.45, f + 0.05); flowers(g, -1.12, -0.6, l + 0.05); letterbox(g, 0.1, 0.92);
  return g;
}

const LOOKS: Record<string, (() => Group)[]> = {
  'cottagePlot-k': TOWN.map(l => () => small(l)), 'cottagePlot-a': COTTAGE.map(l => () => small(l)),
  'longPlot-b': [() => solarHouse('cream'), () => solarHouse('grey')],
  'villaPlot-t': [() => dormerVilla('white', false), () => dormerVilla('brick', true), () => dormerVilla('blue', true)],
  'villaPlot-f': [() => hippedVilla('sun'), () => hippedVilla('clay')], 'broadPlot-n': [() => splitVilla('grey'), () => splitVilla('sage')],
};
for (const [id, list] of Object.entries(LOOKS)) {
  if (list.length !== HOUSE_LOOKS[id]) throw new Error(`${id} has ${list.length} looks, not ${HOUSE_LOOKS[id]}`);
  list.forEach((make, i) => { MADE[i ? `${id}.${i}` : id] = make; });
}
