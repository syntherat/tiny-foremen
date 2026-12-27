// Four great terminals that are airports of their own kind (docs/airport.md), in the parts they are built in: the
// middle first, then one side, then the other. Where each part stands and its measures: GRAND in shared/city/airport.ts.
//
//   curve      one long bow, its roof parted by an eye of glass, and three piers out to the planes
//   star       arms that run into one hall under a round eye
//   horseshoe  bent round its own garden, the roof laid in scales with light between them
//   canopy     a great wave of a roof on leaning masts, a long concourse of planes behind it
//
// Units are road cells from the terminal's middle: z towards the street, -z towards the planes.
import * as THREE from 'three';
import { BEND, BOW, CANOPY, GRAND, STAR, type GrandKind, type Line } from '../../shared/city/airport.ts';
import { box, group } from './made.ts';
import { clear, rod, solid } from './stationModels.ts';
import { entrance, light, shell, skin, trace, tube, WARM, type Tone } from './terminalModels.ts';

type V3 = [number, number, number];
let g = group(), t: Tone; // what is being made, and in whose colours
const PANE = 0x6295b8, seam = () => new THREE.Color(t.frame).multiplyScalar(0.86).getHex();
const side = (f: Line, k: number): [number, number] => { const [a, b] = f(k + 0.002), [c, d] = f(k - 0.002), l = Math.hypot(a - c, b - d) || 1; return [-(b - d) / l, (a - c) / l]; }; // to the right of the way it goes
const off = (f: Line, k: number, by: number): [number, number] => { const [x, z] = f(k), [a, b] = side(f, k); return [x + a * by, z + b * by]; };
const round = (k: number, from: number) => k < from ? 1 : Math.sqrt(Math.max(0, 1 - ((k - from) / (1 - from)) ** 2)) * 0.995 + 0.005;

// A glass wall beside a line, from one place along it to another, warm light behind, a band at the upper floor.
function glass(f: Line, half: (k: number) => number, top: (k: number) => number, s: number, bars: number, from = 0, to = 1): void {
  const e = (k: number) => from + (to - from) * k, at = (k: number, h: number, inn: number): V3 => { const [x, z] = off(f, e(k), s * (half(e(k)) - inn)); return [x, h, z]; };
  g.add(skin((u, v) => at(u, 0.02 + (top(e(u)) - 0.02) * v, 0), bars, 1, clear(t.tint, 0.7)), skin((u, v) => at(u, 0.02 + (top(e(u)) - 0.05) * v, 0.05), bars, 1, solid(WARM)), skin((u, v) => at(u, 0.24 + 0.05 * v, -0.015), bars, 1, solid(light(t))));
  for (let i = 0; i <= bars; i++) g.add(rod(at(i / bars, 0.02, 0), at(i / bars, top(e(i / bars)), 0), 0.008, light(t)));
}
// The glass gable across a hall where the next part will join on.
function gable(f: Line, k: number, half: number, top: (e: number) => number): void {
  const at = (e: number, h: number): V3 => { const [x, z] = off(f, k, e * half); return [x, h, z]; };
  g.add(skin((u, v) => at(2 * u - 1, 0.02 + (top(2 * u - 1) - 0.05) * v), 16, 1, clear(t.tint, 0.85))); for (let i = 0; i <= 14; i++) g.add(rod(at(i / 7 - 1, 0.02), at(i / 7 - 1, top(i / 7 - 1) - 0.03), 0.008, light(t)));
}
function door(f: Line, k: number, half: number, n: number): void { const [x, z] = off(f, k, half + 0.03), [a, b] = side(f, k), e = group(entrance(0, 0, n, t)); e.position.set(x, 0, z); e.rotation.y = Math.atan2(a, b); g.add(e); }
// An arched hall with light along its ridge.
function hall(f: Line, half: (k: number) => number, eave: (k: number) => number, crown: (k: number) => number, bars: number, ribs: number, ridge = 0.16): void {
  const roof = (u: number, v: number): V3 => { const e = 2 * v - 1, [x, z] = off(f, u, e * (half(u) + 0.12 * Math.min(1, half(u) * 3))); return [x, eave(u) + crown(u) * (1 - e * e), z]; }, eye = (u: number, v: number): V3 => { const p = roof(0.04 + u * 0.92, 0.5 + (v - 0.5) * ridge); return [p[0], p[1] + 0.025 + 0.05 * Math.sin(v * Math.PI), p[2]]; };
  for (const s of [-1, 1]) glass(f, half, k => eave(k) + 0.04, s, bars);
  g.add(shell(roof, bars, 14, t, 0.016, 0.03), skin(eye, bars, 4, solid(PANE))); for (let i = 0; i <= bars; i++) g.add(tube(trace(v => eye(i / bars, v), 4), 0.007, light(t), 4));
  for (let i = 1; i < ribs; i++) g.add(tube(trace(v => { const p = roof(i / ribs, v); return [p[0], p[1] + 0.006, p[2]]; }, 12), 0.006, seam(), 4));
}
// A pier with a broad round head. flare, up: how it widens and rises into the hall it comes from.
function pier(x: number, z: number, dir: number, long: number, flare = 0, up = 0): void {
  const dx = Math.sin(dir), dz = -Math.cos(dir), half = (k: number) => (STAR.half + flare * Math.max(0, 1 - k * 2.6) ** 2 + 0.42 * Math.exp(-(((k - 0.93) / 0.07) ** 2))) * round(k, 1 - 0.95 / long), rise = (k: number) => up * Math.max(0, 1 - k * 2.2) ** 2;
  hall(k => [x + dx * long * k, z + dz * long * k], half, k => 0.5 + rise(k), k => 0.24 + 0.8 * rise(k), Math.round(long * 5), Math.round(long * 1.6));
}
function lens(at: V3, r: number, h: number): void {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 10, 0, Math.PI * 2, 0, Math.PI / 2), clear(t.tint, 0.6)), w = m.clone(); m.scale.set(r, h, r); m.position.set(...at); w.material = solid(WARM); w.scale.copy(m.scale).multiplyScalar(0.9); w.position.copy(m.position); g.add(w, m);
  for (let i = 0; i < 14; i++) { const a = i / 7 * Math.PI; g.add(tube(trace(k => { const e = k * Math.PI / 2; return [at[0] + Math.sin(a) * Math.cos(e) * r, at[1] + Math.sin(e) * h, at[2] + Math.cos(a) * Math.cos(e) * r]; }, 10), 0.012, light(t), 4)); }
  g.add(tube(trace(a => [at[0] + Math.sin(a * Math.PI * 2) * r, at[1] + 0.01, at[2] + Math.cos(a * Math.PI * 2) * r], 48), 0.03, t.accent, 5));
}

function curve(id: string): void {
  if (id === 'pier-long') return pier(0, BOW.line(0.5)[1] - 0.8, 0, BOW.long); if (id === 'pier') { const x = BOW.apart; return pier(x, BOW.line(0.5 + x / 2 / BOW.half)[1] - 0.8, 0, BOW.short); }
  const cut = 0.5 + BOW.apart / 4 / BOW.half, [k0, k1] = id === 'mid' ? [1 - cut, cut] : id === 'r' ? [cut, 1] : [0, 1 - cut], n = Math.round(130 * (k1 - k0)), f = BOW.line, e = (u: number) => k0 + (k1 - k0) * u;
  const m = (k: number) => Math.exp(-(((k - 0.5) / 0.2) ** 2)), ends = BOW.ends, half = BOW.deep, eave = (k: number) => 0.62 + 0.42 * m(k), crown = (k: number) => 0.42 + 0.75 * m(k), open = (k: number) => 0.05 + 0.34 * m(k), y = (k: number, q: number) => eave(k) + crown(k) * (1 - q * q);
  for (const s of [-1, 1]) {
    glass(f, half, k => eave(k) + 0.06, s, n, k0, k1);
    const roof = (u: number, v: number): V3 => { const k = e(u), q = open(k) + (1 - open(k)) * v, [x, z] = off(f, k, s * q * (half(k) + (s > 0 ? 0.3 + 0.5 * m(k) : 0.15) * ends(k))); return [x, y(k, q) + 0.12 * (1 - v) * m(k) + 0.1 * v ** 3 * m(k), z]; };
    g.add(shell(roof, n, 14, t, 0.022, 0.045)); for (let i = 3; i < 58; i++) if (i / 60 > k0 && i / 60 < k1) g.add(tube(trace(v => { const p = roof((i / 60 - k0) / (k1 - k0), v); return [p[0], p[1] + 0.006, p[2]]; }, 10), 0.007, seam(), 4));
  }
  const eye = (u: number, v: number): V3 => { const k = Math.min(0.97, Math.max(0.03, e(u))), [x, z] = off(f, k, (2 * v - 1) * open(k) * half(k)); return [x, y(k, open(k)) + 0.1 * m(k) + 0.2 * m(k) * Math.sin(v * Math.PI), z]; }; g.add(skin(eye, n, 8, clear(0x7fb2cc, 0.85)), skin((u, v) => { const p = eye(u, v); return [p[0], p[1] - 0.05, p[2]]; }, n, 8, solid(WARM))); const bars = Math.round(74 * (k1 - k0)); for (let i = 0; i <= bars; i++) g.add(tube(trace(v => eye(i / bars, v), 8), 0.008, light(t), 4));
  for (const k of [k0, k1]) if (k > 0 && k < 1) gable(f, k, half(k), q => y(k, q)); for (const [k, w] of [[0.1, 3], [0.2, 3], [0.36, 3], [0.44, 3], [0.5, 4], [0.56, 3], [0.64, 3], [0.8, 3], [0.9, 3]] as const) if (k > k0 && k < k1) door(f, k, half(k), w);
}

function star(id: string): void {
  if (id !== 'hall') { const a = STAR.arms[id as keyof typeof STAR.arms] * Math.PI / 180; return pier(Math.sin(a) * STAR.start, -Math.cos(a) * STAR.start, a, STAR.long - STAR.start, 1.1, 0.55); }
  // The roof is drawn up to a ring and falls in folds between the arms, and forward over the doors.
  const dirs = [...Object.values(STAR.arms).map(d => Math.PI - d * Math.PI / 180), 0], near = (a: number) => Math.max(...dirs.map(d => Math.cos(Math.min(Math.PI, Math.abs(Math.atan2(Math.sin(a - d), Math.cos(a - d))) * 2.3)))), reach = (a: number) => 4.1 * (0.8 + 0.26 * near(a)), low = (a: number) => Math.cos(a) > 0.88 ? 0.12 : 0.62;
  const roof = (u: number, v: number): V3 => { const a = u * Math.PI * 2, r = 0.95 + (reach(a) - 0.95) * v, w = near(a); return [Math.sin(a) * r, 0.62 + 1.9 * (1 - v) ** 1.7 + 0.42 * Math.max(0, w) * Math.sin(v * Math.PI * 0.85) + low(a) * v ** 3 * Math.max(0, w), Math.cos(a) * r]; };
  g.add(shell(roof, 160, 20, t, 0.024, 0.05)); for (let i = 0; i < 80; i++) g.add(tube(trace(v => { const p = roof(i / 80, v); return [p[0], p[1] + 0.008, p[2]]; }, 14), 0.007, seam(), 4));
  for (const d of dirs) { const strip = (u: number, v: number): V3 => { const p = roof((d / (Math.PI * 2) + (v - 0.5) * 0.075 * Math.sin(Math.PI * (0.12 + u * 0.8)) + 1) % 1, 0.1 + u * 0.72); return [p[0], p[1] + 0.035, p[2]]; }; g.add(skin(strip, 20, 6, solid(PANE)), ...[0, 1].map(v => tube(trace(u => strip(u, v), 18), 0.014, light(t), 4))); for (let i = 1; i < 12; i++) g.add(tube(trace(v => strip(i / 12, v), 4), 0.008, light(t), 4)); }
  lens([0, 2.5, 0], 0.97, 0.45); glass(k => { const a = -k * Math.PI * 2, r = reach(a) * 0.9; return [Math.sin(a) * r, Math.cos(a) * r]; }, () => 0, k => roof(1 - k, 0.9)[1] - 0.02, -1, 120);
  for (const a of [-0.62, -0.32, 0, 0.32, 0.62]) { const r = reach(a) * 0.9 + 0.04, e = group(entrance(0, 0, a ? 3 : 4, t)); e.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); e.rotation.y = a; g.add(e); }
}

function horseshoe(id: string): void {
  const f = BEND.line, half = BEND.deep, m = BEND.high, N = 23, first = Math.round(BEND.cut * N), [j0, j1] = id === 'mid' ? [first, N - first] : id === 'l' ? [0, first] : [N - first, N], k0 = j0 / N, k1 = j1 / N, eave = (k: number) => 0.66 + 0.5 * m(k);
  for (const s of [-1, 1]) glass(f, half, k => eave(k) + 0.03, s, Math.round(150 * (k1 - k0)), k0, k1);
  for (let j = j0; j < j1; j++) {
    const cap = j === (N - 1) / 2, up = cap || j < N / 2, a = up ? j / N : (j + 1) / N, b = up ? (j + 1) / N : j / N; // each scale rises towards the bend, over the next one
    const roof = (u: number, v: number): V3 => { const k = Math.min(1, Math.max(0, a + (b - a) * (u * 1.05 - 0.02))), e = 2 * v - 1, [x, z] = off(f, k, e * (half(k) + 0.2 * BEND.ends(k))); return [x, eave(k) + (0.34 + 0.5 * m(k)) * (1 - e * e) * (0.72 + 0.62 * (cap ? 1 : u)) + (cap ? 0.12 : 0.05), z]; };
    g.add(shell(roof, 8, 14, t, 0.022, 0.03)); for (const u of [0.33, 0.66]) g.add(tube(trace(v => { const p = roof(u, v); return [p[0], p[1] + 0.006, p[2]]; }, 12), 0.006, seam(), 4));
    g.add(skin((u, v) => { const p = roof(0.98, 0.06 + 0.88 * u), h = eave(b); return [p[0], h + (p[1] - 0.03 - h) * v, p[2]]; }, 14, 1, solid(0x79b3bd))); if (j % 2) g.add(skin((u, v) => { const p = roof(0.25 + 0.5 * u, 0.4 + 0.2 * v); return [p[0], p[1] + 0.014, p[2]]; }, 4, 4, solid(PANE)));
  }
  for (const k of [k0, k1]) if (k > 0 && k < 1) gable(f, k, half(k), q => eave(k) + 0.24 * (1 - q * q)); for (const k of [0.09, 0.19, 0.35, 0.43, 0.5, 0.57, 0.65, 0.81, 0.91]) if (k > k0 && k < k1) door(f, k, half(k), k === 0.5 ? 4 : 3);
}

function canopy(id: string): void {
  if (id !== 'hall') { // the concourse, its far end round
    const mid = id === 'mid', x0 = mid ? -CANOPY.mid : CANOPY.mid, x1 = mid ? CANOPY.mid : CANOPY.half, f: Line = k => [x0 + (x1 - x0) * k, CANOPY.back], half = (k: number) => 1.05 * (mid ? 1 : round(k, 1 - 1.05 / (x1 - x0))); hall(f, half, () => 0.62, () => 0.42, Math.round((x1 - x0) * 5), Math.round((x1 - x0) * 1.3), 0.3);
    for (const k of mid ? [0, 1] : [0]) gable(f, k, 1.05, q => 0.62 + 0.42 * (1 - q * q)); if (mid) g.add(box(12, 0.9, 1, light(t), 0, 0.02, CANOPY.back + 0.9, 0.01)); return;
  }
  const w = 9, z0 = -2.2, z1 = 3.4, wave = (x: number, z: number) => 1.5 + 0.34 * Math.cos(x * Math.PI / 3) + 0.62 * Math.max(0, (z - z0) / (z1 - z0)) ** 1.4 + 0.3 * Math.exp(-((x / 4) ** 2)), roof = (u: number, v: number): V3 => { const x = (2 * u - 1) * (w + 0.8), z = z0 - 0.4 + (z1 + 1.6 + 0.8 * Math.cos((2 * u - 1) * Math.PI / 2) - z0) * v; return [x, wave(x, z), z]; };
  g.add(shell(roof, 100, 24, t, 0.03, 0.07)); for (let i = 1; i < 54; i++) g.add(tube(trace(v => { const p = roof(i / 54, v); return [p[0], p[1] + 0.008, p[2]]; }, 16), 0.008, seam(), 4));
  for (const x of [-6, 0, 6]) for (const [z, s] of [[-0.9, 0.8], [1.1, 1.05], [3, 0.7]] as const) { const eye = (k: number, r: number): V3 => { const a = k * Math.PI * 2, X = x + Math.sin(a) * 1.25 * s * r, Z = z + Math.cos(a) * 0.62 * s * r; return [X, wave(X, Z) + 0.03 + 0.12 * (1 - r * r), Z]; }; g.add(skin(eye, 32, 5, solid(PANE)), tube(trace(k => eye(k, 1), 32), 0.028, t.accent, 5)); for (let i = 0; i < 10; i++) g.add(tube(trace(r => { const p = eye(i / 10, r); return [p[0], p[1] + 0.006, p[2]]; }, 5), 0.008, light(t), 4)); }
  for (const [line, bars, s] of [[(k: number) => [-w + 2 * w * k, z1], 90, 1], [(k: number) => [w, z1 + (z0 - z1) * k], 28, 1], [(k: number) => [-w, z0 + (z1 - z0) * k], 28, 1]] as [Line, number, number][]) glass(line, () => 0, k => { const [x, z] = line(k); return wave(x, z) - 0.05; }, s, bars);
  for (const x of [-9, -7.5, -4.5, -1.5, 1.5, 4.5, 7.5, 9]) for (const s of [-1, 1]) g.add(rod([x, 0.02, z1 + 0.75], [x + s * 0.62, wave(x + s * 0.62, z1 + 1.2) - 0.05, z1 + 1.2], 0.035, t.accent));
  for (const x of [-7, -4.6, -2.3, 0, 2.3, 4.6, 7]) { const e = group(entrance(0, 0, x ? 3 : 4, t)); e.position.set(x, 0, z1 + 0.04); g.add(e); }
}

const DRAW: Record<GrandKind, (id: string) => void> = { curve, star, horseshoe, canopy };
// Every part, with its own middle at 0. The left ones are the right ones mirrored where the terminal is the same on both sides.
export const GRAND_PARTS: Record<string, (tone: Tone) => THREE.Group> = Object.fromEntries((Object.keys(GRAND) as GrandKind[]).flatMap(kind => GRAND[kind].map(p => [`${kind}-${p.id}`, (tone: Tone) => {
  g = group(); t = tone; const mirror = kind === 'canopy' && p.id === 'l'; DRAW[kind](mirror ? 'r' : p.id); const made = g, all = group(made); if (mirror) made.scale.x = -1; made.position.set(-p.x, 0, -p.y); return group(all);
}])));
