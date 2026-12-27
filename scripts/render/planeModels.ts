// The planes of the airport (docs/airport.md), true to the cars beside them: a sedan here is 0.43 of a road
// cell long, so a cell is METRES long. They are made in metres, and face +z; `y` 0 is the ground.
//
//   light       one propeller, high wings on struts          8.3 m, 11 across
//   courier     two propellers, a T tail: the agents' own    14.2 m, 16.4 across
//   commuter    two big propellers under high wings          22.7 m, 24.6 across
//   jet         two engines at the tail                      27 m, 22 across
//   airliner    two engines under swept wings                33.8 m, 33 across
//   cargo       the airliner without windows, with its big door
//
// `color` is the airline's: the tail, a sweep up the body, the engines and the wings' tips.
import * as THREE from 'three';
import { both, CHROME, DARK, GLASS, materialOf, patch, SEAM, shape, SKY, TYRE, shade, words, type Section } from './carModels.ts';
import { SKIN } from './surfaces.ts';
import { METRES } from '../../shared/city/ships.ts';
import { group, MADE } from './made.ts';

export { METRES }; // of a road cell
export type PlaneKind = 'light' | 'courier' | 'commuter' | 'jet' | 'airliner' | 'cargo';
export type Gear = 'down' | 'up';
const WHITE = 0xf4f5f3, BELLY = 0xc9ced4, WING = 0xb4bcc5, METAL = 0xdde1e6, FLAP = 0x8f98a3, STRUT = 0x9aa1aa, HOT = 0x6b6f76;

// ---------- the body ----------

type Hull = { top: (z: number) => number; low: (z: number) => number; wide: (z: number) => number; nose: number; tail: number; ends: number[] }; // ends: where the skin is divided, more finely at the nose
const ROUND = Array.from({ length: 13 }, (_, i) => -Math.PI / 2 + Math.PI * i / 12);
const skin = (h: Hull): Section => z => { const t = h.top(z), b = h.low(z), w = h.wide(z); return ROUND.map(a => [Math.max(0, Math.cos(a) * w), (t + b) / 2 + Math.sin(a) * (t - b) / 2]); };
// A height as a share of the way round (0 the keel, 1 the crown).
const up = (h: Hull, z: number, y: number) => { const t = h.top(z), b = h.low(z); return Math.asin(Math.max(-1, Math.min(1, (y - (t + b) / 2) / ((t - b) / 2)))) / Math.PI + 0.5; };

function body(h: Hull, color: number, belly: number, line: number): THREE.Group {
  const g = new THREE.Group(), s = skin(h);
  h.ends.slice(1).forEach((z, i) => {
    const from = h.ends[i]!, zs = Math.ceil((z - from) * (i === h.ends.length - 2 ? 6 : 1.6));
    const top = patch(s, [from, z], [line, 1], color, 0, zs, 18); if (h.nose > 8) top.traverse(o => { if ((o as THREE.Mesh).isMesh) Object.assign((o as THREE.Mesh).material as THREE.MeshStandardMaterial, { metalness: SKIN / 255, roughness: 0.34 }); }); // panels
    g.add(top, patch(s, [from, z], [0, line], belly, 0, zs, 10));
  });
  return g;
}
// The windows in a row: a pale frame round each.
const frames = (h: Hull, from: number, step: number, n: number, y0: number, y1: number, long: number, not: number[] = []) => group(...Array.from({ length: n }, (_, i) => not.includes(i) ? group() : pane(h, from - i * step, y0 - 0.07, y1 + 0.07, long + 0.14, 0xc3c9d0, 0.024)));
// A pane or a door at this height, `long` along the body.
const pane = (h: Hull, z: number, y0: number, y1: number, long: number, color: number, off = 0.03) => band(h, z - long / 2, z + long / 2, () => up(h, z, y0), () => up(h, z, y1), color, off, 3, 6);
function door(h: Hull, z: number, y: number, high: number, long: number): THREE.Group {
  const e = 0.05;
  return group(pane(h, z - long / 2, y, y + high, e, SEAM), pane(h, z + long / 2, y, y + high, e, SEAM), pane(h, z, y + high, y + high + e, long, SEAM), pane(h, z, y - e, y, long, SEAM), pane(h, z, y + high * 0.62, y + high * 0.8, long * 0.24, GLASS, 0.035));
}

// ---------- wings, tails and fins: outlines like a real wing's, set out along the span ----------

type Rib = { at: [number, number, number]; long: number; thick: number; lean?: number }; // at: its front edge. lean: 0 lies flat, PI/2 stands
const OUTLINE: [number, number][] = [[0, 0], [0.012, 0.28], [0.05, 0.56], [0.14, 0.86], [0.3, 1], [0.5, 0.84], [0.74, 0.46], [1, 0.03], [0.74, -0.2], [0.5, -0.36], [0.3, -0.42], [0.14, -0.4], [0.05, -0.28], [0.012, -0.14]];
const onRib = (r: Rib, t: number, h: number): THREE.Vector3 => { const a = r.lean ?? 0; return new THREE.Vector3(r.at[0] - Math.sin(a) * h * r.thick, r.at[1] + Math.cos(a) * h * r.thick, r.at[2] - t * r.long); };
const between = (a: Rib, b: Rib, k: number): Rib => { const m = (p: number, q: number) => p + (q - p) * k; return { at: [m(a.at[0], b.at[0]), m(a.at[1], b.at[1]), m(a.at[2], b.at[2])], long: m(a.long, b.long), thick: m(a.thick, b.thick), lean: m(a.lean ?? 0, b.lean ?? 0) }; };
const ribAt = (ribs: Rib[], s: number): Rib => { const f = Math.min(s, 1) * (ribs.length - 1), i = Math.min(Math.floor(f), ribs.length - 2); return between(ribs[i]!, ribs[i + 1]!, f - i); };

function mesh(at: number[], index: number[], color: number): THREE.Mesh {
  const q = new THREE.BufferGeometry();
  q.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); q.setIndex(index); q.computeVertexNormals();
  return new THREE.Mesh(q, materialOf(color));
}
function wing(ribs: Rib[], color: number): THREE.Mesh {
  const at: number[] = [], index: number[] = [], n = OUTLINE.length;
  ribs.forEach((r, i) => {
    for (const [t, h] of OUTLINE) at.push(...onRib(r, t, h).toArray());
    if (i) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; index.push(a - n, a, b, a - n, b, b - n); }
  });
  for (const [first, flip] of [[0, false], [(ribs.length - 1) * n, true]] as const) for (let j = 1; j + 1 < n; j++) index.push(first, first + (flip ? j : j + 1), first + (flip ? j + 1 : j));
  return mesh(at, index, color);
}
const HIGH = (t: number) => { for (let i = 1; i < 8; i++) { const [a, p] = OUTLINE[i - 1]!, [b, q] = OUTLINE[i]!; if (t <= b) return p + (q - p) * (t - a) / (b - a); } return 0; };
// A piece of its upper side in another colour: the metal front edge, the flaps, the lines between them. `faces` 2: both sides, for a fin.
function piece(ribs: Rib[], [s0, s1]: [number, number], [t0, t1]: [number, number], color: number, off = 0.02, faces = 1): THREE.Group {
  const g = new THREE.Group(), N = 8, M = 5;
  for (let f = 0; f < faces; f++) {
    const at: number[] = [], index: number[] = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
      const r = ribAt(ribs, s0 + (s1 - s0) * i / N), t = t0 + (t1 - t0) * j / M, h = HIGH(t) + off / r.thick;
      at.push(...onRib(r, t, f ? -(HIGH(t) * 0.43 + off / r.thick) : h).toArray());
      if (i && j) { const a = i * (M + 1) + j, b = a - M - 1; index.push(b - 1, a, b, b - 1, a - 1, a); }
    }
    g.add(mesh(at, index, color));
  }
  return g;
}
const mirrored = (ribs: Rib[]): Rib[] => ribs.map(r => ({ ...r, at: [-r.at[0], r.at[1], r.at[2]], lean: -(r.lean ?? 0) }));
type Trim = { flaps?: [number, number]; ailerons?: [number, number]; tip?: number; slats?: boolean };
function wings(ribs: Rib[], color: number, trim: Trim = {}, tip = WHITE): THREE.Group {
  return both(side => {
    const r = side > 0 ? ribs : mirrored(ribs), g = group(wing(r, color));
    if (trim.slats) g.add(piece(r, [0.04, trim.tip ?? 1], [0, 0.07], METAL));
    for (const span of [trim.flaps, trim.ailerons]) if (span) {
      g.add(piece(r, span, [0.72, 0.98], span === trim.flaps ? FLAP : 0xa5aeb8), piece(r, span, [0.705, 0.72], SEAM, 0.024));
      for (const s of span) g.add(piece(r, [s - 0.003, s + 0.003], [0.705, 0.98], SEAM, 0.026));
    }
    if (trim.tip) g.add(piece(r, [trim.tip, 1], [0, 1], tip, 0.012, 2));
    return g;
  });
}

// ---------- engines, propellers, wheels ----------

const turned = (points: [number, number][], color: number, sides = 28) => { const m = new THREE.Mesh(new THREE.LatheGeometry(points.map(([r, z]) => new THREE.Vector2(r, z)), sides), materialOf(color)); m.rotation.x = Math.PI / 2; return m; }; // points: [radius, how far ahead]
function fan(x: number, y: number, z: number, r: number, long: number, color: number): THREE.Group {
  const g = group(
    turned([[r * 0.8, long * 0.5], [r * 0.93, long * 0.44], [r, long * 0.22], [r, -long * 0.05], [r * 0.9, -long * 0.3], [r * 0.78, -long * 0.42]], color),
    turned([[r * 0.74, long * 0.4], [r * 0.79, long * 0.5], [r * 0.86, long * 0.515], [r * 0.95, long * 0.45], [r * 0.965, long * 0.4]], CHROME), // the lip
    turned([[r * 0.74, long * 0.42], [r * 0.76, long * 0.2]], DARK), turned([[r * 0.78, -long * 0.42], [r * 0.6, -long * 0.38]], DARK),
    turned([[r * 0.6, -long * 0.3], [r * 0.5, -long * 0.52]], HOT), turned([[r * 0.34, -long * 0.4], [0.01, -long * 0.72]], HOT, 16),
  );
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r * 0.76, 24), materialOf(0x2c3036)); disc.position.z = long * 0.24; g.add(disc);
  for (let i = 0; i < 16; i++) { const b = new THREE.Mesh(new THREE.PlaneGeometry(r * 0.07, r * 0.66), materialOf(0x7f8791)); b.position.set(0, r * 0.41, 0); const a = group(b); a.rotation.z = i * Math.PI / 8; a.position.z = long * 0.26; g.add(a); }
  const spinner = turned([[0.01, long * 0.4], [r * 0.12, long * 0.33], [r * 0.2, long * 0.24]], 0xd9dde2, 14); g.add(spinner);
  g.position.set(x, y, z);
  return g;
}
// Blades standing still, or the disc they blur into.
function propeller(x: number, y: number, z: number, r: number, blades: number, still: boolean, color: number): THREE.Group {
  const g = group(turned([[0.01, r * 0.26], [r * 0.09, r * 0.17], [r * 0.14, 0], [r * 0.14, -r * 0.08]], color, 16));
  for (let i = 0; i < blades; i++) {
    const long = r * 0.88, w = r * 0.13, s = new THREE.Shape();
    s.moveTo(-w * 0.3, 0); s.quadraticCurveTo(-w * 0.9, long * 0.5, -w * 0.42, long); s.lineTo(w * 0.42, long); s.quadraticCurveTo(w * 0.9, long * 0.5, w * 0.3, 0);
    const m = materialOf(0x24272c), blade = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: r * 0.02, bevelEnabled: false }), m); blade.position.y = r * 0.12; blade.rotation.y = 0.45;
    const e = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8, long * 0.09, r * 0.03), materialOf(0xf0c13a)); e.position.set(0, r * 0.95, r * 0.01); e.rotation.y = 0.45;
    if (!still) for (const q of [m, e.material as THREE.MeshStandardMaterial]) { q.transparent = true; q.opacity = 0.35; }
    const a = group(blade, e); a.rotation.z = (i / blades) * Math.PI * 2 + 0.35; g.add(a);
  }
  if (!still) for (const [a, b, c, o] of [[0.14, 0.9, 0x3b4048, 0.2], [0.9, 1, 0xe8c65a, 0.34]] as const) { const m = new THREE.Mesh(new THREE.RingGeometry(r * a, r * b, 40), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false })); m.position.z = 0.02; g.add(m); }
  g.position.set(x, y, z);
  return g;
}
const bar = (a: [number, number, number], b: [number, number, number], r: number, color: number) => {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, from.distanceTo(to), 8), materialOf(color));
  m.position.copy(from).lerp(to, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
  return m;
};
function tyre(x: number, r: number, z: number, w: number): THREE.Group {
  const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 20), materialOf(TYRE)), h = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.52, r * 0.52, w * 1.06, 14), materialOf(METAL)), g = group(t, h);
  g.rotation.z = Math.PI / 2; g.position.set(x, r, z);
  return g;
}
// A leg with two wheels, up to `y`, and its door.
const leg = (x: number, z: number, y: number, r: number, gap: number, hatch = true) => group(tyre(x - gap, r, z, r * 0.55), tyre(x + gap, r, z, r * 0.55), bar([x - gap, r, z], [x + gap, r, z], r * 0.16, STRUT), bar([x, r, z], [x, y, z], r * 0.22, METAL), bar([x, r + (y - r) * 0.35, z], [x, y, z + (y - r) * 0.7], r * 0.12, STRUT),
  ...(hatch ? [both(s => { const d = new THREE.Mesh(new THREE.BoxGeometry(0.05, (y - r) * 0.6, r * 1.9), materialOf(BELLY)); d.position.set(x + s * gap * 1.7, y - (y - r) * 0.3, z); return d; })] : []));

// Letters on the body's side, blades that talk to the ground, the slits that let its static go, a line where walking on the wing is allowed.
const named = (text: string, high: number, x: number, y: number, z: number, color: number) => { const w = words(text, high, x, y, z, color); for (const c of w.children) c.scale.z = 4; return w; };
const blade = (y: number, z: number, k = 1) => { const m = new THREE.Mesh(new THREE.ConeGeometry(0.16 * k, 0.5 * k, 4), materialOf(WHITE)); m.scale.x = 0.25; m.position.set(0, y + 0.2 * k, z); return m; };
const onWing = (ribs: Rib[], s0: number, s1: number, tip: number) => both(side => { const r = side > 0 ? ribs : mirrored(ribs), g = group(piece(r, [s0, s1], [0.2, 0.216], 0x3b424b, 0.024), piece(r, [s0, s1], [0.66, 0.676], 0x3b424b, 0.024), piece(r, [s1 - 0.004, s1], [0.2, 0.676], 0x3b424b, 0.026)); for (let i = 0; i < 4; i++) { const q = ribAt(r, tip - i * 0.07), z = q.at[2] - q.long; g.add(bar([q.at[0], q.at[1], z + 0.05], [q.at[0], q.at[1], z - 0.3], 0.02, DARK)); } return g; });
// The black ring round a nacelle where it opens, and a pale swirl on its spinner.
const cowl = (x: number, y: number, z: number, r: number, long: number, color: number) => group(...[0.1, -0.16].map(k => { const m = new THREE.Mesh(new THREE.TorusGeometry(r * 1.0, r * 0.014, 4, 28), materialOf(shade(color, 0.45))); m.position.set(x, y, z + long * k); return m; }), (() => { const m = new THREE.Mesh(new THREE.TorusGeometry(r * 0.1, r * 0.022, 4, 12, 4.4), materialOf(WHITE)); m.position.set(x, y, z + long * 0.345); return m; })());

// Lamps: red to the left, green to the right, white at the tail, a red beacon. Seen by day as small glass.
const lamp = (x: number, y: number, z: number, r: number, color: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), materialOf(color)); m.position.set(x, y, z); return m; };

// ---------- the airline's colours ----------

// A piece of the body between two edges that rise or fall along it.
function band(h: Hull, z0: number, z1: number, low: (z: number) => number, high: (z: number) => number, color: number, off: number, N = 48, M = 14): THREE.Group {
  const s = skin(h), on = (z: number, v: number) => { const pts = s(z), f = Math.min(1, Math.max(0, v)) * (pts.length - 1), i = Math.min(Math.floor(f), pts.length - 2), k = f - i, a = pts[i]!, b = pts[i + 1]!; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k] as const; };
  return both(side => {
    const at: number[] = [], index: number[] = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
      const z = z0 + (z1 - z0) * i / N, v = low(z) + (high(z) - low(z)) * j / M, [x, y] = on(z, v), a = Math.PI * (v - 0.5);
      at.push(side * (x + Math.cos(a) * off), y + Math.sin(a) * off, z);
      if (i && j) { const p = i * (M + 1) + j, q = p - M - 1; index.push(...(side > 0 ? [q - 1, p, q, q - 1, p - 1, p] : [q - 1, q, p, q - 1, p, p - 1])); }
    }
    return mesh(at, index, color);
  });
}
// A sweep of colour from low on the body up into the tail, and a pale line that runs ahead of it.
function sweep(h: Hull, color: number, from: number, to: number): THREE.Group {
  const rise = (z: number) => 0.3 + 0.7 * (1 - Math.min(1, Math.max(0, (z - to) / (from - to)))) ** 1.8, pale = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45).getHex(), ahead = (from - to) * 0.16;
  return group(band(h, to, from, () => 0.29, rise, color, 0.03), band(h, to + ahead, from + ahead, z => rise(z - ahead) + 0.012, z => rise(z - ahead) + 0.012 + 0.03 * Math.min(1, (from + ahead - z) / 3), pale, 0.026));
}

// The cockpit's windows: one band of glass round the nose between two heights, cut off at a slant behind, with hairline frames where its panes meet.
function cockpit(h: Hull, low: number, high: number, reach: number, frames = [0, 0.44, 0.74]): THREE.Group {
  const crown = (y: number) => { let a = h.nose - 0.02, b = h.nose - (h.nose - h.tail) * 0.45; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (h.top(m) < y) a = m; else b = m; } return (a + b) / 2; }; // where the top of the nose is this high
  const s = skin(h), g = new THREE.Group();
  const on = (k: number, t: number, off: number) => {
    const y = low + (high - low) * t, z = crown(y) + (crown(low) - crown(y)) * 0.55 * k - k ** 1.7 * reach * (1 - 0.16 * t) - 0.0005, v = up(h, z, Math.min(y, h.top(z))), pts = s(z), f = Math.min(v, 1) * (pts.length - 1), i = Math.min(Math.floor(f), pts.length - 2), q = f - i, a = pts[i]!, b = pts[i + 1]!, lean = Math.PI * (v - 0.5);
    return [a[0] + (b[0] - a[0]) * q + Math.cos(lean) * off, a[1] + (b[1] - a[1]) * q + Math.sin(lean) * off, z + off * 0.6] as const;
  };
  const sheet = (k0: number, k1: number, t0: number, t1: number, color: number, off: number) => both(side => {
    const at: number[] = [], index: number[] = [], N = 8, M = 8;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
      const [x, y, z] = on(k0 + (k1 - k0) * i / N, t0 + (t1 - t0) * j / M, off); at.push(x * side, y, z);
      if (i && j) { const a = i * (M + 1) + j, b = a - M - 1; index.push(...(side > 0 ? [b - 1, b, a, b - 1, a, a - 1] : [b - 1, a, b, b - 1, a - 1, a])); }
    }
    return mesh(at, index, color);
  });
  const wide = (h.nose - h.tail) * 0.0011, thin = (k: number) => { const [a, b] = [on(k, 0.5, 0), on(Math.min(1, k + 0.02), 0.5, 0)]; return wide * 0.02 / Math.max(1e-4, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); };
  g.add(sheet(0, 1, 0, 1, GLASS, 0.035), sheet(0, 0.985, 0.8, 0.9, 0x3d4d5d, 0.04));
  for (const k of frames) g.add(sheet(Math.max(0, k - thin(k)), k + thin(k), 0, 1, WHITE, 0.045));
  return g;
}

// ---------- each plane ----------

function light(color: number, still: boolean): THREE.Group {
  const h: Hull = {
    nose: 3.1, tail: -5, ends: [-5, -1.2, 1.35, 3.1],
    top: shape([-5, 1.62], [-1.4, 1.95], [-0.7, 2.2], [0.75, 2.24], [1.35, 1.74], [2.4, 1.62], [3.1, 1.42]), low: shape([-5, 1.36], [-1.2, 0.86], [0.2, 0.68], [2.2, 0.74], [3.1, 0.98]),
    wide: shape([-5, 0.07], [-1.6, 0.4], [-0.6, 0.55], [1.2, 0.56], [2.4, 0.46], [3.1, 0.3]),
  };
  const s = skin(h), g = group(body(h, WHITE, color, 0.4));
  g.add(patch(s, [-5, 3.05], [0.4, 0.45], 0x2d3742, 0.008, 40, 2)); // the line along it
  g.add(cockpit(h, 1.78, 2.15, 0.4, []));
  for (const [a, b] of [[-1.35, -0.55], [-0.45, 0.72]] as const) g.add(patch(s, [a, b], [0.6, 0.8], GLASS, 0.01, 5, 5), patch(s, [a + 0.08, b - 0.08], [0.73, 0.77], SKY, 0.015, 4, 2));
  g.add(pane(h, 0.14, 0.95, 2.02, 0.03, SEAM), pane(h, 0.98, 0.95, 1.5, 0.03, SEAM));
  const W: Rib[] = [{ at: [0, 2.24, 0.95], long: 1.62, thick: 0.13 }, { at: [2.9, 2.32, 0.95], long: 1.6, thick: 0.12 }, { at: [5.3, 2.4, 0.78], long: 1.15, thick: 0.07 }, { at: [5.5, 2.41, 0.62], long: 0.9, thick: 0.03 }];
  g.add(wings(W, WHITE, { flaps: [0.1, 0.42], ailerons: [0.46, 0.76], tip: 0.8 }, color));
  g.add(both(x => bar([x * 0.5, 0.86, 0.35], [x * 2.6, 2.28, 0.5], 0.035, WHITE)));
  g.add(wings([{ at: [0, 1.5, -4.05], long: 1.05, thick: 0.05 }, { at: [1.65, 1.5, -4.25], long: 0.75, thick: 0.03 }], WHITE, { ailerons: [0.1, 0.95] }));
  const F: Rib[] = [{ at: [0, 1.6, -3.35], long: 1.65, thick: 0.05, lean: Math.PI / 2 }, { at: [0, 2.0, -3.95], long: 1.2, thick: 0.045, lean: Math.PI / 2 }, { at: [0, 2.85, -4.6], long: 0.75, thick: 0.03, lean: Math.PI / 2 }];
  g.add(wing(F, color), piece(F, [0.1, 0.95], [0.6, 0.62], SEAM, 0.01, 2));
  g.add(propeller(0, 1.2, 3.12, 0.95, 2, still, color), both(x => lamp(x * 0.2, 0.95, 3.02, 0.07, 0xf4f7fa)));
  g.add(both(x => group(tyre(x * 1.25, 0.24, -0.1, 0.17), bar([x * 0.35, 0.8, -0.1], [x * 1.2, 0.26, -0.1], 0.045, WHITE))), tyre(0, 0.2, 2.15, 0.14), bar([0, 0.2, 2.15], [0, 0.85, 2.05], 0.045, STRUT));
  g.add(lamp(-5.5, 2.42, 0.4, 0.06, 0xd8262c), lamp(5.5, 2.42, 0.4, 0.06, 0x24a148));
  g.add(named('GTF', 0.42, 0.42, 1.36, -2.6, shade(color, 0.8)), blade(2.0, -1.7, 0.6), onWing(W, 0.04, 0.2, 0.9), patch(s, [-4.9, 3.0], [0.33, 0.38], shade(color, 1.4), 0.01, 30, 2));
  return g;
}

function courier(color: number, still: boolean, gear: Gear): THREE.Group {
  const h: Hull = {
    nose: 7, tail: -7, ends: [-7, -2.4, 2.8, 7],
    top: shape([-7, 2.62], [-3.4, 2.72], [2.6, 2.74], [3.5, 2.62], [4.5, 2.12], [6, 1.85], [6.8, 1.6], [7, 1.44]), low: shape([-7, 2.3], [-3.4, 1.36], [-1.4, 1.06], [4, 1.06], [6, 1.16], [6.8, 1.28], [7, 1.38]),
    wide: shape([-7, 0.08], [-3.2, 0.64], [-1.2, 0.8], [3.2, 0.8], [5, 0.62], [6.4, 0.34], [7, 0.05]),
  };
  const s = skin(h), g = group(body(h, WHITE, BELLY, 0.3), sweep(h, color, 2.6, -6.6));
  g.add(cockpit(h, 2.12, 2.5, 0.95));
  for (let i = 0; i < 7; i++) g.add(pane(h, 2.5 - i * 0.72, 2.0, 2.4, 0.34, GLASS), pane(h, 2.5 - i * 0.72, 2.3, 2.37, 0.26, SKY, 0.036));
  g.add(door(h, -2.75, 1.45, 1.12, 0.7));
  const W: Rib[] = [{ at: [0.2, 1.32, 1.35], long: 2.4, thick: 0.2 }, { at: [2.6, 1.46, 1.2], long: 2.05, thick: 0.17 }, { at: [7.3, 1.86, 0.62], long: 1.1, thick: 0.08 }, { at: [8, 1.96, 0.48], long: 0.9, thick: 0.05, lean: 0.4 }, { at: [8.2, 2.5, 0.1], long: 0.5, thick: 0.03, lean: 1.4 }];
  g.add(wings(W, WHITE, { flaps: [0.06, 0.44], ailerons: [0.46, 0.72], tip: 0.76, slats: true }, color));
  g.add(both(x => {
    const n = group(turned([[0.16, 1.55], [0.36, 1.2], [0.46, 0.5], [0.44, -0.6], [0.28, -1.5], [0.1, -1.9]], color, 20), turned([[0.17, 1.56], [0.26, 1.4], [0.34, 1.24]], CHROME, 20)); n.scale.y = 1.12; n.position.set(x * 2.55, 1.66, 1.4);
    const pipe = bar([x * 2.2, 1.6, 2.1], [x * 2.02, 1.62, 1.65], 0.09, HOT);
    return group(n, pipe, propeller(x * 2.55, 1.66, 2.98, 1.18, 4, still, WHITE));
  }));
  const F: Rib[] = [{ at: [0, 2.5, -3.9], long: 2.9, thick: 0.1, lean: Math.PI / 2 }, { at: [0, 3.0, -4.75], long: 2.05, thick: 0.1, lean: Math.PI / 2 }, { at: [0, 4.5, -5.75], long: 1.2, thick: 0.08, lean: Math.PI / 2 }];
  g.add(wing(F, color), piece(F, [0.42, 0.98], [0.68, 0.7], SEAM, 0.012, 2));
  g.add(wings([{ at: [0, 4.5, -5.6], long: 1.45, thick: 0.08 }, { at: [2.7, 4.52, -6.15], long: 0.75, thick: 0.05 }], WHITE, { ailerons: [0.08, 0.95], slats: true }));
  if (gear === 'down') g.add(leg(0, 5.2, 1.2, 0.25, 0.14, false), both(x => leg(x * 2.55, 0.75, 1.5, 0.32, 0.17)));
  g.add(lamp(-8.2, 2.4, 0, 0.07, 0xd8262c), lamp(8.2, 2.4, 0, 0.07, 0x24a148), lamp(0, 2.76, -0.6, 0.08, 0xd8262c));
  g.add(frames(h, 2.5, 0.72, 7, 2.0, 2.4, 0.34), blade(2.72, 1.4, 0.8), onWing(W, 0.05, 0.2, 0.7), named('POST', 0.5, 0.82, 1.4, 3, color), patch(s, [-6.8, 6.6], [0.3, 0.335], color, 0.028, 30, 2));
  return g;
}

function commuter(color: number, still: boolean, gear: Gear): THREE.Group {
  const h: Hull = {
    nose: 10.6, tail: -12, ends: [-12, -4.4, 6.4, 10.6],
    top: shape([-12, 3.5], [-6, 3.72], [7, 3.72], [8.2, 3.5], [9.2, 2.85], [10.2, 2.4], [10.6, 2.02]), low: shape([-12, 3.0], [-7, 1.75], [-3.6, 1.0], [8, 1.0], [9.6, 1.24], [10.3, 1.55], [10.6, 1.88]),
    wide: shape([-12, 0.14], [-7, 1.02], [-3.4, 1.4], [7, 1.4], [9, 1.08], [10, 0.62], [10.6, 0.07]),
  };
  const s = skin(h), g = group(body(h, WHITE, BELLY, 0.27), sweep(h, color, 0.5, -11.4));
  g.add(cockpit(h, 2.78, 3.3, 1.15));
  for (let i = 0; i < 16; i++) g.add(pane(h, 6 - i * 0.79, 2.5, 2.96, 0.32, GLASS), pane(h, 6 - i * 0.79, 2.84, 2.93, 0.26, SKY, 0.036));
  g.add(door(h, -7.3, 2.0, 1.45, 0.75), door(h, 7.0, 1.55, 1.6, 0.9));
  // High wings on a fairing, engines under them, the wheels in blisters on the body.
  const W: Rib[] = [{ at: [0, 3.86, 1.5], long: 2.6, thick: 0.26 }, { at: [4.4, 3.9, 1.5], long: 2.55, thick: 0.24 }, { at: [8.4, 3.86, 1.2], long: 1.95, thick: 0.17 }, { at: [12, 3.82, 0.85], long: 1.35, thick: 0.1 }, { at: [12.3, 3.82, 0.6], long: 0.95, thick: 0.05 }];
  const hump = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), materialOf(WHITE)); hump.scale.set(0.9, 0.36, 2.9); hump.position.set(0, 3.68, 0.2); g.add(hump);
  g.add(wings(W, WING, { flaps: [0.05, 0.44], ailerons: [0.55, 0.74], tip: 0.75, slats: true }, color));
  g.add(both(x => {
    const n = group(turned([[0.22, 2.0], [0.46, 1.6], [0.62, 0.8], [0.6, -0.8], [0.4, -2.2], [0.12, -2.9]], WHITE, 22), turned([[0.45, 1.62], [0.61, 0.95], [0.63, 0.7]], color, 22)); n.scale.y = 1.2; n.position.set(x * 4.05, 3.5, 1.7);
    const scoop = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 8), materialOf(DARK)); scoop.scale.set(1.2, 0.55, 1); scoop.position.set(x * 4.05, 3.02, 3.0);
    return group(n, scoop, propeller(x * 4.05, 3.5, 3.72, 1.95, 6, still, WHITE), piece(x > 0 ? W : mirrored(W), [0.055, 0.075], [0.74, 1], SEAM));
  }));
  g.add(both(x => { const b = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), materialOf(BELLY)); b.scale.set(0.55, 0.6, 2.3); b.position.set(x * 1.3, 1.35, -0.2); return b; }));
  const F: Rib[] = [{ at: [0, 3.55, -5.6], long: 5.4, thick: 0.14, lean: Math.PI / 2 }, { at: [0, 4.4, -8.1], long: 3.5, thick: 0.15, lean: Math.PI / 2 }, { at: [0, 7.3, -9.7], long: 1.8, thick: 0.12, lean: Math.PI / 2 }];
  g.add(wing(F, color), piece(F, [0.4, 0.98], [0.66, 0.68], SEAM, 0.016, 2));
  g.add(wings([{ at: [0, 7.35, -9.4], long: 2.2, thick: 0.14 }, { at: [3.6, 7.38, -10], long: 1.3, thick: 0.07 }], WHITE, { ailerons: [0.06, 0.95], slats: true }));
  if (gear === 'down') g.add(leg(0, 8.1, 1.3, 0.3, 0.2), both(x => leg(x * 1.7, -0.3, 1.2, 0.44, 0.24, false)));
  g.add(lamp(-12.3, 3.84, 0.4, 0.09, 0xd8262c), lamp(12.3, 3.84, 0.4, 0.09, 0x24a148), lamp(0, 4.14, -0.8, 0.1, 0xd8262c));
  g.add(frames(h, 6, 0.79, 16, 2.5, 2.96, 0.32), blade(3.7, 4.6), blade(3.7, -3.4), onWing(W, 0.05, 0.14, 0.72), named('ISLES', 0.82, 1.42, 1.6, 4.1, color), patch(s, [-11.6, 10], [0.27, 0.3], color, 0.028, 40, 2));
  return g;
}

function jet(color: number, gear: Gear): THREE.Group {
  const h: Hull = {
    nose: 12.6, tail: -13.4, ends: [-13.4, -5, 7.6, 12.6],
    top: shape([-13.4, 3.6], [-8, 3.86], [8.4, 3.86], [9.8, 3.55], [10.9, 2.9], [12.1, 2.36], [12.6, 1.98]), low: shape([-13.4, 3.1], [-8.6, 1.75], [-4.5, 1.16], [9.4, 1.16], [11.4, 1.4], [12.3, 1.66], [12.6, 1.86]),
    wide: shape([-13.4, 0.16], [-8.6, 1.0], [-4.5, 1.35], [8.2, 1.35], [10.4, 1.05], [11.8, 0.6], [12.6, 0.06]),
  };
  const s = skin(h), g = group(body(h, WHITE, BELLY, 0.28), sweep(h, color, 0.5, -12.8));
  g.add(cockpit(h, 2.92, 3.42, 1.25));
  for (let i = 0; i < 19; i++) g.add(pane(h, 7 - i * 0.79, 2.66, 3.08, 0.28, GLASS), pane(h, 7 - i * 0.79, 2.98, 3.05, 0.22, SKY, 0.036));
  g.add(door(h, 8.2, 1.75, 1.6, 0.85), door(h, -8.6, 2.3, 1.2, 0.8));
  const W: Rib[] = [{ at: [0.4, 1.4, 2.6], long: 5.6, thick: 0.34 }, { at: [3.4, 1.62, 0.6], long: 3.3, thick: 0.24 }, { at: [6.8, 1.85, -1.5], long: 2.3, thick: 0.16 }, { at: [10.2, 2.08, -3.6], long: 1.35, thick: 0.08 }, { at: [10.55, 2.2, -3.95], long: 1.15, thick: 0.05, lean: 0.8 }, { at: [10.85, 3.35, -4.75], long: 0.55, thick: 0.03, lean: 1.4 }];
  g.add(wings(W, WING, { flaps: [0.09, 0.39], ailerons: [0.42, 0.57], tip: 0.64, slats: true }, color));
  g.add(both(x => { const p = wing([{ at: [x * 0.9, 3.0, -5.9], long: 2.6, thick: 0.2 }, { at: [x * 1.95, 3.08, -6.1], long: 2.2, thick: 0.18 }], WHITE); return group(p, fan(x * 2.3, 3.1, -7.1, 0.78, 3.9, color)); }));
  const F: Rib[] = [{ at: [0, 3.6, -8.1], long: 5, thick: 0.17, lean: Math.PI / 2 }, { at: [0, 4.5, -9.4], long: 3.8, thick: 0.17, lean: Math.PI / 2 }, { at: [0, 7.4, -11.9], long: 2.1, thick: 0.13, lean: Math.PI / 2 }];
  g.add(wing(F, color), piece(F, [0.4, 0.98], [0.7, 0.72], SEAM, 0.016, 2));
  g.add(wings([{ at: [0, 7.45, -11.4], long: 2.7, thick: 0.16 }, { at: [4.2, 7.5, -13.4], long: 1.25, thick: 0.07 }], WHITE, { ailerons: [0.06, 0.95], slats: true }));
  if (gear === 'down') g.add(leg(0, 9.4, 1.5, 0.3, 0.2), both(x => leg(x * 1.9, -2.2, 1.6, 0.46, 0.27)));
  g.add(lamp(-10.2, 2.1, -3.6, 0.1, 0xd8262c), lamp(10.2, 2.1, -3.6, 0.1, 0x24a148), lamp(0, 3.92, 0.5, 0.1, 0xd8262c));
  g.add(frames(h, 7, 0.79, 19, 2.66, 3.08, 0.28), blade(3.84, 5.4), blade(3.84, -2.6), onWing(W, 0.09, 0.3, 0.55), named('SKYWAY', 0.86, 1.37, 1.74, 5.3, color), patch(s, [-13, 12], [0.28, 0.31], color, 0.028, 40, 2), both(x => cowl(x * 2.3, 3.1, -7.1, 0.99, 3.9, color)));
  return g;
}

function airliner(color: number, gear: Gear, cargo = false): THREE.Group {
  const h: Hull = {
    nose: 16, tail: -17.8, ends: [-17.8, -6, 10.4, 16],
    top: shape([-17.8, 5.3], [-11, 5.72], [10.6, 5.72], [12.3, 5.4], [13.6, 4.62], [15.1, 3.98], [15.75, 3.58], [16, 3.16]), low: shape([-17.8, 4.72], [-12.4, 3.0], [-7.6, 1.86], [-4.6, 1.6], [11.6, 1.6], [14.2, 1.9], [15.4, 2.32], [15.85, 2.68], [16, 3.06]),
    wide: shape([-17.8, 0.2], [-12.4, 1.24], [-7.4, 1.86], [-4.4, 1.98], [10.4, 1.98], [13, 1.62], [14.8, 1.1], [15.6, 0.66], [15.9, 0.34], [16, 0.05]),
  };
  const s = skin(h), g = group(body(h, WHITE, BELLY, 0.29), sweep(h, color, 0, -17));
  g.add(cockpit(h, 4.5, 5.16, 1.6));
  if (cargo) {
    g.add(pane(h, 6.6, 3.5, 5.35, 0.09, SEAM), pane(h, 10, 3.5, 5.35, 0.09, SEAM), pane(h, 8.3, 5.33, 5.42, 3.4, SEAM), pane(h, 8.3, 3.45, 3.53, 3.4, SEAM)); // the big door
    for (let i = 0; i < 4; i++) g.add(pane(h, 7.1 + i * 0.8, 3.5, 3.72, 0.16, CHROME, 0.036));
  } else for (let i = 0; i < 33; i++) if (i !== 14 && i !== 16) g.add(pane(h, 9.6 - i * 0.62, 4.0, 4.48, 0.27, GLASS), pane(h, 9.6 - i * 0.62, 4.37, 4.45, 0.21, SKY, 0.036));
  g.add(door(h, 11.1, 3.0, 1.9, 0.95), door(h, -11.8, 3.55, 1.6, 0.9));
  if (!cargo) g.add(both(x => { const d = pane(h, 0.92, 3.5, 4.55, 0.62, WHITE, 0.028); return x > 0 ? d : group(); }), pane(h, 0.6, 3.5, 4.55, 0.04, SEAM), pane(h, 1.24, 3.5, 4.55, 0.04, SEAM));
  for (const z of [6.4, -7.6]) g.add(pane(h, z - 0.75, 1.95, 3.0, 0.05, SEAM), pane(h, z + 0.75, 1.95, 3.0, 0.05, SEAM), pane(h, z, 2.98, 3.04, 1.5, SEAM)); // the holds
  // Wings with a kink, winglets, the fairing where they meet the body, and the flaps' tracks.
  const W: Rib[] = [{ at: [0.6, 2.05, 5.1], long: 8, thick: 0.52 }, { at: [2.6, 2.2, 3.9], long: 6.6, thick: 0.46 }, { at: [6, 2.52, 1.7], long: 4.3, thick: 0.32 }, { at: [10.6, 2.95, -1.2], long: 2.9, thick: 0.2 }, { at: [15.2, 3.36, -4.1], long: 1.75, thick: 0.11 }, { at: [15.85, 3.56, -4.55], long: 1.55, thick: 0.07, lean: 0.75 }, { at: [16.35, 5.4, -6.1], long: 0.7, thick: 0.035, lean: 1.42 }];
  const pod = new THREE.Mesh(new THREE.SphereGeometry(1, 26, 14), materialOf(BELLY)); pod.scale.set(2.15, 0.85, 5.6); pod.position.set(0, 2.05, 0.6); g.add(pod);
  g.add(wings(W, WING, { flaps: [0.19, 0.48], ailerons: [0.52, 0.645], tip: 0.68, slats: true }, color));
  g.add(both(x => group(...[4.1, 7.6, 10.4].map((k, i) => { const r = ribAt(W, [0.24, 0.39, 0.49][i]!), m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), materialOf(FLAP)); m.scale.set(0.16, 0.2, 1.1); m.position.set(x * r.at[0], r.at[1] - 0.22, r.at[2] - r.long * 0.92); return m; }))));
  g.add(both(x => group(fan(x * 5.6, 1.62, 3.9, 1.12, 4.7, color), wing([{ at: [x * 5.6, 2.55, 5.0], long: 5.2, thick: 0.22, lean: Math.PI / 2 }, { at: [x * 5.6, 2.95, 3.4], long: 4.2, thick: 0.18, lean: Math.PI / 2 }], WHITE))));
  const F: Rib[] = [{ at: [0, 5.45, -8.8], long: 7.6, thick: 0.22, lean: Math.PI / 2 }, { at: [0, 6.6, -10.9], long: 5.7, thick: 0.22, lean: Math.PI / 2 }, { at: [0, 11.5, -15.5], long: 2.5, thick: 0.13, lean: Math.PI / 2 }];
  g.add(wing(F, color), piece(F, [0.42, 0.98], [0.7, 0.715], SEAM, 0.018, 2), piece(F, [0.5, 1], [0, 0.06], METAL, 0.016, 2));
  // The airline's mark on the fin: a pale disc with a wing across it.
  g.add(both(x => { const d = new THREE.Mesh(new THREE.CircleGeometry(0.95, 26), materialOf(WHITE)), b = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 24, 1, 0, Math.PI), materialOf(color)); d.position.set(0, 8.4, -14.4); b.position.set(x * 0.01, 8.3, -14.4); for (const q of [d, b]) q.rotation.y = x * Math.PI / 2; d.position.x = x * 0.26; b.position.x = x * 0.27; return group(d, b); }));
  g.add(wings([{ at: [0.5, 4.95, -13.1], long: 3.6, thick: 0.2 }, { at: [6, 5.4, -16.3], long: 1.5, thick: 0.08 }], WING, { ailerons: [0.08, 0.95], slats: true }));
  if (gear === 'down') g.add(leg(0, 11.4, 1.95, 0.4, 0.27), both(x => leg(x * 3.3, -1.6, 2.2, 0.58, 0.42)));
  g.add(lamp(-15.7, 3.5, -4.4, 0.13, 0xd8262c), lamp(15.7, 3.5, -4.4, 0.13, 0x24a148), lamp(0, 5.8, 1, 0.13, 0xd8262c));
  g.add(cargo ? group() : frames(h, 9.6, 0.62, 33, 4.0, 4.48, 0.27, [14, 16]), blade(5.7, 6.8, 1.3), blade(5.7, -3.2, 1.3), onWing(W, 0.17, 0.36, 0.62), named(cargo ? 'CARGO' : 'HORIZON', cargo ? 1.5 : 1.02, 1.99, cargo ? 3.35 : 2.84, cargo ? 0.6 : 7.8, color), patch(s, [-17.2, 15.3], [0.29, 0.318], color, 0.03, 40, 2), both(x => cowl(x * 5.6, 1.62, 3.9, 1.12, 4.7, color)));
  g.add(pane(h, -11.8, 3.3, 3.42, 1.1, color, 0.034), both(x => lamp(x * 1.7, 2.35, 5.2, 0.2, 0xf4f7fa)));
  return g;
}

export const LONG: Record<PlaneKind, number> = { light: 8.3 / METRES, courier: 14.2 / METRES, commuter: 22.7 / METRES, jet: 27 / METRES, airliner: 33.8 / METRES, cargo: 33.8 / METRES };
export function plane(kind: PlaneKind, color: number, { still = false, gear = 'down' as Gear } = {}): THREE.Group {
  const g = kind === 'light' ? light(color, still) : kind === 'courier' ? courier(color, still, gear) : kind === 'commuter' ? commuter(color, still, gear) : kind === 'jet' ? jet(color, gear) : airliner(color, gear, kind === 'cargo');
  g.scale.setScalar(1 / METRES);
  return group(g);
}
const SHOWN: [PlaneKind, number][] = [['light', 0xd9483b], ['courier', 0x3a86ff], ['commuter', 0x1f9d8b], ['jet', 0xe07a2f], ['airliner', 0x24539c], ['cargo', 0xb8342f]];
for (const [kind, color] of SHOWN) MADE['plane-' + kind] = () => plane(kind, color, { still: true });
