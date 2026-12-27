// Our own ferries, ships and boats (docs/sea.md), true to the cars beside them, as the planes are: made in
// metres, METRES of them to a road cell. They face +z; y 0 is the water, and a little of each lies under it.
//
//   ferries   foot 18 m, car 46 m (it sails either way round), fast 36 m (two hulls), big 84 m
//   ships     coaster 62 m, container 110 m, barge 40 m, tug 22 m
//   boats     fishing 13 m, sail 12 m, yacht 20 m
//
// `color` is the owner's: the hull, or a sweep along it, and the funnel.
import * as THREE from 'three';
import { both, cylinderAlong, cylinderUp, GLASS, materialOf, sedan, slab, SKY, suv, TAIL, TRIM, words } from './carModels.ts';
import { group, MADE } from './made.ts';
import { HULL, PLANKS } from './surfaces.ts';
import { METRES, type ShipKind } from '../../shared/city/ships.ts';

const WHITE = 0xf4f5f1, CREAM = 0xe9e4d6, DECK = 0x8d9a94, GREEN_DECK = 0x5f8574, TEAK = 0xb58a5c, BOTTOM = 0x8e3a33, ORANGE = 0xe8712c, BLACK = 0x26292e, GREY = 0xaab1b8, MAST = 0xd9dcdf, RUBBER = 0x2e3135, YELLOW = 0xe9b53a;
const shade = (color: number, k: number) => new THREE.Color(color).multiplyScalar(k).getHex();

// ---------- the hull ----------

// t runs 0 at the stern to 1 at the bow. wide: at the deck; deck: its height over the water; stern: how much of
// the width is left there; bow: where it starts to narrow; rake: how far the bow leans out over the water.
type Hull = { long: number; wide: number; deck: (t: number) => number; stern: number; bow: number; rake: number; round?: number };
const half = (h: Hull, t: number) => h.wide / 2 * (t < 0.14 ? h.stern + (1 - h.stern) * Math.sin(t / 0.14 * Math.PI / 2) : t <= h.bow ? 1 : Math.sqrt(Math.max(0, 1 - ((t - h.bow) / (1 - h.bow)) ** (h.round ?? 2))));
const spot = (h: Hull, t: number, y: number): [number, number, number] => {
  const top = h.deck(t), v = Math.min(1, Math.max(0, y / top)), into = Math.max(0, (t - h.bow) / (1 - h.bow));
  return [half(h, t) * (1 - 0.1 * (1 - v)) * (1 - 0.35 * into * (1 - v)), y, -h.long / 2 + t * h.long - h.rake * into * (1 - v)];
};
function sheet(rows: [number, number, number][][], color: number): THREE.Mesh { // a skin through rows of points
  const at = rows.flat(2), n = rows[0]!.length, index: number[] = [];
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < n; j++) { const a = i * n + j; index.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(index); g.computeVertexNormals();
  return new THREE.Mesh(g, materialOf(color));
}
// Marked as plates or planks, which the city draws on it (surfaces.ts).
function kindOf<T extends THREE.Object3D>(o: T, kind: number): T {
  o.traverse(m => { if ((m as THREE.Mesh).isMesh) { const q = (m as THREE.Mesh).material as THREE.MeshStandardMaterial; q.metalness = kind / 255; q.roughness = kind === PLANKS ? 0.9 : 0.4; } });
  return o;
}
const planks = (w: number, d: number, y: number, z: number, h = 0.08) => kindOf(slab(w, h, d, TEAK, 0, y, z, 0.1), PLANKS);
const steps = (n: number, from = 0, to = 1) => Array.from({ length: n + 1 }, (_, i) => from + (to - from) * i / n);
// A stripe of the side between two heights, given as shares of the deck's.
const stripe = (h: Hull, low: (t: number) => number, high: (t: number) => number, color: number, out = 0, from = 0, to = 1) => both(s => sheet(steps(44, from, to).map(t => steps(5).map(v => {
  const y = low(t) + (high(t) - low(t)) * v, [x, , z] = spot(h, t, y); return [s * (x + out), y, z] as [number, number, number];
})), color));
function hull(h: Hull, color: number, { deck = DECK, wall = 0.9, band = WHITE, bottom = BOTTOM } = {}): THREE.Group {
  const g = group(stripe(h, () => -0.7, () => 0.35, bottom), kindOf(stripe(h, () => 0.35, h.deck, color), h.long > 20 && color !== WHITE ? HULL : 31), stripe(h, () => 0.35, () => 0.52, WHITE, 0.03), stripe(h, t => h.deck(t) - 0.32, h.deck, band, 0.04));
  const floor = sheet(steps(44).map(t => steps(6, -1).map(k => { const [x, y, z] = spot(h, t, h.deck(t)); return [x * k, y, z] as [number, number, number]; })), deck);
  g.add(deck === TEAK ? kindOf(floor, PLANKS) : floor);
  const [x, y] = spot(h, 0, h.deck(0)), back = sheet(steps(6, -1).map(k => steps(4).map(v => [x * k * (0.9 + 0.1 * v), -0.7 + (y + 0.7) * v, -h.long / 2] as [number, number, number])), color); // the stern
  g.add(back);
  if (wall) g.add(both(s => sheet(steps(44).map(t => steps(1).map(v => { const [a, b, z] = spot(h, t, h.deck(t)); return [s * (a - 0.02), b + v * wall, z] as [number, number, number]; })), band)), both(s => sheet(steps(44).map(t => steps(1).map(v => { const [a, b, z] = spot(h, t, h.deck(t)); return [s * (a + 0.09 - v * 0.28), b + wall, z] as [number, number, number]; })), shade(band, band === WHITE ? 0.86 : 1.6)))); // and the rail along its top
  return g;
}
// On the side of a hull: round windows, an anchor in its pocket, marks for how deep it lies, a name.
const onSide = (h: Hull, t: number, y: number, make: () => THREE.Object3D) => both(s => { const [x, , z] = spot(h, t, y), [x2, , z2] = spot(h, Math.min(1, t + 0.01), y), a = new THREE.Group(); a.add(make()); a.scale.x = s; a.position.set(s * x, y, z); a.rotation.y = s * Math.atan2(x2 - x, z2 - z); return a; });
const disc = (r: number, d: number, color: number) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d, 14), materialOf(color)); m.rotation.z = Math.PI / 2; return m; };
const portholes = (h: Hull, y: number, from: number, to: number, n: number, r = 0.34) => group(...steps(n - 1, from, to).map(t => onSide(h, t, y, () => group(disc(r * 1.4, 0.1, MAST), disc(r, 0.18, GLASS)))));
const anchor = (h: Hull, t: number, y: number, k = 1) => onSide(h, t, y, () => group(slab(0.1, 1.9 * k, 1.5 * k, 0x1c1f23, 0.02, -0.95 * k, 0, 0.04), slab(0.3, 1.5 * k, 0.24 * k, GREY, 0.08, -0.6 * k, 0, 0.03), slab(0.34, 0.28 * k, 1.3 * k, GREY, 0.08, -0.72 * k, 0, 0.05), slab(0.3, 0.2 * k, 0.7 * k, GREY, 0.08, 0.6 * k, 0, 0.05)));
const marks = (h: Hull, t: number, n: number) => group(...steps(n - 1, 0.8, 0.8 + (n - 1) * 0.5).map((y, i) => onSide(h, t, y, () => slab(0.06, 0.16, i % 2 ? 0.5 : 0.8, WHITE, 0.03, 0, 0, 0.01))));
const named = (text: string, high: number, x: number, y: number, z: number, color = WHITE) => { const w = words(text, high, x, y, z, color); for (const c of w.children) c.scale.z = 5; return w; };
// What turns or listens on top: a radar's bar, white domes, a whip aerial.
const radar = (y: number, z: number, x = 0, long = 2.2) => group(cylinderUp(0.12, 0.5, x, y, z, MAST), slab(long, 0.22, 0.3, WHITE, x, y + 0.5, z, 0.06), slab(long * 0.96, 0.1, 0.32, ORANGE, x, y + 0.56, z, 0.02));
const dome = (x: number, y: number, z: number, r = 0.55) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), materialOf(WHITE)); m.position.set(x, y + r * 1.1, z); return group(cylinderUp(r * 0.5, r * 0.6, x, y, z, MAST), m); };
const flag = (y: number, z: number, color: number, k = 1) => { const c = sheet(steps(6).map(u => steps(1).map(v => [Math.sin(u * 5) * 0.12 * k, y + (1.5 + v * 0.9) * k, z - u * 1.6 * k] as [number, number, number])), color); return group(cylinderUp(0.06 * k, 2.5 * k, 0, y, z, MAST), c, sheet(steps(6).map(u => steps(1).map(v => [Math.sin(u * 5) * 0.12 * k + 0.02, y + (1.8 + v * 0.3) * k, z - u * 1.6 * k] as [number, number, number])), WHITE)); };
const vent = (x: number, y: number, z: number, k = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.42 * k, 10, 8), materialOf(WHITE)), hole = new THREE.Mesh(new THREE.CircleGeometry(0.32 * k, 12), materialOf(0xb8472c)); m.position.set(x, y + 1.2 * k, z); hole.position.set(x, y + 1.24 * k, z + 0.4 * k); return group(cylinderUp(0.24 * k, 1.2 * k, x, y, z, WHITE), m, hole); };
const lounger = (x: number, y: number, z: number, color: number) => group(slab(0.6, 0.3, 1.4, WHITE, x, y, z, 0.05), slab(0.56, 0.12, 1.3, color, x, y + 0.3, z, 0.04), slab(0.56, 0.5, 0.12, color, x, y + 0.34, z - 0.62, 0.04));
function rails(h: Hull, from: number, to: number, high = 1.05, lift = 0, inside = 0.15): THREE.Group {
  const n = Math.max(2, Math.round((to - from) * h.long / 2)), g = new THREE.Group();
  const at = (t: number) => { const [x, y, z] = spot(h, t, h.deck(t)); return new THREE.Vector3(x - inside, y + lift, z); };
  for (const s of [1, -1]) for (let i = 0; i <= n; i++) {
    const p = at(from + (to - from) * i / n); p.x *= s; g.add(slab(0.09, high, 0.09, MAST, p.x, p.y, p.z, 0.01));
    if (i < n) { const q = at(from + (to - from) * (i + 1) / n); q.x *= s; for (const k of [0.55, 1]) g.add(rod(p.clone().setY(p.y + high * k), q.clone().setY(q.y + high * k), 0.05, MAST)); }
  }
  return g;
}
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, color: number, r2 = r): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, a.distanceTo(b), 7), materialOf(color));
  m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------- what stands on it ----------

// A house on deck between two places along it, with a row of windows round it at each of these heights.
type House = { wide: number; from: number; to: number; y: number; high: number; color?: number; rows?: number[]; pane?: [number, number]; lean?: number; roof?: number };
function house({ wide, from, to, y, high, color = WHITE, rows = [], pane = [1.1, 0.85], lean = 0, roof = 0 }: House): THREE.Group {
  const front = (v: number) => to - lean * v, w = wide / 2, g = new THREE.Group();
  const side = sheet(steps(1).map(v => [[-w, from], [w, from], [w, front(v)], [-w, front(v)], [-w, from]].map(([x, z]) => [x!, y + v * high, z!] as [number, number, number])), color);
  side.geometry = side.geometry.toNonIndexed(); side.geometry.computeVertexNormals();
  g.add(side, slab(wide + (roof ? 0.5 : 0), 0.16, front(1) - from + (roof ? 0.6 : 0), roof || shade(color, 0.93), 0, y + high, (from + front(1)) / 2, 0.15));
  if (rows.length && high > 1.5) g.add(both(s => slab(0.08, 0.14, front(0.5) - from, shade(color, 0.72), s * w, y + 0.02, (from + front(0.5)) / 2, 0.02)), slab(wide * 0.98, 0.14, 0.06, shade(color, 0.72), 0, y + 0.02, to, 0.02)); // where it meets the deck
  for (const row of rows) {
    const [long, tall] = pane, z1 = front(row / high) - 0.5, n = Math.max(1, Math.floor((z1 - from - 0.5) / (long * 1.45))), gap = (z1 - from - 0.5) / n;
    for (let i = 0; i < n; i++) g.add(both(s => slab(0.05, tall + 0.22, long + 0.22, shade(color, 0.8), s * (w + 0.005), y + row - 0.11, from + 0.5 + gap * (i + 0.5), 0.02)), both(s => slab(0.05, tall, long, GLASS, s * (w + 0.02), y + row, from + 0.5 + gap * (i + 0.5), 0.02)), both(s => slab(0.05, tall * 0.28, long * 0.86, SKY, s * (w + 0.035), y + row + tall * 0.62, from + 0.5 + gap * (i + 0.5), 0.02)));
    const m = Math.max(1, Math.floor((wide - 0.6) / (long * 1.35))), each = (wide - 0.6) / m;
    for (let i = 0; i < m; i++) { const p = slab(long, tall, 0.06, GLASS, -w + 0.3 + each * (i + 0.5), y + row, front((row + tall / 2) / high) + 0.03, 0.02); p.rotation.x = -Math.atan2(lean, high); g.add(p); }
  }
  return g;
}
// The bridge: a band of glass all round.
const lookout = (wide: number, from: number, to: number, y: number, high = 2.5, color = WHITE, lean = -0.35) => {
  const g = house({ wide, from, to, y, high, color, lean, roof: shade(color, 0.96) }), glass = house({ wide: wide + 0.08, from: from + 0.4, to: to + 0.04 - lean * -0.42, y: y + high * 0.42, high: high * 0.4, color: GLASS, lean: lean * 0.4 });
  g.add(glass, ...steps(Math.max(2, Math.round((to - from) / 1.3)), from + 0.4, to - 0.1).map(z => both(s => slab(0.05, high * 0.4, 0.1, color, s * (wide / 2 + 0.05), y + high * 0.42, z, 0.01))));
  return g;
};
function funnel(x: number, y: number, z: number, wide: number, high: number, long: number, color: number): THREE.Group {
  return group(slab(wide, high, long, color, x, y, z, 0.6), slab(wide + 0.06, high * 0.2, long + 0.06, WHITE, x, y + high * 0.48, z, 0.6), slab(wide * 0.94, 0.5, long * 0.94, BLACK, x, y + high, z, 0.5), both(s => group(((d: THREE.Mesh) => (d.position.set(x + s * (wide / 2 + 0.05), y + high * 0.58, z), d))(disc(Math.min(high * 0.09, long * 0.2) * 1.5, 0.08, color)), ...[0, 1, 2].map(i => slab(0.06, high * 0.03, long * 0.6, shade(color, 0.6), x + s * wide / 2, y + high * (0.14 + i * 0.08), z, 0.01)))), slab(wide * 1.03, 0.16, long * 1.03, GREY, x, y + high * 0.98, z, 0.5), ...[-1, 1].map(k => cylinderUp(Math.min(0.26, wide * 0.14), 0.8, x, y + high + 0.4, z + k * long * 0.2, TRIM)));
}
const mast = (y: number, z: number, high: number, arm = 2.4) => group(cylinderUp(0.11, high, 0, y, z, MAST), slab(arm, 0.1, 0.12, MAST, 0, y + high * 0.62, z, 0.03), slab(1.5, 0.2, 0.22, WHITE, 0, y + high * 0.8, z + 0.25, 0.05), cylinderUp(0.2, 0.28, 0, y + high, z, 0xfff2b0));
const lifeboat = (s: number, x: number, y: number, z: number, long = 6) => { const b = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), materialOf(ORANGE)); b.scale.set(1.15, 1.05, long / 2); b.position.set(s * x, y, z); return group(b, slab(1.5, 0.5, long * 0.5, WHITE, s * x, y + 0.72, z, 0.2), ...[-1, 1].map(k => rod(v3(s * (x - 1.4), y + 1.9, z + k * long * 0.32), v3(s * x, y + 1.3, z + k * long * 0.32), 0.09, WHITE))); };
const ring = (x: number, y: number, z: number, side = true) => { const m = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.1, 6, 14), materialOf(ORANGE)); m.position.set(x, y, z); if (side) m.rotation.y = Math.PI / 2; return m; };
const winch = (y: number, z: number, wide = 1.8) => { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, wide, 12), materialOf(TRIM)); d.rotation.z = Math.PI / 2; d.position.set(0, y + 0.55, z); return group(d, both(s => slab(0.2, 1, 1, GREY, s * wide / 2, y, z, 0.05))); };
const crane = (y: number, z: number, high: number, reach: number, color = YELLOW, way = -1) => group(cylinderUp(0.55, high, 0, y, z, color, 14), slab(1.7, 1.5, 1.9, color, 0, y + high - 0.4, z, 0.2), slab(0.9, 0.8, 0.1, GLASS, 0, y + high, z + way * 0.98, 0.02), rod(v3(0, y + high + 0.6, z), v3(0, y + high + 1.9, z + way * reach), 0.34, color, 0.2), rod(v3(0, y + high + 1.8, z + way * reach), v3(0, y + high - 0.7, z + way * reach), 0.05, BLACK));
const carsOn = (list: [number, number, number, boolean?][], y: number) => list.map(([x, z, color, big]) => { const c = (big ? suv : sedan)(color); c.scale.setScalar(METRES); c.position.set(x, y, z); return c; });

// ---------- ferries ----------

function footFerry(color: number): THREE.Group {
  const h: Hull = { long: 18, wide: 5.2, deck: t => 1.25 + 0.75 * Math.max(0, t - 0.6) ** 2 * 4, stern: 0.9, bow: 0.6, rake: 1 }, g = hull(h, color, { deck: TEAK, wall: 0.35 });
  g.add(house({ wide: 3.9, from: -0.6, to: 5.6, y: 1.3, high: 2.2, rows: [0.75], pane: [0.95, 0.95], lean: 0.5, roof: color }), lookout(2.6, 2.9, 5, 3.6, 1.8));
  g.add(...[-1, 1].map(k => group(slab(0.5, 0.42, 5.6, WHITE, k * 2, 1.35, -4.6, 0.08), slab(0.1, 0.5, 5.6, color, k * 2.27, 1.75, -4.6, 0.04)))); // the open deck people stand on
  g.add(portholes(h, 0.85, 0.72, 0.84, 3, 0.2), radar(5.6, 4.1, 0, 1.3), flag(1.6, -8.4, color, 0.8), slab(3.2, 0.1, 5.4, color, 0, 3.62, 1.6, 0.1), ...[0.6, 2.2].map(z => slab(1.1, 0.14, 0.9, GLASS, 0, 3.72, z - 0.6, 0.05)));
  return g.add(rails(h, 0.02, 0.4, 0.9), rails(h, 0.78, 0.97, 0.8), mast(5.4, 3.4, 1.5, 1.2), both(s => ring(s * 2.02, 2.1, -0.1)), both(s => group(...[0.2, 0.4, 0.6].map(t => cylinderAlong(0.2, 0.6, s * (half(h, t) + 0.1), 0.75, -9 + t * 18, RUBBER)))));
}

function carFerry(color: number): THREE.Group {
  // The same at both ends: cars drive on at one and off at the other.
  const long = 46, wide = 13, y = 1.9, g = new THREE.Group(), end = (z: number) => wide / 2 * Math.min(1, 0.62 + 0.38 * Math.sin(Math.min(1, (long / 2 - Math.abs(z)) / 8) * Math.PI / 2));
  const zs = steps(48, -long / 2, long / 2), wall = (low: number, high: number, c: number, out = 0) => both(s => sheet(zs.map(z => steps(3).map(v => [s * (end(z) * (0.9 + 0.1 * Math.min(1, (low + (high - low) * v) / y)) + out), low + (high - low) * v, z] as [number, number, number])), c));
  g.add(wall(-0.7, 0.35, BOTTOM), wall(0.35, y, color), wall(y - 0.3, y, WHITE, 0.05), sheet(zs.map(z => [-1, 0, 1].map(k => [end(z) * k, y, z] as [number, number, number])), 0x5d6468));
  for (const e of [1, -1]) {
    g.add(sheet([-1, 1].map(k => [[k * end(long / 2) * 0.9, -0.7, e * long / 2], [k * end(long / 2), y, e * long / 2]] as [number, number, number][]), shade(color, 0.85)));
    const ramp = slab(7.4, 0.3, 5.6, 0x7a8288, 0, 0, e * 2.8, 0.05), hinge = new THREE.Group(); hinge.add(ramp, ...[-1, 0, 1].map(k => slab(0.16, 0.06, 5.2, YELLOW, k * 3.4, 0.3, e * 2.8, 0.02))); hinge.position.set(0, y, e * long / 2); hinge.rotation.x = -e * 0.72; g.add(hinge);
    g.add(both(s => rod(v3(s * 3.9, y, e * (long / 2 - 0.4)), v3(s * 3.9, y + 4.6, e * (long / 2 - 0.4)), 0.17, WHITE)), slab(8.2, 0.35, 0.35, WHITE, 0, y + 4.5, e * (long / 2 - 0.4), 0.05));
  }
  // A narrow house along each side, a deck across them, and a bridge at the top that looks both ways.
  g.add(both(s => { const c = house({ wide: 1.7, from: -13, to: 13, y, high: 4.6, rows: [2.5], pane: [1.2, 0.9] }); c.position.x = s * 5.55; return c; }));
  g.add(slab(12.8, 0.35, 26, WHITE, 0, y + 4.6, 0, 0.3), slab(11.9, 0.06, 25.2, GREEN_DECK, 0, y + 4.95, 0, 0.3), house({ wide: 8, from: -7.4, to: 7.4, y: y + 4.95, high: 2.5, rows: [0.85], pane: [1.3, 1], roof: WHITE }), lookout(6.4, -2.6, 2.6, y + 7.6, 2.3, WHITE, -0.25), mast(y + 9.9, 0, 3.2));
  for (const s of [-1, 1]) { g.add(funnel(s * 4.9, y + 4.95, s * 9.8, 1.5, 3.6, 2.1, color)); for (const z of steps(13, -12.7, 12.7)) g.add(slab(0.08, 1.05, 0.08, MAST, s * 6.2, y + 4.95, z, 0.01)); for (const k of [0.55, 1.05]) g.add(slab(0.07, 0.07, 25.4, MAST, s * 6.2, y + 4.95 + k, 0, 0.01)); }
  for (const e of [-1, 1]) for (const k of [0.55, 1.05]) g.add(slab(12.4, 0.07, 0.07, MAST, 0, y + 4.95 + k, e * 12.7, 0.01));
  g.add(both(s => lifeboat(s, 6.4, y + 6, -4.5, 4.4)), both(s => group(...[10, 11, 12].map(z => slab(1.8, 0.45, 0.5, 0xc98f4e, s * 2.6, y + 5, z * -s, 0.06)))));
  const paints = [0xc0392f, 0xf0f1ef, 0x2f5d9b, 0x2e3a40, 0xd9a92e, 0x8d9aa5, 0x3d7a5a, 0xf0f1ef, 0x7b2f3a, 0x4f7fb5];
  g.add(both(s => group(...steps(8, -15, 15).map(z => { const p = disc(0.4, 0.14, MAST), q = disc(0.28, 0.2, GLASS); for (const m of [p, q]) m.position.set(s * 6.3, 1.15, z); return group(p, q); }))), ...[-1, 1].flatMap(e => [-1.35, 1.35].map(x => slab(0.14, 0.04, 40, 0xdfe2df, x, 1.9, 0, 0.01).translateX(e * 0))), named('FERRY', 1.5, 6.45, 4.7, 6.8, color));
  g.add(planks(11.2, 7.2, 6.94, 16.6 - 8.2), planks(11.2, 7.2, 6.94, -8.4), radar(12, 0.9), dome(1.9, 11.9, -1.2), dome(-1.9, 11.9, 1.2, 0.4), ...[-1, 1].flatMap(e => [-4, -1.6].map(x => vent(x * e, 6.9, e * 11.4, 0.9))), ...[-1, 1].map(e => slab(13.02, 0.5, 0.2, color, 0, 6.2, e * 13.05, 0.03)));
  return g.add(...carsOn([[-2.6, 19.2], [0, 18.4], [2.6, 19.4], [-2.6, 13.4], [2.6, 14], [0, -15.2], [2.6, -19.4], [-2.6, -18.6], [2.6, -14]].map(([x, z], i) => [x!, z!, paints[i]!, i % 3 === 1]), y));
}

function fastFerry(color: number): THREE.Group {
  const g = new THREE.Group(), h: Hull = { long: 36, wide: 2.9, deck: () => 2.5, stern: 0.95, bow: 0.5, rake: 3.4, round: 1.7 };
  g.add(both(s => { const one = hull(h, WHITE, { wall: 0, band: color, bottom: 0x33414d }); one.position.x = s * 3.7; return one; }));
  // The body between the hulls, its nose drawn to a point high over the water.
  const w = (z: number) => 5 * (z < 6 ? 1 : Math.sqrt(Math.max(0, 1 - ((z - 6) / 10.6) ** 2.2)));
  const layer = (low: number, high: number, c: number, more: number, back = -17, tip = 0) => { const zs = steps(40, back, 16.6 - tip), f = (z: number) => w(z + tip * Math.max(0, (z + 2) / 16)) + more; g.add(both(s => sheet(zs.map(z => [[s * f(z), low, z], [s * (f(z) - (high - low) * 0.12), high, z]]), c)), sheet(zs.map(z => [-1, 0, 1].map(k => [(f(z) - (high - low) * 0.12) * k, high, z] as [number, number, number])), c === GLASS ? WHITE : c), sheet([-1, 1].map(k => [[k * f(back), low, back], [k * f(back), high, back]] as [number, number, number][]), c)); };
  layer(1.9, 3.2, WHITE, 0.15); layer(3.2, 3.5, color, 0.2, -17, 0.5); layer(3.5, 4.7, GLASS, -0.05, -13.4, 1.4); layer(4.7, 5.5, WHITE, 0.1, -14.6, 1.7);
  for (const z of steps(11, -13, 6)) g.add(both(s => slab(0.12, 1.2, 0.34, WHITE, s * 4.92, 3.5, z, 0.02)));
  g.add(house({ wide: 7.4, from: -11, to: 4.6, y: 5.5, high: 2, rows: [0.6], pane: [1.5, 0.95], lean: 1.6 }), lookout(5.2, -1.4, 3.6, 7.5, 1.9, WHITE, 0.9), mast(9.4, -0.4, 2.8, 2));
  for (const s of [-1, 1]) { const fin = sheet([[0, 5.5, -15.4], [0, 5.5, -9.6], [0, 9.4, -14.6], [0, 9.4, -12]].reduce<[number, number, number][][]>((r, p, i) => (i % 2 ? r.at(-1)!.push([s * 3.4 + p[0]!, p[1]!, p[2]!]) : r.push([[s * 3.4 + p[0]!, p[1]!, p[2]!]]), r), []), color); g.add(fin, slab(0.5, 3.4, 3, color, s * 3.4, 5.5, -13, 0.2), slab(0.52, 0.5, 3, BLACK, s * 3.4, 8.9, -13, 0.2)); }
  for (const z of [-16.6, -15.4]) g.add(slab(8.4, 0.08, 0.08, MAST, 0, 4.2, z, 0.01));
  g.add(named('SEACAT', 1, 5.17, 2.05, -4.6, color), radar(9.6, 1.2), dome(1.5, 9.5, -0.6, 0.45), dome(-1.5, 9.5, -0.6, 0.45), ...[-6, -3.4].map(z => slab(3, 0.3, 1.6, 0xd3d8dc, 0, 7.6, z, 0.1)), flag(4.7, -16.4, color), both(s => slab(0.1, 0.24, 17, color, s * 3.74, 7.1, -3.4, 0.02)));
  return g.add(both(s => group(...steps(4, -16.8, -14).map(z => slab(0.08, 1, 0.08, MAST, s * 4.8, 3.2, z, 0.01)))), both(s => cylinderAlong(0.45, 0.8, s * 3.7, 0.3, -18.2, TRIM)));
}

function bigFerry(color: number): THREE.Group {
  const h: Hull = { long: 84, wide: 17, deck: t => 7 + 1.2 * Math.max(0, t - 0.8) * 5, stern: 0.96, bow: 0.74, rake: 5, round: 1.9 }, g = hull(h, color, { deck: GREEN_DECK, wall: 1 });
  g.add(stripe(h, () => 4.6, () => 7, WHITE, 0.05), stripe(h, () => 5.3, () => 6, shade(color, 1), 0.08, 0.03, 0.8));
  for (const z of steps(15, -34, 17)) if (z < -27 || z > -7) g.add(both(s => group(slab(0.06, 1.3, 1.3, MAST, s * 8.5, 2.75, z, 0.3), slab(0.06, 1, 1, GLASS, s * 8.54, 2.9, z, 0.3)))); // along the car deck
  g.add(house({ wide: 16.4, from: -37, to: 27, y: 7, high: 2.9, rows: [0.9], pane: [1.5, 1.1], lean: 0.9 }), house({ wide: 15.4, from: -33, to: 24, y: 9.9, high: 2.8, rows: [0.85], pane: [1.5, 1.1], lean: 0.9 }), house({ wide: 13, from: -24, to: 21, y: 12.7, high: 2.7, rows: [0.8], pane: [1.7, 1.1], lean: 0.8 }), lookout(17.6, 14.4, 19.8, 15.4, 2.8, WHITE, -0.4));
  g.add(slab(13.6, 0.08, 9, TEAK, 0, 12.75, -28.4, 0.2), slab(12, 0.08, 26, GREEN_DECK, 0, 15.5, -10, 0.2), slab(16, 0.08, 3.6, TEAK, 0, 9.95, -35, 0.1));
  for (const s of [-1, 1]) { for (const z of [-26, -16, -6, 4]) g.add(lifeboat(s, 8.6, 12.2, z, 7)); for (const z of steps(16, -32.6, -24.4)) g.add(slab(0.08, 1, 0.08, MAST, s * 7.4, 12.75, z, 0.01)); g.add(slab(0.07, 0.07, 8.4, MAST, s * 7.4, 13.75, -28.5, 0.01)); }
  for (const z of [-31, -29.4, -27.8]) for (const x of [-4.5, -1.5, 1.5, 4.5]) g.add(slab(1.9, 0.45, 0.6, 0xc98f4e, x, 12.8, z, 0.06));
  g.add(funnel(0, 15.4, -14, 5.2, 6.4, 6.6, color), mast(18.2, 16.6, 5, 4), both(s => slab(1.4, 1.2, 1.4, WHITE, s * 4.4, 15.4, -3, 0.2)), winch(8.2, 35), both(s => cylinderUp(0.3, 0.8, s * 3, 8.3, 33, BLACK)));
  const door = slab(9.6, 4.4, 0.2, shade(color, 0.72), 0, 1.6, -42.05, 0.05);
  g.add(named('NORTH STAR', 2, 8.6, 1.9, -17, WHITE), anchor(h, 0.9, 5.6, 1.1), marks(h, 0.95, 5), flag(8, -40.4, color, 1.5), radar(18.6, 18.6, 0, 3), ...[-6, 6].map(x => dome(x, 18.2, 15.6, 0.8)), dome(2.2, 15.5, 6, 0.9));
  // The open deck: a pool with loungers round it, a pitch, vents, stairs.
  g.add(planks(12, 13, 15.56, -1.4), slab(5.6, 0.5, 7, WHITE, 0, 15.5, 1.2, 0.3), slab(4.8, 0.1, 6.2, 0x43a7c4, 0, 15.96, 1.2, 0.3), ...[-1, 1].flatMap(s => steps(4, -2.2, 4.4).map((z, i) => lounger(s * 4.4, 15.64, z, i % 2 ? color : ORANGE))));
  g.add(slab(7, 0.06, 8, 0x3c7f63, 0, 15.6, -22.4 + 1, 0.05), ...[-1, 1].flatMap(e => [slab(7, 0.04, 0.16, WHITE, 0, 15.66, -21.4 + e * 3.8, 0.01), slab(0.16, 0.04, 7.6, WHITE, e * 3.4, 15.66, -21.4, 0.01)]), slab(7, 0.04, 0.16, WHITE, 0, 15.66, -21.4, 0.01));
  for (const s of [-1, 1]) { for (const z of steps(22, -23, 13)) g.add(slab(0.08, 1.05, 0.08, MAST, s * 6.3, 15.5, z, 0.01)); for (const k of [0.55, 1.05]) g.add(slab(0.07, 0.07, 36, MAST, s * 6.3, 15.5 + k, -5, 0.01)); g.add(vent(s * 4.6, 15.5, -9, 1.2), vent(s * 4.6, 15.5, -17, 1.2)); }
  return g.add(door, ...[-1, 1].map(s => slab(0.25, 4.4, 0.24, YELLOW, s * 4.8, 1.6, -42.1, 0.02)));
}

// ---------- ships ----------

function coaster(color: number): THREE.Group {
  const h: Hull = { long: 62, wide: 11, deck: t => 2.8 + 2 * Math.max(0, t - 0.82) / 0.18 * 0.9 + (t < 0.2 ? 0.6 : 0), stern: 0.8, bow: 0.8, rake: 2.6 }, g = hull(h, color, { deck: 0x8a5247, wall: 1 });
  for (const z of [-7.5, 6.5]) g.add(slab(8.4, 1.5, 12.6, 0x6f7a80, 0, 2.8, z, 0.1), ...steps(5, z - 6, z + 6).map(q => slab(8.6, 0.3, 0.5, 0x86919a, 0, 4.25, q, 0.05)), both(s => slab(0.24, 1, 12.8, YELLOW, s * 4.25, 2.85, z, 0.04)));
  g.add(crane(2.8, 0 - 0.4, 6, 9, YELLOW, 1));
  g.add(house({ wide: 9.6, from: -29, to: -18, y: 3.4, high: 2.7, rows: [0.9], pane: [0.8, 0.8] }), house({ wide: 8.6, from: -27.4, to: -18.4, y: 6.1, high: 2.6, rows: [0.85], pane: [0.8, 0.8] }), lookout(9.8, -22.8, -18.2, 8.7, 2.6), funnel(0, 8.7, -26, 2.2, 3.8, 2.8, color), mast(11.3, -20.8, 4), both(s => lifeboat(s, 4.6, 7.4, -25.4, 4.6)));
  g.add(named('CORAL', 1.1, 5.55, 1.2, -4, WHITE), anchor(h, 0.9, 3.4, 0.7), marks(h, 0.95, 4), flag(4, -30, color), radar(11.6, -18.9), dome(2.6, 11.4, -21.6, 0.5), both(s => vent(s * 3.6, 6, -14.6, 0.9)), both(s => group(...steps(6, -13, 12).map(z => slab(0.4, 0.9, 0.4, YELLOW, s * 4.8, 2.8, z, 0.05)))), ...steps(9, -16, 13).map(z => slab(0.3, 0.1, 0.8, 0xc9ced2, 4.9, 2.85, z, 0.02)));
  return g.add(winch(4.4, 25), mast(4.6, 27.4, 4.6, 1.4), rails(h, 0.86, 0.985, 1, 0.8));
}

const BOXES = [0xb5432f, 0x2f6a9e, 0x3f8462, 0xd9a332, 0xd7dadb, 0x6d4b8c, 0xc96a2c, 0x35566f, 0x9aa3a8, 0x7c2f33];
function containerShip(color: number): THREE.Group {
  const h: Hull = { long: 110, wide: 17.6, deck: t => 5.6 + 2.6 * Math.max(0, t - 0.86) / 0.14, stern: 0.86, bow: 0.8, rake: 6 }, g = hull(h, color, { deck: 0x7d8a86, wall: 1.1 });
  // Boxes of 6.1 by 2.44 by 2.6 m, two of them or one long one in a row, six across; the stacks differ in height.
  let n = 7; const next = () => (n = n * 1103515245 + 12345 & 0x7fffffff) / 0x7fffffff;
  const bays = [-26, -12.8, 0.4, 13.6, 26.8, 40];
  bays.forEach((z, b) => { for (let x = 0; x < 6; x++) { const across = b === 5 && (x === 0 || x === 5); if (across) continue; const high = b === 5 ? 2 : 2 + Math.floor(next() * 2.7), whole = next() < 0.55; for (let k = 0; k < high; k++) for (const [at, long] of (whole ? [[0, 12.2]] : [[-3.1, 6]  , [3.1, 6]]) as [number, number][]) {
    const c = BOXES[Math.floor(next() * BOXES.length)]!, X = (x - 2.5) * 2.52, Y = 6.4 + k * 2.62; g.add(slab(2.44, 2.55, long, c, X, Y, z + at, 0.04));
    if (k === high - 1) for (const q of steps(Math.round(long / 1.5) - 1, z + at - long / 2 + 0.6, z + at + long / 2 - 0.6)) g.add(slab(2.2, 0.05, 0.3, shade(c, 0.86), X, Y + 2.53, q, 0.01));
    if (b === 5 || k > 1) g.add(...[-0.7, -0.25, 0.25, 0.7].map(q => slab(0.09, 2.3, 0.06, shade(c, 1.5), X + q, Y + 0.12, z + at + long / 2 + 0.02, 0.01)));
    if (x === 5 || x === 0) g.add(slab(0.05, 0.75, 1.5, x + k & 1 ? WHITE : shade(c, 1.6), X + (x ? 1.27 : -1.27), Y + 1.4, z + at + long * 0.28, 0.01));
    if (x === 5 || x === 0) for (const q of steps(Math.round(long / 1.05) - 1, z + at - long / 2 + 0.5, z + at + long / 2 - 0.5)) g.add(slab(0.05, 2.2, 0.16, shade(c, 0.84), X + (x ? 1.23 : -1.23), Y + 0.18, q, 0.01));
  } } });
  for (const z of bays.slice(1)) g.add(both(s => slab(0.4, 7.6, 0.6, GREY, s * 7.8, 5.7, z - 6.6, 0.05)), slab(15.6, 0.3, 0.5, GREY, 0, 6, z - 6.6, 0.05));
  const at = -39; for (let k = 0; k < 4; k++) g.add(house({ wide: 14 - k * 0.5, from: at - 6 + k * 0.5, to: at + 5 - k * 0.2, y: 5.6 + k * 2.8, high: 2.8, rows: [0.95], pane: [0.9, 0.85] }));
  g.add(lookout(17, at - 1.6, at + 4.2, 16.8, 2.9), funnel(0, 5.6, -49, 4.4, 12, 4.6, color), mast(19.7, at + 1.4, 5.4, 3.4), both(s => lifeboat(s, 7.6, 10.4, at - 3, 6.4)), slab(8, 0.1, 6, GREEN_DECK, 0, 16.8, at - 3, 0.2));
  g.add(named('OCEAN LINE', 3, 8.86, 1.6, 4, WHITE), anchor(h, 0.9, 5.6, 1.2), marks(h, 0.955, 6), flag(6.7, -54, color, 1.4), radar(20.2, at + 3.2, 0, 3), radar(20.2, at + 0.4, 3.4, 2), dome(-5.4, 19.8, at + 1.6, 0.8), dome(5.8, 19.8, at + 1.6, 0.6));
  for (const e of [-1, 1]) for (let k = 0; k < 4; k++) g.add(slab(1.2, 0.12, 2.6, GREY, e * 7.6, 8.3 + k * 2.8, at - 5.4, 0.02), slab(0.08, 1, 2.6, MAST, e * 8.2, 8.4 + k * 2.8, at - 5.4, 0.01)); // landings outside
  return g.add(winch(7.4, 48), both(s => winch(5.7, -53, 1.2).translateX(s * 4)), mast(8, 50, 6, 1.6), rails(h, 0.9, 0.985, 1, 1));
}

function barge(color: number): THREE.Group {
  const long = 40, wide = 10, g = group(slab(wide, 2.4, long - 7, color, 0, -0.6, 0, 0.3), slab(wide - 1.4, 0.1, long - 9, 0x5f5146, 0, 1.75, 0, 0.1)), nose = (e: number) => { const m = sheet([[-wide / 2, wide / 2].map(x => [x, -0.5, e * (long / 2 - 3.5)] as [number, number, number]), [-wide / 2, wide / 2].map(x => [x, 1.1, e * long / 2] as [number, number, number]), [-wide / 2, wide / 2].map(x => [x, 1.8, e * long / 2] as [number, number, number]), [-wide / 2, wide / 2].map(x => [x, 1.8, e * (long / 2 - 3.6)] as [number, number, number])], color); m.geometry = m.geometry.toNonIndexed(); m.geometry.computeVertexNormals(); return group(m, both(s => sheet([[[s * wide / 2, -0.5, e * (long / 2 - 3.5)], [s * wide / 2, 1.8, e * (long / 2 - 3.6)]], [[s * wide / 2, 1.1, e * long / 2], [s * wide / 2, 1.8, e * long / 2]]], color))); };
  g.add(nose(1), nose(-1), both(s => slab(0.3, 1.1, long - 9, shade(color, 0.8), s * (wide / 2 - 0.7), 1.75, 0, 0.05)), ...[-1, 1].map(e => slab(wide - 1.4, 1.1, 0.3, shade(color, 0.8), 0, 1.75, e * (long / 2 - 4.5), 0.05)));
  [[-10.5, 0xc9b184], [0, 0xa8a39a], [10.5, 0xc9b184]].forEach(([z, c]) => { const m = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.9, 11), materialOf(c!)); m.position.set(0, 3.1, z!); m.scale.z = 1.12; m.material = Object.assign(materialOf(c!), { roughness: 1, metalness: 0, flatShading: true }); g.add(m); });
  g.add(both(s => group(...steps(7, -14, 14).map(z => slab(0.16, 1, 0.3, shade(color, 1.5), s * (wide / 2 - 0.52), 1.8, z, 0.02)), slab(0.12, 0.3, long - 8, WHITE, s * (wide / 2 + 0.01), 1.2, 0, 0.02), ...steps(4, -14, 14).map(z => cylinderAlong(0.3, 1.4, s * (wide / 2 + 0.2), 0.9, z, RUBBER)))), ...[-1, 1].map(e => slab(5, 0.05, 0.5, YELLOW, 0, 1.82, e * 17.4, 0.02)));
  return g.add(both(s => group(...[-17.6, 17.6].map(z => cylinderUp(0.25, 0.7, s * 3.8, 1.75, z, BLACK)))));
}

function tug(color: number): THREE.Group {
  const h: Hull = { long: 22, wide: 8, deck: t => 1.7 + 1.5 * Math.max(0, t - 0.45) ** 1.5 * 1.6, stern: 0.84, bow: 0.55, rake: 1, round: 2.6 }, g = hull(h, color, { deck: 0x8a5247, wall: 0.8, band: BLACK });
  g.add(house({ wide: 5.6, from: -3.4, to: 5.4, y: 1.8, high: 2.6, rows: [1.1], pane: [0.7, 0.7], lean: 0.4 }), house({ wide: 4.4, from: -1.6, to: 4.6, y: 4.4, high: 1.5, color: CREAM }), lookout(4, 0.2, 4.2, 5.9, 2.2, WHITE, -0.3), mast(8.1, 1.4, 3.4, 1.8));
  for (const s of [-1, 1]) g.add(funnel(s * 1.9, 4.4, -2.4, 1, 2.7, 1.3, color));
  for (const t of steps(12, 0.12, 0.97)) { const [x, , z] = spot(h, t, h.deck(t)); g.add(both(s => { const m = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.18, 7, 12), materialOf(RUBBER)); m.position.set(s * (x + 0.12), h.deck(t) - 0.35, z); m.rotation.y = Math.PI / 2; return m; })); }
  g.add(named('TITAN', 0.8, 2.9, 3.3, 1, color), radar(8.3, 3, 0, 1.6), flag(1.9, -10, color, 0.8), portholes(h, 1.3, 0.66, 0.8, 3, 0.24), both(s => vent(s * 2, 1.8, -4.4, 0.7)), both(s => ring(s * 2.25, 5, 2)), slab(5.8, 0.16, 9, color, 0, 4.36, 1, 0.1), cylinderAlong(0.5, 1, 0, 2.6, 10.4, RUBBER));
  return g.add(winch(1.75, -5.2, 2.2), slab(3.4, 1.6, 0.35, YELLOW, 0, 1.75, -7.4, 0.1));
}

// ---------- boats ----------

function fishing(color: number): THREE.Group {
  const h: Hull = { long: 13, wide: 4.5, deck: t => 1.15 + 1.25 * Math.max(0, t - 0.4) ** 1.6 * 2.1, stern: 0.82, bow: 0.5, rake: 1.3 }, g = hull(h, color, { deck: TEAK, wall: 0.6 });
  g.add(lookout(2.5, 0.7, 3.2, 1.5, 2.3, WHITE, -0.25), slab(2.5, 0.12, 3, color, 0, 3.85, 1.9, 0.1), cylinderUp(0.12, 5.4, 0, 1.2, 0.2, YELLOW), rod(v3(0, 5.7, 0.2), v3(0, 4.9, -5.2), 0.09, YELLOW), rod(v3(0, 6.4, 0.2), v3(0, 5, -5), 0.025, BLACK), rod(v3(0, 4.9, -5.2), v3(0, 2.6, -5.2), 0.025, BLACK), rod(v3(0, 6.4, 0.2), v3(0, 2.6, 5.9), 0.025, BLACK));
  const net = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 2.1, 12), materialOf(0x3f8a6d)); net.rotation.z = Math.PI / 2; net.position.set(0, 1.95, -5.2);
  g.add(portholes(h, 1.2, 0.7, 0.82, 3, 0.16), radar(4.1, 2, 0, 1.1), flag(1.6, -6, color, 0.6), ...[[-1.5, 0.2], [1.5, -0.6]].map(([x, z]) => ((m: THREE.Mesh) => (m.rotation.x = Math.PI / 2, m.position.set(x!, 1.4, z!), m))(new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.1, 6, 12), materialOf(0xd8b36a)))), both(s => group(...[0.3, 0.45, 0.6].map(t => { const [x, , z] = spot(h, t, 1), b = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), materialOf(ORANGE)); b.position.set(s * (x + 0.16), 0.9, z); return b; }))));
  return g.add(net, both(s => slab(0.14, 1.3, 0.8, GREY, s * 1.12, 1.2, -5.2, 0.05)), ...[[-1, -2.2, ORANGE], [0, -2.2, 0x3f78b0], [1, -2.2, ORANGE], [-1, -3.3, 0x3f78b0], [0.9, -3.3, 0x3f78b0]].map(([x, z, c]) => group(slab(0.85, 0.42, 0.75, c!, x!, 1.2, z!, 0.04), slab(0.7, 0.06, 0.6, 0xc9d2d8, x!, 1.6, z!, 0.02))), both(s => ring(s * 1.29, 2.6, 1.1)));
}
function sail(color: number): THREE.Group {
  const h: Hull = { long: 12, wide: 3.7, deck: t => 1 + 0.4 * Math.max(0, t - 0.5) * 1.4, stern: 0.72, bow: 0.42, rake: 1.7, round: 1.6 }, g = hull(h, WHITE, { deck: TEAK, wall: 0, band: color, bottom: color });
  const top = 15.6, z0 = 0.8, curve = (from: THREE.Vector3, foot: THREE.Vector3, head: THREE.Vector3, belly: number, c: number) => sheet(steps(12).map(v => steps(8).map(u => { const a = from.clone().lerp(head, v), b = foot.clone().lerp(head, v), p = a.lerp(b, u); return [p.x + belly * Math.sin(u * Math.PI) * Math.sin(Math.min(1, v * 1.15 + 0.12) * Math.PI * 0.86), p.y, p.z] as [number, number, number]; })), c);
  g.add(cylinderUp(0.1, top - 1, 0, 1, z0, MAST), rod(v3(0, 2.3, z0), v3(0.9, 2.4, -4.6), 0.08, MAST));
  g.add(curve(v3(0, 2.55, z0 - 0.1), v3(0.9, 2.6, -4.5), v3(0, top - 0.5, z0 - 0.15), 0.75, 0xfaf8f1), curve(v3(0.7, 1.9, 0.6), v3(0, 1.6, 5.8), v3(0, top - 2.6, z0 + 0.25), 0.7, 0xf1eee3));
  g.add(rod(v3(0, top - 0.6, z0), v3(0, 1.4, 5.9), 0.02, BLACK), rod(v3(0, top, z0), v3(0, 1.1, -5.9), 0.02, BLACK), both(s => rod(v3(0, top - 2, z0), v3(s * 1.7, 1.1, 0.4), 0.02, BLACK)));
  g.add(flag(1.1, -5.7, color, 0.5), ...[0.3, 0.52, 0.72].map(v => ((y: number) => rod(v3(0.35, y, z0 - 0.2), v3(0.9 * (1 - v) + 0.4, y, z0 - 0.2 - 4.2 * (1 - v)), 0.02, 0xc9c6ba))(2.55 + (top - 3) * v)), ((m: THREE.Mesh) => (m.position.set(0, 1.75, -4.6), m))(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 6, 16), materialOf(MAST))), slab(0.5, 0.08, 0.5, GLASS, 0, 1.24, 4.2, 0.03));
  return g.add(house({ wide: 2.2, from: -1.2, to: 3.2, y: 1.05, high: 0.6, rows: [0.18], pane: [0.6, 0.24], lean: 0.9 }), slab(1.7, 0.1, 2.6, 0x8a6a48, 0, 1.03, -3.2, 0.1), both(s => slab(0.5, 0.42, 2.6, WHITE, s * 1.1, 1.03, -3.2, 0.08)));
}
function yacht(color: number): THREE.Group {
  const h: Hull = { long: 20, wide: 5.4, deck: t => 1.7 + 0.9 * Math.max(0, t - 0.35) * 1.3, stern: 0.92, bow: 0.42, rake: 2.6, round: 1.7 }, g = hull(h, color, { deck: TEAK, wall: 0.2 });
  g.add(house({ wide: 4.2, from: -4.6, to: 4.8, y: 1.9, high: 1.9, lean: 2.2 }), house({ wide: 4.28, from: -4, to: 4.4, y: 2.6, high: 0.75, color: GLASS, lean: 0.9 }), house({ wide: 3.3, from: -3.4, to: 1.6, y: 3.8, high: 0.6, lean: 0.5 }), slab(3.5, 0.14, 4, WHITE, 0, 5.7, -1.6, 0.4), both(s => rod(v3(s * 1.5, 4.3, -2.9), v3(s * 1.5, 5.7, -2.4), 0.07, WHITE)), both(s => rod(v3(s * 1.5, 4.3, 0.6), v3(s * 1.5, 5.7, -0.2), 0.07, WHITE)), mast(5.8, -1.8, 1.4, 1.2));
  g.add(portholes(h, 1.2, 0.5, 0.78, 5, 0.22), radar(5.9, -0.8, 0, 1.4), dome(0.9, 5.8, -2.4, 0.36), dome(-0.9, 5.8, -2.4, 0.36), flag(1.9, -9.6, 0xc0392f, 0.6), lounger(-0.7, 2.5, 7.6, 0x3f8fb0), lounger(0.7, 2.5, 7.6, 0x3f8fb0));
  return g.add(slab(4.2, 0.2, 1.4, TEAK, 0, 0.5, -10.5, 0.1), slab(3, 0.5, 0.8, 0xe8dfcf, 0, 1.8, -7.8, 0.15), slab(2.4, 0.3, 1.8, 0xe8dfcf, 0, 2.45, 6, 0.2), rails(h, 0.62, 0.97, 0.7));
}

const MAKE: Record<ShipKind, (color: number) => THREE.Group> = { foot: footFerry, car: carFerry, fast: fastFerry, big: bigFerry, coaster, container: containerShip, barge, tug, fishing, sail, yacht };
export function ship(kind: ShipKind, color: number): THREE.Group { const g = MAKE[kind](color); g.scale.setScalar(1 / METRES); return g; }

MADE['ship-sail'] = () => ship('sail', 0x274b86);
