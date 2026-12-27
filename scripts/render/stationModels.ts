// The railway's and ferries' own pieces for the new cities. Units are road cells; tracks run along x.
//
// Every world has its own stations: one of four designs, in one of two colourings, chosen by its
// seed (shared/city/stations.ts). Each design has the same set of pieces, so any station can be
// built of them:
//   open, roofed      one cell of platform (0.9 wide, track sides on +z and -z): open ends, a canopy in the middle
//   hall, central     the station house: two or four cells along the street, doors on +z
//   wing              one cell of Central's house beyond its middle, the platform on its row inside it
//   island            one cell of the slim platform between two lines; island-stairs: with the way down
//   shed2 to 8        one cell of the great roof over Central's tracks, that many cells across
//   shed2end...       the same with its glazed end on +x
//   bridge3 to 6      a footbridge over Central's tracks, that many cells along z, lifts at both ends
import { planted } from './trees.ts';
import * as THREE from 'three';
import { BRIDGES, LOOKS, SHEDS, type StationShape } from '../../shared/city/stations.ts';
import { box, cylinder, group, MADE } from './made.ts';
import { bush, cooler, letters, planter, wallLamp } from './details.ts';
import { FELT, of } from './surfaces.ts';

const paving = 0xd2cfc4, tactile = 0xf2c84b, timber = 0xb07b4f, timberDark = 0x7e5738, ink = 0x26323f;
export const PLATFORM = 0.13; // high
type Point = [number, number]; // across, up
type Tone = { shape: StationShape; frame: number; accent: number; wall: number; soffit: number; tint: number };

// ---------- curved roofs: a line of points across, given a thickness and run along a length ----------

export const clear = (tint: number, opacity = 0.42) => new THREE.MeshStandardMaterial({ color: tint, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, roughness: 0.25 });
export const solid = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, side: THREE.DoubleSide });

// along 'x': the points are (z, y). along 'z': (x, y).
export function sheet(points: Point[], thick: number, from: number, to: number, material: THREE.Material, along: 'x' | 'z' = 'x'): THREE.Mesh {
  const at: number[] = [], index: number[] = [], put = ([a, b]: Point, l: number) => along === 'x' ? at.push(l, b, a) : at.push(a, b, l);
  const under = points.map(([a, b], i): Point => {
    const p = points[Math.max(0, i - 1)]!, q = points[Math.min(points.length - 1, i + 1)]!, n = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [a + (q[1] - p[1]) / n * thick, b - (q[0] - p[0]) / n * thick];
  });
  const quad = (a: [Point, number], b: [Point, number], c: [Point, number], d: [Point, number]) => { const n = at.length / 3; for (const [p, l] of [a, b, c, d]) put(p, l); index.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b, c, d] = [points[i]!, points[i + 1]!, under[i]!, under[i + 1]!];
    quad([a, from], [b, from], [b, to], [a, to]);
    if (thick < 0.008) continue; // glass: one surface is enough
    quad([c, from], [c, to], [d, to], [d, from]);
    quad([a, from], [c, from], [d, from], [b, from]);
    quad([a, to], [b, to], [d, to], [c, to]);
  }
  if (thick >= 0.008) for (const i of [0, points.length - 1]) quad([points[i]!, from], [points[i]!, to], [under[i]!, to], [under[i]!, from]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // Normals point out of the screen's upper side whichever way the points ran.
  material.side = THREE.DoubleSide;
  return new THREE.Mesh(g, material);
}

export const curve = (f: (t: number) => Point, n = 28): Point[] => Array.from({ length: n + 1 }, (_, i) => f(i / n));
export const part = (points: Point[], a: number, b: number) => points.slice(Math.round(a * (points.length - 1)), Math.round(b * (points.length - 1)) + 1);

// A thin rod between two places.
export function rod(a: [number, number, number], b: [number, number, number], r: number, color: number): THREE.Mesh {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), m = cylinder(r, from.distanceTo(to), color, 0, 0, 0, 6);
  m.position.copy(from);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  return m;
}

// Standing seams on a curved roof: thin ribs over its line, every `gap` cells of its length.
function seams(g: THREE.Group, line: Point[], from: number, to: number, gap: number, color: number, along: 'x' | 'z') {
  const rib = solid(new THREE.Color(color).multiplyScalar(0.86).getHex()), n = Math.max(1, Math.round((to - from) / gap));
  for (let i = 0; i < n; i++) { const at = from + (i + 0.5) * (to - from) / n; g.add(sheet(line.map(([a, b]): Point => [a, b + 0.006]), 0.0078, at - 0.004, at + 0.004, rib, along)); }
}
const LAMP = 0xfff2b0, CASE = 0x4a5866;
const tube = (x: number, y: number, z: number, long: number) => group(box(long, 0.014, 0.034, CASE, x, y, z, 0), box(long - 0.02, 0.008, 0.024, LAMP, x, y - 0.007, z, 0)); // a strip of light, hung along x
const bin = (x: number, z: number, y: number, color: number) => group(cylinder(0.022, 0.062, CASE, x, y, z, 10), cylinder(0.024, 0.01, color, x, y + 0.058, z, 10));

// ---------- the great roof over Central's tracks ----------

const EDGE = 0.2; // so far inside its land, so it stands clear of the buildings beside it
// The roof's line across `w` cells, from one foot to the other.
function span(shape: StationShape, w: number): Point[] {
  const r = w / 2 - EDGE, foot = 0.34;
  if (shape === 'vault') return curve(t => [-Math.cos(Math.PI * t) * r, foot + Math.sin(Math.PI * t) * (0.55 + w * 0.17)]);
  if (shape === 'wave') return curve(t => [(2 * t - 1) * r, 0.86 + 0.34 * Math.abs(Math.sin(Math.PI * 2 * t)) ** 0.8 + 0.1 * Math.sin(Math.PI * t)], 40);
  if (shape === 'fold') return curve(t => { const s = Math.abs(2 * t - 1); return [(2 * t - 1) * r, foot + (0.62 + w * 0.17) * (1 - s ** 1.7)]; });
  return curve(t => [(2 * t - 1) * r, 0.72 + Math.sin(Math.PI * t) * (0.2 + w * 0.07)]);
}

function shed(tone: Tone, w: number, end: boolean): THREE.Group {
  const g = group(), line = span(tone.shape, w), r = w / 2 - EDGE, white = solid(tone.frame);
  const glass = clear(tone.tint), high = Math.max(...line.map(p => p[1]));
  // Glass, with solid bands where the sun would be too strong.
  const bands: [number, number, boolean][] = tone.shape === 'wave'
    ? [[0, 0.15, true], [0.15, 0.35, false], [0.35, 0.65, true], [0.65, 0.85, false], [0.85, 1, true]]
    : tone.shape === 'wing' ? [[0, 0.18, true], [0.18, 0.4, false], [0.4, 0.6, true], [0.6, 0.82, false], [0.82, 1, true]]
      : [[0, 0.14, true], [0.14, 0.43, false], [0.43, 0.57, true], [0.57, 0.86, false], [0.86, 1, true]];
  for (const [a, b, opaque] of bands) g.add(sheet(part(line, a, b), opaque ? 0.03 : 0.001, -0.5, 0.5, opaque ? solid(tone.shape === 'wave' ? tone.soffit : tone.frame) : glass));
  // Ribs: a strong one at the middle, half ones at both ends that meet the next cell's.
  const lift = (by: number) => line.map(([a, b]): Point => [a, b + by]);
  g.add(sheet(lift(0.025), 0.07, -0.03, 0.03, white));
  g.add(sheet(lift(0.02), 0.05, -0.5, -0.482, white), sheet(lift(0.02), 0.05, 0.482, 0.5, white));
  for (const x of [-0.25, 0.25]) g.add(sheet(lift(0.012), 0.02, x - 0.007, x + 0.007, white));
  // Bars along the roof.
  for (const t of [0.14, 0.24, 0.335, 0.43, 0.57, 0.665, 0.76, 0.86]) { const [z, y] = line[Math.round(t * (line.length - 1))]!; g.add(box(1, 0.018, 0.018, tone.frame, 0, y, z, 0.002)); }
  // Seams on what isn't glass, a raised vent along the top, and lamps over every platform.
  for (const [a, b, opaque] of bands) if (opaque) seams(g, part(line, a, b), -0.48, 0.48, 0.12, tone.shape === 'wave' ? tone.soffit : tone.frame, 'x');
  if (tone.shape === 'vault' || tone.shape === 'fold') g.add(box(0.86, 0.05, 0.16, tone.frame, 0, high + 0.012, 0, 0), box(0.8, 0.026, 0.166, CASE, 0, high + 0.02, 0, 0), box(0.92, 0.014, 0.22, tone.frame, 0, high + 0.062, 0, 0));
  for (let z = -Math.floor((w - 1.4) / 2); z <= (w - 1.4) / 2; z++) { const y = line.reduce((a, b) => Math.abs(b[0] - z) < Math.abs(a[0] - z) ? b : a)[1]; g.add(tube(0, Math.min(y - 0.12, 0.82), z, 0.36), box(0.006, Math.max(0.02, y - Math.min(y - 0.12, 0.82) - 0.03), 0.006, CASE, 0, Math.min(y - 0.12, 0.82) + 0.012, z, 0)); }
  if (tone.shape === 'fold') for (const [a, b] of [[0.14, 0.285], [0.285, 0.43], [0.57, 0.715], [0.715, 0.86]] as const) for (const s of [-1, 1]) {
    const p = line[Math.round(a * 28)]!, q = line[Math.round(b * 28)]!;
    g.add(rod([-0.5 * s, p[1] + 0.02, p[0]], [0, q[1] + 0.02, q[0]], 0.009, tone.frame), rod([0, p[1] + 0.02, p[0]], [0.5 * s, q[1] + 0.02, q[0]], 0.009, tone.frame));
  }
  // Feet: raking steel legs, a lit gutter.
  for (const s of [-1, 1]) {
    const foot = line[s < 0 ? 0 : line.length - 1]!;
    for (const x of [-0.3, 0.3]) g.add(rod([x * 0.2, 0, s * (r - 0.02)], [x, foot[1], s * r], 0.026, tone.frame));
    g.add(box(1, 0.05, 0.05, tone.frame, 0, foot[1] - 0.03, s * r, 0.004), box(1, 0.016, 0.012, tone.accent, 0, foot[1] - 0.012, s * (r + 0.03), 0.001));
  }
  if (tone.shape === 'wave') g.add(rod([0, 0, 0], [0, 0.86, 0], 0.035, tone.frame), rod([0, 0.5, 0], [-0.4, 0.86, 0], 0.02, tone.frame), rod([0, 0.5, 0], [0.4, 0.86, 0], 0.02, tone.frame));
  if (tone.shape === 'wing') for (const s of [-1, 1]) { // hung from raking masts
    g.add(rod([0, 0, s * r], [0, high + 0.55, s * (r + 0.02)], 0.03, tone.frame));
    for (const z of [0.25, 0.55, 0.8]) { const p = line[Math.round((0.5 + s * z / 2) * 28)]!; g.add(rod([0, high + 0.52, s * (r + 0.02)], [0, p[1], p[0]], 0.007, tone.frame)); }
    g.add(box(0.05, 0.05, 0.05, tone.accent, 0, high + 0.55, s * (r + 0.02)));
  }
  if (end) {
    // The glazed end: a bold arch, glass down to above the trains, fins.
    g.add(sheet(lift(0.06), 0.13, 0.45, 0.53, white), sheet(lift(0.075), 0.016, 0.44, 0.54, solid(tone.accent)));
    const low = 0.56, inside = line.filter(p => p[1] > low + 0.02), faces: number[] = [];
    for (let i = 0; i + 1 < inside.length; i++) { const [a, b] = [inside[i]!, inside[i + 1]!]; for (const [z, y] of [[a[0], low], [b[0], low], b, a] as Point[]) faces.push(0.49, y, z); }
    const pane = new THREE.BufferGeometry();
    pane.setAttribute('position', new THREE.Float32BufferAttribute(faces, 3));
    pane.setIndex(Array.from({ length: faces.length / 12 }, (_, i) => [0, 1, 2, 0, 2, 3].map(k => k + i * 4)).flat());
    pane.computeVertexNormals();
    g.add(new THREE.Mesh(pane, clear(tone.tint, 0.5)), box(0.04, 0.05, (inside.at(-1)![0] - inside[0]![0]), tone.frame, 0.49, low - 0.03, 0, 0.004));
    const n = w * 2;
    for (let i = 1; i < n; i++) { const z = (i / n * 2 - 1) * r, p = line.reduce((a, b) => Math.abs(b[0] - z) < Math.abs(a[0] - z) ? b : a); if (p[1] > low + 0.05) g.add(box(0.025, p[1] - low, 0.016, tone.frame, 0.49, low, z, 0.002)); }
  }
  return g;
}

// ---------- platforms ----------

function platform(tone: Tone): THREE.Group {
  const g = group(box(1, PLATFORM - 0.02, 0.84, 0x9b9a92, 0, 0, 0, 0.004), box(1, 0.022, 0.9, paving, 0, PLATFORM - 0.02, 0, 0.004), box(1, 0.004, 0.24, 0xbdbab0, 0, PLATFORM, 0, 0.001));
  for (const s of [-1, 1]) g.add(box(1, 0.006, 0.035, tactile, 0, PLATFORM, s * 0.34, 0.002), box(1, 0.012, 0.01, tone.accent, 0, PLATFORM - 0.045, s * 0.426, 0.001));
  for (const x of [-0.25, 0, 0.25]) g.add(box(0.006, 0.003, 0.5, 0xb3b0a5, x, PLATFORM, 0, 0.001));
  for (const s of [-1, 1]) g.add(box(1, 0.007, 0.014, 0xf7f4ea, 0, PLATFORM, s * 0.436, 0), box(1, 0.004, 0.006, 0xb3b0a5, 0, PLATFORM, s * 0.2, 0)); // the white edge
  return g;
}

function bench(g: THREE.Group, x: number, z: number, tone: Tone) {
  g.add(box(0.22, 0.018, 0.07, timber, x, PLATFORM + 0.055, z, 0.004), box(0.03, 0.055, 0.05, tone.frame, x - 0.07, PLATFORM, z), box(0.03, 0.055, 0.05, tone.frame, x + 0.07, PLATFORM, z));
}

function board(g: THREE.Group, x: number, y: number, tone: Tone) { // a departures screen, read from both ends
  g.add(box(0.025, 0.1, 0.24, ink, x, y, 0, 0.004));
  for (const s of [-1, 1]) for (const [i, w] of [0.17, 0.12, 0.15].entries()) g.add(box(0.004, 0.012, w, i ? 0xf3eedf : tone.accent, x + s * 0.014, y + 0.074 - i * 0.026, 0, 0.001));
}

const SLIM = 0.35; // an island's width: the gap between two double tracks, and a little over their gravel
function island(tone: Tone, stairs: boolean): THREE.Group {
  const g = group(box(1, PLATFORM - 0.02, SLIM - 0.03, 0x9b9a92, 0, 0, 0, 0.002), box(1, 0.022, SLIM, paving, 0, PLATFORM - 0.02, 0, 0.002));
  for (const s of [-1, 1]) g.add(box(1, 0.005, 0.024, tactile, 0, PLATFORM, s * (SLIM / 2 - 0.035), 0.001), box(1, 0.012, 0.008, tone.accent, 0, PLATFORM - 0.045, s * (SLIM / 2 - 0.006), 0.001));
  if (stairs) { // steps going down, glass round them, a lit sign over the opening
    g.add(box(0.5, 0.004, 0.15, ink, 0, PLATFORM + 0.002, 0, 0.001));
    for (let i = 0; i < 5; i++) g.add(box(0.05, 0.004, 0.14, 0x8d8b84 - i * 0x141414, 0.2 - i * 0.075, PLATFORM + 0.004, 0, 0.001));
    for (const s of [-1, 1]) g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.008).translate(0, PLATFORM + 0.06, s * 0.08), clear(tone.tint, 0.55)), box(0.5, 0.012, 0.014, tone.frame, 0, PLATFORM + 0.12, s * 0.08, 0.001));
    for (const s of [-1, 1]) g.add(cylinder(0.009, 0.3, tone.frame, 0.27, PLATFORM, s * 0.08, 6));
    g.add(box(0.03, 0.06, 0.2, tone.accent, 0.27, PLATFORM + 0.27, 0, 0.003));
    return g;
  }
  bench(g, -0.22, 0, tone);
  g.add(cylinder(0.01, 0.36, tone.frame, 0.25, PLATFORM, 0, 8), box(0.03, 0.012, 0.2, tone.frame, 0.25, PLATFORM + 0.36, 0, 0.002));
  for (const s of [-1, 1]) g.add(box(0.05, 0.01, 0.06, 0xfff2b0, 0.25, PLATFORM + 0.352, s * 0.08, 0.002));
  g.add(box(0.16, 0.045, 0.012, tone.accent, 0.06, PLATFORM + 0.2, 0, 0.002), box(0.1, 0.011, 0.016, 0xffffff, 0.06, PLATFORM + 0.217, 0, 0.001));
  for (const s of [-1, 1]) g.add(cylinder(0.006, 0.2, tone.frame, 0.06 + s * 0.06, PLATFORM, 0, 6));
  return g;
}

function open(tone: Tone): THREE.Group {
  const g = platform(tone);
  bench(g, -0.24, 0, tone);
  // A lamp curving out over both edges, a glass wind screen, a name sign.
  g.add(cylinder(0.014, 0.4, tone.frame, 0.3, PLATFORM, 0, 8));
  g.add(sheet(curve(t => [(2 * t - 1) * 0.27, PLATFORM + 0.4 + 0.06 * (2 * t - 1) ** 2], 12), 0.014, 0.285, 0.315, solid(tone.frame)));
  for (const s of [-1, 1]) g.add(box(0.05, 0.012, 0.09, 0xfff2b0, 0.3, PLATFORM + 0.43, s * 0.22, 0.002));
  g.add(box(0.3, 0.16, 0.012, ink, 0.02, PLATFORM + 0.02, -0.12, 0.002), new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.016).translate(0.02, PLATFORM + 0.1, -0.12), new THREE.MeshStandardMaterial({ color: tone.tint })));
  // By the screen a map; a bin, and flowers.
  for (const x of [-0.07, 0.11]) g.add(box(0.1, 0.1, 0.02, 0xf3eedf, x, PLATFORM + 0.055, -0.12, 0), box(0.08, 0.022, 0.023, tone.accent, x, PLATFORM + 0.125, -0.12, 0), box(0.06, 0.036, 0.023, 0x9fb8a6, x, PLATFORM + 0.07, -0.12, 0));
  g.add(bin(-0.41, 0, PLATFORM, tone.accent)); planter(g, 0.41, 0.02, 0.13, PLATFORM);
  g.add(cylinder(0.008, 0.27, tone.frame, 0.02, PLATFORM, 0.02, 6), box(0.2, 0.05, 0.014, tone.accent, 0.02, PLATFORM + 0.24, 0.02, 0.003), box(0.13, 0.012, 0.018, 0xffffff, 0.02, PLATFORM + 0.259, 0.02, 0.001));
  return g;
}

function roofed(tone: Tone): THREE.Group {
  const g = platform(tone), top = PLATFORM + 0.44, { shape } = tone;
  const line = shape === 'vault' ? curve(t => [-Math.cos(Math.PI * t) * 0.47, top - 0.06 + Math.sin(Math.PI * t) * 0.24])
    : shape === 'wave' ? curve(t => [(2 * t - 1) * 0.48, top + 0.08 - 0.09 * Math.cos(Math.PI * 2.4 * (t - 0.5)) + 0.05 * (2 * t - 1)])
      : shape === 'fold' ? curve(t => { const s = Math.abs(2 * t - 1); return [(2 * t - 1) * 0.48, top + 0.24 * (1 - s ** 1.6)]; })
        : curve(t => [(2 * t - 1) * 0.48, top - 0.02 + 0.2 * (2 * t - 1) ** 2]);
  for (const [a, b, opaque] of [[0, 0.18, true], [0.18, 0.43, false], [0.43, 0.57, true], [0.57, 0.82, false], [0.82, 1, true]] as const) {
    g.add(sheet(part(line, a, b), opaque ? 0.022 : 0.001, -0.5, 0.5, opaque ? solid(shape === 'wave' ? tone.soffit : tone.frame) : clear(tone.tint, 0.55)));
  }
  const lift = line.map(([a, b]): Point => [a, b + 0.014]);
  for (const x of [-0.5, -0.17, 0.16, 0.49]) g.add(sheet(lift, 0.034, x, x + 0.014, solid(tone.frame)));
  for (const i of [0, 28]) { const [z, y] = line[i]!; g.add(box(1, 0.04, 0.022, tone.frame, 0, y - 0.025, z, 0.003), box(1, 0.012, 0.01, tone.accent, 0, y - 0.012, z + Math.sign(z) * 0.013, 0.001)); }
  for (const [a, b, opaque] of [[0, 0.18, true], [0.43, 0.57, true], [0.82, 1, true]] as const) if (opaque) seams(g, part(line, a, b), -0.5, 0.5, 0.11, shape === 'wave' ? tone.soffit : tone.frame, 'x');
  g.add(tube(0, PLATFORM + 0.41, 0.17, 0.6), tube(0, PLATFORM + 0.41, -0.17, 0.6), bin(0.2, 0.05, PLATFORM, tone.accent), box(0.035, 0.13, 0.09, tone.accent, -0.33, PLATFORM + 0.11, 0, 0), box(0.039, 0.1, 0.066, 0xf3eedf, -0.33, PLATFORM + 0.125, 0, 0)); // light, a bin, the times
  // Branching columns.
  for (const x of [-0.33, 0.33]) {
    g.add(cylinder(0.022, 0.24, tone.frame, x, PLATFORM, 0, 10), cylinder(0.034, 0.02, tone.accent, x, PLATFORM, 0, 12));
    for (const t of [0.12, 0.36, 0.64, 0.88]) { const [z, y] = line[Math.round(t * 28)]!; g.add(rod([x, PLATFORM + 0.23, 0], [x, y - 0.02, z], 0.011, tone.frame)); }
  }
  bench(g, 0, 0.05, tone);
  board(g, -0.12, PLATFORM + 0.24, tone);
  return g;
}

// ---------- the station house ----------

// w: cells along the street. Every one is a lit glass front under a big roof of the world's own shape.
function hall(tone: Tone, w: number): THREE.Group {
  const big = w > 2, { shape } = tone, wide = w - 0.12, g = group(box(w - 0.04, 0.03, 0.96, paving)), h = big ? 0.5 : 0.36;
  const glass = () => clear(tone.tint, 0.72), front = 0.3;
  const curtain = (x: number, width: number, high: number, z = front) => { // a glass wall with fins, light behind it
    g.add(box(width, high, 0.012, 0xf6dfa6, x, 0.03, z - 0.05, 0.001));
    const pane = new THREE.Mesh(new THREE.BoxGeometry(width, high, 0.012).translate(x, 0.03 + high / 2, z), glass());
    g.add(pane, box(width, 0.014, 0.03, tone.frame, x, 0.03 + high * 0.55, z, 0.002));
    const n = Math.max(2, Math.round(width / 0.13));
    for (let i = 0; i <= n; i++) g.add(box(0.014, high, 0.035, tone.frame, x - width / 2 + i / n * width, 0.03, z + 0.008, 0.002));
  };
  // Wings: stone at the back, glass to the street, planted roofs.
  g.add(box(wide, h, 0.6, tone.wall, 0, 0.03, -0.1, 0.01));
  curtain(0, wide - 0.1, h - 0.09, 0.23);
  g.add(box(wide + 0.06, 0.045, 0.72, tone.frame, 0, 0.03 + h, -0.07, 0.006), box(wide - 0.1, 0.012, 0.5, 0x7fa65a, 0, 0.075 + h, -0.1, 0.004));
  // On the wings' roofs: a raised edge, sun panels, a cooler, bushes. Stone corners and a plinth below.
  const deck = 0.087 + h;
  for (const s of [-1, 1]) {
    for (let i = 0; i < (big ? 3 : 1); i++) { const x = s * (wide / 2 - 0.17 - i * 0.2), lid = group(box(0.17, 0.012, 0.3, 0xd7dde0, 0, 0, 0, 0), ...[-1, 1].flatMap(a => [-1, 0, 1].map(b => box(0.072, 0.016, 0.086, 0x2b4f86, a * 0.039, 0, b * 0.094, 0)))); lid.rotation.x = 0.14; lid.position.set(x, deck + 0.026, -0.2); g.add(lid); }
    if (big) cooler(g, s * (wide / 2 - 0.82), -0.2, deck, 0.8);
    for (let i = 0; i < (big ? 5 : 2); i++) bush(g, s * (wide / 2 - 0.09 - i * (big ? 0.19 : 0.24)), 0.1, 0.03 + i % 2 * 0.012, deck, i % 2 ? 0x6db55c : 0x4f9a56);
    g.add(box(0.03, 0.04, 0.72, tone.frame, s * (wide / 2 + 0.015), 0.07 + h, -0.07, 0), box(0.07, h, 0.07, tone.frame, s * (wide / 2 - 0.02), 0.03, 0.215, 0), box(0.012, 0.07, 0.6, 0x8f8b80, s * (wide / 2 + 0.004), 0.03, -0.1, 0));
    for (const at of [-0.28, -0.05]) g.add(box(0.012, h * 0.5, 0.15, 0x5f83a0, s * (wide / 2 + 0.004), 0.03 + h * 0.3, at, 0), box(0.016, 0.014, 0.19, tone.frame, s * (wide / 2 + 0.006), 0.018 + h * 0.3, at, 0));
  }
  g.add(box(wide + 0.06, 0.04, 0.03, tone.frame, 0, 0.07 + h, 0.28, 0), box(wide + 0.064, 0.012, 0.012, tone.accent, 0, 0.05 + h, 0.296, 0), box(wide - 0.1, 0.04, 0.02, 0x8f8b80, 0, 0.03, 0.245, 0));
  // The middle: taller, all glass, its roof running out over the doors.
  const m = big ? 2.1 : 1.02, tall = big ? 0.78 : 0.5, over = 0.46;
  if (shape === 'vault' || shape === 'fold') {
    const line = shape === 'vault' ? curve(t => [-Math.cos(Math.PI * t) * m / 2, tall - 0.3 + Math.sin(Math.PI * t) * (big ? 0.72 : 0.44)])
      : curve(t => { const s = Math.abs(2 * t - 1); return [(2 * t - 1) * m / 2, tall - 0.24 + (big ? 0.74 : 0.46) * (1 - s ** 1.5)]; });
    g.add(sheet(line, 0.045, -0.42, over, solid(tone.frame), 'z'), sheet(line.map(([a, b]): Point => [a, b + 0.008]), 0.012, over - 0.01, over + 0.012, solid(tone.accent), 'z'));
    seams(g, line, -0.4, over - 0.02, 0.085, tone.frame, 'z');
    for (const z of [-0.3, -0.1, 0.1]) g.add(sheet(part(line, 0.26, 0.74).map(([a, b]): Point => [a, b + 0.009]), 0.0079, z - 0.072, z + 0.072, solid(0xe4e7ea), 'z')); // the skylights' frames
    for (const z of [-0.3, -0.1, 0.1]) g.add(sheet(part(line, 0.28, 0.72).map(([a, b]): Point => [a, b + 0.016]), 0.008, z - 0.06, z + 0.06, new THREE.MeshStandardMaterial({ color: 0x5f93b3 }), 'z'));
    for (const [z, colour] of [[front - 0.04, 0xf6dfa6], [-0.4, tone.wall]] as const) g.add(face(line, z, solid(colour)));
    g.add(face(line, front, glass()));
    for (let i = 1; i < 10; i++) { const x = (i / 5 - 1) * m / 2, p = line.reduce((a, b) => Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a); g.add(box(0.016, p[1] - 0.05, 0.04, tone.frame, x, 0.03, front + 0.012, 0.002)); }
    for (const y of [0.3, 0.5, 0.72]) { const inside = line.filter(p => p[1] > y + 0.06); if (inside.length > 2 && y > 0.27) g.add(box(inside.at(-1)![0] - inside[0]![0], 0.014, 0.036, tone.frame, 0, y, front + 0.01, 0.002)); }
  } else if (shape === 'wave') {
    curtain(0, m, tall, front);
    g.add(box(m, tall - 0.1, 0.62, tone.wall, 0, 0.03, -0.08));
    const line = curve(t => [(2 * t - 1) * (m / 2 + 0.22), tall + 0.17 + 0.1 * Math.sin(Math.PI * 3 * t - 0.6)], 40);
    g.add(sheet(line, 0.05, -0.44, over, solid(tone.frame), 'z'), sheet(line.map(([a, b]): Point => [a, b - 0.052]), 0.012, -0.44, over - 0.01, solid(tone.soffit), 'z'), sheet(line.map(([a, b]): Point => [a, b + 0.006]), 0.014, over - 0.004, over + 0.01, solid(tone.accent), 'z'));
    seams(g, line, -0.42, over - 0.02, 0.085, tone.frame, 'z');
    for (const t of big ? [0.16, 0.36, 0.56, 0.76] : [0.3, 0.62]) { const p = part(line, t, t + 0.12).map(([a, b]): Point => [a, b + 0.012]); g.add(sheet(p, 0.0079, -0.31, 0.2, solid(0xe4e7ea), 'z'), sheet(p.slice(1, -1).map(([a, b]): Point => [a, b + 0.004]), 0.0079, -0.29, 0.18, new THREE.MeshStandardMaterial({ color: 0x5f93b3 }), 'z')); }
    for (const x of [-1, -0.33, 0.33, 1]) g.add(rod([x * m * 0.46, 0.03, over - 0.05], [x * m * 0.46, tall + 0.06, over - 0.05], 0.016, tone.frame));
  } else {
    // A round glass lobby under a floating disc.
    const r = big ? 0.46 : 0.4;
    curtain(0, m, tall * 0.8, 0.26);
    g.add(box(m, tall * 0.8, 0.6, tone.wall, 0, 0.03, -0.1));
    for (const [radius, material] of [[r - 0.04, new THREE.MeshStandardMaterial({ color: 0xf6dfa6 })], [r, glass()]] as const) g.add(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, tall, 40, 1, true).translate(0, 0.03 + tall / 2, -0.02), material));
    for (let i = 0; i < 20; i++) { const a = i / 10 * Math.PI; g.add(box(0.014, tall, 0.014, tone.frame, Math.sin(a) * r, 0.03, Math.cos(a) * r - 0.02, 0.002)); }
    g.add(cylinder(r + 0.1, 0.04, tone.frame, 0, tall + 0.03, -0.02, 48), cylinder(r + 0.105, 0.014, tone.accent, 0, tall + 0.036, -0.02, 48), cylinder(r * 0.6, 0.05, 0x5f93b3, 0, tall + 0.07, -0.02, 32));
    for (let i = 0; i < 12; i++) { const a = i / 6 * Math.PI, q = r * 0.6, e = r + 0.09; g.add(rod([Math.sin(a) * q, tall + 0.074, Math.cos(a) * q - 0.02], [Math.sin(a) * e, tall + 0.074, Math.cos(a) * e - 0.02], 0.005, 0xbfc6c8)); } // ribs of the disc
    const line = curve(t => [(2 * t - 1) * (m / 2 + 0.12), tall * 0.8 + 0.05 + 0.16 * (2 * t - 1) ** 2]);
    for (const s of [0, 1]) g.add(sheet(part(line, s ? 0.72 : 0, s ? 1 : 0.28), 0.035, -0.44, 0.42, solid(tone.frame), 'z'));
  }
  // Doors, a canopy with the accent, a lit sign and a clock.
  const z = shape === 'wing' ? 0.42 : front + 0.03;
  for (const x of big ? [-0.3, 0, 0.3] : [-0.1, 0.1]) g.add(box(0.15, 0.2, 0.02, ink, x, 0.03, z, 0.002), box(0.062, 0.18, 0.026, 0xbfe0e8, x - 0.035, 0.03, z, 0.001), box(0.062, 0.18, 0.026, 0xbfe0e8, x + 0.035, 0.03, z, 0.001));
  g.add(box(big ? 1.1 : 0.6, 0.02, 0.14, tone.accent, 0, 0.255, z + 0.05, 0.003), box(big ? 0.56 : 0.3, big ? 0.125 : 0.068, 0.02, ink, 0, 0.275, z + 0.08, 0.002));
  letters(g, 'STATION', 0, big ? 0.297 : 0.289, z + 0.094, big ? 0.08 : 0.04, 0xffffff);
  const up = shape === 'wing' ? tall * (big ? 0.72 : 0.88) : shape === 'wave' ? tall * 0.8 : tall * 0.86, dial = cylinder(big ? 0.075 : 0.055, 0.02, 0xfffdf5, 0, up, z + 0.02, 24), ring = cylinder(big ? 0.088 : 0.066, 0.016, ink, 0, up, z + 0.018, 24);
  dial.rotation.x = ring.rotation.x = Math.PI / 2;
  g.add(ring, dial, box(0.009, big ? 0.05 : 0.038, 0.006, ink, 0, up, z + 0.044, 0.001), box(big ? 0.038 : 0.028, 0.009, 0.006, ink, 0.012, up - 0.003, z + 0.044, 0.001));
  // Lamps by the doors, light under the canopy, posts, a bench and a bin; a flag, and bicycles.
  const near = big ? 0.5 : 0.24;
  for (const s of [-1, 1]) { wallLamp(g, s * near, z + 0.01, 0.17); g.add(cylinder(0.009, 0.23, tone.frame, s * (big ? 0.5 : 0.27), 0.03, z + 0.105, 8)); }
  g.add(box(big ? 0.9 : 0.46, 0.008, 0.05, LAMP, 0, 0.249, z + 0.06, 0), box(big ? 1.1 : 0.6, 0.03, 0.012, tone.accent, 0, 0.25, z + 0.122, 0), box(big ? 1 : 0.5, 0.004, 0.1, 0xb3b0a5, 0, 0.03, z + 0.05, 0));
  g.add(cylinder(0.008, big ? 1 : 0.72, 0xdfe3e6, wide / 2 - 0.02, 0.03, 0.44, 8), box(0.17, 0.1, 0.006, tone.accent, wide / 2 + 0.07 - 0.17, big ? 0.9 : 0.63, 0.44, 0), box(0.17, 0.03, 0.009, 0xf7f4ea, wide / 2 - 0.1, big ? 0.935 : 0.665, 0.44, 0));
  g.add(bin(-near - 0.12, 0.42, 0.03, tone.accent)); for (let i = 0; i < 4; i++) g.add(box(0.006, 0.05, 0.075, 0x99adba, near + 0.12 + i * 0.035, 0.03, 0.42, 0));
  // Out front: planters.
  for (const s of [-1, 1]) for (let i = 0; i < (big ? 3 : 1); i++) { const x = s * (wide / 2 - 0.14 - i * 0.32); if (big || s < 0) planter(g, x, 0.4, 0.22, 0.03); }
  if (big && shape === 'fold') { // a slim clock tower
    g.add(box(0.2, 1.5, 0.2, tone.wall, -1.3, 0.03, 0.05), box(0.012, 1.3, 0.21, tone.accent, -1.3, 0.12, 0.052), box(0.25, 0.04, 0.25, tone.frame, -1.3, 1.53, 0.05), box(0.14, 0.14, 0.215, 0xfffdf5, -1.3, 1.32, 0.05, 0.003), box(0.01, 0.055, 0.22, ink, -1.3, 1.385, 0.05, 0.001));
  }
  return g;
}

// Glass to the street, a planted roof like the house's, and inside it a platform, open to the trains
// behind. Open at both ends too, so any number of them make one long building.
function wing(tone: Tone): THREE.Group {
  const h = 0.5, g = group(box(1, 0.03, 0.96, paving), box(1, PLATFORM - 0.05, 0.62, 0x9b9a92, 0, 0.03, -0.14, 0.002), box(1, 0.02, 0.64, paving, 0, PLATFORM - 0.02, -0.14, 0.002));
  g.add(box(1, 0.006, 0.035, tactile, 0, PLATFORM, -0.36, 0.002), box(1, 0.012, 0.01, tone.accent, 0, PLATFORM - 0.045, -0.462, 0.001));
  // The front, as the house's own.
  const pane = new THREE.Mesh(new THREE.BoxGeometry(1, h, 0.012).translate(0, 0.03 + h / 2, 0.23), clear(tone.tint, 0.6));
  g.add(pane, box(1, 0.07, 0.04, tone.wall, 0, 0.03, 0.23, 0.002), box(1, 0.014, 0.03, tone.frame, 0, 0.03 + h * 0.5, 0.23, 0.002));
  for (let i = 0; i < 8; i++) g.add(box(0.014, h, 0.035, tone.frame, i / 8 - 0.4375, 0.03, 0.238, 0.002));
  // The roof, with skylights, on slim columns along the platform.
  g.add(box(1, 0.045, 0.78, tone.frame, 0, 0.03 + h, -0.1, 0.002), box(1, 0.012, 0.012, tone.accent, 0, 0.045 + h, -0.492, 0.001), box(1, 0.012, 0.012, tone.accent, 0, 0.045 + h, 0.292, 0.001));
  g.add(box(1, 0.012, 0.2, 0x7fa65a, 0, 0.075 + h, 0.12, 0.002), box(1, 0.035, 0.03, tone.frame, 0, 0.075 + h, 0.275, 0), tube(0, h - 0.02, -0.12, 0.7));
  for (let i = 0; i < 6; i++) bush(g, -0.42 + i * 0.168, 0.1 + i % 2 * 0.05, 0.03 + i % 3 * 0.008, 0.085 + h, i % 2 ? 0x6db55c : 0x4f9a56);
  for (const x of [-0.25, 0.25]) {
    g.add(box(0.4, 0.04, 0.26, 0xe4e7ea, x, 0.07 + h, -0.2, 0), box(0.37, 0.046, 0.23, 0x5f93b3, x, 0.07 + h, -0.2, 0), box(0.008, 0.05, 0.24, 0xe4e7ea, x - 0.06, 0.07 + h, -0.2, 0), box(0.008, 0.05, 0.24, 0xe4e7ea, x + 0.06, 0.07 + h, -0.2, 0), cylinder(0.018, h - 0.1, tone.frame, x, PLATFORM, -0.28, 10), cylinder(0.028, 0.02, tone.accent, x, PLATFORM, -0.28, 12));
  }
  bench(g, 0, 0.02, tone);
  planter(g, 0, 0.4, 0.24, 0.03);
  return g;
}

// The flat end of a roof running along z: from the ground up to its line.
export function face(line: Point[], z: number, material: THREE.Material): THREE.Mesh {
  const at: number[] = [], index: number[] = [];
  line.forEach(([x, y], i) => { at.push(x, 0.03, z, x, y - 0.01, z); if (i) { const n = i * 2; index.push(n - 2, n, n + 1, n - 2, n + 1, n - 1); } });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

// ---------- the footbridge ----------

function bridge(tone: Tone, n: number): THREE.Group {
  const g = group(), y = 0.62, ends = [(1 - n) / 2, (n - 1) / 2], bays = n * 3, step = (n - 0.9) / bays, from = -(n - 0.9) / 2;
  g.add(box(0.36, 0.035, n - 0.8, tone.frame, 0, y, 0, 0.004), box(0.3, 0.008, n - 0.9, 0xbdbab0, 0, y + 0.035, 0, 0.001));
  for (const s of [-1, 1]) {
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.2, n - 0.9).translate(s * 0.17, y + 0.14, 0), clear(tone.tint, 0.5)), box(0.02, 0.02, n - 0.8, tone.accent, s * 0.17, y + 0.24, 0, 0.002));
    for (let i = 0; i <= bays; i++) g.add(box(0.014, 0.22, 0.014, tone.frame, s * 0.17, y + 0.02, from + i * step, 0.001));
  }
  const roof = curve(t => [(2 * t - 1) * 0.22, y + 0.3 + 0.07 * Math.sin(Math.PI * t)], 10);
  g.add(sheet(roof, 0.018, 0.38 - n / 2, n / 2 - 0.38, solid(tone.frame), 'z'), box(0.05, 0.008, n - 1, LAMP, 0, y + 0.31, 0, 0));
  seams(g, roof, 0.4 - n / 2, n / 2 - 0.4, 0.14, tone.frame, 'z');
  for (const s of [-1, 1]) g.add(box(0.012, 0.05, n - 0.8, tone.frame, s * 0.186, y - 0.012, 0, 0)); // its girders
  for (let i = 0; i <= bays; i += 3) for (const s of [-1, 1]) g.add(box(0.016, 0.1, 0.016, tone.frame, s * 0.18, y + 0.23, from + i * step, 0.001));
  for (const z of ends) {
    // A glass lift and a flight of stairs down to the platform.
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.02, 0.22).translate(0.3, 0.51, z), clear(tone.tint, 0.6)), box(0.17, 0.2, 0.17, tone.accent, 0.3, 0.16, z), box(0.27, 0.035, 0.27, tone.frame, 0.3, 1.02, z), box(0.2, 0.03, 0.2, CASE, 0.3, 1.055, z, 0), box(0.12, 0.008, 0.12, LAMP, 0.3, 1.012, z, 0), box(0.226, 0.014, 0.226, tone.frame, 0.3, y, z, 0));
    for (const a of [-1, 1]) for (const b of [-1, 1]) g.add(box(0.018, 1.02, 0.018, tone.frame, 0.3 + a * 0.11, 0, z + b * 0.11, 0.001));
    for (let i = 0; i < 9; i++) g.add(box(0.045, 0.02, 0.24, 0xbdbab0, -0.17 - i * 0.034, PLATFORM + (8 - i) * (y - PLATFORM) / 9 + 0.03, z, 0.002));
    for (const s of [-1, 1]) g.add(rod([-0.16, y + 0.12, z + s * 0.125], [-0.46, PLATFORM + 0.1, z + s * 0.125], 0.009, tone.accent), rod([-0.16, y - 0.01, z + s * 0.115], [-0.46, PLATFORM + 0.01, z + s * 0.115], 0.014, tone.frame));
  }
  return g;
}

// ---------- ferries ----------

// A ferry landing: a timber pier one cell wide going out along +x, with a shelter at its land end.
function landing(): THREE.Group {
  const teal = 0x267879, chalk = 0xf3eedf;
  const g = group(box(1.5, 0.03, 0.42, timber, 0.25, 0.05, 0));
  for (let i = 0; i < 15; i++) g.add(box(0.008, 0.004, 0.42, timberDark, -0.45 + i * 0.1, 0.08, 0));
  for (const x of [-0.4, 0, 0.4, 0.9]) for (const s of [-1, 1]) g.add(cylinder(0.025, 0.17, timberDark, x, -0.04, s * 0.2, 8));
  g.add(box(0.36, 0.02, 0.36, teal, -0.22, 0.4, 0));
  for (const x of [-0.37, -0.07]) for (const s of [-1, 1]) g.add(cylinder(0.01, 0.33, chalk, x, 0.08, s * 0.15, 6));
  g.add(box(0.012, 0.2, 0.28, 0x6295b8, -0.38, 0.14, 0));
  return g;
}

// ---------- the square in front of Central ----------

// One cell of its paving, the station behind (-z) and the street in front (+z). The taxis and the bus
// themselves are the kit's, added in cityModels.ts.
function square(tone: Tone, kind: 'square' | 'steps' | 'taxis' | 'bus'): THREE.Group {
  const g = group(box(1, 0.026, 1, paving, 0, 0, 0, 0.002));
  for (const x of [-0.25, 0.25]) g.add(box(0.008, 0.002, 1, 0xb3b0a5, x, 0.026, 0, 0.0005));
  for (const z of [-0.25, 0.25]) g.add(box(1, 0.002, 0.008, 0xb3b0a5, 0, 0.026, z, 0.0005));
  const lamp = (x: number, z: number) => g.add(cylinder(0.011, 0.42, tone.frame, x, 0.026, z, 8), box(0.13, 0.014, 0.05, tone.frame, x, 0.44, z, 0.003), box(0.1, 0.008, 0.035, 0xfff2b0, x, 0.434, z, 0.001));
  const tree = (x: number, z: number, s = 1) => {
    g.add(box(0.26 * s, 0.05, 0.26 * s, tone.wall, x, 0.026, z, 0.006), box(0.22 * s, 0.02, 0.22 * s, 0x4f8d55, x, 0.07, z, 0.008), planted(0.5 * s, x, z, 0.07, x > 0 ? 1 : 2));
    for (const s2 of [-1, 1]) bush(g, x + s2 * 0.07 * s, z + 0.05 * s, 0.03, 0.085, 0x6db55c);
  };
  const seat = (x: number, z: number) => g.add(box(0.24, 0.018, 0.07, timber, x, 0.07, z, 0.004), box(0.2, 0.045, 0.04, tone.frame, x, 0.026, z, 0.003));
  if (kind === 'square') { tree(-0.26, -0.22); tree(0.26, 0.24); seat(0.24, -0.16); seat(-0.24, 0.3); lamp(0, 0.02); }
  if (kind === 'steps') { // the clear way to the doors, bollards at the kerb
    g.add(box(0.5, 0.003, 1, 0xe2dfd4, 0, 0.026, 0, 0.0005));
    for (const x of [-0.42, -0.21, 0, 0.21, 0.42]) g.add(cylinder(0.014, 0.075, tone.frame, x, 0.026, 0.42, 8), cylinder(0.015, 0.012, tone.accent, x, 0.085, 0.42, 8));
    seat(-0.36, -0.2); seat(0.36, -0.2);
  }
  if (kind === 'taxis' || kind === 'bus') {
    // A bay cut into the kerb, its marking, and a shelter behind.
    g.add(box(0.96, 0.004, 0.34, 0x4a4d58, 0, 0.026, 0.3, 0.001), box(0.96, 0.002, 0.012, kind === 'bus' ? 0xf3eedf : tactile, 0, 0.03, 0.14, 0.0005));
    for (const x of [-0.26, 0.26]) g.add(cylinder(0.011, 0.24, tone.frame, x, 0.026, -0.14, 8));
    g.add(of(FELT, box(0.66, 0.016, 0.26, tone.frame, 0, 0.262, -0.08, 0.004)), box(0.5, 0.008, 0.03, LAMP, 0, 0.255, -0.06, 0), box(0.66, 0.01, 0.012, tone.accent, 0, 0.264, 0.055, 0.001));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.17, 0.01).translate(0, 0.14, -0.19), clear(tone.tint, 0.55)));
    seat(0, -0.12);
    g.add(cylinder(0.009, 0.3, tone.frame, 0.42, 0.026, 0.08, 8), box(0.1, 0.07, 0.014, kind === 'bus' ? 0x2f6fb0 : tactile, 0.42, 0.29, 0.08, 0.003));
    if (kind === 'taxis') tree(-0.32, -0.36, 0.8);
  }
  return g;
}

Object.assign(MADE, { 'ferry-landing': landing });
for (const { id, ...tone } of LOOKS) {
  Object.assign(MADE, {
    [`station-${id}-open`]: () => open(tone), [`station-${id}-roofed`]: () => roofed(tone),
    [`station-${id}-hall`]: () => hall(tone, 2), [`station-${id}-central`]: () => hall(tone, 4), [`station-${id}-wing`]: () => wing(tone), [`station-${id}-island`]: () => island(tone, false), [`station-${id}-island-stairs`]: () => island(tone, true),
  });
  for (const kind of ['square', 'steps', 'taxis', 'bus'] as const) MADE[`station-${id}-${kind}`] = () => square(tone, kind);
  for (const n of BRIDGES) MADE[`station-${id}-bridge${n}`] = () => bridge(tone, n);
  for (const w of SHEDS) Object.assign(MADE, { [`station-${id}-shed${w}`]: () => shed(tone, w, false), [`station-${id}-shed${w}end`]: () => shed(tone, w, true) });
}
