// Our own plants and stones, each a little shape made here, lit by the city's sun. client/nature.ts says which ones a land has;
// client/plantSheet.ts draws each of them once into the picture that all plants of a city come from.
//
// A shape stands on 0, 0, 0 and is about 1 high. x: right, y: up, z: towards whoever looks. The sun stands where it always
// does to the picture (client/three/city.ts), so its light is worked out here once and for all, corner by corner.
type V = readonly [number, number, number];
type Lump = { x?: number; y: number; z?: number; rx: number; ry: number; tip?: number }; // tip: how much narrower at the top
export type Form = 'default' | 'oak' | 'fat' | 'cone' | 'tall' | 'thin' | 'plateau' | 'birch' | 'bush' | 'shrub' | 'pine' | 'pineRound' | 'pineTall' | 'palm' | 'palmBend' | 'palmShort'
  | 'cactus' | 'cactusLow' | 'grass' | 'grassWide' | 'clover' | 'tulip' | 'daisy' | 'bell' | 'mushrooms' | 'mushroomTall' | 'rock' | 'rockTall' | 'boulder' | 'boulderWide' | 'boulderTall' | 'lily' | 'lilyFlower' | 'stump' | 'log' | 'reeds' | 'cattail';
export type Growing = { form: Form; leaf: number; wood: number; stone: number; moss: number; petal?: number; seed: number };
// Corner by corner, three to a triangle. white: how much the corner faces up, and how light the snow is there.
export type Grown = { at: number[]; colour: number[]; white: number[] };

const SUN: V = [-0.571, 0.808, 0.143];
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const blend = (a: number, b: number, k: number) => { const part = (s: number) => Math.round((a >> s & 255) * (1 - k) + (b >> s & 255) * k) << s; return part(16) | part(8) | part(0); };

// The crowns of the leafy trees: round lumps, and the limbs that carry those at the side.
const CROWNS: Partial<Record<Form, { trunk: number; lumps: Lump[]; limbs?: V[] }>> = {
  default: { trunk: 0.034, lumps: [{ y: 0.62, rx: 0.25, ry: 0.26 }, { x: -0.16, y: 0.53, z: 0.08, rx: 0.17, ry: 0.15 }, { x: 0.17, y: 0.56, z: 0.05, rx: 0.17, ry: 0.16 }, { x: 0.02, y: 0.81, rx: 0.18, ry: 0.17 }, { x: 0.05, y: 0.5, z: 0.18, rx: 0.17, ry: 0.14 }, { x: -0.1, y: 0.72, z: 0.1, rx: 0.15, ry: 0.14 }] },
  oak: { trunk: 0.046, limbs: [[-0.24, 0.52, 0.06], [0.25, 0.55, 0.03]], lumps: [{ y: 0.65, rx: 0.29, ry: 0.23 }, { x: -0.27, y: 0.57, z: 0.06, rx: 0.19, ry: 0.15 }, { x: 0.28, y: 0.6, z: 0.02, rx: 0.19, ry: 0.16 }, { x: -0.1, y: 0.81, rx: 0.21, ry: 0.16 }, { x: 0.14, y: 0.8, z: 0.05, rx: 0.18, ry: 0.15 }, { x: 0.02, y: 0.53, z: 0.23, rx: 0.2, ry: 0.14 }, { x: -0.14, y: 0.63, z: 0.2, rx: 0.15, ry: 0.13 }, { x: 0.18, y: 0.65, z: 0.18, rx: 0.15, ry: 0.13 }] },
  fat: { trunk: 0.044, lumps: [{ y: 0.55, rx: 0.32, ry: 0.3 }, { x: -0.21, y: 0.43, z: 0.12, rx: 0.2, ry: 0.18 }, { x: 0.23, y: 0.46, z: 0.08, rx: 0.2, ry: 0.19 }, { x: 0.02, y: 0.78, rx: 0.22, ry: 0.2 }, { x: 0.02, y: 0.4, z: 0.24, rx: 0.2, ry: 0.16 }, { x: -0.12, y: 0.65, z: 0.17, rx: 0.17, ry: 0.15 }] },
  cone: { trunk: 0.032, lumps: [{ y: 0.56, rx: 0.2, ry: 0.43, tip: 0.62 }, { x: -0.1, y: 0.36, z: 0.07, rx: 0.15, ry: 0.15 }, { x: 0.11, y: 0.4, z: 0.05, rx: 0.14, ry: 0.16 }, { x: -0.04, y: 0.58, z: 0.1, rx: 0.12, ry: 0.15 }, { x: 0.06, y: 0.7, z: 0.04, rx: 0.1, ry: 0.13 }] },
  tall: { trunk: 0.028, lumps: [{ y: 0.55, rx: 0.13, ry: 0.45, tip: 0.6 }, { x: 0.03, y: 0.34, z: 0.05, rx: 0.115, ry: 0.2 }, { x: -0.035, y: 0.5, z: 0.05, rx: 0.095, ry: 0.18 }] },
  thin: { trunk: 0.026, limbs: [[0.17, 0.46, 0.04]], lumps: [{ y: 0.72, rx: 0.19, ry: 0.2 }, { x: -0.11, y: 0.63, z: 0.06, rx: 0.14, ry: 0.12 }, { x: 0.1, y: 0.84, rx: 0.13, ry: 0.12 }, { x: 0.18, y: 0.49, z: 0.05, rx: 0.11, ry: 0.085 }, { x: 0.06, y: 0.62, z: 0.12, rx: 0.13, ry: 0.11 }] },
  plateau: { trunk: 0.032, limbs: [[-0.22, 0.52, 0.05], [0.23, 0.64, 0.02], [-0.1, 0.78, 0], [0.13, 0.82, 0]], lumps: [{ y: 0.86, rx: 0.25, ry: 0.105 }, { x: 0.15, y: 0.9, z: 0.03, rx: 0.16, ry: 0.08 }, { x: -0.16, y: 0.84, z: 0.07, rx: 0.15, ry: 0.08 }, { x: -0.25, y: 0.56, z: 0.05, rx: 0.17, ry: 0.08 }, { x: 0.26, y: 0.69, z: 0.02, rx: 0.15, ry: 0.075 }] },
  birch: { trunk: 0.023, limbs: [[-0.1, 0.56, 0.04], [0.11, 0.62, 0.03]], lumps: [{ y: 0.68, rx: 0.17, ry: 0.28, tip: 0.35 }, { x: -0.11, y: 0.56, z: 0.05, rx: 0.13, ry: 0.13 }, { x: 0.12, y: 0.62, z: 0.04, rx: 0.12, ry: 0.14 }, { x: 0.02, y: 0.5, z: 0.1, rx: 0.12, ry: 0.11 }, { x: 0.03, y: 0.85, rx: 0.1, ry: 0.13 }] },
  bush: { trunk: 0, lumps: [{ y: 0.4, rx: 0.42, ry: 0.42 }, { x: -0.34, y: 0.28, z: 0.1, rx: 0.27, ry: 0.27 }, { x: 0.36, y: 0.3, z: 0.06, rx: 0.27, ry: 0.28 }, { x: 0.07, y: 0.68, rx: 0.27, ry: 0.25 }, { x: 0.05, y: 0.24, z: 0.33, rx: 0.28, ry: 0.22 }] },
  shrub: { trunk: 0, lumps: [{ x: -0.2, y: 0.36, rx: 0.38, ry: 0.36 }, { x: 0.3, y: 0.3, z: 0.08, rx: 0.33, ry: 0.3 }, { x: -0.52, y: 0.2, z: 0.12, rx: 0.24, ry: 0.2 }, { x: 0.06, y: 0.2, z: 0.3, rx: 0.3, ry: 0.2 }] },
};

export function grow({ form, leaf, wood, stone, moss, petal = 0xffffff, seed }: Growing): Grown {
  const out: Grown = { at: [], colour: [], white: [] };
  let state = (seed * 7919 + form.length * 104729 + form.charCodeAt(0) * 31) % 2147483646 + 1;
  const luck = () => (state = state * 16807 % 2147483647) / 2147483647, about = (n: number, by: number) => n * (1 + (luck() * 2 - 1) * by);

  // One corner in this light: warm where the sun reaches it, blue where only the sky does. dim: what stands round it keeps light away; sun: how much of the sun gets there.
  const corner = (p: V, n: V, of: number, dim: number, sun: number, holds: number): void => {
    const s = Math.max(0, dot(n, SUN)) * sun, sky = 0.5 + 0.5 * n[1], a = (0.52 + 0.24 * sky) * dim, b = 0.72 * s * (0.45 + 0.55 * dim);
    out.at.push(p[0], p[1], p[2]);
    out.colour.push(clamp((of >> 16 & 255) / 255 * (a * 0.88 + b * 1.16)), clamp((of >> 8 & 255) / 255 * (a * 0.98 + b * 1.08)), clamp((of & 255) / 255 * (a * 1.18 + b * 0.84)));
    out.white.push(holds ? clamp(n[1] * holds) : 0, clamp(0.45 * dim + 0.6 * s + 0.12 * sky));
  };
  const tri = (a: V, b: V, c: V, n: V | undefined, of: number, dim = 1, sun = 1, holds = 1): void => {
    let m = n ?? unit(cross(add(b, a, -1), add(c, a, -1))); if (!n && m[2] * 0.866 + m[1] * 0.5 < 0) m = [-m[0], -m[1], -m[2]];
    corner(a, m, of, dim, sun, holds); corner(b, m, of, dim, sun, holds); corner(c, m, of, dim, sun, holds);
  };

  // A round limb from a to b. of: its colour at so far along it, and so far round.
  const limb = (a: V, b: V, r0: number, r1: number, of: (along: number, round: number) => number, dim = 1, steps = 1, sides = 9): void => {
    const way = unit(add(b, a, -1)), side = unit(cross(way, Math.abs(way[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0])), up = cross(way, side);
    const ring = (t: number, i: number): [V, V] => { const w = i / sides * Math.PI * 2, n = add([side[0] * Math.cos(w), side[1] * Math.cos(w), side[2] * Math.cos(w)], up, Math.sin(w)); return [add(add(a, add(b, a, -1), t), n, r0 + (r1 - r0) * t), n]; };
    for (let k = 0; k < steps; k++) for (let i = 0; i < sides; i++) {
      const [p, m] = ring(k / steps, i), [q, n] = ring(k / steps, i + 1), [r] = ring((k + 1) / steps, i), [s] = ring((k + 1) / steps, i + 1), c = of((k + 0.5) / steps, i / sides), low = 0.72 + 0.28 * clamp(p[1] * 9);
      for (const [v, w] of [[p, m], [r, m], [q, n], [q, n], [r, m], [s, n]] as const) corner(v, w, c, dim * low, 0.8, 0.6);
    }
  };
  const bark = (t: number, i: number) => blend(wood, 0x2a1a10, (Math.floor(i * 9) * 7 + Math.floor(t * 8) * 3) % 5 / 20);

  // ---------- leafy trees and bushes ----------
  const crown = CROWNS[form];
  if (crown) {
    const small = form === 'bush' || form === 'shrub', { trunk, limbs = [] } = crown, lumps = crown.lumps.map(l => ({ x: about(l.x ?? 0, 0.18) + (luck() - 0.5) * 0.03, y: about(l.y, 0.035), z: about(l.z ?? 0, 0.18), rx: about(l.rx, 0.1), ry: about(l.ry, 0.08), tip: l.tip ?? 0 }));
    if (trunk) {
      const skin = form === 'birch' ? (t: number, i: number) => (Math.floor(t * 14) * 5 + Math.floor(i * 9) * 3) % 11 < 2 ? 0x4a453f : 0xe9e4d8 : bark, lean = (luck() - 0.5) * 0.05;
      limb([0, 0, 0], [lean, 0.66, 0], trunk * 1.15, trunk * 0.6, skin, 0.92, 9);
      for (let i = 0; i < 5; i++) { const a = i * 1.26 + luck(); limb([0, 0.055, 0], [Math.cos(a) * trunk * 2.1, -0.004, Math.sin(a) * trunk * 2.1], trunk * 0.5, trunk * 0.12, skin, 0.9, 1, 6); }
      for (const l of limbs) limb([0, l[1] - 0.17, 0], l, trunk * 0.6, trunk * 0.3, skin, 0.8, 3, 7);
    }
    const low = Math.min(...lumps.map(l => l.y - l.ry)), high = Math.max(...lumps.map(l => l.y + l.ry));
    // How far a point is out of the nearest other lump (1: on its skin), and whether that one stands before the sun.
    const round = (p: V, not: number): { deep: number; sun: number } => {
      let deep = 9, sun = 1;
      lumps.forEach((l, i) => {
        if (i === not) return;
        const o: V = [(p[0] - l.x) / l.rx, (p[1] - l.y) / l.ry, (p[2] - l.z) / l.rx], d: V = [SUN[0] / l.rx, SUN[1] / l.ry, SUN[2] / l.rx], a = dot(d, d), b = dot(o, d), out = dot(o, o);
        deep = Math.min(deep, Math.sqrt(out)); if (b < 0) sun = Math.min(sun, clamp((Math.sqrt(Math.max(0, out - b * b / a)) - 0.72) / 0.4));
      });
      return { deep, sun };
    };
    lumps.forEach((l, k) => {
      const on = (d: V): V => { const w = 1 + 0.06 * Math.sin(d[0] * 7 + l.y * 20) * Math.cos(d[2] * 6 + d[1] * 5), thin = 1 - l.tip * Math.max(0, d[1]) ** 1.3 * 0.85; return [l.x + d[0] * l.rx * w * thin, l.y + d[1] * l.ry * w, l.z + d[2] * l.rx * w * thin]; };
      const light = (p: V) => { const { deep, sun } = round(p, k); return { deep, sun: 0.3 + 0.7 * sun, dim: (0.7 + 0.34 * (p[1] - low) / (high - low)) * (0.6 + 0.4 * clamp((deep - 0.95) / 0.4)) }; };
      // The dark inside, then the leaves on it.
      const ways = 12, rows = 8, way = (i: number, j: number): V => { const a = i / ways * Math.PI * 2, b = j / rows * Math.PI; return [Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)]; };
      for (let j = 0; j < rows; j++) for (let i = 0; i < ways; i++) { const d = [way(i, j), way(i + 1, j), way(i, j + 1), way(i + 1, j + 1)] as const, [a, b, c, e] = d.map(v => { const p = on(v), s = light(p); return () => corner(add(p, v, -0.012), v, leaf, s.dim * 0.72, s.sun * 0.8, 1); }) as [() => void, () => void, () => void, () => void]; for (const f of [a, b, c, b, e, c]) f(); }
      const size = small ? 0.07 : 0.029, many = Math.round((small ? 200 : 1900) * l.rx * (l.rx + l.ry) * 2.2) + 40;
      for (let i = 0; i < many; i++) {
        const y = 1 - 1.86 * luck(), a = luck() * 6.283, r = Math.sqrt(1 - y * y), d: V = [Math.cos(a) * r, y, Math.sin(a) * r];
        if (d[2] < -0.45) continue; // round the back
        const p = on(d), { deep, sun, dim } = light(p); if (deep < 0.93) continue; // inside another one
        const turn = luck() * 6.283, s = unit(cross(d, [Math.cos(turn), 0.3, Math.sin(turn)])), u = unit(add(add(cross(d, s), d, 0.4), [0, -1, 0], 0.25)), long = size * (0.75 + 0.55 * luck()), half = long * 0.42, q = add(p, d, 0.004), n = unit(add(add(d, s, luck() * 0.8 - 0.4), u, luck() * 0.5 - 0.25));
        const tone = luck(), c = petal !== 0xffffff && tone > 0.55 ? blend(leaf, petal, luck()) : tone < 0.5 ? blend(leaf, 0x1f4a2a, (0.5 - tone) * 0.36) : blend(leaf, 0xe4e070, (tone - 0.5) * 0.34);
        const tip = add(q, u, long), end = add(q, u, -long * 0.55), left = add(q, s, -half), right = add(q, s, half);
        tri(left, right, tip, n, c, dim * 1.06, sun); tri(left, right, end, n, c, dim * 0.92, sun);
      }
    });
    if (form === 'shrub') for (let i = 0; i < 16; i++) { const l = lumps[i % lumps.length]!, a = luck() * 6.283, y = 0.2 + luck() * 0.7, r = Math.sqrt(1 - y * y), d: V = [Math.cos(a) * r, y, Math.abs(Math.sin(a)) * r], p: V = [l.x + d[0] * l.rx, l.y + d[1] * l.ry, l.z + d[2] * l.rx]; ball(add(p, d, 0.03), 0.028, 0.028, blend(leaf, 0xd8483a, 0.85), 5); }
    return out;
  }

  // A small round thing. flat: as if cut there, 0 (whole) to 1.
  function ball(p: V, rx: number, ry: number, of: number | ((d: V) => number), fine = 7, from = -1, dim = 1): void {
    const start = Math.acos(from < -0.99 ? -1 : from), at = (i: number, j: number): V => { const a = i / (fine * 2) * Math.PI * 2, b = j / fine * start; return [Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)]; };
    for (let j = 0; j < fine; j++) for (let i = 0; i < fine * 2; i++) { const d = [at(i, j), at(i + 1, j), at(i, j + 1), at(i, j + 1), at(i + 1, j), at(i + 1, j + 1)]; const c = typeof of === 'number' ? of : of(at(i + 0.5, j + 0.5)); for (const v of d) corner([p[0] + v[0] * rx, p[1] + v[1] * ry, p[2] + v[2] * rx], unit([v[0] / rx, v[1] / ry, v[2] / rx]), c, dim * (0.75 + 0.25 * v[1]), 1, 1); }
  }
  // A long leaf that bends over: from p, this way, so long and so wide; it falls by fall.
  function blade(p: V, way: V, long: number, wide: number, fall: number, of: number, dim = 1, steps = 5, holds = 0.4): void {
    const side = unit(cross(way, [0.01, 1, 0.02])), at = (t: number): V => add(add(p, way, long * t), [0, -1, 0], fall * t * t), w = (t: number) => wide * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)) * (1 - t * 0.35);
    for (let i = 0; i < steps; i++) {
      const t = i / steps, u = (i + 1) / steps, a = at(t), b = at(u), n0 = unit(cross(side, add(b, a, -1))), n: V = n0[1] < 0 ? [-n0[0], -n0[1], -n0[2]] : n0, c = blend(of, 0xe8e88a, t * 0.18), d = dim * (0.55 + 0.5 * t);
      const l = add(a, side, -w(t)), r = add(a, side, w(t)), m = add(b, side, -w(u)), o = add(b, side, w(u)); tri(l, r, m, n, c, d, 1, holds); tri(r, o, m, n, c, d * 0.94, 1, holds);
    }
  }
  const disc = (p: V, rx: number, of: (t: number, a: number) => number, rings = 3, gap = 0, holds = 1, dim = 1): void => {
    const n = 18, at = (i: number, k: number): V => { const a = gap / 2 + i / n * (Math.PI * 2 - gap) + 0.9, r = k / rings * rx; return [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r]; };
    for (let k = 0; k < rings; k++) for (let i = 0; i < n; i++) { const c = of((k + 0.5) / rings, i / n); tri(at(i, k), at(i + 1, k), at(i, k + 1), [0, 1, 0], c, dim, 1, holds); tri(at(i + 1, k), at(i + 1, k + 1), at(i, k + 1), [0, 1, 0], c, dim, 1, holds); }
  };
  // A stone: a ball cut by a few planes, so it has faces and edges. Moss, or grass, on top.
  const rock = (p: V, rx: number, ry: number): void => {
    const cuts = Array.from({ length: 15 }, (): [V, number] => { const y = luck() * 1.5 - 0.5, a = luck() * 6.283, r = Math.sqrt(Math.max(0, 1 - y * y)); return [unit([Math.cos(a) * r, y, Math.sin(a) * r]), 0.62 + 0.28 * luck()]; }), own = luck();
    const on = (d: V): { p: V; n: V } => { let r = 1, n = d; for (const [c, far] of cuts) { const k = dot(d, c); if (k > 0.05 && far / k < r) { r = far / k; n = c; } } return { p: [p[0] + d[0] * r * rx, Math.max(0, p[1] + d[1] * r * ry), p[2] + d[2] * r * rx], n: unit([n[0] / rx, n[1] / ry, n[2] / rx]) }; };
    const ways = 34, rows = 18, at = (i: number, j: number) => { const a = i / ways * Math.PI * 2, b = j / rows * Math.PI * 0.8; return on([Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)]); };
    for (let j = 0; j < rows; j++) for (let i = 0; i < ways; i++) {
      const q = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)] as const, m = q[0].n, grain = (luck() - 0.5) * 0.12, c = blend(blend(stone, own > 0.5 ? 0xffffff : 0x3a3a48, 0.05 + 0.08 * own), grain > 0 ? 0xffffff : 0x202028, Math.abs(grain)), green = clamp((m[1] - 0.72) * 5) * (luck() < 0.7 ? 0.62 : 0.2);
      for (const k of [0, 1, 2, 1, 3, 2]) corner(q[k]!.p, q[k]!.n, blend(c, moss, green), 0.6 + 0.4 * clamp(q[k]!.p[1] / ry * 1.6), 1, 1);
    }
  };

  switch (form) {
    case 'pine': case 'pineRound': case 'pineTall': {
      const wide = about(form === 'pineRound' ? 0.29 : form === 'pineTall' ? 0.2 : 0.245, 0.06), foot = 0.12, tiers = 11, dark = blend(leaf, 0x0d2f2a, 0.3), fresh = blend(leaf, 0xb8d070, 0.24);
      limb([0, 0, 0], [0, 0.5, 0], 0.034, 0.018, bark, 0.85, 6);
      for (let k = 0; k < tiers; k++) {
        const t = k / (tiers - 1), y = foot + (0.95 - foot) * t, r = wide * (1 - t * 0.92) * (k % 2 ? 0.94 : 1), drop = 0.085 + 0.045 * (1 - t), arms = Math.round(34 - 18 * t);
        for (let i = 0; i < arms; i++) {
          const a = (i + luck() * 0.6) / arms * Math.PI * 2 + k * 1.7, way: V = [Math.cos(a), 0, Math.sin(a)]; if (way[2] < -0.6) continue;
          const side: V = [-way[2], 0, way[0]], far = r * (0.84 + 0.28 * luck()), w = r * 0.2 + 0.012, lift = luck() * 0.016, on = (s: number, h: number, o: number): V => [way[0] * far * s + side[0] * o, y + h, way[2] * far * s + side[2] * o];
          const n = unit([way[0] * 0.78, 0.66, way[2] * 0.78]), sun = 0.35 + 0.65 * clamp(0.6 + way[0] * -0.7), c = blend(dark, leaf, luck());
          const top = on(0, drop, 0), l = on(0.6, drop * 0.3, -w), m = on(0.6, drop * 0.3, w), end = on(1, -drop * 0.3 + lift, 0), l2 = on(0.86, -drop * 0.2 + lift, -w * 0.95), m2 = on(0.86, -drop * 0.2 + lift, w * 0.95), mid = on(0.72, drop * 0.16, 0);
          tri(top, l, m, n, dark, 0.62, sun * 0.7, 0.25); const heap = 0.35 + 0.5 * luck(); tri(l, mid, l2, n, c, 0.86, sun, 0.3); tri(m, mid, m2, n, c, 0.8, sun, 0.3); tri(l, mid, end, n, fresh, 1.02, sun, heap * 1.5); tri(m, mid, end, n, blend(c, fresh, 0.5), 0.96, sun, heap * 1.5); tri(l, m, mid, n, c, 0.84, sun, heap);
        }
      }
      break;
    }
    case 'palm': case 'palmBend': case 'palmShort': {
      const high = form === 'palmShort' ? 0.62 : 0.76, bend = (form === 'palmBend' ? 0.24 : 0.07) * (seed % 2 ? 1 : -1), at = (t: number): V => [bend * t * t, high * t, 0], rings = 13;
      for (let i = 0; i < rings; i++) { const r = 0.032 - 0.013 * i / rings; limb(at(i / rings), at((i + 1) / rings), r * 1.14, r * 0.92, (_, a) => blend(wood, 0xe2c8a0, 0.3 + (Math.floor(a * 9) % 3) * 0.05), 0.95); }
      const top = at(1), many = 13; for (let i = 0; i < 4; i++) ball(add(top, [Math.cos(i * 1.7) * 0.03, -0.022, Math.sin(i * 1.7) * 0.03 + 0.012]), 0.021, 0.023, 0x7a4e2c, 5);
      for (let i = 0; i < many; i++) {
        const a = i / many * 6.283 + luck() * 0.3, rise = i % 3 === 0 ? 0.85 : i % 3 === 1 ? 0.4 : 0.08, way = unit([Math.cos(a), rise, Math.sin(a)]), long = about(form === 'palmShort' ? 0.36 : 0.33, 0.12), fall = 0.24 + 0.1 * (1 - rise), rib = (t: number): V => add(add(top, way, long * t), [0, -1, 0], fall * t * t), n = 17, c = blend(leaf, luck() < 0.5 ? 0x1f5a2a : 0xe2e070, luck() * 0.2), side = unit(cross(way, [0, 1, 0.01]));
        for (let k = 1; k <= n; k++) { const t = k / n, p = rib(t), q = rib(Math.min(1, t + 0.03)), on = unit(add(q, p, -1)), w = 0.115 * Math.sin(Math.PI * (0.16 + 0.8 * t)); for (const s of [-1, 1]) { const tip = add(add(add(p, side, s * w), on, 0.05), [0, -1, 0], 0.035 + 0.03 * t), b = rib(Math.max(0, t - 0.052)), m = unit(add([side[0] * s * 0.35, 0.8, side[2] * s * 0.35], way, 0.3 * t)); tri(p, b, tip, m, c, 0.66 + 0.42 * t, 0.4 + 0.6 * clamp(0.75 - way[0] * 0.5), 0.9); } }
      }
      break;
    }
    case 'cactus': case 'cactusLow': {
      const ribs = 22, skin = (_: number, a: number) => Math.floor(a * ribs) % 2 ? blend(leaf, 0x16382a, 0.34) : blend(leaf, 0xe8ecb0, 0.1), post = (a: V, b: V, r: number) => { limb(a, b, r, r * 0.95, skin, 0.98, 6, ribs); ball(b, r * 0.95, r * 0.95, d => skin(0, (Math.atan2(d[2], d[0]) / 6.283 + 1) % 1), 8, 0); };
      const h = form === 'cactus' ? 0.88 : 0.72, r = form === 'cactus' ? 0.088 : 0.15; post([0, 0, 0], [0, h, 0], r);
      const arms: [number, number, number][] = form === 'cactus' ? [[-0.2, 0.36, 0.64], [0.19, 0.48, 0.74]] : [[0.29, 0.3, 0.5]];
      for (const [x, y, to] of arms) { const k = r * 0.66; limb([x * 0.35, y - 0.02, 0.02], [x, y, 0.03], k, k, skin, 0.9, 1, ribs); ball([x, y, 0.03], k, k, leaf, 7); post([x, y, 0.03], [x, to, 0.03], k); }
      for (let i = 0; i < 46; i++) { const a = 0.3 + luck() * 2.5, y = 0.08 + luck() * (h - 0.08), n: V = [Math.cos(a), 0.1, Math.sin(a)], p: V = [n[0] * r, y, n[2] * r]; tri(add(p, [0.006, 0, 0]), add(p, [-0.006, 0, 0]), add(p, n, 0.03), n, 0xf4efd2, 1.1, 1, 0); }
      if (seed % 2) for (let i = 0; i < 5; i++) ball([Math.cos(i * 1.26) * r * 0.45, h + r * 0.85, Math.sin(i * 1.26) * r * 0.45], 0.026, 0.03, 0xe8628a, 5);
      break;
    }
    case 'grass': case 'grassWide': case 'clover': {
      const many = form === 'grass' ? 15 : form === 'grassWide' ? 24 : 13, spread = form === 'grassWide' ? 0.42 : 0.2;
      for (let i = 0; i < many; i++) { const a = luck() * 6.283, o = luck() * spread, p: V = [Math.cos(a) * o, 0, Math.sin(a) * o * 0.8], out = 0.35 + 0.5 * luck(), way = unit([Math.cos(a) * out, form === 'clover' ? 0.8 : 1.3, Math.sin(a) * out]); blade(p, way, about(form === 'clover' ? 0.55 : 0.85, 0.28), form === 'clover' ? 0.085 : 0.034, about(form === 'clover' ? 0.3 : 0.22, 0.5), blend(leaf, luck() < 0.5 ? 0x3f7a34 : 0xf0ee9a, luck() * 0.28), 1.08); }
      break;
    }
    case 'tulip': case 'daisy': case 'bell': {
      const many = form === 'tulip' ? 3 : 5;
      for (let i = 0; i < 6; i++) { const a = i * 1.05 + luck(); blade([Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05], unit([Math.cos(a) * 0.7, 1, Math.sin(a) * 0.7]), 0.5, 0.045, 0.22, blend(leaf, 0x3f7a34, 0.25)); }
      for (let i = 0; i < many; i++) {
        const a = i / many * 6.283 + luck(), o = form === 'tulip' ? 0.13 : 0.24, top: V = [Math.cos(a) * o, about(form === 'tulip' ? 0.78 : 0.56, 0.16), Math.sin(a) * o * 0.7], own = blend(petal, luck() < 0.5 ? 0xffffff : 0x8a1f3a, luck() * 0.16);
        limb([top[0] * 0.4, 0, top[2] * 0.4], top, 0.014, 0.012, () => 0x5f8f3f, 1, 1, 5);
        if (form === 'tulip') { ball(add(top, [0, 0.07, 0]), 0.115, 0.13, d => blend(own, 0xffe9a0, clamp(d[1] - 0.45)), 6); for (let k = 0; k < 4; k++) { const b = k * 1.57 + 0.4; tri(add(top, [Math.cos(b) * 0.07 - 0.03, 0.1, Math.sin(b) * 0.07]), add(top, [Math.cos(b) * 0.07 + 0.03, 0.1, Math.sin(b) * 0.07]), add(top, [Math.cos(b) * 0.075, 0.2, Math.sin(b) * 0.075]), unit([Math.cos(b), 0.5, Math.sin(b)]), own, 1.1); } }
        else if (form === 'daisy') { for (let k = 0; k < 9; k++) { const b = k / 9 * 6.283, c = b + 0.3, d = b - 0.3; tri(top, add(top, [Math.cos(c) * 0.17, 0.02, Math.sin(c) * 0.17]), add(top, [Math.cos(d) * 0.17, 0.02, Math.sin(d) * 0.17]), [0, 1, 0], own, 1.15); } ball(add(top, [0, 0.012, 0]), 0.045, 0.035, 0xf2c23c, 5); }
        else for (let k = 0; k < 6; k++) ball(add(top, [Math.cos(k * 2.4) * 0.035, 0.2 - k * 0.055, Math.sin(k * 2.4) * 0.035 + 0.01]), 0.05 + k * 0.006, 0.045, own, 5);
      }
      break;
    }
    case 'mushrooms': case 'mushroomTall': {
      const all: [number, number, number][] = form === 'mushrooms' ? [[-0.16, 0.06, 0.8], [0.18, 0.02, 0.58], [0.03, 0.24, 0.42]] : [[0, 0, 1]];
      for (const [x, z, k] of all) { limb([x, 0, z], [x + 0.01, 0.6 * k, z], 0.075 * k, 0.055 * k, () => 0xf0e6d2, 1, 2); const spots = Array.from({ length: 9 }, (_, i): V => { const a = i * 2.4, y = 0.35 + 0.6 * ((i * 0.618) % 1), r = Math.sqrt(1 - y * y); return [Math.cos(a) * r, y, Math.sin(a) * r]; }); ball([x + 0.01, 0.55 * k, z], 0.26 * k, 0.3 * k, d => spots.some(s => dot(s, d) > 0.965) && petal !== 0xc79a62 ? 0xfbf4e6 : petal, 13, 0); }
      break;
    }
    case 'rock': rock([0, 0.22, 0], 0.62, 0.72); if (seed % 2) rock([0.55, 0.08, 0.2], 0.24, 0.28); break;
    case 'rockTall': rock([0, 0.3, 0], 0.4, 0.8); rock([0.36, 0.1, 0.16], 0.24, 0.3); break;
    case 'boulder': rock([0, 0.24, 0], 0.72, 0.76); rock([0.62, 0.12, 0.22], 0.32, 0.38); rock([-0.62, 0.06, 0.24], 0.22, 0.22); break;
    case 'boulderWide': rock([-0.18, 0.18, 0], 0.86, 0.6); rock([0.6, 0.14, 0.1], 0.5, 0.42); rock([0.1, 0.06, 0.55], 0.24, 0.2); break;
    case 'boulderTall': rock([0, 0.36, 0], 0.46, 0.76); rock([0.4, 0.16, 0.12], 0.32, 0.42); rock([-0.36, 0.08, 0.22], 0.22, 0.24); break;
    case 'lily': case 'lilyFlower': {
      const pads: V[] = [[0, 0.01, 0], [0.55, 0.008, 0.25], [-0.45, 0.006, 0.36], [0.2, 0.004, 0.66]]; pads.forEach((p, i) => disc(p, i ? 0.27 - i * 0.02 : 0.38, (t, a) => blend(leaf, t > 0.7 ? 0xc8d878 : Math.floor(a * 18) % 3 ? 0x2f6f3a : 0x4f8f48, t > 0.7 ? 0.35 : 0.2), 4, 0.55, 0.5));
      if (form === 'lilyFlower') for (let r = 0; r < 2; r++) for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283 + r * 0.4, w = 0.24 - r * 0.07; tri([Math.cos(a + 0.3) * 0.07, 0.05, Math.sin(a + 0.3) * 0.07], [Math.cos(a - 0.3) * 0.07, 0.05, Math.sin(a - 0.3) * 0.07], [Math.cos(a) * w, 0.13 + r * 0.12, Math.sin(a) * w], unit([Math.cos(a) * -0.3, 1, Math.sin(a) * -0.3]), r ? 0xfbe3ea : 0xf2a8c0, 1.15); }
      if (form === 'lilyFlower') ball([0, 0.11, 0], 0.05, 0.05, 0xf2c23c, 5);
      break;
    }
    case 'stump': {
      limb([0, 0, 0], [0, 0.62, 0], 0.44, 0.36, bark, 0.92, 3, 16); disc([0, 0.62, 0], 0.36, t => t > 0.86 ? blend(wood, 0x2a1a10, 0.3) : Math.floor(t * 9) % 2 ? 0xd9b483 : 0xc79c68, 9); for (let i = 0; i < 6; i++) { const a = i * 1.05 + luck(); limb([Math.cos(a) * 0.3, 0.16, Math.sin(a) * 0.3], [Math.cos(a) * 0.68, 0, Math.sin(a) * 0.68], 0.13, 0.03, bark, 0.85, 1, 6); }
      blade([0.4, 0, 0.22], unit([0.3, 1, 0.2]), 0.34, 0.03, 0.1, moss); blade([0.46, 0, 0.18], unit([0.6, 1, 0.1]), 0.3, 0.03, 0.12, moss); blade([-0.34, 0, 0.34], unit([-0.3, 1, 0.3]), 0.3, 0.03, 0.1, moss);
      break;
    }
    case 'log': {
      const s = seed % 2 ? 1 : -1, a: V = [-0.86, 0.22, -0.42 * s], b: V = [0.86, 0.22, 0.42 * s], front = s > 0 ? b : a, way = unit(add(b, a, -1)); limb(a, b, 0.22, 0.2, (t, i) => i > 0.55 && i < 0.9 && luck() < 0.55 ? blend(wood, moss, 0.45) : bark(t, i), 0.94, 12, 14);
      const out: V = s > 0 ? way : [-way[0], -way[1], -way[2]], side = unit(cross(out, [0, 1, 0])); for (let k = 0; k < 7; k++) for (let i = 0; i < 16; i++) { const on = (j: number, r: number): V => { const w = j / 16 * 6.283; return add(add(front, side, Math.cos(w) * r), [0, 1, 0], Math.sin(w) * r); }, r0 = k * 0.03, r1 = (k + 1) * 0.03, c = k > 5 ? wood : k % 2 ? 0xd9b483 : 0xc79c68; tri(on(i, r0), on(i + 1, r0), on(i, r1), out, c, 1.1, 1, 0); tri(on(i + 1, r0), on(i + 1, r1), on(i, r1), out, c, 1.1, 1, 0); }
      limb([0.1, 0.38, 0], [0.22, 0.62, -0.06], 0.05, 0.03, bark); break;
    }
    case 'reeds': case 'cattail': {
      const many = form === 'reeds' ? 26 : 16;
      for (let i = 0; i < many; i++) { const a = luck() * 6.283, o = luck() * 0.3; blade([Math.cos(a) * o, 0, Math.sin(a) * o * 0.7], unit([Math.cos(a) * 0.28, 1.4, Math.sin(a) * 0.28]), about(0.86, 0.2), 0.02, about(0.12, 0.6), blend(leaf, luck() < 0.5 ? 0x4f7a34 : 0xe8dc90, luck() * 0.35), 1.05); }
      if (form === 'cattail') for (let i = 0; i < 5; i++) { const x = (i - 2) * 0.1 + luck() * 0.05, z = (luck() - 0.5) * 0.3, h = about(0.82, 0.12), lean = (luck() - 0.5) * 0.12; limb([x, 0, z], [x + lean, h, z], 0.01, 0.008, () => 0x8f9f4f, 1, 1, 5); limb([x + lean, h, z], [x + lean * 1.2, h + 0.17, z], 0.03, 0.028, () => 0x7a4a2a, 1, 1, 8); }
      break;
    }
  }
  return out;
}
