// The old-style buildings a young city starts with (shared/city/starters.ts): painted boards, tin and
// shingle roofs, brick chimneys, porches, fences and vegetable beds. Units are road cells; streets
// are on +z.
import * as THREE from 'three';
import { STARTERS, type Family } from '../../shared/city/starters.ts';
import { noise } from '../../shared/noise.ts';
import { box, cylinder, group, MADE, prism } from './made.ts';

const PAINT = [0xe9dcc0, 0xc9d3c4, 0xd9b48a, 0xb9c6cf, 0xe6cfa6, 0xc98f74], BARN = [0x9d5a44, 0x8a6b4e, 0x7d7a6c, 0xa8794f];
const ROOF = [0x7a4a3c, 0x5d5a56, 0x6b5a48, 0x86523f], TIN = [0x8f9896, 0x9a7f6a, 0x7f8d92];
const trim = 0xf2ecdd, glass = 0x5f83a0, door = 0x5a4034, wood = 0x9a7048, dark = 0x5e4430, brick = 0x9c5442, earth = 0xb59b74, lawn = 0x9ec477, stone = 0xa59f92, leaf = 0x5b8f4e, green = 0x7fa654;
export { add, house, roof, window, crates, barrel, tree };
type Pick = (list: readonly number[], salt: number) => number;

function add(g: THREE.Group, o: THREE.Object3D, x: number, z: number, turn = 0, y = 0) { o.position.set(x, y, z); o.rotation.y = turn * Math.PI / 2; g.add(o); }

// A pitched roof, its ridge along x, overhanging a little.
function roof(w: number, d: number, up: number, color: number, y: number): THREE.Group {
  const e = 0.045, t = 0.025, h = d / 2 + e;
  const g = group(prism([[-h, 0], [0, up], [h, 0], [h, t], [0, up + t], [-h, t]], w + 0.1, color, y));
  g.add(box(w + 0.11, 0.022, 0.035, color, 0, y + up + 0.012, 0));
  return g;
}

function window(g: THREE.Group, x: number, y: number, z: number, side = false) {
  const w = 0.095, h = 0.125;
  if (side) g.add(box(0.012, h + 0.03, w + 0.03, trim, x, y - 0.015, z), box(0.016, h, w, glass, x, y, z), box(0.02, h, 0.01, trim, x, y, z));
  else g.add(box(w + 0.03, h + 0.03, 0.012, trim, x, y - 0.015, z), box(w, h, 0.016, glass, x, y, z), box(0.01, h, 0.02, trim, x, y, z));
}

// A house of boards: its walls, corners, windows, a door on +z, and a roof along x (or, gabled, towards the street).
export type House = { w: number; d: number; wall: number; cover: number; floors?: number; gabled?: boolean; porch?: boolean; chimney?: boolean; plain?: boolean };
function house({ w, d, wall, cover, floors = 1, gabled = false, porch = false, chimney = true, plain = false }: House): THREE.Group {
  const f = 0.27, h = f * floors + 0.03, up = (gabled ? w : d) * 0.4, g = group(box(w + 0.03, 0.035, d + 0.03, stone), box(w, h, d, wall, 0, 0.03));
  const top = h + 0.03;
  for (let y = 0.09; y < top; y += 0.055) g.add(box(w + 0.008, 0.006, d + 0.008, new THREE.Color(wall).multiplyScalar(0.86).getHex(), 0, y, 0, 0.004));
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(box(0.026, h, 0.026, trim, x * w / 2, 0.03, z * d / 2, 0.003));
  const gable = gabled ? prism([[-w / 2, 0], [0, up], [w / 2, 0]], d - 0.01, wall, top) : prism([[-d / 2, 0], [0, up], [d / 2, 0]], w - 0.01, wall, top), lid = gabled ? roof(d, w, up, cover, top) : roof(w, d, up, cover, top);
  if (gabled) { gable.rotation.y = Math.PI / 2; lid.rotation.y = Math.PI / 2; }
  g.add(gable, lid, box(0.13, 0.21, 0.02, trim, 0, 0.03, d / 2), box(0.1, 0.19, 0.026, door, 0, 0.03, d / 2));
  if (!plain) for (let k = 0; k < floors; k++) {
    const y = 0.11 + k * f, n = Math.max(1, Math.floor((w / 2 - 0.1) / 0.2)), m = Math.max(1, Math.floor(d / 0.27));
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) for (const z of [-1, 1]) window(g, s * (0.17 + (i + 0.5) * (w / 2 - 0.2) / n), y, z * d / 2);
    if (k) window(g, 0, y, d / 2);
    for (const s of [-1, 1]) for (let i = 0; i < m; i++) window(g, s * w / 2, y, d * ((i + 0.5) / m - 0.5), true);
  }
  if (gabled && w > 0.55) window(g, 0, top + up * 0.18, d / 2 - 0.004);
  if (chimney) g.add(box(0.075, up + 0.14, 0.075, brick, w * 0.3, top, gabled ? -d * 0.2 : -d * 0.16), box(0.092, 0.02, 0.092, stone, w * 0.3, top + up + 0.14, gabled ? -d * 0.2 : -d * 0.16));
  if (porch) {
    const p = 0.17, z = d / 2 + p / 2;
    const lean = box(w * 0.94, 0.018, p + 0.06, cover, 0, 0.25, z); lean.rotation.x = 0.2;
    g.add(box(w * 0.9, 0.032, p, wood, 0, 0, z), lean, box(0.14, 0.016, 0.06, wood, 0, 0, d / 2 + p + 0.03));
    for (const x of [-0.42, -0.16, 0.16, 0.42]) g.add(box(0.018, 0.22, 0.018, trim, x * w, 0.03, d / 2 + p - 0.015, 0.002));
  }
  return g;
}

// A shop with a tall flat front, a sign and an awning.
function shop(w: number, d: number, wall: number, cover: number, sign: number): THREE.Group {
  const g = house({ w, d, wall, cover, chimney: false, plain: true }), z = d / 2 + 0.012, high = 0.3 + d * 0.4 + 0.07;
  g.add(box(w + 0.03, high, 0.03, wall, 0, 0.03, z), box(w + 0.07, 0.03, 0.055, trim, 0, high + 0.03, z), box(w * 0.74, 0.085, 0.014, sign, 0, high - 0.1, z + 0.018), box(w * 0.56, 0.014, 0.018, trim, 0, high - 0.065, z + 0.02));
  g.add(box(0.13, 0.2, 0.02, door, 0, 0.03, z + 0.012));
  for (const s of [-1, 1]) g.add(box(w * 0.28, 0.15, 0.016, trim, s * w * 0.29, 0.075, z + 0.012), box(w * 0.25, 0.125, 0.02, glass, s * w * 0.29, 0.088, z + 0.014), box(0.01, 0.125, 0.026, trim, s * w * 0.29, 0.088, z + 0.014));
  const n = Math.max(5, Math.round(w / 0.1) | 1);
  for (let i = 0; i < n; i++) { const a = box(w / n, 0.014, 0.17, i % 2 ? trim : sign, (i + 0.5) * w / n - w / 2, 0.262, z + 0.085, 0.001); a.rotation.x = 0.28; g.add(a); }
  for (const s of [-1, 1]) window(g, s * w / 2, 0.11, 0, true);
  return g;
}

// A workshop: rough boards, a tin roof, big doors and a stove pipe.
function workshop(w: number, d: number, wall: number, cover: number): THREE.Group {
  const g = house({ w, d, wall, cover, chimney: false, plain: true }), z = d / 2 + 0.008, dw = Math.min(0.42, w * 0.5);
  g.add(box(dw + 0.03, 0.26, 0.014, dark, 0, 0.03, z), box(dw, 0.245, 0.02, wood, 0, 0.03, z), box(0.01, 0.245, 0.024, dark, 0, 0.03, z));
  for (const s of [-1, 1]) for (const t of [-1, 1]) { const b = box(0.014, 0.27, 0.024, trim, s * dw / 4, 0.032, z + 0.002, 0.001); b.rotation.z = 0; b.scale.y = 0.9; if (t > 0) g.add(b); }
  for (const s of [-1, 1]) if (w > 0.8) window(g, s * w * 0.38, 0.13, d / 2);
  for (const s of [-1, 1]) for (let i = 0; i < Math.max(1, Math.floor(d / 0.4)); i++) window(g, s * w / 2, 0.13, d * ((i + 0.5) / Math.max(1, Math.floor(d / 0.4)) - 0.5), true);
  g.add(cylinder(0.026, 0.3 + d * 0.3, 0x55595c, -w * 0.32, 0.3, -d * 0.2, 10), cylinder(0.04, 0.02, 0x55595c, -w * 0.32, 0.6 + d * 0.3, -d * 0.2, 10));
  return g;
}

// A school, hall or clinic: gabled to the street, with steps and a small bell tower.
function civic(w: number, d: number, wall: number, cover: number, floors: number): THREE.Group {
  const g = house({ w, d, wall, cover, floors, gabled: true, chimney: false }), top = 0.27 * floors + 0.06, up = w * 0.4, z = d / 2 - 0.13;
  g.add(box(0.19, 0.1, 0.19, wall, 0, top + up - 0.03, z), box(0.22, 0.016, 0.22, trim, 0, top + up + 0.07, z), cylinder(0.035, 0.05, 0xc79a3c, 0, top + up + 0.1, z, 12));
  for (const x of [-1, 1]) for (const s of [-1, 1]) g.add(box(0.018, 0.11, 0.018, trim, x * 0.08, top + up + 0.085, z + s * 0.08, 0.002));
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.175, 0.15, 4).rotateY(Math.PI / 4).translate(0, 0.075, 0), new THREE.MeshStandardMaterial({ color: cover, roughness: 0.85 }));
  add(g, cap, 0, z, 0, top + up + 0.195);
  g.add(box(0.36, 0.02, 0.17, stone, 0, 0, d / 2 + 0.085), box(0.3, 0.036, 0.1, stone, 0, 0, d / 2 + 0.05));
  const hood = roof(0.2, 0.26, 0.09, cover, 0.25); hood.rotation.y = Math.PI / 2; hood.position.z = d / 2 + 0.08; g.add(hood);
  for (const s of [-1, 1]) g.add(box(0.02, 0.23, 0.02, trim, s * 0.11, 0.02, d / 2 + 0.16, 0.002));
  return g;
}

// ---------- what stands about ----------

const tree = (big = 1) => group(cylinder(0.022 * big, 0.2 * big, dark, 0, 0, 0, 7), ...[[0, 0.3, 0.13], [0.06, 0.24, 0.09], [-0.05, 0.26, 0.095]].map(([x, y, r]) => new THREE.Mesh(new THREE.IcosahedronGeometry(r! * big, 1).translate(x! * big, y! * big, 0), new THREE.MeshStandardMaterial({ color: leaf, roughness: 0.95, flatShading: true }))));
function beds(w: number, d: number): THREE.Group {
  const g = group(), n = Math.max(2, Math.round(d / 0.17));
  for (let i = 0; i < n; i++) {
    const z = d * ((i + 0.5) / n - 0.5);
    g.add(box(w, 0.018, 0.1, 0x7a5638, 0, 0, z));
    for (let x = -w / 2 + 0.05; x < w / 2; x += 0.085) g.add(cylinder(0.024, 0.03 + (i % 2) * 0.02, i % 3 === 2 ? 0xc4683c : green, x, 0.015, z, 6));
  }
  return g;
}
const barrel = () => group(cylinder(0.04, 0.095, wood, 0, 0, 0, 12), cylinder(0.042, 0.01, dark, 0, 0.025, 0, 12), cylinder(0.042, 0.01, dark, 0, 0.065, 0, 12));
const crates = () => group(box(0.1, 0.09, 0.1, wood, 0, 0, 0, 0.004), box(0.09, 0.08, 0.09, 0xb0885a, 0.11, 0, 0.02, 0.004), box(0.08, 0.075, 0.08, 0xb0885a, 0.03, 0.09, 0, 0.004));
function logs(): THREE.Group {
  const g = group();
  for (const [x, y] of [[-0.05, 0], [0, 0], [0.05, 0], [-0.025, 0.043], [0.025, 0.043], [0, 0.086]]) { const l = cylinder(0.025, 0.34, wood, 0, 0, 0, 9); l.rotation.x = Math.PI / 2; l.position.set(x!, y! + 0.025, -0.17); g.add(l); }
  return g;
}
const well = () => group(cylinder(0.085, 0.09, stone, 0, 0, 0, 14), cylinder(0.062, 0.093, 0x2f4a5c, 0, 0, 0, 14), ...[-1, 1].map(s => box(0.016, 0.24, 0.016, dark, s * 0.085, 0, 0)), roof(0.2, 0.16, 0.06, ROOF[2]!, 0.23));
function fence(w: number, d: number, gate: number): THREE.Group {
  const g = group();
  const run = (x0: number, z0: number, x1: number, z1: number) => {
    const long = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(long / 0.16)), alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    for (let i = 0; i <= n; i++) g.add(box(0.018, 0.1, 0.018, trim, x0 + (x1 - x0) * i / n, 0, z0 + (z1 - z0) * i / n, 0.002));
    for (const y of [0.04, 0.075]) g.add(box(alongX ? long : 0.01, 0.012, alongX ? 0.01 : long, trim, (x0 + x1) / 2, y, (z0 + z1) / 2, 0.001));
  };
  run(-w / 2, -d / 2, w / 2, -d / 2); run(-w / 2, -d / 2, -w / 2, d / 2); run(w / 2, -d / 2, w / 2, d / 2);
  if (w > gate) { run(-w / 2, d / 2, -gate / 2, d / 2); run(gate / 2, d / 2, w / 2, d / 2); }
  return g;
}

// ---------- a whole plot ----------

export function starter(family: Family, w: number, d: number, n: number): THREE.Group {
  const luck = (k: number) => noise(w * 31 + d * 7 + n * 101, k, family.length * 13 + family.charCodeAt(0)), pick: Pick = (list, k) => list[Math.floor(luck(k) * list.length)]!;
  const works = family === 'works', W = w - 0.2, D = d - 0.2, g = group(box(w - 0.06, 0.012, d - 0.06, works ? earth : lawn, 0, -0.006, 0, 0.14));
  const lots: { x: number; z: number; w: number; d: number; first: boolean }[] = [];
  // Along the street a building or a few; behind them gardens, sheds and trees.
  const deep = Math.min(D, works ? 1.35 : 1.05), across = family === 'home' ? Math.max(1, Math.floor(W / 1.05)) : family === 'public' ? 1 : Math.max(1, Math.round(W / 1.7));
  for (let i = 0; i < across; i++) lots.push({ x: W * ((i + 0.5) / across - 0.5), z: D / 2 - deep / 2, w: W / across, d: deep, first: i === (across >> 1) });
  if (!works) for (const l of lots) g.add(box(0.2, 0.004, l.d - 0.3, earth, l.x, 0.006, l.z + 0.15, 0.04)); // a trodden path to each door
  for (const [i, l] of lots.entries()) {
    const c = (list: readonly number[], k: number) => pick(list, k + i * 10), front = 0.2, bd = Math.min(l.d - front, 0.72);
    let b: THREE.Group;
    if (family === 'home') b = house({ w: Math.min(l.w - 0.12, 0.78), d: Math.min(bd, 0.56), wall: c(PAINT, 1), cover: c(ROOF, 2), porch: l.d > 0.7, gabled: luck(3 + i) > 0.6 && l.w < 1.2, floors: W * D > 5 && !i ? 2 : 1 });
    else if (family === 'shop') b = l.first || luck(4 + i) > 0.4 ? shop(Math.min(l.w - 0.1, 1.05), Math.min(bd, 0.6), c(PAINT, 1), c(TIN, 2), c([0x2f6f68, 0xb0483a, 0x365a86, 0xc08a2e], 3)) : house({ w: Math.min(l.w - 0.1, 0.8), d: Math.min(bd, 0.55), wall: c(PAINT, 5), cover: c(ROOF, 6), porch: true });
    else if (works) b = workshop(Math.min(l.w - 0.14, 1.5), Math.min(l.d - 0.22, 0.95), c(BARN, 1), c(TIN, 2));
    else b = civic(Math.min(l.w - 0.3, 0.98), Math.min(l.d - 0.26, 0.82), c(PAINT, 1), c(ROOF, 2), w * d >= 9 ? 2 : 1);
    add(g, b, l.x + (luck(7 + i) - 0.5) * 0.06, l.z - 0.06);
    // Beside the building, where the plot is wide enough.
    const spare = l.w / 2 - (works ? 0.75 : family === 'public' ? 0.49 : 0.5);
    if (spare > 0.16) for (const s of [-1, 1]) add(g, works ? (s > 0 ? logs() : crates()) : tree(0.8 + luck(9 + s) * 0.4), l.x + s * (l.w / 2 - 0.13), l.z + (s > 0 ? 0.1 : -0.12));
    else if (works || family === 'shop') add(g, works ? crates() : barrel(), l.x - l.w / 2 + 0.1, l.z + l.d / 2 - 0.12);
  }
  // The land behind, a piece at a time.
  const back = D - deep;
  if (back > 0.6) {
    const cols = Math.max(1, Math.round(W / 1.15)), rows = Math.max(1, Math.round(back / 1.1)), cw = W / cols, rd = back / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = W * ((c + 0.5) / cols - 0.5), z = -D / 2 + rd * (r + 0.5), roll = luck(40 + r * 9 + c), small = Math.min(cw, rd);
      if (works ? roll < 0.45 : roll < 0.2 && small > 0.6) add(g, workshop(Math.min(cw - 0.2, 0.9), Math.min(rd - 0.2, 0.6), pick(BARN, 50 + c + r), pick(TIN, 60 + c)), x, z);
      else if (works) { add(g, logs(), x - 0.15, z); add(g, logs(), x + 0.12, z); add(g, crates(), x + 0.32, z + 0.1); }
      else if (roll < 0.62) { add(g, beds(Math.min(cw - 0.25, 0.85), Math.min(rd - 0.22, 0.7)), x, z); add(g, fence(Math.min(cw - 0.08, 1), Math.min(rd - 0.06, 0.85), 0.2), x, z); }
      else { add(g, tree(1.15), x - 0.22, z - 0.05); add(g, tree(0.95), x + 0.24, z + 0.1); if (roll > 0.8 && rd > 0.8) add(g, well(), x, z + 0.3); }
    }
  }
  if (family === 'home' && w * d <= 2) add(g, tree(0.75), W / 2 - 0.06, -D / 2 + 0.1);
  return g;
}

for (const { id, family, w, d, n } of STARTERS) MADE[id] = () => starter(family, w, d, n);
