// What stands in the 3D city, ready for the graphics card: every model as one shape, with its colours, how it shines and
// its windows on its corners, and simpler ones of it for looking from afar. So a model is drawn in one go, whatever it is
// made of. The same light, night and snow as the pictures (client/city/turn.ts has them for the turn).
import * as THREE from 'three';
import { GLASS, SKY } from '../../scripts/render/carModels.ts';
import { isGlass, isPane } from '../../scripts/render/windows.ts';
import { noise } from '../../shared/noise.ts';
import { night, white } from '../city/lightNow.ts';

// One corner after the other, three to a triangle. paint: red, green, blue, how solid (0 to 255); feel: rough, metal, shines
// by itself, more snow lies on it; pane: which window (0: none), where on it in rooms (across, up), and how it is lit.
export type Part = { geometry: THREE.BufferGeometry; material: THREE.Material };
export type Solid = { levels: THREE.BufferGeometry[]; clear?: THREE.BufferGeometry | undefined; halo?: THREE.BufferGeometry | undefined; reach: number }; // levels: as it is, then simpler ones; clear: its glass to see through; halo: what its lit windows give off round them; reach: from its middle to its edge
type Dot = readonly [number, number, number];

export const CELLS = [0, 0.012, 0.024, 0.048, 0.096, 0.2]; // of each level: corners nearer to each other than this become one
const ROOMS = 64; //              rooms a window can have each way
const ROOM = { wide: 0.5, high: 0.3 }; // about, in cells of the plan
const BIG = 0.12, SLIVER = 0.0012, EDGE = 4, THIN = 0.055; // square cells: a window of more than one room; too small for one; this much smaller than the one it touches: its edge; and cells: too narrow for one
const HALO = 0.055; // cells: as far as a lit window shines on what is round it

export class Shape {
  readonly at: number[] = []; readonly normal: number[] = []; readonly paint: number[] = []; readonly feel: number[] = []; pane: number[] = [];
  shine = 0; // how much what comes next shines by itself, 0 to 1
  street = false; // a street high up: less snow lies on it, as on every street
  get triangles(): number { return this.at.length / 9; }
  // Three corners, seen from the side where they run round to the left. Straight, all of one colour (0xrrggbb).
  tri(a: Dot, b: Dot, c: Dot, colour: number, rough = 0.85, solid = 255): this {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
    if (l < 1e-9) return this;
    for (const p of [a, b, c]) { this.at.push(p[0], p[1], p[2]); this.normal.push(x / l, y / l, z / l); this.paint.push(colour >> 16, colour >> 8 & 255, colour & 255, solid); this.feel.push(rough * 255, this.street ? 2 : 0, this.shine * 127, 0); this.pane.push(0, 0, 0, 0); }
    return this;
  }
  quad(a: Dot, b: Dot, c: Dot, d: Dot, colour: number, both = false, rough?: number, solid?: number): this {
    this.tri(a, b, c, colour, rough, solid).tri(a, c, d, colour, rough, solid);
    return both ? this.tri(c, b, a, colour, rough, solid).tri(d, c, a, colour, rough, solid) : this;
  }
  // Eight corners: four below, and the four above them, both to the left seen from above.
  block(low: Dot[], high: Dot[], colour: number): this {
    const n = low.length;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.quad(low[i]!, low[j]!, high[j]!, high[i]!, colour); }
    for (let i = 1; i + 1 < n; i++) this.tri(high[0]!, high[i]!, high[i + 1]!, colour).tri(low[0]!, low[i + 1]!, low[i]!, colour);
    return this;
  }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, colour: number): this {
    const ring = (y: number): Dot[] => [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]];
    return this.block(ring(y0), ring(y1), colour);
  }
  // A straight bar from one place to another, square across.
  bar(a: Dot, b: Dot, wide: number, colour: number): this {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (d.lengthSq() < 1e-10) return this;
    d.normalize();
    const u = new THREE.Vector3().crossVectors(Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), d).normalize().multiplyScalar(wide / 2), v = new THREE.Vector3().crossVectors(d, u).normalize().multiplyScalar(wide / 2);
    const ring = (p: Dot): Dot[] => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([s, t]) => [p[0] + u.x * s! + v.x * t!, p[1] + u.y * s! + v.y * t!, p[2] + u.z * s! + v.z * t!] as const);
    return this.block(ring(a), ring(b), colour);
  }
  // A round post, or a cone: as wide below and above as they say.
  post(x: number, z: number, y0: number, y1: number, r0: number, r1: number, colour: number, sides = 8): this {
    const ring = (y: number, r: number): Dot[] => Array.from({ length: sides }, (_, i) => { const a = -i / sides * Math.PI * 2; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r] as const; });
    return this.block(ring(y0, r0), ring(y1, r1), colour);
  }

  geometry(): THREE.BufferGeometry { return packed(this.at, this.normal, this.paint, this.feel, this.pane); }
}

function packed(at: ArrayLike<number>, normal: ArrayLike<number>, paint: ArrayLike<number>, feel: ArrayLike<number>, pane: ArrayLike<number>, order?: Uint32Array): THREE.BufferGeometry {
  const n = at.length / 3, g = new THREE.BufferGeometry(), facing = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) facing[i * 4 + k] = Math.round(normal[i * 3 + k]! * 127);
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(at), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(facing, 4, true));
  g.setAttribute('paint', new THREE.BufferAttribute(Uint8Array.from(paint), 4, true));
  g.setAttribute('feel', new THREE.BufferAttribute(Uint8Array.from(feel), 4, true));
  g.setAttribute('pane', new THREE.BufferAttribute(Uint16Array.from(pane), 4, true));
  if (order) g.setIndex(n > 65535 ? new THREE.BufferAttribute(order, 1) : new THREE.BufferAttribute(Uint16Array.from(order), 1));
  return g;
}

// ---------- a model, from the parts it is made of ----------

const pictures = new Map<THREE.Texture, { data: Uint8ClampedArray; w: number; h: number }>();
function colourAt(map: THREE.Texture, u: number, v: number): [number, number, number] {
  let p = pictures.get(map);
  if (!p) {
    const image = map.image as HTMLImageElement, c = new OffscreenCanvas(image.width, image.height).getContext('2d')!; // also off the page's thread
    c.drawImage(image, 0, 0);
    pictures.set(map, p = { data: c.getImageData(0, 0, image.width, image.height).data, w: image.width, h: image.height });
  }
  const x = Math.floor((u % 1 + 1) % 1 * p.w), y = Math.floor((v % 1 + 1) % 1 * p.h), i = (y * p.w + x) * 4;
  return [p.data[i]!, p.data[i + 1]!, p.data[i + 2]!];
}
const byte = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v))), coded = new THREE.Color();
const shown = (c: THREE.Color): [number, number, number] => { const { r, g, b } = coded.copy(c).convertLinearToSRGB(); return [byte(r), byte(g), byte(b)]; };

// All its corners, three to a triangle.
type Mass = { n: number; at: Float32Array; normal: Float32Array; paint: Uint8Array; feel: Uint8Array; pane: Uint16Array };
const massOf = (n: number): Mass => ({ n: 0, at: new Float32Array(n * 3), normal: new Float32Array(n * 3), paint: new Uint8Array(n * 4), feel: new Uint8Array(n * 4), pane: new Uint16Array(n * 4) });

// Numbers for things that are the same: what `same` says of two of them, and `mix` makes a number of one.
function numbered(n: number, mix: (i: number) => number, same: (i: number, j: number) => boolean): { ids: Int32Array; first: number[] } {
  let size = 16; while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1), ids = new Int32Array(n), first: number[] = [];
  for (let i = 0; i < n; i++) {
    let h = mix(i); h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); h = (h ^ h >>> 13) & size - 1;
    for (;;) { const had = table[h]!; if (had < 0) { table[h] = first.length; ids[i] = first.length; first.push(i); break; } if (same(i, first[had]!)) { ids[i] = had; break; } h = h + 1 & size - 1; }
  }
  return { ids, first };
}
// The places the corners are at: those in the same small cube are one.
function places(at: Float32Array, n: number, step: number): { ids: Int32Array; first: number[] } {
  const q = new Int32Array(n * 3); for (let i = 0; i < n * 3; i++) q[i] = Math.round(at[i]! / step);
  return numbered(n, i => Math.imul(q[i * 3]!, 73856093) ^ Math.imul(q[i * 3 + 1]!, 19349663) ^ Math.imul(q[i * 3 + 2]!, 83492791), (i, j) => q[i * 3] === q[j * 3] && q[i * 3 + 1] === q[j * 3 + 1] && q[i * 3 + 2] === q[j * 3 + 2]);
}
const FINE = 1 / 4096; // cells: nearer than this is the same place

// parts: its geometry, three corners to a triangle. windows: does anybody turn the light on? 'all': in every one, as in a train.
// many: how many levels.
export function solidOf(parts: Part[], windows: boolean | 'all' = true, many = CELLS.length): Solid {
  let solid = 0, clear = 0;
  const kinds = parts.map(({ geometry, material }) => { const m = material as THREE.MeshStandardMaterial, see = m.transparent && m.opacity < 0.9, n = geometry.getAttribute('position').count * (m.side === THREE.DoubleSide ? 2 : 1); if (see) clear += n; else solid += n; return { m, see }; });
  const all = massOf(solid), glass = massOf(clear);
  parts.forEach(({ geometry: g }, part) => {
    const { m, see } = kinds[part]!, into = see ? glass : all, at = g.getAttribute('position').array, normal = g.getAttribute('normal').array, uv = m.map && g.getAttribute('uv').array, own = m.vertexColors ? g.getAttribute('color').array : undefined;
    const plain = shown(m.color), kit = (m.userData.kitMap ?? m.map) as THREE.Texture | null, feel = [byte(m.roughness ?? 1), byte(m.metalness ?? 0), byte((m.emissive?.getHex() ? m.emissiveIntensity : 0) / 2), own ? 255 : 0], whole = byte(m.transparent ? m.opacity : 1), glazed = windows && !own && !see && !kit && (isPane(m.color?.getHex() ?? 0) || windows === 'all' && [GLASS, SKY].includes(m.color?.getHex() ?? 0)), c = new THREE.Color();
    const turns = m.side === THREE.DoubleSide ? [1, -1] : [1]; // what is seen from both sides is there twice, once for each
    for (let i = 0; i < at.length / 9; i++) {
      const p = i * 9, t = i * 6, ux = at[p + 3]! - at[p]!, uy = at[p + 4]! - at[p + 1]!, uz = at[p + 5]! - at[p + 2]!, vx = at[p + 6]! - at[p]!, vy = at[p + 7]! - at[p + 1]!, vz = at[p + 8]! - at[p + 2]!;
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1, mu = uv ? (uv[t]! + uv[t + 2]! + uv[t + 4]!) / 3 : 0, mv = uv ? (uv[t + 1]! + uv[t + 3]! + uv[t + 5]!) / 3 : 0;
      const pane = !windows || own ? 0 : see ? 1 : Math.abs(y / l) > 0.5 ? 0 : uv && kit ? isGlass(...colourAt(kit, mu, mv)) ? 1 : 0 : glazed ? 1 : 0;
      for (const way of turns) for (let k = 0; k < 3; k++) {
        const corner = way > 0 ? k : (3 - k) % 3, a = p + corner * 3, u = t + corner * 2, n = into.n++, hue = own ? shown(c.setRGB(own[a]!, own[a + 1]!, own[a + 2]!).multiply(m.color)) : uv ? colourAt(m.map!, uv[u]! * 0.9 + mu * 0.1, uv[u + 1]! * 0.9 + mv * 0.1) : plain;
        into.at[n * 3] = at[a]!; into.at[n * 3 + 1] = at[a + 1]!; into.at[n * 3 + 2] = at[a + 2]!;
        const flat = m.flatShading; into.normal[n * 3] = way * (flat ? x / l : normal[a]!); into.normal[n * 3 + 1] = way * (flat ? y / l : normal[a + 1]!); into.normal[n * 3 + 2] = way * (flat ? z / l : normal[a + 2]!);
        for (let j = 0; j < 4; j++) { into.paint[n * 4 + j] = j < 3 ? hue[j]! : whole; into.feel[n * 4 + j] = feel[j]!; }
        into.pane[n * 4] = pane;
      }
    }
  });
  const halos: Halos = { at: [], spot: [], room: [] };
  if (windows === true) { panes(all, halos); panes(glass, halos); }
  let reach = 0;
  for (const { at, n } of [all, glass]) for (let i = 0; i < n * 3; i += 3) reach = Math.max(reach, at[i]! ** 2 + at[i + 1]! ** 2 + at[i + 2]! ** 2);
  const levels: THREE.BufferGeometry[] = [];
  let now: Simple = { mass: all, order: undefined };
  for (const cell of CELLS.slice(0, many)) { now = simpler(now, cell); levels.push(packed(now.mass.at, now.mass.normal, now.mass.paint, now.mass.feel, now.mass.pane, now.order)); }
  return { levels, clear: glass.n ? packed(glass.at, glass.normal, glass.paint, glass.feel, glass.pane) : undefined, halo: halos.at.length ? haloOf(halos) : undefined, reach: Math.sqrt(reach) };
}

// Which glass belongs to one window: triangles that touch and face the same way. A big one is lit room by room.
function panes({ at, pane, n: corners }: Mass, halos: Halos): void {
  const mine: number[] = [];
  for (let i = 0; i < corners / 3; i++) if (pane[i * 12]) mine.push(i);
  if (!mine.length) return;
  const own = new Float32Array(mine.length * 9); mine.forEach((i, n) => own.set(at.subarray(i * 9, i * 9 + 9), n * 9));
  const { ids } = places(own, mine.length * 3, 1 / 2000), up = mine.map((_, k) => k), root = (k: number): number => { while (up[k] !== k) { up[k] = up[up[k]!]!; k = up[k]!; } return k; };
  const faces = mine.map((_, n) => { const p = n * 9, ux = own[p + 3]! - own[p]!, uy = own[p + 4]! - own[p + 1]!, uz = own[p + 5]! - own[p + 2]!, vx = own[p + 6]! - own[p]!, vy = own[p + 7]! - own[p + 1]!, vz = own[p + 8]! - own[p + 2]!, x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1; return { x: x / l, y: y / l, z: z / l, area: l / 2 }; });
  const whose = new Map<number, number>();
  faces.forEach((f, n) => { const way = (Math.round(f.x * 3) + 3) * 49 + (Math.round(f.y * 3) + 3) * 7 + Math.round(f.z * 3) + 3; for (let k = 0; k < 3; k++) { const key = ids[n * 3 + k]! * 343 + way, had = whose.get(key); if (had === undefined) whose.set(key, n); else up[root(n)] = root(had); } });
  const windows = new Map<number, number[]>(), size = new Map<number, number>(), touch = new Map<number, Set<number>>();
  faces.forEach((f, n) => { const r = root(n), list = windows.get(r); if (list) list.push(n); else windows.set(r, [n]); size.set(r, (size.get(r) ?? 0) + f.area); for (let k = 0; k < 3; k++) { const spot = ids[n * 3 + k]!, at = touch.get(spot); if (at) at.add(r); else touch.set(spot, new Set([r])); } });
  const bigger = new Map<number, number>(); // the biggest window it touches
  for (const them of touch.values()) if (them.size > 1) { let most = 0; for (const r of them) most = Math.max(most, size.get(r)!); for (const r of them) bigger.set(r, Math.max(bigger.get(r) ?? 0, most)); }
  for (const [r, list] of windows) {
    const area = size.get(r)!, way = faces[r]!, flat = Math.abs(way.y) > 0.7, long = Math.hypot(way.x, way.z) || 1;
    // Across it, level, and up along it.
    const [ax, az] = flat ? [1, 0] : [way.z / long, -way.x / long], ox = way.y * az, oy = way.z * ax - way.x * az, oz = -way.y * ax;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, mu = 0, mv = 0;
    const each = (go: (c: number, u: number, v: number) => void) => { for (const n of list) for (let k = 0; k < 3; k++) { const p = n * 9 + k * 3, x = own[p]!, y = own[p + 1]!, z = own[p + 2]!; go(mine[n]! * 3 + k, x * ax + z * az, x * ox + y * oy + z * oz); } };
    each((_, u, v) => { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); mu += u; mv += v; });
    const none = area < SLIVER || area < THIN * Math.max(u1 - u0, v1 - v0) || (bigger.get(r) ?? 0) > area * EDGE;
    const rooms = (long: number, one: number) => area > BIG && !flat ? Math.min(ROOMS - 1, Math.max(1, Math.round(long / one))) : 1, nu = rooms(u1 - u0, ROOM.wide), nv = rooms(v1 - v0, ROOM.high);
    const seed = none ? 0 : 1 + Math.floor(noise(Math.round(mu / list.length * 97 + way.x * 31), Math.round(mv / list.length * 89 + way.z * 17), 431) * 65533), how = flat && area > BIG ? 1 : 2; // a wide glass roof glows softly
    each((c, u, v) => { pane[c * 4] = seed; pane[c * 4 + 1] = (u - u0) / (u1 - u0 || 1) * nu / ROOMS * 65535; pane[c * 4 + 2] = (v - v0) / (v1 - v0 || 1) * nv / ROOMS * 65535; pane[c * 4 + 3] = how / 2 * 65535; });
    if (none || how === 1 || area < (u1 - u0) * (v1 - v0) * 0.6) continue;
    // Round each room's window, a little before the wall. d: how far out along the way it faces.
    const p = list[0]! * 9, d = own[p]! * way.x + own[p + 1]! * way.y + own[p + 2]! * way.z + 0.012, wide = (u1 - u0) / nu, high = (v1 - v0) / nv, hu = wide / 2 + HALO, hv = high / 2 + HALO;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const u = u0 + (i + 0.5) * wide + s * hu, v = v0 + (j + 0.5) * high + t * hv;
      halos.at.push(ax * u + ox * v + way.x * d, oy * v + way.y * d, az * u + oz * v + way.z * d); halos.spot.push(s * hu, t * hv, wide / 2, high / 2); halos.room.push(Math.floor(seed), i, j);
    }
  }
}
type Halos = { at: number[]; spot: number[]; room: number[] }; // four corners each. spot: where on it, from its middle, and how far the window goes
function haloOf({ at, spot, room }: Halos): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), order: number[] = [];
  for (let i = 0; i < at.length / 3; i += 4) order.push(i, i + 1, i + 2, i, i + 2, i + 3);
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('spot', new THREE.Float32BufferAttribute(spot, 4)); g.setAttribute('room', new THREE.Float32BufferAttribute(room, 3)); g.setIndex(order);
  return g;
}

// ---------- simpler, from afar ----------

type Simple = { mass: Mass; order: Uint32Array | undefined }; // order: its triangles; without it, three corners after the other
// The corners in each small cube become one, and what has no size any more goes. cell 0: only the same corners become one.
function simpler({ mass: s, order }: Simple, cell: number): Simple {
  const { ids: where, first } = places(s.at, s.n, cell || FINE), sum = new Float32Array(first.length * 4), at = (i: number) => order ? order[i]! : i, many = order?.length ?? s.n;
  for (let i = 0; i < s.n; i++) { const k = where[i]! * 4; sum[k]! += s.at[i * 3]!; sum[k + 1]! += s.at[i * 3 + 1]!; sum[k + 2]! += s.at[i * 3 + 2]!; sum[k + 3]!++; }
  // A corner is kept once for each look it has: its place, the way it faces and its colour.
  const paint = new Int32Array(s.paint.buffer, 0, s.n), feel = new Int32Array(s.feel.buffer, 0, s.n), pane = new Int32Array(s.pane.buffer, 0, s.n * 2), way = new Int32Array(s.n);
  for (let i = 0; i < s.n; i++) way[i] = (Math.round(s.normal[i * 3]! * 24) + 32) << 12 | (Math.round(s.normal[i * 3 + 1]! * 24) + 32) << 6 | Math.round(s.normal[i * 3 + 2]! * 24) + 32;
  const looks = numbered(s.n, i => Math.imul(where[i]!, 73856093) ^ Math.imul(way[i]!, 19349663) ^ Math.imul(paint[i]!, 83492791) ^ Math.imul(pane[i * 2]!, 40503) ^ pane[i * 2 + 1]!,
    (i, j) => where[i] === where[j] && way[i] === way[j] && paint[i] === paint[j] && feel[i] === feel[j] && pane[i * 2] === pane[j * 2] && pane[i * 2 + 1] === pane[j * 2 + 1]);
  // Its triangles, each only once.
  const keep: number[] = [];
  for (let i = 0; i < many; i += 3) { const a = where[at(i)]!, b = where[at(i + 1)]!, c = where[at(i + 2)]!; if (a !== b && b !== c && a !== c) keep.push(i); }
  const low = (i: number, k: number) => { const t = keep[i]!, a = where[at(t)]!, b = where[at(t + 1)]!, c = where[at(t + 2)]!, from = a < b && a < c ? 0 : b < c ? 1 : 2; return [a, b, c][(from + k) % 3]!; };
  const once = cell ? numbered(keep.length, i => Math.imul(low(i, 0), 73856093) ^ Math.imul(low(i, 1), 19349663) ^ Math.imul(low(i, 2), 83492791), (i, j) => low(i, 0) === low(j, 0) && low(i, 1) === low(j, 1) && low(i, 2) === low(j, 2)).first.map(i => keep[i]!) : keep;
  const used = new Int32Array(looks.first.length).fill(-1), next = new Uint32Array(once.length * 3), from: number[] = [];
  once.forEach((t, n) => { for (let k = 0; k < 3; k++) { const look = looks.ids[at(t + k)]!; if (used[look]! < 0) { used[look] = from.length; from.push(looks.first[look]!); } next[n * 3 + k] = used[look]!; } });
  const out = massOf(from.length); out.n = from.length;
  from.forEach((i, n) => {
    const k = where[i]! * 4, m = sum[k + 3]!;
    for (let j = 0; j < 3; j++) { out.at[n * 3 + j] = sum[k + j]! / m; out.normal[n * 3 + j] = s.normal[i * 3 + j]!; }
    for (let j = 0; j < 4; j++) { out.paint[n * 4 + j] = s.paint[i * 4 + j]!; out.feel[n * 4 + j] = s.feel[i * 4 + j]!; out.pane[n * 4 + j] = s.pane[i * 4 + j]!; }
  });
  return { mass: out, order: next };
}

// ---------- how it is drawn ----------

export const wet = { value: 0 }; // how wet the streets are
export const cleared = { value: null as THREE.Texture | null }, plan = { value: new THREE.Vector2(1, 1) }; // how much snow the ploughs left, cell by cell, and how many cells there are each way
export const WET = 'vec3(0.62, 0.659, 0.714)'; // their colour then (client/city/side.ts)
// Which rooms have their light on (luck up to 0.6), and what colour it is.
const LUCK = `float grain(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
float luckOf(vec2 room, float window, float whose) { return fract(grain(room + window * vec2(0.0137, 0.0071)) + whose); }
vec3 warmOf(float luck) { float lamp = fract(luck * 7.3); return lamp < 0.25 ? vec3(1.0, 0.824, 0.478) : lamp < 0.5 ? vec3(1.0, 0.784, 0.38) : lamp < 0.75 ? vec3(1.0, 0.886, 0.651) : vec3(1.0, 0.941, 0.8); }`;
const WHOSE = 'whose = fract(dot(floor(instanceMatrix[3].xz * 6.0 + 0.5), vec2(0.7548, 0.5698)));';
// fades: each of them has how much of it there is (seen), and comes and goes in fine dots.
// street: gets wet. soft: each has how solid it is, and stands only from one height to another.
function material(clear: boolean, fades = false, street = false, soft = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ transparent: clear || soft, depthWrite: !clear });
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { nightTint: night.tint, nightGlow: night.glow, white, cleared, plan, wet: street ? wet : { value: 0 } });
    shader.vertexShader = shader.vertexShader.replace('void main() {', `attribute vec4 paint; attribute vec4 feel; attribute vec4 pane;
varying vec4 hue; varying vec4 touch; varying vec4 window; varying vec3 inCity; varying float whose;${fades ? '\nattribute vec3 seen; varying float there; varying float bright;' : soft ? '\nattribute vec3 state; varying vec3 stands;' : ''}
void main() {${fades ? '\n  there = seen.x; bright = seen.z;' : soft ? '\n  stands = state;' : ''}
  hue = vec4(mix(paint.rgb / 12.92, pow((paint.rgb + 0.055) / 1.055, vec3(2.4)), step(0.04045, paint.rgb)), paint.a); touch = feel; window = pane;
  vec4 whole = vec4(position, 1.0); whose = 0.0;
#ifdef USE_INSTANCING
  whole = instanceMatrix * whole; ${WHOSE}
#endif
  inCity = whole.xyz;`);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `uniform vec3 nightTint; uniform float nightGlow; uniform float white; uniform float wet; uniform sampler2D cleared; uniform vec2 plan;
varying vec4 hue; varying vec4 touch; varying vec4 window; varying vec3 inCity; varying float whose;
${LUCK}
float drifts(vec2 p) { vec2 i = floor(p), t = fract(p); t = t * t * (3.0 - 2.0 * t); return mix(mix(grain(i), grain(i + vec2(1.0, 0.0)), t.x), mix(grain(i + vec2(0.0, 1.0)), grain(i + 1.0), t.x), t.y); }${fades ? '\nvarying float there; varying float bright;' : soft ? '\nvarying vec3 stands;' : ''}
void main() {${soft ? '\n  if (inCity.y < stands.y || inCity.y > stands.z) discard;' : fades ? '\n  if (inCity.y < 0.0) discard; // under water\n  if (there < 0.999 && fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) >= there) discard;' : ''}`)
      .replace('#include <color_fragment>', 'diffuseColor = hue;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = touch.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = touch.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += hue.rgb * touch.z * 2.0;')
      .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
if (white > 0.0) { // on whatever faces up, in patches; less on the streets
  float up = abs(normalize(cross(dFdx(inCity), dFdy(inCity))).y), deep = drifts(inCity.xz * 5.0) * 0.7 + drifts(inCity.xz * 13.0) * 0.3, line = mix(0.95, mix(0.42, 0.24, touch.w), white); bool street = inCity.y < 0.04 || abs(touch.y - 0.008) < 0.003;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.95, 0.97, 0.985), step(0.5, up) * smoothstep(line - (street ? 0.12 : 0.05), line + (street ? 0.2 : 0.05), deep) * (street ? 0.42 * clamp((min(white, texture2D(cleared, (floor(inCity.xz) + 0.5) / plan).r) - 0.25) / 0.75, 0.0, 1.0) : 0.95));
}
if (wet > 0.0 && inCity.y < 0.04) gl_FragColor.rgb *= mix(vec3(1.0), ${WET}, wet);
gl_FragColor.rgb *= ${fades ? 'bright < 0.0 ? mix(nightTint, vec3(1.0), max(step(0.1, touch.z) * nightGlow, -1.0 - bright)) : mix(nightTint, vec3(1.0, 0.95, 0.863), bright * nightGlow)' : 'nightTint'}; // bright below 0: what shines on it is as bright at night, and below -1 all of it more and more
if (nightGlow > 0.0 && window.x > 0.0) { // room by room, others in every house
  vec2 at = window.yz * ${ROOMS}.0, room = floor(at + 0.0005), in_ = at - room; bool soft = window.w < 0.75;
  float luck = luckOf(room, floor(window.x * 65535.0 + 0.5), whose);
  float lit = ${fades ? '0.88' : 'soft ? 0.42 : step(luck, 0.6) * 0.88'};
  vec3 warm = ${fades ? 'vec3(0.95, 0.76, 0.455)' : 'warmOf(luck)'};
  gl_FragColor.rgb = mix(gl_FragColor.rgb, warm, lit * nightGlow); gl_FragColor.a = max(gl_FragColor.a, lit * nightGlow);
}${soft ? '\ngl_FragColor.a *= stands.x;' : ''}`);
  };
  m.customProgramCacheKey = () => 'solid' + clear + fades + street + soft;
  return m;
}
export const SOLID = material(false), CLEAR = material(true), FADES = material(false, true), STREET = material(false, false, true);
// What you see through, or what goes up: first only how far away it is, so nothing of its inside shows, then itself.
export const SOFT = material(false, false, false, true), SOFT_GLASS = material(true, false, false, true), BEFORE = material(false, false, false, true);
BEFORE.colorWrite = false; BEFORE.transparent = true;
// Round the lit windows, only at night.
export const HALOS = new THREE.ShaderMaterial({
  uniforms: { glow: night.glow }, transparent: true, depthWrite: false,
  vertexShader: `uniform float glow; attribute vec4 spot; attribute vec3 room; varying vec4 at; varying vec3 warm;
${LUCK}
void main() {
  float whose; ${WHOSE}
  float luck = luckOf(room.yz, room.x, whose); at = spot; warm = warmOf(luck);
  gl_Position = luck > 0.6 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`,
  fragmentShader: `uniform float glow; varying vec4 at; varying vec3 warm;
void main() { vec2 off = max(abs(at.xy) - at.zw, 0.0); float d = length(off) / ${HALO}; if (d <= 0.0 || d >= 1.0) discard; gl_FragColor = vec4(warm, 0.42 * (1.0 - d) * (1.0 - d) * glow); }`,
});
// Only the windows between two heights, with their lights on: where somebody works.
export const LIT_FLOOR = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: `attribute vec4 pane; attribute vec3 state; varying float glass; varying float high; varying vec3 stands;
void main() { vec4 at = instanceMatrix * vec4(position, 1.0); glass = pane.x; high = at.y; stands = state; gl_Position = projectionMatrix * modelViewMatrix * at; gl_Position.z -= 0.0002 * gl_Position.w; }`,
  fragmentShader: `varying float glass; varying float high; varying vec3 stands;
void main() { if (glass <= 0.0 || high < stands.y || high > stands.z) discard; gl_FragColor = vec4(1.0, 0.86, 0.5, stands.x); }`,
});
