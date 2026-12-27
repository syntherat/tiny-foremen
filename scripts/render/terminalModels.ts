// The great terminals (docs/airport.md): six shapes, each airport has one of them, in its city's colours
// (shared/city/airport.ts says which). The first is the main one and stands out; what is added later are wings, long and
// low, that grow out of its side in the same style and taper off, never the same building again. Units are road cells; 9.6 along x, z from -1.5 (the planes' side, where the
// covered ways start) to 1.5 (the street's side).
//
//   garden    a glass dome over a wood and a waterfall         bird      two wings and a beak, one thin shell
//   sails     white cloth on masts                             crystal   leaning prisms of glass
//   bloom     petals round a glass heart                       ribbon    bands of roof that rise and dive through each other
//
//   bar       every one has: the long glass hall along the planes, its roof planted or bright
import { planted } from './trees.ts';
import * as THREE from 'three';
import { materialOf, sedan } from './carModels.ts';
import { box, cylinder, group } from './made.ts';
import { letters } from './details.ts';
import { clear, rod, solid } from './stationModels.ts';

export type Tone = { frame: number; accent: number; soffit: number; tint: number; wall: number };
export type TerminalShape = 'garden' | 'bird' | 'sails' | 'crystal' | 'bloom' | 'ribbon';
type V3 = [number, number, number];
type Skin = (u: number, v: number) => V3;
export const WARM = 0xf6dfa6, STONE = 0xd8d2c4, INK = 0x26323f, PANE = 0x6295b8, GREENS = [0x4f8d55, 0x6ba35c, 0x3f7a4c, 0x86b56a];
export const light = (t: Tone) => t.frame > 0x808080 ? t.frame : 0xe4e7ea;

// ---------- curved skins ----------

export function skin(f: Skin, nu: number, nv: number, material: THREE.Material, flat = false): THREE.Mesh {
  const at: number[] = [], index: number[] = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { at.push(...f(i / nu, j / nv)); if (i && j) { const a = i * (nv + 1) + j, b = a - nv - 1; index.push(b - 1, a, b, b - 1, a - 1, a); } }
  let q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); q.setIndex(index); if (flat) q = q.toNonIndexed(); q.computeVertexNormals();
  return new THREE.Mesh(q, material);
}
export function tube(points: V3[], r: number, color: number, sides = 6): THREE.Mesh { const c = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))); return new THREE.Mesh(new THREE.TubeGeometry(c, Math.max(8, points.length * 2), r, sides), materialOf(color)); }
export const trace = (f: (t: number) => V3, n = 24): V3[] => Array.from({ length: n + 1 }, (_, i) => f(i / n));
// A shell: its upper side, its lining a little below, and a bright line round its edge.
export function shell(f: Skin, nu: number, nv: number, t: Tone, edge = 0.018, thick = 0.035): THREE.Group {
  return group(skin(f, nu, nv, solid(t.frame)), skin((u, v) => { const [x, y, z] = f(u, v); return [x, y - thick, z]; }, nu, nv, solid(t.soffit)), ...[(k: number) => f(k, 0), (k: number) => f(k, 1), (k: number) => f(0, k), (k: number) => f(1, k)].map(g => tube(trace(g, 30), edge, t.accent, 5)));
}
export const tree = (x: number, y: number, z: number, s: number, i: number) => planted(0.27 * s, x, z, y, i);

// A glass wall along a line on the ground, up to `top(k)`, with bars and warm light behind.
function wall(line: (k: number) => [number, number], top: (k: number) => number, bars: number, t: Tone, from = 0.02): THREE.Group {
  const [mx, mz] = line(0.5), [ex, ez] = line(0.51), away = Math.abs(ex - mx) > Math.abs(ez - mz) ? -(ex - mx) * (0.1 - mz) : (ez - mz) * (0 - mx), s = Math.sign(away) || 1; // the light goes on the side towards the building's middle
  const f = (off: number): Skin => (u, v) => { const [x, z] = line(u), [a, b] = line(Math.min(1, u + 0.002)), [c, d] = line(Math.max(0, u - 0.002)), l = Math.hypot(a - c, b - d) || 1, nx = (b - d) / l, nz = -(a - c) / l; return [x + nx * s * off, from + (top(u) - from) * v, z + nz * s * off]; }, n = bars * 2;
  const g = group(skin(f(0), n, 1, clear(t.tint, 0.7)), skin(f(0.045), n, 1, solid(WARM)));
  for (let i = 0; i <= bars; i++) { const [x, z] = line(i / bars), y = top(i / bars); if (y - from > 0.03) g.add(rod([x, from, z], [x, y, z], 0.007, light(t))); }
  for (const k of [0.33, 0.66]) g.add(tube(trace(u => { const [x, z] = line(u); return [x, from + (top(u) - from) * k, z]; }, n), 0.005, light(t), 4));
  return g;
}

// ---------- what they share ----------

// The hall along the planes: 9.6 long, z -1.5 to -0.6, with rounded ends and a planted roof under a slim canopy.
function bar(t: Tone, w = 9.6): THREE.Group {
  const h = 0.46, z0 = -1.5, z1 = -0.62, r = (z1 - z0) / 2, mid = (z0 + z1) / 2, half = w / 2 - r;
  const round = (grow: number): THREE.Shape => { const s = new THREE.Shape(), R = r + grow; s.moveTo(-half, -R); s.lineTo(half, -R); s.absarc(half, 0, R, -Math.PI / 2, Math.PI / 2, false); s.lineTo(-half, R); s.absarc(-half, 0, R, Math.PI / 2, Math.PI * 1.5, false); return s; };
  const slab = (grow: number, y: number, thick: number, color: number) => { const m = new THREE.Mesh(new THREE.ExtrudeGeometry(round(grow), { depth: thick, bevelEnabled: false, curveSegments: 18 }), solid(color)); m.rotation.x = -Math.PI / 2; m.position.set(0, y, mid); return m; };
  const g = group(slab(0.06, 0, 0.02, STONE), slab(-0.05, 0.02, h - 0.03, WARM), slab(0.03, 0.02 + h * 0.46, 0.04, light(t)), slab(0.09, h, 0.045, t.frame), slab(0.1, h + 0.012, 0.016, t.accent), slab(-0.12, h + 0.045, 0.012, 0x7fa65a));
  const glass = new THREE.Mesh(new THREE.ExtrudeGeometry(round(0), { depth: h - 0.02, bevelEnabled: false, curveSegments: 18 }), clear(t.tint, 0.68)); glass.rotation.x = -Math.PI / 2; glass.position.set(0, 0.02, mid); g.add(glass);
  const bars = Math.round(half * 2 / 0.16); for (let i = 0; i <= bars; i++) { const x = -half + half * 2 * i / bars; g.add(...[z0, z1].map(z => box(0.012, h, 0.022, light(t), x, 0.02, z, 0.001))); }
  for (const s of [-1, 1]) for (let i = 1; i < 9; i++) { const a = i / 9 * Math.PI; g.add(box(0.014, h, 0.014, light(t), s * (half + Math.sin(a) * r), 0.02, mid + Math.cos(a) * r, 0.001)); }
  for (let i = 0; i < 16; i++) { const x = (i - 7.5) * (w - 1.2) / 16; if (i % 3 === 1) g.add(box(0.34, 0.03, 0.3, light(t), x, h + 0.057, mid, 0.004), box(0.3, 0.034, 0.26, PANE, x, h + 0.058, mid, 0.002)); else g.add(tree(x, h + 0.05, mid + (i % 2 ? 0.12 : -0.12), 0.7, i)); }
  return g;
}
const LAMP = 0xfff2b0;
// Along the kerb: tall lamps, benches between them, posts against cars, and lines in the paving. from, to: along x.
function kerb(from: number, to: number, t: Tone): THREE.Group {
  const g = group(), n = Math.round((to - from) / 1.2), step = (to - from) / n;
  for (let i = 0; i < n; i++) { const x = from + (i + 0.5) * step;
    g.add(cylinder(0.011, 0.5, light(t), x, 0.014, 1.44, 8), box(0.04, 0.014, 0.26, light(t), x, 0.51, 1.4, 0), box(0.03, 0.008, 0.2, LAMP, x, 0.503, 1.38, 0), box(0.006, 0.003, 0.9, 0xbdb7a9, x, 0.014, 1.05, 0));
    for (const k of [-0.42, -0.21, 0.21, 0.42]) g.add(cylinder(0.012, 0.06, INK, x + k * step, 0.014, 1.5, 6)); }
  return g;
}
const paving = (t: Tone) => { const g = group(box(9.7, 0.014, 2.3, STONE, 0, 0, 0.45, 0.02), box(9.7, 0.004, 0.04, t.accent, 0, 0.014, 1.52, 0.001), kerb(-4.8, 4.8, t)); return g; };
// Doors under a thin canopy, at x, facing the street at z.
export function entrance(x: number, z: number, n: number, t: Tone, tilt = 0): THREE.Group { const g = group(box(n * 0.26 + 0.16, 0.018, 0.24, t.accent, 0, 0.255, 0.08, 0.004), box(n * 0.26, 0.008, 0.06, LAMP, 0, 0.248, 0.1, 0), box(n * 0.26 + 0.1, 0.003, 0.26, 0xc4beb0, 0, 0.015, 0.13, 0), ...[-1, 1].map(s => cylinder(0.009, 0.24, light(t), s * (n * 0.13 + 0.05), 0.014, 0.17, 8))); if (n > 3) { g.add(box(1.14, 0.2, 0.02, INK, 0, 0.27, 0.15, 0)); letters(g, 'AIRPORT', 0, 0.3, 0.154, 0.14, 0xffffff); } // the airport's name, over its main doors
  for (let i = 0; i < n; i++) { const k = (i - (n - 1) / 2) * 0.26; g.add(box(0.2, 0.22, 0.03, INK, k, 0.016, 0, 0.002), box(0.085, 0.195, 0.038, 0xbfe0e8, k - 0.045, 0.018, 0, 0.001), box(0.085, 0.195, 0.038, 0xbfe0e8, k + 0.045, 0.018, 0, 0.001)); } g.position.set(x, 0, z); g.rotation.y = tilt; return g; }

// ---------- the wings ----------

// A wing goes from the main terminal's side (x0) to its tip at 4.7, lower than it, as wide as it to the end, which is a broad round hall. The one to the left is no copy:
// towards that end it rises once more, to something of its own (a tall sail, a spire, a small flower, a great bubble).
export function wing(shape: TerminalShape, reach: number, right: boolean, t: Tone): THREE.Group {
  const x0 = -4.85 - reach, x1 = 4.55, L = x1 - x0, X = (u: number) => x0 + u * L, g = group(), g0 = box(L + 0.3, 0.014, 2.3, STONE, (x0 + x1) / 2 + 0.05, 0, 0.45, 0.02); g.add(g0, box(L + 0.3, 0.004, 0.04, t.accent, (x0 + x1) / 2 + 0.05, 0.014, 1.52, 0.001), kerb(x0, x1 + 0.1, t));
  g.add(hall(x0 - 0.45, x1, t)); WINGS[shape](g, X, L, t, right ? 0 : 1);
  for (let i = 0; i < 5; i++) g.add(box(0.7, 0.05, 0.16, light(t), X(0.12 + i * 0.16), 0.014, 1.38, 0.01), box(0.64, 0.05, 0.11, GREENS[i % 4]!, X(0.12 + i * 0.16), 0.045, 1.38, 0.02));
  g.position.x = reach / 2; const all = group(g); if (!right) all.scale.x = -1; return group(all); // in the middle of its land
}
// The hall along the planes as the main one's, from one x to another, its far end round.
function hall(x0: number, x1: number, t: Tone): THREE.Group {
  const h = 0.448, r = 0.44, mid = -1.06, g = group(), slab = (grow: number, y: number, thick: number, m: THREE.Material) => { const s = new THREE.Shape(), R = r + grow; s.moveTo(x0, -R); s.lineTo(x1 - r, -R); s.absarc(x1 - r, 0, R, -Math.PI / 2, Math.PI / 2, false); s.lineTo(x0, R); s.lineTo(x0, -R); const q = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 18 }), m); q.rotation.x = -Math.PI / 2; q.position.set(0, y, mid); g.add(q); };
  slab(-0.05, 0.02, h - 0.03, solid(WARM)); slab(0.03, 0.02 + h * 0.46, 0.04, solid(light(t))); slab(0.09, h, 0.045, solid(t.frame)); slab(0.1, h + 0.012, 0.016, solid(t.accent)); slab(-0.12, h + 0.045, 0.01, solid(0x7fa65a)); slab(0, 0.02, h - 0.02, clear(t.tint, 0.68));
  const bars = Math.round((x1 - r - x0) / 0.16); for (let i = 0; i <= bars; i++) for (const z of [-1.5, -0.62]) g.add(box(0.012, h, 0.022, light(t), x0 + (x1 - r - x0) * i / bars, 0.02, z, 0.001));
  for (let i = 1; i < 9; i++) { const a = i / 9 * Math.PI; g.add(box(0.014, h, 0.014, light(t), x1 - r + Math.sin(a) * r, 0.02, mid + Math.cos(a) * r, 0.001)); }
  for (let x = x0 + 0.9, i = 0; x < x1 - 0.5; x += 0.62, i++) if (i % 4 === 1) g.add(box(0.44, 0.03, 0.2, light(t), x, h + 0.055, mid, 0.004), box(0.4, 0.034, 0.16, PANE, x, h + 0.056, mid, 0.002)); else g.add(tree(x, h + 0.05, mid + (i % 2 ? 0.12 : -0.12), 0.7, i));
  return g;
}
type Wing = (g: THREE.Group, X: (u: number) => number, L: number, t: Tone, own: number) => void;
const taper = (a: number, b: number, u: number) => a + (b - a) * (u * u * (3 - 2 * u)), round = (u: number) => u < 0.88 ? 1 : Math.sqrt(Math.max(0, 1 - ((u - 0.88) / 0.12) ** 2)), broad = (wide: number) => (u: number) => -0.5 + (wide + 0.5) * round(u), swell = (u: number, at = 0.76, wide = 0.13) => Math.exp(-(((u - at) / wide) ** 2));
const WINGS: Record<TerminalShape, Wing> = {
  // The bands run on, ever lower, and draw together at the tip.
  ribbon(g, X, L, t, own) {
    const n = 5, pale = { ...t, frame: new THREE.Color(t.frame).lerp(new THREE.Color(t.accent), 0.16).getHex() }, w = (u: number) => 0.12 + 0.88 * round(u), wave = (u: number) => Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 0.6;
    const mid = (u: number, i: number) => -0.6 + (0.05 + i * 0.44) * w(u) + 0.07 * Math.sin(u * L * 0.8) * wave(u), half = (u: number, i: number) => (0.205 - 0.07 * wave(u) * (0.5 + 0.5 * Math.sin(u * L * 1.1 + i * 2.1))) * w(u), high = (u: number, i: number) => taper(0.52, 0.47, u) + wave(u) * (1 - 0.15 * u) * (0.16 + 0.13 * Math.sin(u * L * 0.95 - i * 0.5)) + own * swell(u + (i - 2) * 0.02) * (0.62 + 0.07 * i);
    const f = (i: number): Skin => (u, v) => [X(u), high(u, i) + 0.07 * Math.sin(v * Math.PI) * w(u), mid(u, i) + (2 * v - 1) * half(u, i)]; for (let i = 0; i < n; i++) g.add(shell(f(i), 100, 8, i % 2 ? pale : t, 0.012, 0.035));
    const glass = (drop: number): Skin => (u, v) => { const k = v * (n - 1), i = Math.min(n - 2, Math.floor(k)), q = k - i, e = q * q * (3 - 2 * q); return [X(u * 0.995), high(u, i) * (1 - e) + high(u, i + 1) * e - 0.07 - drop, mid(u, i) * (1 - q) + mid(u, i + 1) * q]; }; g.add(skin(glass(0), 100, 24, clear(t.tint, 0.72)), skin(glass(0.05), 100, 24, solid(WARM)));
    g.add(wall(k => [X(k * 0.99), mid(k * 0.99, n - 1) + 0.05], k => high(k * 0.99, n - 1) + 0.02, 60, t), wall(k => [X(0.99), -0.62 + (mid(0.99, n - 1) + 0.67) * k], () => 0.38, 5, t)); doors(g, X, t, u => mid(u, n - 1) + 0.09);
  },
  // Feathers, each laid over the next, shorter and lower towards the tip.
  bird(g, X, L, t, own) {
    const n = 5, front = broad(1.14); void L;
    for (let j = n - 1; j >= 0; j--) { const a = j / n, b = Math.min(1.015, (j + 1.32) / n), y = 0.64 - j * 0.045 + own * 0.115 * j * (j > 3 ? 0.9 : 1), f: Skin = (u, v) => { const k = a + (b - a) * u, z1 = front(k) + 0.24 * u * (1 - j * 0.1); return [X(k), y + 0.13 * Math.sin(u * Math.PI * 0.62) - 0.13 * u + 0.06 * Math.sin(v * Math.PI) + 0.09 * v ** 3 * u, -0.72 + (z1 + 0.72) * v]; }; g.add(shell(f, 24, 12, t, 0.016, 0.03));
      for (let i = 1; i < 5; i++) g.add(tube(trace(v => { const p = f(i / 5, v); return [p[0], p[1] + 0.004, p[2]]; }, 12), 0.0035, new THREE.Color(t.frame).multiplyScalar(0.88).getHex(), 4)); g.add(skin((u, v) => { const p = f(0.34 + 0.4 * u, 0.3 + 0.34 * v); return [p[0], p[1] + 0.012, p[2]]; }, 6, 6, solid(PANE))); }
    g.add(wall(k => [X(k * 0.985), front(k * 0.985) - 0.04], k => 0.6 + Math.floor(Math.min(0.99, k) * n) * (own * 0.115 - 0.045), 60, t), wall(k => [X(0.985), -0.62 + (front(0.985) + 0.58) * k], () => 0.4 + own * 0.42, 4, t)); doors(g, X, t, u => front(u) + 0.02);
  },
  // A row of small sails, each a little lower than the one before.
  sails(g, X, L, t, own) {
    const cloth = new THREE.MeshStandardMaterial({ color: t.frame > 0x808080 ? 0xfbf8ef : 0xe9ecee, roughness: 0.9, side: THREE.DoubleSide }), front = broad(1.0); let x = 0.045; const at: number[] = []; void L;
    for (let i = 0; x < 0.99; i++) { const size = own && x > 0.56 && x < 0.72 ? 1.12 : i % 2 ? 0.72 : 0.92, half = size * 0.87 / L; if (x + half > 1.02) break; at.push(x + half); g.add(tent(X(x + half), -0.62 + size * 0.88, size > 1 ? 2.05 : size > 0.8 ? 1.32 : 0.96, size, cloth, t, 0.46)); x += half * 1.93; }
    g.add(box(L, 0.03, 0.2, light(t), X(0.5), 0.44, -0.55, 0.004), wall(k => [X(k * 0.98), front(k * 0.98)], () => 0.46, 64, t), wall(k => [X(0.98), -0.62 + (front(0.98) + 0.62) * k], () => 0.46, 5, t), skin((u, v) => [X(u * 0.98), 0.45, -0.62 + (front(u * 0.98) + 0.62) * v], 40, 2, clear(t.tint, 0.8)), skin((u, v) => [X(u * 0.98), 0.41, -0.62 + (front(u * 0.98) + 0.6) * v], 40, 2, solid(WARM))); doors(g, X, t, u => front(u) + 0.03);
  },
  // One long folded ridge of glass that breaks its way down to the ground.
  crystal(g, X, L, t, own) {
    const n = 9, dark = new THREE.Color(t.tint).multiplyScalar(0.72).getHex(), front = broad(1.2), ridge = Array.from({ length: n + 1 }, (_, i): V3 => { const u = i / n; return [X(u), (i % 2 ? 1.16 : 0.66) * (1 - 0.3 * u ** 2) + own * swell(u, 0.78, 0.09) * 1.5, -0.3 + (i % 2 ? 0.46 : 0.12) * round(u)]; }), low = Array.from({ length: n + 1 }, (_, i): V3 => { const u = i / n; return [X(u), 0.02, front(u) + (i % 2 ? 0.08 : -0.16) * round(u)]; }), back = ridge.map((q): V3 => [q[0], 0.46, -0.64]); void L;
    const pane = (a: V3, b: V3, c: V3, metal: boolean, deep: boolean) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); q.computeVertexNormals(); g.add(new THREE.Mesh(q, metal ? solid(t.frame) : clear(deep ? dark : t.tint, 0.76))); if (metal) return; const inn = new THREE.BufferGeometry(), m = (e: V3): V3 => [e[0], Math.max(0.02, e[1] - 0.07), e[2] - 0.06]; inn.setAttribute('position', new THREE.Float32BufferAttribute([...m(a), ...m(b), ...m(c)], 3)); inn.computeVertexNormals(); g.add(new THREE.Mesh(inn, solid(WARM)));
      const mix = (e: V3, f: V3, k: number): V3 => [e[0] + (f[0] - e[0]) * k, e[1] + (f[1] - e[1]) * k, e[2] + (f[2] - e[2]) * k]; for (let k = 1; k < 6; k++) g.add(rod(mix(a, c, k / 6), mix(b, c, k / 6), 0.0035, light(t)), rod(mix(a, b, k / 6), mix(a, c, k / 6), 0.0035, light(t))); };
    for (let i = 0; i < n; i++) { const up = i % 2 === 0, [a, b, c, d] = [low[i]!, low[i + 1]!, ridge[i + 1]!, ridge[i]!]; if (up) { pane(a, b, c, false, false); pane(a, c, d, i % 4 === 2, true); } else { pane(a, b, d, false, true); pane(b, c, d, i % 4 === 1, false); } const [e, f] = [back[i]!, back[i + 1]!]; pane(d, c, f, true, false); pane(d, f, e, true, false); g.add(rod(a, b, 0.011, t.accent), rod(c, d, 0.014, t.accent), rod(up ? a : b, up ? c : d, 0.011, light(t)), rod(a, d, 0.011, light(t))); }
    g.add(rod(low[n]!, ridge[n]!, 0.012, t.accent)); doors(g, X, t, u => front(u) + 0.06);
  },
  // Leaves along a stem, each smaller than the last.
  bloom(g, X, L, t, own) {
    const ends = own ? [0, 0.34, 0.62, 0.7] : [0, 0.4, 0.73, 1.0]; const front = broad(0.95); void L;
    if (own) g.add(flower(X(0.82), 0.12, 0.62, t), wall(k => { const a = (k - 0.5) * Math.PI * 1.7; return [X(0.82) + Math.sin(a) * 1.2, 0.12 + Math.cos(a) * 0.72]; }, () => 0.42, 26, t));
    for (let j = own ? 1 : 2; j >= 0; j--) { const a = ends[j]! - (j ? 0.035 : 0.02), b = ends[j + 1]!, big = 1 - j * 0.05, f: Skin = (u, v) => [X(a + (b - a) * u), 0.5 - j * 0.04 + 0.27 * big * Math.sin(u * Math.PI * 0.9) - 0.12 * (2 * v - 1) ** 2 * big, 0.28 + (v - 0.5) * 2.05 * big * Math.sin(Math.PI * (0.13 + u * (j === 2 ? 0.6 : 0.83))) ** 0.7 * (j === 2 ? 0.35 + 0.65 * Math.sqrt(1 - u ** 8) : 1)];
      g.add(shell(f, 30, 12, t, 0.013, 0.03), tube(trace(u => { const p = f(u, 0.5); return [p[0], p[1] + 0.008, p[2]]; }, 24), 0.012, t.accent, 5)); for (let i = 1; i < 8; i++) for (const e of [-1, 1]) g.add(tube(trace(v => { const p = f(Math.min(1, i / 8 + v * 0.09), 0.5 + e * v * 0.48); return [p[0], p[1] + 0.005, p[2]]; }, 6), 0.005, t.accent, 4));
      g.add(wall(k => { const p = f(0.03 + k * 0.94, 0.88); return [p[0], p[2]]; }, k => f(0.03 + k * 0.94, 0.88)[1] - 0.02, Math.round(22 * big), t)); }
    g.add(box(L * 0.97, 0.4, 0.5, WARM, X(0.485), 0.02, -0.42, 0.004), box(L * 0.97, 0.03, 0.62, light(t), X(0.485), 0.42, -0.4, 0.004)); doors(g, X, t, u => front(u) + 0.16);
  },
  // A meadow for a roof, sloping down to the ground, with bubbles of glass in it, each smaller.
  garden(g, X, L, t, own) {
    const front = broad(1.18), top: Skin = (u, v) => [X(u), taper(0.56, 0.46, u) + 0.05 * Math.sin(u * L * 0.9) + 0.07 * Math.sin(v * Math.PI), -0.7 + (front(u) + 0.78) * v];
    g.add(skin(top, 80, 14, solid(0x86b56a)), skin((u, v) => { const p = top(u, v); return [p[0], p[1] - 0.05, p[2]]; }, 60, 8, solid(t.soffit))); for (const v of [0, 1]) g.add(skin((u, k) => { const p = top(u, v); return [p[0], p[1] - 0.055 + k * 0.08, p[2] + (v ? 0.012 : -0.012)]; }, 80, 1, solid(light(t))), tube(trace(u => { const p = top(u, v); return [p[0], p[1] + 0.026, p[2] + (v ? 0.012 : -0.012)]; }, 60), 0.014, t.accent, 5)); g.add(tube(trace(v => { const p = top(1, v); return [p[0], p[1] + 0.01, p[2]]; }, 12), 0.03, light(t), 6));
    const bubbles: [number, number][] = own ? [[0.14, 0.34], [0.36, 0.44], [0.68, 0.9]] : [[0.17, 0.5], [0.42, 0.36], [0.74, 0.68]]; for (const [u, size] of bubbles) { const [x, y, z] = top(u, 0.5), f: Skin = (a, v) => { const e = v * Math.PI / 2; return [x + Math.sin(a * Math.PI * 2) * size * 1.5 * Math.cos(e), y - 0.03 + Math.sin(e) * size * 0.95, z + Math.cos(a * Math.PI * 2) * size * Math.cos(e)]; }; const bed = cylinder(1, 0.03, 0x4f8d55, x, y - 0.01, z, 40); bed.scale.set(size * 1.46, 1, size * 0.97); g.add(bed); for (let i = 0; i < 9; i++) { const a = i * 2.4, k = Math.sqrt((i + 0.4) / 9) * 0.78; g.add(tree(x + Math.sin(a) * size * 1.4 * k, y, z + Math.cos(a) * size * k, 0.8 + size * 0.5, i)); }
      g.add(skin(f, 36, 8, new THREE.MeshStandardMaterial({ color: t.tint, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, roughness: 0.15 }))); for (let i = 0; i < 14; i++) for (const s of [-1, 1]) g.add(tube(trace(v => f(((i + s * v * 2) / 14 + 1) % 1, v), 10), 0.006, light(t), 4)); g.add(tube(trace(a => f(a, 0.02), 40), 0.018, t.accent, 5)); }
    for (let i = 0; i < 26; i++) { const u = 0.04 + 0.9 * ((i * 0.618) % 1), v = 0.12 + 0.76 * ((i * 0.377) % 1), [x, y, z] = top(u, v); if (bubbles.every(([b, size]) => Math.hypot((X(b) - x) / 1.5, top(b, 0.5)[2] - z) > size + 0.06)) g.add(tree(x, y, z, 0.62 + (i % 3) * 0.16, i)); }
    g.add(wall(k => [X(k * 0.985), front(k * 0.985) - 0.1], k => top(k * 0.985, 1)[1] - 0.04, 60, t), wall(k => [X(0.985), -0.62 + (front(0.985) + 0.55) * k], () => 0.27, 4, t)); doors(g, X, t, u => front(u) - 0.06);
  },
};
function doors(g: THREE.Group, X: (u: number) => number, t: Tone, z: (u: number) => number): void { for (const u of [0.2, 0.48, 0.76]) { const tilt = Math.atan2(-(z(u + 0.02) - z(u - 0.02)), X(u + 0.02) - X(u - 0.02)); g.add(entrance(X(u), z(u), 2, t, tilt)); } }

// ---------- the six ----------

function garden(t: Tone): THREE.Group {
  const g = group(paving(t), bar(t)), A = 2.5, B = 1.02, H = 1.72, cz = 0.42, dome: Skin = (u, v) => { const a = u * Math.PI * 2, e = v * Math.PI * 0.41, c = Math.cos(e), dip = 0.34 * Math.max(0, v - 0.72) / 0.28; return [Math.sin(a) * A * c, 0.16 + Math.sin(e) * H - dip * dip * 0.9, cz + Math.cos(a) * B * c]; };
  const ring = (k: number, y: number, h: number, color: number) => { const m = cylinder(1, h, color, 0, y, cz, 64); m.scale.set(A * k, 1, B * k); return m; };
  g.add(ring(1.05, 0, 0.17, light(t)), ring(1.06, 0.13, 0.035, t.accent), ring(0.97, 0.16, 0.02, 0x86b56a), ring(0.66, 0.17, 0.09, 0x6ba35c), ring(0.36, 0.25, 0.1, 0x4f8d55));
  for (let i = 0; i < 46; i++) { const a = i * 2.399, k = 0.2 + 0.7 * Math.sqrt((i + 0.5) / 46); if (Math.hypot(Math.sin(a) * k) < 0.1) continue; g.add(tree(Math.sin(a) * A * k * 0.93, k < 0.36 ? 0.34 : k < 0.66 ? 0.25 : 0.17, cz + Math.cos(a) * B * k * 0.88, 0.8 + (i % 4) * 0.16, i)); }
  // The water falls through the open eye of the dome.
  const fall = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.085, 1.4, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xdff3fb, transparent: true, opacity: 0.93, side: THREE.DoubleSide })); fall.position.set(0, 1.05, cz); g.add(fall, ring(0.13, 0.35, 0.012, 0x9ad7ea));
  g.add(skin(dome, 48, 14, new THREE.MeshStandardMaterial({ color: t.tint, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, roughness: 0.15 })));
  // A net of steel in triangles.
  for (let i = 0; i < 26; i++) for (const s of [-1, 1]) g.add(tube(trace(v => dome(((i + s * v * 3.1) / 26 + 1) % 1, v * 0.985), 14), 0.0065, light(t), 4));
  for (const v of [0.02, 0.27, 0.52, 0.77, 0.985]) g.add(tube(trace(u => dome(u, v), 60), v === 0.985 || v === 0.02 ? 0.017 : 0.006, v === 0.985 ? t.accent : light(t), 5));
  // Low wings to both sides, their roofs falling away to the ground.
  for (const s of [-1, 1]) { const f: Skin = (u, v) => [s * (2.35 + u * 2.3), 0.5 - 0.3 * u ** 1.6 + 0.04 * Math.sin(v * Math.PI), -0.62 + v * (1.95 - 0.75 * u)]; g.add(shell(f, 16, 10, t)); g.add(wall(k => [s * (2.45 + k * 2.1), -0.62 + 0.93 * (1.95 - 0.75 * k)], k => 0.48 - 0.3 * k ** 1.6, 12, t), entrance(s * 3.1, 1.06, 2, t)); }
  g.add(entrance(0, cz + B * 1.06, 4, t));
  return g;
}

function bird(t: Tone): THREE.Group {
  const g = group(paving(t), bar(t)), W = 4.7;
  // One wing: from the spine out to its tip, which turns up; its edge towards the street swings forward into the beak.
  const f = (s: number): Skin => (u, v) => { const x = s * u * W, back = -0.72 + 0.42 * u * u, front = 1.72 - 1.35 * Math.sin(Math.min(1, u * 1.25) * Math.PI / 2) ** 0.8 + 0.85 * u ** 2.4, z = back + (front - back) * v; return [x, 0.5 + 1.3 * (1 - u) ** 1.9 * (0.62 + 0.38 * Math.sin(v * Math.PI * 0.9)) + 0.62 * Math.max(0, u - 0.45) ** 1.7 + 0.12 * Math.sin(v * Math.PI) * (1 - u) + 0.14 * v ** 3 * (1 - u) ** 3, z]; };
  for (const s of [-1, 1]) { const q = f(s); g.add(shell(q, 34, 18, t, 0.02, 0.045)); const at = (u: number, v: number) => q(u, v); g.add(wall(k => { const p = at(k * 0.96, 0.86); return [p[0], p[2]]; }, k => at(k * 0.96, 0.86)[1] - 0.04, 24, t), wall(k => { const p = at(0.96, 0.1 + k * 0.76); return [p[0], p[2]]; }, k => at(0.96, 0.1 + k * 0.76)[1] - 0.04, 5, t));
    for (const [u0, u1] of [[0.1, 0.24], [0.3, 0.44], [0.5, 0.62]] as const) g.add(skin((u, v) => { const p = q(u0 + (u1 - u0) * u, 0.24 + 0.4 * v); return [p[0], p[1] + 0.012, p[2]]; }, 8, 8, solid(PANE)));
    for (let i = 1; i < 12; i++) g.add(tube(trace(v => { const p = q(i / 12, v); return [p[0], p[1] + 0.003, p[2]]; }, 14), 0.0035, new THREE.Color(t.frame).multiplyScalar(0.88).getHex(), 4));
    g.add(rod([s * 0.5, 0.02, 1.35], [s * 0.2, 1.36, 1.35], 0.03, light(t)), rod([s * 2.9, 0.02, 0.95], [s * 3.2, 0.62, 0.8], 0.022, light(t))); }
  g.add(tube(trace(v => { const p = f(1)(0, v); return [0, p[1] + 0.012, p[2]]; }, 18), 0.034, t.accent), entrance(0, 1.12, 4, t), entrance(-2.3, 0.98, 3, t), entrance(2.3, 0.98, 3, t));
  return g;
}

// Cloth drawn up to a ring at a mast; size: 1 for 1.9 cells across.
export function tent(px: number, pz: number, high: number, size: number, cloth: THREE.Material, t: Tone, low = 0.5): THREE.Group {
  const g = group(), f: Skin = (u, v) => { const a = u * Math.PI * 2, sx = Math.sin(a), cz = Math.cos(a), m = Math.max(Math.abs(sx) / 0.94, Math.abs(cz) / 1.05), k = (0.07 + 0.93 * v) * size, edge = 0.87 / m * (0.86 + 0.14 * Math.abs(Math.sin(a * 2))); return [px + sx * k * edge, low + (high - low) * (1 - v) ** 2.3 + 0.07 * v * Math.abs(Math.sin(a * 2)), pz + cz * k * edge]; };
  g.add(skin(f, 64, 18, cloth)); for (let r = 0; r < 16; r++) g.add(tube(trace(v => { const p = f(r / 16, v); return [p[0], p[1] + 0.004, p[2]]; }, 12), 0.0045, r % 2 ? 0xd9d6cb : t.accent, 4));
  g.add(tube(trace(u => f(u, 1), 72), 0.011, light(t), 5), cylinder(0.03, high + 0.26 * size, light(t), px, 0.02, pz, 12), cylinder(0.082 * size, 0.03, t.accent, px, high - 0.02, pz, 20), cylinder(0.05 * size, 0.05, light(t), px, high + 0.02, pz, 14));
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) g.add(rod([px, high + 0.26 * size, pz], [px + a * 0.86 * size, low + 0.1, pz + b * 0.92 * size], 0.004, 0x8d939b), rod([px + a * 0.86 * size, 0.02, pz + b * 0.92 * size], [px + a * 0.86 * size, low + 0.1, pz + b * 0.92 * size], 0.015, light(t)));
  return g;
}

function sails(t: Tone): THREE.Group {
  const g = group(paving(t), bar(t)), peaks: [number, number, number][] = []; for (let i = 0; i < 5; i++) peaks.push([(i - 2) * 1.86, 0.42 + (i % 2 ? -0.1 : 0.06), i === 2 ? 2.55 : i % 2 ? 1.75 : 1.3]);
  // Cloth drawn up to a ring at every mast and down to ropes between them.
  const cloth = new THREE.MeshStandardMaterial({ color: t.frame > 0x808080 ? 0xfbf8ef : 0xe9ecee, roughness: 0.9, side: THREE.DoubleSide });
  peaks.forEach(([px, pz, high], i) => { g.add(tent(px, pz, high, 1, cloth, t)); if (i === 2) g.add(box(0.2, 0.1, 0.006, t.accent, px + 0.11, high + 0.15, pz, 0.001)); });
  g.add(wall(k => [-4.6 + 9.2 * k, 1.1], () => 0.52, 52, t), ...[-1, 1].map(s => wall(k => [s * 4.6, -0.6 + 1.7 * k], () => 0.52, 9, t)), entrance(0, 1.14, 4, t), entrance(-2.8, 1.14, 3, t), entrance(2.8, 1.14, 3, t));
  return g;
}

function crystal(t: Tone): THREE.Group {
  const g = group(paving(t), bar(t)), dark = new THREE.Color(t.tint).multiplyScalar(0.72).getHex();
  // Prisms: a base on the ground, a top edge pushed aside, every face its own pane.
  const shard = (x: number, z: number, w: number, d: number, h: number, dx: number, dz: number, i: number) => {
    const low: V3[] = [[x - w / 2, 0.02, z - d / 2], [x + w / 2, 0.02, z - d * 0.4], [x + w * 0.42, 0.02, z + d / 2], [x - w * 0.46, 0.02, z + d * 0.42]], a: V3 = [x + dx - w * 0.2, h, z + dz], b: V3 = [x + dx + w * 0.26, h * 0.8, z + dz * 0.5];
    const face = (...p: V3[]) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3)); q.setIndex(p.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]); q.computeVertexNormals(); return q; };
    const sides: V3[][] = [[low[0]!, low[1]!, b, a], [low[1]!, low[2]!, b], [low[2]!, low[3]!, a, b], [low[3]!, low[0]!, a]];
    sides.forEach((s, k) => { const metal = (i + k) % 4 === 0; g.add(new THREE.Mesh(face(...s), metal ? solid(t.frame) : clear(k % 2 ? t.tint : dark, 0.74)));
      if (!metal) { // panes: lines level and leaning across the face
        const [p, q, r2, s2] = s.length === 4 ? s as [V3, V3, V3, V3] : [s[0]!, s[1]!, s[2]!, s[2]!], m = (e: V3, f: V3, n: number): V3 => [e[0] + (f[0] - e[0]) * n, e[1] + (f[1] - e[1]) * n, e[2] + (f[2] - e[2]) * n];
        for (let n = 1; n < 6; n++) g.add(rod(m(p, s2, n / 6), m(q, r2, n / 6), 0.004, light(t))); for (let n = 1; n < 7; n++) g.add(rod(m(p, q, n / 7), m(s2, r2, Math.min(1, n / 7 + 0.07)), 0.004, light(t)));
      } });
    const core = low.map(([p, y, q]): V3 => [x + (p - x) * 0.8, y, z + (q - z) * 0.8]), ca: V3 = [a[0], a[1] * 0.86, a[2]], cb: V3 = [b[0], b[1] * 0.84, b[2]]; for (const s of [[core[0]!, core[1]!, cb, ca], [core[1]!, core[2]!, cb], [core[2]!, core[3]!, ca, cb], [core[3]!, core[0]!, ca]]) g.add(new THREE.Mesh(face(...s), solid(WARM)));
    for (const [p, q] of [[low[0]!, a], [low[1]!, b], [low[2]!, b], [low[3]!, a], [a, b]] as const) g.add(rod(p, q, 0.013, i % 2 ? light(t) : t.accent));
  };
  shard(-3.75, 0.3, 1.9, 1.75, 0.9, -0.35, -0.15, 1); shard(-2.15, 0.42, 2.0, 2.0, 1.55, 0.3, 0.2, 2); shard(3.75, 0.3, 1.9, 1.75, 0.95, 0.4, -0.1, 3); shard(2.2, 0.42, 2.1, 2.0, 1.75, -0.35, 0.2, 5); shard(0, 0.5, 2.7, 2.1, 2.7, 0.15, 0.3, 4);
  g.add(entrance(0, 1.55, 4, t), entrance(-2.2, 1.42, 3, t), entrance(2.2, 1.42, 3, t));
  return g;
}

// A pier: a hall 7.6 long out to the planes, from z 3.8 (the terminal) to its broad round head at -3.8. Five planes stand at it.
export function pier(t: Tone): THREE.Group {
  const g = group(), h = 0.46, w = 0.42, R = 0.86, L = 3.8, z0 = -L + R, plan = (grow: number): THREE.Shape => { const s = new THREE.Shape(), a = Math.asin(Math.min(1, (w + grow) / (R + grow))); s.moveTo(-w - grow, -L - 0.5); s.lineTo(w + grow, -L - 0.5); s.lineTo(w + grow, -z0 - Math.cos(a) * (R + grow)); s.absarc(0, -z0, R + grow, -Math.PI / 2 + a, Math.PI * 1.5 - a, false); s.lineTo(-w - grow, -L - 0.5); return s; };
  const slab = (grow: number, y: number, thick: number, m: THREE.Material) => { const q = new THREE.Mesh(new THREE.ExtrudeGeometry(plan(grow), { depth: thick, bevelEnabled: false, curveSegments: 40 }), m); q.rotation.x = -Math.PI / 2; q.position.y = y; g.add(q); };
  slab(0.05, 0, 0.02, solid(STONE)); slab(-0.05, 0.02, h - 0.03, solid(WARM)); slab(0.02, 0.02 + h * 0.46, 0.04, solid(light(t))); slab(0.09, h - 0.004, 0.045, solid(t.frame)); slab(0.1, h + 0.008, 0.016, solid(t.accent)); slab(-0.1, h + 0.04, 0.012, solid(0x7fa65a)); slab(0, 0.02, h - 0.02, clear(t.tint, 0.68));
  for (let z = L - 0.1; z > z0 + 0.7; z -= 0.16) for (const s of [-1, 1]) g.add(box(0.022, h, 0.012, light(t), s * w, 0.02, z, 0.001)); for (let i = 0; i < 34; i++) { const a = Math.PI + (i / 33 - 0.5) * Math.PI * 1.66; g.add(box(0.014, h, 0.014, light(t), Math.sin(a) * R, 0.02, z0 + Math.cos(a) * R, 0.001)); }
  // Light from above along the middle, and a lantern on the head.
  const ridge: Skin = (u, v) => [(v - 0.5) * 0.44, h + 0.05 + 0.17 * Math.sin(v * Math.PI), L - 0.35 - u * (2 * L - 2 * R - 0.35)]; g.add(skin(ridge, 40, 10, clear(t.tint, 0.72)), skin((u, v) => { const p = ridge(u, v); return [p[0] * 0.86, p[1] - 0.03, p[2]]; }, 40, 6, solid(WARM))); for (let i = 0; i <= 26; i++) g.add(tube(trace(v => ridge(i / 26, v), 10), 0.008, light(t), 4)); for (const v of [0, 1]) g.add(tube(trace(u => ridge(u, v), 20), 0.014, t.accent, 5));
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2), clear(t.tint, 0.65)); eye.scale.y = 0.6; eye.position.set(0, h + 0.05, z0); const glow = eye.clone(); glow.material = solid(WARM); glow.scale.multiplyScalar(0.88); g.add(glow, eye); for (let i = 0; i < 10; i++) { const a = i / 5 * Math.PI; g.add(tube(trace(k => { const e = k * Math.PI / 2; return [Math.sin(a) * Math.cos(e) * 0.505, h + 0.05 + Math.sin(e) * 0.303, z0 + Math.cos(a) * Math.cos(e) * 0.505]; }, 8), 0.008, light(t), 4)); }
  for (let i = 0; i < 9; i++) { const a = Math.PI + (i / 8 - 0.5) * 4.6; g.add(tree(Math.sin(a) * 0.65, h + 0.045, z0 + Math.cos(a) * 0.65, 0.7, i)); }
  return g;
}
// Petals round a glass heart.
function flower(fx: number, fz: number, size: number, t: Tone): THREE.Group {
  const g = group(), cz = 0;
  // A petal: narrow where it springs, wide in the middle, its tip folded up or over.
  const petal = (a: number, long: number, wide: number, rise: number, tip: number, y0: number): Skin => (u, v) => { const k = 0.1 + u * 0.9, s = (v - 0.5) * 2, w = wide * Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.1)) ** 0.75, r = k * long, y = y0 + rise * Math.sin(u * Math.PI * 0.62) + tip * u ** 4 - 0.1 * s * s * w, x = Math.sin(a) * r + Math.cos(a) * s * w, z = Math.cos(a) * r - Math.sin(a) * s * w; return [x, y, cz + z * 0.62]; };
  const ring = (n: number, long: number, wide: number, rise: number, tip: number, y0: number, off: number, bright: boolean) => { for (let i = 0; i < n; i++) { const f = petal((i + off) / n * Math.PI * 2, long, wide, rise, tip, y0); g.add(shell(f, 18, 10, bright ? { ...t, frame: t.soffit === t.frame ? 0xe9e4d6 : t.frame } : t, 0.013, 0.03), tube(trace(u => { const p = f(u, 0.5); return [p[0], p[1] + 0.006, p[2]]; }, 16), 0.008, t.accent, 4)); } };
  const heart = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), clear(t.tint, 0.62)); heart.scale.set(1.0, 1.75, 0.72); heart.position.set(0, 0.2, cz); const glow = heart.clone(); glow.material = solid(WARM); glow.scale.multiplyScalar(0.9); g.add(glow, heart);
  for (let i = 0; i < 16; i++) { const a = i / 8 * Math.PI; g.add(tube(trace(k => { const e = k * Math.PI / 2; return [Math.sin(a) * Math.cos(e), 0.2 + 1.75 * Math.sin(e), cz + Math.cos(a) * Math.cos(e) * 0.72]; }, 10), 0.009, light(t), 5)); }
  ring(10, 2.45, 0.66, 0.34, -0.12, 0.34, 0.5, false); ring(8, 1.8, 0.55, 0.62, 0.3, 0.5, 0, true); ring(12, 1.24, 0.26, 0.4, 0.12, 0.72, 0.5, false);
  g.scale.setScalar(size); g.position.set(fx, size < 1 ? 0.1 : 0, fz); return group(g);
}

function bloom(t: Tone): THREE.Group {
  const g = group(paving(t), bar(t)), cz = 0.4;
  g.add(flower(0, cz, 1, t));
  g.add(wall(k => { const a = (k - 0.5) * Math.PI * 1.5; return [Math.sin(a) * 1.86, cz + Math.cos(a) * 1.02]; }, () => 0.56, 34, t), entrance(0, cz + 1.06, 4, t));
  // Two lower leaves along the street.
  for (const s of [-1, 1]) { const f: Skin = (u, v) => [s * (1.95 + u * 2.75), 0.46 + 0.2 * Math.sin(u * Math.PI) - 0.1 * (2 * v - 1) ** 2, 0.3 + (v - 0.5) * 2.0 * Math.sin(Math.PI * (0.16 + u * 0.8)) ** 0.7]; g.add(shell(f, 22, 12, t), tube(trace(u => { const p = f(u, 0.5); return [p[0], p[1] + 0.008, p[2]]; }, 20), 0.01, t.accent, 4), wall(k => { const p = f(0.06 + k * 0.86, 0.9); return [p[0], p[2]]; }, k => f(0.06 + k * 0.86, 0.9)[1] - 0.03, 16, t), entrance(s * 3.2, 1.13, 2, t)); for (let i = 1; i < 6; i++) for (const e of [-1, 1]) g.add(tube(trace(v => { const p = f(i / 6 + v * 0.1, 0.5 + e * v * 0.48); return [p[0], p[1] + 0.005, p[2]]; }, 6), 0.005, t.accent, 4)); }
  return g;
}

function ribbon(t: Tone): THREE.Group {
  const g = group(paving(t), bar(t)), n = 5, STEP = 0.44, pale = { ...t, frame: new THREE.Color(t.frame).lerp(new THREE.Color(t.accent), 0.16).getHex() };
  // Bands side by side from the planes to the street. All sway together and none is ever wider than its share, so they
  // never cross; each rises a little after the one behind it, and between them lens-shaped gaps show the glass below.
  const X = (u: number) => (u - 0.5) * 9.5, end = (u: number) => { const k = Math.min(1, (0.5 - Math.abs(u - 0.5)) * 4); return k * k * (3 - 2 * k); };
  const middle = (u: number, i: number) => -0.55 + i * STEP + 0.13 * Math.sin(X(u) * 0.8) * end(u), half = (u: number, i: number) => 0.205 - 0.085 * end(u) * (0.5 + 0.5 * Math.sin(X(u) * 1.25 + i * 2.1));
  const high = (u: number, i: number) => 0.52 + end(u) * (0.3 + 0.55 * Math.exp(-(((X(u) + 0.3) / 2.1) ** 2)) + 0.2 * Math.sin(X(u) * 0.8 - i * 0.55) + 0.12 * i * (n - 1 - i) / 4);
  const f = (i: number): Skin => (u, v) => [X(u), high(u, i) + 0.075 * Math.sin(v * Math.PI), middle(u, i) + (2 * v - 1) * half(u, i)];
  for (let i = 0; i < n; i++) g.add(shell(f(i), 90, 8, i % 2 ? pale : t, 0.013, 0.035));
  // The glass: always under both bands beside it.
  const glass = (drop: number): Skin => (u, v) => { const k = v * (n - 1), i = Math.min(n - 2, Math.floor(k)), w = k - i, e = w * w * (3 - 2 * w); return [X(u) * 0.985, high(u, i) * (1 - e) + high(u, i + 1) * e - 0.075 - drop, middle(u, i) * (1 - w) + middle(u, i + 1) * w]; };
  g.add(skin(glass(0), 90, 24, clear(t.tint, 0.72)), skin(glass(0.05), 90, 24, solid(WARM)));
  for (let i = 1; i < 32; i++) g.add(tube(trace(v => { const p = glass(-0.006)(i / 32, v); return p; }, 16), 0.0055, light(t), 4));
  g.add(wall(k => [X(0.012 + k * 0.976), middle(0.012 + k * 0.976, n - 1) + 0.06], k => high(0.012 + k * 0.976, n - 1) + 0.02, 54, t), ...[-1, 1].map(s => wall(k => [s * 4.63, -0.62 + 1.9 * k], () => 0.5, 9, t)));
  for (const x of [-3.4, -1.15, 1.15, 3.4]) for (const s of [-1, 1]) { const u = (x + s * 0.24) / 9.5 + 0.5; g.add(rod([x, 0.02, 1.46], [x + s * 0.24, high(u, n - 1) + 0.02, middle(u, n - 1) + 0.09], 0.018, light(t))); }
  g.add(entrance(0, 1.32, 4, t), entrance(-2.8, 1.36, 3, t), entrance(2.8, 1.36, 3, t));
  return g;
}

// A round hall out on the apron, five planes about it: a glass drum under a wide brim, a garden and a glass eye on top.
export function disc(t: Tone): THREE.Group {
  const R = 1.5, h = 0.46, g = group(cylinder(R + 0.1, 0.014, STONE, 0, 0, 0, 56)), drum = (r: number, y: number, high: number, c: number) => cylinder(r, high, c, 0, y, 0, 56);
  g.add(drum(R - 0.05, 0.02, h - 0.03, WARM), drum(R + 0.02, 0.02 + h * 0.46, 0.035, light(t)), drum(R + 0.13, h, 0.045, t.frame), drum(R + 0.14, h + 0.013, 0.016, t.accent), drum(R - 0.14, h + 0.045, 0.012, 0x7fa65a), drum(0.78, h + 0.05, 0.05, light(t)));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(R, R, h, 56, 1, true).translate(0, 0.02 + h / 2, 0), clear(t.tint, 0.68)));
  for (let i = 0; i < 40; i++) { const a = i / 20 * Math.PI; g.add(box(0.014, h, 0.014, light(t), Math.sin(a) * R, 0.02, Math.cos(a) * R, 0.001)); if (i % 4 === 1) g.add(tree(Math.sin(a) * 1.08, h + 0.05, Math.cos(a) * 1.08, 0.9, i)); }
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.74, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2), clear(t.tint, 0.65)); eye.scale.y = 0.62; eye.position.y = h + 0.09; const glow = eye.clone(); glow.material = solid(WARM); glow.scale.multiplyScalar(0.88); g.add(glow, eye);
  for (let i = 0; i < 10; i++) { const a = i / 5 * Math.PI; g.add(tube(trace(k => { const e = k * Math.PI / 2; return [Math.sin(a) * Math.cos(e) * 0.745, h + 0.09 + Math.sin(e) * 0.462, Math.cos(a) * Math.cos(e) * 0.745]; }, 8), 0.008, light(t), 4)); }
  for (let k = -2; k <= 2; k++) { const a = k * 64 * Math.PI / 180, x = Math.sin(a) * 1.27 + Math.cos(a) * 0.8, z = -Math.cos(a) * 1.27 + Math.sin(a) * 0.8, stub = group(box(0.16, 0.205, 0.56, light(t), 0, 0.27, 0, 0.003), box(0.166, 0.08, 0.5, PANE, 0, 0.35, 0, 0.001), box(0.172, 0.016, 0.56, t.accent, 0, 0.462, 0, 0.002)); stub.position.set(x, 0, z); stub.rotation.y = -a; g.add(stub); }
  return g;
}

// A glass way in the air along z, n long, its floor at 0.4: a round tube on slim forks, its rings close together.
const FLOOR = 0.4;
export function tubeway(n: number, t: Tone, rise = 0): THREE.Group {
  const g = group(), R = 0.165, up = (z: number) => FLOOR + rise * Math.sin((z / n + 0.5) * Math.PI), rings = Math.round(n / 0.13);
  const f = (r: number, from: number, to: number): Skin => (u, v) => { const z = (u - 0.5) * n, a = from + (to - from) * v; return [Math.sin(a) * r, up(z) + 0.13 + Math.cos(a) * r, z]; };
  g.add(skin(f(R - 0.03, 2.2, 4.08), rings, 6, solid(WARM)), skin(f(R, 2.15, 4.13), rings, 8, solid(light(t))), skin(f(R, -2.15, 2.15), rings, 18, clear(t.tint, 0.5)), skin(f(R + 0.004, -0.5, 0.5), rings, 6, solid(t.frame)));
  for (let i = 0; i <= rings; i++) g.add(tube(trace(v => f(R + 0.003, -2.15, 2.15)(i / rings, v), 14), 0.0075, light(t), 4));
  for (const a of [-0.5, 0.5, -2.15, 2.15]) g.add(tube(trace(u => f(R + 0.006, a, a)(u, 0), rings), a * a > 1 ? 0.013 : 0.009, a * a > 1 ? t.accent : light(t), 5));
  return g;
}
// A round lift and stair house at an end of a skywalk: glass on slim posts, a wide flat hat, doors on the ground.
function drum(t: Tone): THREE.Group {
  const h = 0.82, R = 0.3, g = group(cylinder(R + 0.05, 0.02, STONE, 0, 0, 0, 36), cylinder(R - 0.02, h - 0.02, WARM, 0, 0.02, 0, 32), cylinder(R + 0.02, 0.03, light(t), 0, 0.36, 0, 36), cylinder(R + 0.1, 0.035, t.frame, 0, h, 0, 40), cylinder(R + 0.11, 0.014, t.accent, 0, h + 0.01, 0, 40), cylinder(R - 0.08, 0.03, PANE, 0, h + 0.035, 0, 28));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(R, R, h, 32, 1, true).translate(0, h / 2, 0), clear(t.tint, 0.68)), cylinder(0.1, h - 0.06, light(t), 0, 0.03, 0, 16)); for (let i = 0; i < 16; i++) { const a = i / 8 * Math.PI; g.add(box(0.012, h, 0.012, light(t), Math.sin(a) * R, 0, Math.cos(a) * R, 0.001)); }
  for (const s of [-1, 1]) g.add(box(0.02, 0.23, 0.2, INK, s * (R - 0.004), 0.02, 0, 0.002), box(0.03, 0.2, 0.08, 0xbfe0e8, s * (R - 0.004), 0.02, 0.045, 0.001), box(0.03, 0.2, 0.08, 0xbfe0e8, s * (R - 0.004), 0.02, -0.045, 0.001), box(0.12, 0.015, 0.28, t.accent, s * (R + 0.05), 0.255, 0, 0.003));
  return g;
}
// From the terminal's pavement (z -1.07) over the road to the car park (z 1.15).
export function skyway(t: Tone): THREE.Group { const g = group(), w = tubeway(1.72, t, 0.05); w.position.z = 0.04; g.add(w); for (const z of [-1.07, 1.15]) { const d = drum(t); d.position.z = z; g.add(d); } return g; }
// Along z, n long, on forks: from a terminal to a disc.
export function linkway(n: number, t: Tone): THREE.Group { const g = group(tubeway(n + 0.2, t)); for (let i = 0; i < n; i++) { const z = i - (n - 1) / 2; g.add(rod([0, 0.01, z], [0, 0.18, z], 0.03, light(t)), rod([0, 0.17, z], [0.11, 0.4, z], 0.018, light(t)), rod([0, 0.17, z], [-0.11, 0.4, z], 0.018, light(t)), cylinder(0.07, 0.03, STONE, 0, 0, z, 16)); } return g; }

// A car park of storeys: 7.2 by 2, open decks behind hanging plants and fins, a round ramp at one end. Three of them, none the
// same: cars on the roof; four storeys under rows of solar panels, its ramp at the other end; two under a garden.
export function carpark(t: Tone, own = 0): THREE.Group {
  const g = group(box(7.2, 0.014, 2, STONE, 0, 0, 0, 0.02)), W = 5.5, D = 1.84, X = -0.8, UP = 0.27, INKY = 0x2c333c, floors = [3, 4, 2][own]!, cars = [0xf2b41f, 0xc43d33, 0x2a5489, 0xe8e8e4, 0x3a3f47, 0x9aa2ac, 0xf4f4f0, 0x5f7f5a];
  const deck = (w: number, d: number, y: number, thick: number, c: number, r = 0.22) => { const s = new THREE.Shape(), a = w / 2, b = d / 2; s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -Math.PI / 2, 0, false); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, Math.PI / 2, false); s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI, false); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5, false); const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 8 }), solid(c)); m.rotation.x = -Math.PI / 2; m.position.set(X, y, 0); return m; };
  for (let k = 0; k < floors; k++) { const y = 0.02 + k * UP; g.add(deck(W - 0.16, D - 0.16, y, UP - 0.03, k ? 0x4a525c : INKY)); if (k) g.add(deck(W, D, y - 0.03, 0.075, light(t)), deck(W + 0.02, D + 0.02, y + 0.03, 0.014, t.accent)); }
  const top = 0.02 + floors * UP; g.add(deck(W, D, top - 0.03, 0.09, light(t)), deck(W + 0.02, D + 0.02, top + 0.035, 0.014, t.accent), deck(W - 0.09, D - 0.09, top + 0.06, 0.006, 0x70757e));
  // Fins, and green falling from the decks.
  for (const s of [-1, 1]) for (let i = 0; i < 46; i++) { const x = X + (i / 45 - 0.5) * (W - 0.5), wave = 0.5 + 0.5 * Math.sin(i * (own === 1 ? 0.9 : 0.42) + s); g.add(box(0.022, top - 0.05, 0.05 + 0.05 * wave, light(t), x, 0.02, s * (D / 2 - 0.01), 0.002)); if (i % 6 < 2) for (const y of [1, 2, 3, 4].slice(0, floors).map(k => k * UP)) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.055 + 0.02 * wave, 1), solid(GREENS[(i + Math.round(y * 10)) % 4]!)); m.scale.set(1.3, 0.9, 0.7); m.position.set(x + 0.05, y + 0.06, s * (D / 2 + 0.02)); g.add(m); } }
  if (own === 2) { g.add(deck(W - 0.3, D - 0.3, top + 0.06, 0.03, 0x7fae5c), deck(W * 0.8, 0.22, top + 0.08, 0.014, STONE, 0.1)); for (let i = 0; i < 22; i++) { const x = X + (((i * 0.618) % 1) - 0.5) * (W - 0.8), z = (i % 2 ? 1 : -1) * (0.3 + ((i * 0.377) % 1) * 0.36); g.add(tree(x, top + 0.08, z, 1 + (i % 3) * 0.3, i)); } }
  if (own === 1) for (const z of [-0.5, 0.5]) for (let i = 0; i < 6; i++) { const x = X + (i - 2.5) * 0.86; g.add(rod([x - 0.3, top, z], [x - 0.3, top + 0.3, z], 0.012, light(t)), rod([x + 0.3, top, z], [x + 0.3, top + 0.3, z], 0.012, light(t))); const q = group(box(0.8, 0.02, 0.62, 0x27405f, 0, 0, 0, 0.003), box(0.82, 0.012, 0.64, light(t), 0, -0.012, 0, 0.003)); for (let k = -3; k <= 3; k++) q.add(box(0.006, 0.022, 0.62, 0x7f9cc0, k * 0.114, 0, 0, 0.0005)); for (const k of [-0.15, 0.05]) q.add(box(0.8, 0.022, 0.006, 0x7f9cc0, 0, 0, k + 0.05, 0.0005)); q.position.set(x, top + 0.3, z); q.rotation.x = 0.14; g.add(q); }
  if (own < 2) for (let row = 0; row < 2; row++) for (let i = 0; i < 17; i++) { const x = X - W / 2 + 0.34 + i * 0.3, z = (row ? 1 : -1) * 0.58; g.add(box(0.01, 0.002, 0.46, 0xf4f2ea, x - 0.15, top + 0.066, z, 0.0005)); if ((i * 7 + row * 3) % 10 < 7) { const c = car(cars[(i * 3 + row) % 8]!); c.position.set(x, top + 0.066, z); c.rotation.y = row ? 0 : Math.PI; g.add(c); } }
  // The ramp winds round a green heart.
  const cx = 2.72, turn = (r0: number, r1: number, drop: number): Skin => (u, v) => { const a = u * Math.PI * 2 * floors + Math.PI, r = r0 + (r1 - r0) * v; return [cx + Math.cos(a) * r, 0.02 + u * (top + 0.04) - drop, Math.sin(a) * r]; };
  g.add(skin(turn(0.4, 0.8, 0), 120, 3, solid(0x70757e)), skin(turn(0.4, 0.8, 0.035), 120, 3, solid(light(t)))); for (const [q, c] of [[0.8, t.accent], [0.4, light(t)]] as const) g.add(skin((u, v) => { const p = turn(q, q, 0)(u, 0); return [p[0], p[1] - 0.035 + v * 0.115, p[2]]; }, 120, 1, solid(light(t))), tube(trace(u => { const p = turn(q, q, 0)(u, 0); return [p[0], p[1] + 0.082, p[2]]; }, 120), 0.012, c, 5));
  g.add(cylinder(0.22, 0.05, 0x6ba35c, cx, 0.014, 0, 24)); g.add(tree(cx, 0.05, 0, 2.6, 1), tree(cx + 0.12, 0.05, 0.1, 2.1, 2)); for (let i = 0; i < 8; i++) { const a = i / 4 * Math.PI; g.add(rod([cx + Math.cos(a) * 0.76, 0, Math.sin(a) * 0.76], [cx + Math.cos(a) * 0.76, top - 0.1, Math.sin(a) * 0.76], 0.014, light(t))); }
  // A blue sign with a P by the street.
  g.add(box(0.03, 1.02, 0.3, 0x2563b8, X + W / 2 - 0.5, 0.05, D / 2 + 0.12, 0.004)); for (const s of [-1, 1]) { const x = X + W / 2 - 0.5 + s * 0.017; g.add(box(0.004, 0.2, 0.035, 0xffffff, x, 0.8, D / 2 + 0.12 + s * 0.06, 0.0005), box(0.004, 0.03, 0.12, 0xffffff, x, 0.97, D / 2 + 0.12, 0.0005), box(0.004, 0.03, 0.12, 0xffffff, x, 0.88, D / 2 + 0.12, 0.0005), box(0.004, 0.12, 0.03, 0xffffff, x, 0.88, D / 2 + 0.12 - s * 0.055, 0.0005)); }
  if (own === 1) { g.scale.x = -1; return group(g); }
  return g;
}
const car = (color: number) => sedan(color);

export const grown = (large: boolean) => group(tree(0, 0, 0, large ? 3 : 2.1, large ? 1 : 3));

export const TERMINALS: Record<TerminalShape, (t: Tone) => THREE.Group> = { garden, bird, sails, crystal, bloom, ribbon };
