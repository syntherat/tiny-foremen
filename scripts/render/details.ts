// Small things that make a building look lived in, for our own models: letters, bushes, windows, lamps, and what stands on a
// roof. One unit is a road cell. y is always the height it stands on.
import * as THREE from 'three';
import { box, cylinder, group, prism } from './made.ts';
import { chalk, glass, slate } from './scale.ts';
import { of, TILES } from './surfaces.ts';
import { leaves } from './trees.ts';

export const STEEL = 0xaeb9c1, DARK = 0x4a5866, GOLD = 0xf2ac3e, STONE = 0xcfcabd, LEAF = 0x4f9a56, LEAF2 = 0x6db55c, LIGHT = 0xfff2b0;
const DUCT = 0xc3ccd2, CELL = 0x2b4f86, GRID = 0x6f8fc0, SKYLIGHT = 0x8cc3dd, SOIL = 0x6e4630;
type G = THREE.Group;

// Three wide, five high, row by row from the top.
const FONT: Record<string, string> = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', K: '101101110101101',
  L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100', R: '110101110101101', S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010', Z: '111001010100111',
};
export const wide = (text: string, high: number): number => (text.length * 4 - 1) * high / 5;
// Letters that face the street (+z). Strokes that touch in a row are one bar.
export function letters(g: G, text: string, x: number, y: number, z: number, high: number, colour: number): void {
  const p = high / 5, from = x - wide(text, high) / 2;
  [...text].forEach((c, i) => {
    const rows = FONT[c]; if (!rows) { if (c !== ' ') throw new Error('no letter ' + c); return; }
    for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++) {
      if (rows[r * 3 + k] === '0' || k && rows[r * 3 + k - 1] === '1') continue;
      let n = 1; while (k + n < 3 && rows[r * 3 + k + n] === '1') n++;
      g.add(box(n * p, p * 1.02, 0.02, colour, from + (i * 4 + k + n / 2) * p, y + (4 - r) * p, z, 0));
    }
  });
}
// A board with a name on it, its back at z. y: its lower edge.
export function sign(g: G, text: string, x: number, y: number, z: number, high: number, board: number, colour: number): void {
  const w = wide(text, high) + high * 0.9, h = high * 1.7;
  g.add(box(w, h, 0.04, board, x, y, z + 0.02, 0), box(w + 0.03, 0.018, 0.055, chalk, x, y + h, z + 0.025, 0), box(w + 0.03, 0.018, 0.055, chalk, x, y - 0.018, z + 0.025, 0));
  letters(g, text, x, y + high * 0.35, z + 0.045, high, colour);
}

export function bush(g: G, x: number, z: number, r: number, y = 0, colour = LEAF, fine = 1): void {
  g.add(leaves(r, colour, x, y + r * 0.7, z, 0.85, 0, fine));
}
export function planter(g: G, x: number, z: number, w: number, y = 0): void {
  g.add(box(w, 0.07, 0.13, STONE, x, y, z, 0), box(w - 0.04, 0.012, 0.09, SOIL, x, y + 0.066, z, 0));
  for (let i = 0, n = Math.max(2, Math.round(w / 0.1)); i < n; i++) bush(g, x + ((i + 0.5) / n - 0.5) * (w - 0.05), z, 0.048 + i % 2 * 0.01, y + 0.07, i % 2 ? LEAF2 : LEAF);
}
export function wallLamp(g: G, x: number, z: number, y: number): void { g.add(box(0.034, 0.06, 0.04, DARK, x, y, z, 0), box(0.026, 0.03, 0.046, LIGHT, x, y + 0.012, z + 0.003, 0)); }

// ---------- windows and roofs ----------

// A window in a wall. way: which way that looks, in quarter turns from the street (0), to the right (1), the back (2), the left (3).
// Its frame and bars are the shader's (client/three/solids.ts).
export function pane(g: G, x: number, y: number, z: number, way: number, w: number, h: number, shutter?: number, trim = chalk): void {
  const one = group(box(w + 0.03, h + 0.03, 0.016, trim, 0, -0.015, 0.002, 0), box(w, h, 0.02, glass, 0, 0, 0.005, 0), box(w + 0.05, 0.016, 0.04, trim, 0, -0.028, 0.012, 0));
  if (shutter !== undefined) for (const s of [-1, 1]) one.add(box(0.036, h + 0.02, 0.014, shutter, s * (w / 2 + 0.036), -0.01, 0.005, 0));
  one.position.set(x, y, z); one.rotation.y = way * Math.PI / 2; g.add(one);
}

// A roof with two slopes, its ridge along x. kind: what it's covered with (surfaces.ts). Over a house `long` by `deep` whose walls end at 0.
export function gabled(long: number, deep: number, rise: number, colour: number, wall: THREE.Object3D | undefined, trim = chalk, over = 0.05, thick = 1, kind = TILES): G {
  const g = group(), half = deep / 2, slope = Math.atan2(rise, half), run = Math.hypot(half, rise) + over;
  if (wall) g.add(wall);
  for (const s of [-1, 1]) {
    const d = run / 2, slab = of(kind, box(long + over * 2, 0.024 * thick, run, colour, 0, 0, 0, 0));
    slab.rotation.x = s * slope; slab.position.set(0, rise - Math.sin(slope) * d, s * Math.cos(slope) * d); g.add(slab);
    for (const e of [-1, 1]) { const edge = box(0.016 * thick, 0.034 * thick, run, trim, 0, 0, 0, 0); edge.rotation.x = s * slope; edge.position.set(e * (long / 2 + over + 0.002), rise - Math.sin(slope) * d - 0.008, s * Math.cos(slope) * d); g.add(edge); }
    g.add(box(long + over * 2, 0.02 * thick, 0.022 * thick, trim, 0, rise - Math.sin(slope) * run - 0.008, s * (Math.cos(slope) * run + 0.004), 0)); // the gutter
  }
  g.add(box(long + over * 2, 0.024 * thick, 0.04 * thick, colour, 0, rise + 0.014 * thick, 0, 0));
  return g;
}
export const gableWall = (long: number, deep: number, rise: number, colour: number) => prism([[-deep / 2, 0], [0, rise], [deep / 2, 0]], long, colour, 0);

// A roof with four slopes, w across and d deep, its ridge along the longer side.
export function hipped(w: number, d: number, rise: number, colour: number, trim = chalk, over = 0.05): G {
  const a = w / 2 + over, b = d / 2 + over, r = Math.max(0, a - b), q = Math.max(0, b - a), drop = -rise * over / Math.min(w, d) * 2;
  const low = [[-a, drop, b], [a, drop, b], [a, drop, -b], [-a, drop, -b]] as const, up = [[-r, rise, q], [r, rise, q], [r, rise, -q], [-r, rise, -q]] as const, at: number[] = [];
  const g = group();
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; at.push(...low[i]!, ...low[j]!, ...up[j]!, ...low[i]!, ...up[j]!, ...up[i]!); }
  const shape = new THREE.BufferGeometry(); shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); shape.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(at.length / 3 * 2), 2)); shape.computeVertexNormals();
  g.add(of(TILES, new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85 }))), box(a * 2, 0.024, b * 2, trim, 0, drop - 0.024, 0, 0));
  if (r > 0.01 || q > 0.01) g.add(box(r * 2 + 0.03, 0.022, q * 2 + 0.03, colour, 0, rise - 0.008, 0, 0));
  return g;
}
export function chimney(g: G, x: number, z: number, y: number, h: number, colour: number): void {
  g.add(box(0.095, h, 0.095, colour, x, y, z, 0), box(0.12, 0.024, 0.12, STONE, x, y + h - 0.01, z, 0));
  for (const s of [-1, 1]) g.add(cylinder(0.017, 0.045, 0xca6745, x + s * 0.024, y + h + 0.012, z, 8));
}

// ---------- what stands on a flat roof ----------

export function cooler(g: G, x: number, z: number, y: number, s = 1): void {
  g.add(box(0.28 * s, 0.17 * s, 0.22 * s, STEEL, x, y, z, 0), box(0.24 * s, 0.08 * s, 0.232 * s, 0x86939d, x, y + 0.04 * s, z, 0));
  const top = y + 0.17 * s;
  g.add(cylinder(0.092 * s, 0.016, 0xd6dde1, x, top, z, 14), cylinder(0.076 * s, 0.02, DARK, x, top, z, 14), box(0.14 * s, 0.024, 0.018 * s, STEEL, x, top, z, 0), box(0.018 * s, 0.024, 0.14 * s, STEEL, x, top, z, 0));
}
export function duct(g: G, x: number, z: number, y: number, long: number): void { // along x
  g.add(box(long, 0.08, 0.1, DUCT, x, y + 0.04, z, 0));
  for (let k = 1, n = Math.round(long / 0.2); k < n; k++) g.add(box(0.02, 0.092, 0.114, 0x98a5ae, x - long / 2 + k * long / n, y + 0.034, z, 0));
  for (const s of [-1, 1]) g.add(box(0.1, 0.13, 0.1, DUCT, x + s * (long / 2 - 0.05), y, z, 0));
}
export function skylight(g: G, x: number, z: number, y: number, w: number, d: number): void {
  g.add(box(w, 0.055, d, chalk, x, y, z, 0));
  const top = box(w - 0.05, 0.014, d - 0.05, SKYLIGHT, x, y + 0.06, z, 0); top.rotation.x = 0.08; g.add(top);
  for (let i = 1, n = Math.round(w / 0.16); i < n; i++) { const bar = box(0.012, 0.02, d - 0.04, chalk, x - w / 2 + i * w / n, y + 0.06, z, 0); bar.rotation.x = 0.08; g.add(bar); }
}
export function hut(g: G, x: number, z: number, y: number, wall: number): void { // where the stairs come up
  g.add(box(0.4, 0.27, 0.34, wall, x, y, z, 0), box(0.47, 0.03, 0.41, slate, x, y + 0.27, z, 0), box(0.12, 0.2, 0.02, 0x3c5a6e, x - 0.07, y, z + 0.17, 0), box(0.08, 0.06, 0.02, DARK, x + 0.11, y + 0.15, z + 0.17, 0));
}
export function solar(g: G, x: number, z: number, y: number, cols: number, rows: number): void { // its middle at x, z
  for (let r = 0; r < rows; r++) {
    const at = z + (r - (rows - 1) / 2) * 0.33, long = cols * 0.23, row = group(box(long + 0.015, 0.014, 0.26, 0xdfe5e8, 0, 0, 0, 0), box(long - 0.01, 0.008, 0.24, CELL, 0, 0.013, 0, 0), box(long, 0.004, 0.007, GRID, 0, 0.02, 0, 0));
    for (let c = 1; c < cols; c++) row.add(box(0.016, 0.004, 0.24, 0xdfe5e8, (c - cols / 2) * 0.23, 0.02, 0, 0));
    row.rotation.x = 0.26; row.position.set(x, y + 0.06, at); g.add(row);
    for (const s of [-1, 1]) g.add(box(0.02, 0.1, 0.02, STEEL, x + s * (long / 2 - 0.06), y, at - 0.09, 0));
  }
}
export function pipes(g: G, x: number, z: number, y: number): void {
  for (const [i, h] of [0.15, 0.11].entries()) g.add(cylinder(0.034, h, STEEL, x + (i - 0.5) * 0.12, y, z, 10), cylinder(0.05, 0.02, DARK, x + (i - 0.5) * 0.12, y + h, z, 10));
}
export function roofGarden(g: G, x: number, z: number, y: number, w: number, d: number): void {
  g.add(box(w, 0.03, d, STONE, x, y, z, 0), box(w - 0.05, 0.036, d - 0.05, 0x9ec477, x, y, z, 0));
  for (let i = 0, n = Math.max(2, Math.floor(w / 0.17)); i < n; i++) bush(g, x + ((i + 0.5) / n - 0.5) * (w - 0.1), z + (i % 3 - 1) * d * 0.24, 0.05, y + 0.03, i % 2 ? LEAF : LEAF2);
}
