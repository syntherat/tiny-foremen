// Kerb parking and loading bays (docs/bays.md): whole straight street cells running along x, with the
// bay on the far side (-z), and what stands beside it. In the City Kit's own street shape: the road to
// 0.3 from the middle, a flat gutter to 0.4, the pavement to 0.5. The bay takes the last 0.26.
import type { Group } from 'three';
import { box, cylinder, group, MADE } from './made.ts';

const asphalt = 0x666b80, line = 0x8e95b3, gutter = 0x515566, pavement = 0xbdc6ee, kerb = 0x9da4c4;
const paint = 0xf3eedf, yellow = 0xf2b134, bay = 0x5b6074, steel = 0x7d8298, dark = 0x364657, blue = 0x3f6fb5;
const soil = 0x6e4630, leaf = 0x5b8f4e, trunk = 0x8a5a3c;
const ROAD = 0.01, PAVED = 0.02, IN = 0.24; // heights, and where the bay starts from the street's middle
const LINE = (0.4 - IN) / 2; // beside a bay the middle line moves over, so both lanes keep the same width

// A flat strip, between x and z.
const strip = (x0: number, x1: number, z0: number, z1: number, color: number, h: number, y = 0) => box(x1 - x0, h, z1 - z0, color, (x0 + x1) / 2, y, (z0 + z1) / 2, 0);

// The line along a cell, from one place across the street to another: the kit's, 0.02 wide.
function middleLine(from: number, to: number) {
  const slant = box(Math.hypot(1, to - from), 0.001, 0.02, line, 0, ROAD, (from + to) / 2, 0);
  slant.rotation.y = -Math.atan2(to - from, 1);
  return slant;
}

// A street cell beside a row of bays: its line slants over, so it never jumps.
function leadCell(from: number, to: number): Group {
  const g = group(strip(-0.5, 0.5, -0.3, 0.3, asphalt, ROAD), middleLine(from, to));
  for (const s of [-1, 1]) g.add(strip(-0.5, 0.5, Math.min(s * 0.3, s * 0.4), Math.max(s * 0.3, s * 0.4), gutter, ROAD), strip(-0.5, 0.5, Math.min(s * 0.4, s * 0.5), Math.max(s * 0.4, s * 0.5), pavement, PAVED));
  return g;
}

function bayCell(level: number, loading: boolean): Group {
  const g = group(strip(-0.5, 0.5, -IN, 0.3, asphalt, ROAD), strip(-0.5, 0.5, 0.3, 0.4, gutter, ROAD), strip(-0.5, 0.5, 0.4, 0.5, pavement, PAVED), middleLine(LINE, LINE));
  g.add(strip(-0.5, 0.5, -0.485, -IN, loading ? gutter : bay, ROAD), strip(-0.5, 0.5, -0.5, -0.485, kerb, PAVED));
  for (const s of [-1, 1]) { // the kerb built out at both ends, planted once the street is better
    const x = s * 0.465;
    g.add(strip(x - 0.035, x + 0.035, -0.5, -IN, pavement, PAVED));
    if (level >= 2) g.add(strip(x - 0.022, x + 0.022, -0.47, -IN - 0.03, soil, PAVED + 0.002), box(0.04, 0.045, 0.16, leaf, x, PAVED, -0.38, 0.015));
  }
  const at = ROAD + 0.001, end = 0.425, color = loading && level >= 2 ? yellow : paint;
  if (loading) g.add(strip(-end, end, -IN - 0.012, -IN, color, 0.001, at));
  if (level < 2) return g;
  for (const x of loading ? [-end, end] : [-end, 0, end]) g.add(strip(x - 0.007, x + 0.007, -0.485, -IN, color, 0.001, at));
  if (loading) for (let i = 0; i < 6; i++) { // the hatching
    const slash = box(0.012, 0.001, 0.25, color, -0.35 + i * 0.14, at, -0.365, 0);
    slash.rotation.y = 0.55; g.add(slash);
  }
  return g;
}

// A plate on a pole: a white P, or a truck's box and cab.
function sign(parking: boolean): Group {
  const g = group(cylinder(0.008, 0.34, steel, 0, PAVED, 0, 8), box(0.12, 0.13, 0.012, parking ? blue : yellow, 0, 0.3, 0, 0.01));
  const mark = (w: number, h: number, x: number, y: number) => g.add(box(w, h, 0.014, parking ? paint : dark, x, y, 0.001, 0.001));
  if (parking) { mark(0.018, 0.09, -0.024, 0.32); mark(0.05, 0.016, -0.002, 0.394); mark(0.05, 0.016, -0.002, 0.35); mark(0.018, 0.06, 0.022, 0.35); }
  else { mark(0.05, 0.05, -0.02, 0.345); mark(0.028, 0.034, 0.026, 0.345); mark(0.018, 0.012, -0.024, 0.33); mark(0.018, 0.012, 0.024, 0.33); }
  return g;
}

for (const level of [1, 2, 3]) { MADE[`bay-${level}-park`] = () => bayCell(level, false); MADE[`bay-${level}-load`] = () => bayCell(level, true); }
Object.assign(MADE, {
  'bay-before': () => leadCell(0, LINE), 'bay-between': () => leadCell(LINE, LINE), 'bay-after': () => leadCell(LINE, 0),
  'bay-sign-park': () => sign(true), 'bay-sign-load': () => sign(false),
  'bay-meter': () => group(cylinder(0.008, 0.15, steel, 0, PAVED, 0, 8), box(0.036, 0.055, 0.03, dark, 0, PAVED + 0.14, 0, 0.01)),
  'bay-tree': () => group(cylinder(0.014, 0.2, trunk, 0, PAVED, 0, 8), cylinder(0.085, 0.13, leaf, 0, 0.2, 0, 7), cylinder(0.06, 0.08, leaf, 0, 0.33, 0, 7)),
});
