// What stands on a big building site (step 16): machines, cranes, the bare concrete frame, the fence and
// the piles beside it. In road cells. Machines face +z, like every vehicle.
import * as THREE from 'three';
import { box, cylinder, group, MADE } from './made.ts';
import { both, cylinderAlong, DARK, FLOOR, GLASS, slab, TRIM, truck } from './carModels.ts';

const YELLOW = 0xf2b01e, STEEL = 0x8e969e, CONCRETE = 0xc3c0b6, WET = 0xa9a69c, SOIL = 0x9a7350, SOIL_DARK = 0x7c5a3d, WOOD = 0xc49a5c, NET = 0x3f8f7a, WHITE = 0xf3f1ea, RED = 0xd8503f, RUST = 0xa5603c;

type P = readonly [number, number, number];
// A square beam from here to there.
function beam(a: P, b: P, wide: number, color: number): THREE.Mesh {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), m = box(wide, from.distanceTo(to), wide, color, ...a, 0);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
  return m;
}
const heap = (r: number, h: number, color: number, x = 0, z = 0): THREE.Mesh => { const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 9), new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true })); m.position.set(x, h / 2, z); return m; };

// ---- Machines
function tracks(long: number, wide: number): THREE.Group {
  return both(s => { const g = group(slab(0.055, 0.062, long, DARK, s * wide, 0.004, 0, 0.02)); for (let i = 0; i < 5; i++) g.add(slab(0.006, 0.03, 0.03, STEEL, s * (wide + 0.027), 0.02, (i - 2) * long / 6, 0.008)); return g; });
}
function cabin(x: number, y: number, z: number, wide = 0.085, long = 0.1, high = 0.12): THREE.Group {
  return group(slab(wide, high, long, YELLOW, x, y, z, 0.008), slab(wide + 0.003, high * 0.5, long * 0.78, GLASS, x, y + high * 0.42, z, 0.003), slab(wide * 0.8, high * 0.5, long + 0.003, GLASS, x, y + high * 0.42, z, 0.003), slab(wide + 0.008, 0.008, long + 0.008, DARK, x, y + high, z, 0.004));
}
const excavatorTracks = (): THREE.Group => group(tracks(0.32, 0.09), slab(0.13, 0.03, 0.18, TRIM, 0, 0.04, 0, 0.006), cylinder(0.06, 0.02, DARK, 0, 0.066, 0));
// What turns on them: the cab and the arm, its bucket down or up, with soil in it or without.
function excavatorTop(down = true, soil = true): THREE.Group {
  const g = group();
  g.add(slab(0.2, 0.07, 0.2, YELLOW, 0, 0.084, -0.05, 0.014), slab(0.2, 0.085, 0.05, DARK, 0, 0.084, -0.155, 0.014), cabin(-0.055, 0.084, 0.035), slab(0.09, 0.004, 0.1, DARK, 0.04, 0.154, -0.06, 0.004));
  const knee: P = [0.03, 0.36, 0.24], hand: P = down ? [0.03, 0.1, 0.4] : [0.03, 0.27, 0.45];
  g.add(beam([0.03, 0.12, 0.03], knee, 0.04, YELLOW), beam([knee[0], knee[1] + 0.02, knee[2] - 0.02], hand, 0.03, YELLOW), beam([0.03, 0.13, 0.09], [0.03, 0.27, 0.17], 0.014, STEEL), beam([0.03, 0.38, 0.16], [0.03, 0.33, 0.29], 0.014, STEEL));
  g.add(slab(0.1, 0.065, 0.075, DARK, 0.03, hand[1] - 0.06, hand[2] - 0.02, 0.014));
  if (soil) g.add(slab(0.085, 0.012, 0.055, SOIL_DARK, 0.03, hand[1] + 0.001, hand[2] - 0.02, 0.006));
  for (let i = 0; i < 4; i++) g.add(slab(0.01, 0.025, 0.012, STEEL, -0.007 + i * 0.025, hand[1] - 0.075, hand[2] - 0.045, 0.001));
  return g;
}
const excavator = (down = true): THREE.Group => group(excavatorTracks(), excavatorTop(down));
function bulldozer(): THREE.Group {
  const g = group(tracks(0.28, 0.085), slab(0.12, 0.06, 0.26, YELLOW, 0, 0.05, 0.02, 0.012), slab(0.1, 0.055, 0.11, YELLOW, 0, 0.105, 0.085, 0.012), cabin(0, 0.105, -0.035, 0.115, 0.1, 0.1), cylinder(0.008, 0.05, DARK, 0.03, 0.16, 0.09, 8));
  g.add(slab(0.26, 0.085, 0.014, YELLOW, 0, 0.008, 0.205, 0.003), slab(0.26, 0.016, 0.02, STEEL, 0, 0.002, 0.21, 0.002), both(s => beam([s * 0.09, 0.04, 0.03], [s * 0.09, 0.04, 0.2], 0.016, TRIM)));
  return g;
}
function roller(): THREE.Group {
  const drum = (z: number) => { const d = cylinder(0.062, 0.17, STEEL, 0.085, 0.062, z, 20); d.rotation.z = Math.PI / 2; return d; };
  return group(drum(0.11), drum(-0.11), slab(0.15, 0.05, 0.2, YELLOW, 0, 0.085, 0, 0.01), slab(0.19, 0.02, 0.06, YELLOW, 0, 0.12, 0.11, 0.004), slab(0.19, 0.02, 0.06, YELLOW, 0, 0.12, -0.11, 0.004),
    both(s => group(slab(0.008, 0.11, 0.008, DARK, s * 0.065, 0.135, 0.06, 0.001), slab(0.008, 0.11, 0.008, DARK, s * 0.065, 0.135, -0.06, 0.001))), slab(0.16, 0.01, 0.16, YELLOW, 0, 0.245, 0, 0.004), slab(0.05, 0.05, 0.04, DARK, 0, 0.13, -0.02, 0.006));
}
export function tipper(show: 'full' | 'empty' | 'tipping' = 'full'): THREE.Group {
  const { g: whole, from, to } = truck(YELLOW, 0.57, [-0.21, -0.12]), long = to - from, mid = (to + from) / 2, g = group(), bed = group(g);
  g.position.set(0, -FLOOR, -from); bed.position.set(0, FLOOR, from); // it tips over its back edge
  if (show === 'tipping') bed.rotation.x = -0.75;
  whole.add(bed);
  g.add(slab(0.2, 0.01, long, TRIM, 0, FLOOR, mid, 0.002), both(s => slab(0.01, 0.1, long, YELLOW, s * 0.096, FLOOR + 0.01, mid, 0.002)), slab(0.2, 0.13, 0.01, YELLOW, 0, FLOOR + 0.01, to - 0.004, 0.002), slab(0.2, 0.09, 0.01, YELLOW, 0, FLOOR + 0.01, from + 0.005, 0.002));
  for (let i = 0; i < 5; i++) g.add(both(s => slab(0.008, 0.1, 0.01, DARK, s * 0.103, FLOOR + 0.01, from + (i + 0.5) * long / 5, 0.001)));
  const load = heap(0.13, 0.09, SOIL, 0, mid); load.scale.set(0.72, 1, 1.3); load.position.y = FLOOR + 0.12;
  if (show === 'full') g.add(load, slab(0.18, 0.07, long - 0.02, SOIL, 0, FLOOR + 0.02, mid, 0.004));
  return whole;
}
export function mixer(): THREE.Group {
  const { g, from, to } = truck(0x3f7fc4, 0.6, [-0.22, -0.13]), long = to - from, mid = (to + from) / 2;
  const drum = new THREE.Group(), tube = (r0: number, r1: number, l: number, z: number, color: number) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, l, 20), new THREE.MeshStandardMaterial({ color, roughness: 0.5 })); m.rotation.x = Math.PI / 2; m.position.z = z + l / 2; drum.add(m); };
  tube(0.042, 0.095, 0.12, -0.17, WHITE); tube(0.095, 0.1, 0.045, -0.05, RED); tube(0.1, 0.1, 0.07, -0.005, WHITE); tube(0.1, 0.092, 0.035, 0.065, RED); tube(0.092, 0.05, 0.05, 0.1, WHITE);
  drum.position.set(0, FLOOR + 0.115, mid + 0.02); drum.rotation.x = 0.2;
  g.add(slab(0.16, 0.014, long, TRIM, 0, FLOOR, mid, 0.002), drum, both(s => beam([s * 0.06, FLOOR, from + 0.05], [s * 0.05, FLOOR + 0.13, from + 0.05], 0.014, TRIM)), beam([0, FLOOR + 0.13, from + 0.01], [0, 0.06, from - 0.06], 0.03, STEEL), slab(0.09, 0.05, 0.02, STEEL, 0, FLOOR + 0.17, from + 0.02, 0.004));
  return g;
}
// Where the pump's arm turns, ahead of its middle.
export const PUMP_ARM = 0.075;
function pumpTruck(): THREE.Group {
  const { g, from, to } = truck(RED, 0.64, [-0.24, -0.15]), long = to - from, mid = (to + from) / 2;
  g.add(slab(0.19, 0.05, long, WHITE, 0, FLOOR, mid, 0.006), slab(0.15, 0.06, 0.09, STEEL, 0, FLOOR + 0.02, from + 0.03, 0.01), cylinder(0.04, 0.07, TRIM, 0, FLOOR + 0.05, to - 0.06));
  g.add(both(s => group(beam([s * 0.09, 0.07, to - 0.05], [s * 0.2, 0.07, to - 0.01], 0.018, STEEL), beam([s * 0.2, 0, to - 0.01], [s * 0.2, 0.09, to - 0.01], 0.014, STEEL), beam([s * 0.09, 0.07, from + 0.08], [s * 0.18, 0.07, from + 0.04], 0.018, STEEL), beam([s * 0.18, 0, from + 0.04], [s * 0.18, 0.09, from + 0.04], 0.014, STEEL))));
  return g;
}
// Its arm reaches up and over: the points it goes through, from where it turns.
function pumpArm(reach: P[] = [[0, 0.62, -0.16], [0, 0.78, 0.3], [0, 0.5, 0.6], [0, 0.16, 0.62]]): THREE.Group {
  const g = group();
  let at: P = [0, FLOOR + 0.12, 0];
  reach.forEach((next, i) => { g.add(beam(at, next, 0.032 - i * 0.006, i === reach.length - 1 ? DARK : RED)); at = next; });
  return g;
}
const pump = (): THREE.Group => { const arm = pumpArm(); arm.position.z = PUMP_ARM; return group(pumpTruck(), arm); };
function mobileCrane(): THREE.Group {
  const { g, from, to } = truck(YELLOW, 0.62, [-0.23, -0.14]), long = to - from, mid = (to + from) / 2;
  g.add(slab(0.19, 0.03, long, YELLOW, 0, FLOOR, mid, 0.004), cylinder(0.06, 0.025, DARK, 0, FLOOR + 0.03, mid), slab(0.15, 0.06, 0.16, YELLOW, 0, FLOOR + 0.055, mid - 0.03, 0.01), slab(0.16, 0.07, 0.05, DARK, 0, FLOOR + 0.055, mid - 0.12, 0.008), cabin(0.075, FLOOR + 0.04, mid + 0.06, 0.06, 0.07, 0.09));
  g.add(both(s => group(...[to - 0.02, from + 0.05].map(z => group(beam([s * 0.09, 0.06, z], [s * 0.2, 0.06, z], 0.018, STEEL), beam([s * 0.2, 0, z], [s * 0.2, 0.08, z], 0.016, STEEL), slab(0.045, 0.006, 0.045, WOOD, s * 0.2, 0, z, 0.002))))));
  const a: P = [0, 0.16, mid - 0.08], b: P = [0, 0.66, mid + 0.17], c: P = [0, 1.2, mid + 0.43];
  g.add(beam(a, b, 0.045, YELLOW), beam(b, c, 0.032, 0xf6c556), beam([0, 0.15, mid + 0.02], [0, 0.42, mid + 0.05], 0.018, STEEL), beam(c, [0, 0.5, c[2] + 0.01], 0.005, DARK), slab(0.03, 0.035, 0.02, RED, 0, 0.47, c[2] + 0.01, 0.004));
  return g;
}

// ---- Road works (docs/building-works.md): what works in one lane, no wider than a lorry.
// It takes the old road off: a drum between its tracks, and a belt that throws the pieces up into the tipper in front.
function planer(): THREE.Group {
  const g = group(slab(0.17, 0.1, 0.34, YELLOW, 0, 0.055, 0, 0.014), slab(0.175, 0.03, 0.3, DARK, 0, 0.06, 0, 0.006), slab(0.15, 0.03, 0.12, STEEL, 0, 0.155, -0.09, 0.008), slab(0.18, 0.05, 0.09, TRIM, 0, 0.006, -0.02, 0.004));
  for (const z of [0.12, -0.13]) g.add(both(s => slab(0.035, 0.055, 0.1, DARK, s * 0.07, 0, z, 0.014)));
  g.add(slab(0.1, 0.05, 0.04, DARK, -0.02, 0.155, 0.02, 0.004), both(s => slab(0.008, 0.12, 0.008, DARK, s * 0.075, 0.155, 0.05, 0.001)), both(s => slab(0.008, 0.12, 0.008, DARK, s * 0.075, 0.155, -0.04, 0.001)), slab(0.18, 0.01, 0.13, YELLOW, 0, 0.275, 0.005, 0.004));
  g.add(beam([0, 0.07, 0.15], [0, 0.26, 0.42], 0.05, TRIM), beam([0, 0.095, 0.15], [0, 0.285, 0.42], 0.034, SOIL_DARK));
  return g;
}
// It lays the new one: a hopper in front, which the tipper fills, and behind it the board that spreads the asphalt.
function paver(): THREE.Group {
  const g = group(tracks(0.22, 0.07), slab(0.15, 0.08, 0.2, YELLOW, 0, 0.05, -0.01, 0.01), slab(0.2, 0.04, 0.1, DARK, 0, 0.045, 0.14, 0.004), slab(0.17, 0.02, 0.08, ASPHALT, 0, 0.08, 0.14, 0.004));
  g.add(both(s => slab(0.012, 0.05, 0.11, YELLOW, s * 0.1, 0.06, 0.14, 0.003)), slab(0.26, 0.035, 0.055, YELLOW, 0, 0.006, -0.16, 0.004), slab(0.262, 0.012, 0.06, DARK, 0, 0.04, -0.16, 0.002), both(s => beam([s * 0.08, 0.05, 0], [s * 0.1, 0.03, -0.15], 0.014, TRIM)));
  g.add(slab(0.05, 0.05, 0.04, DARK, 0, 0.13, -0.06, 0.006), both(s => group(slab(0.008, 0.13, 0.008, DARK, s * 0.07, 0.13, 0.03, 0.001), slab(0.008, 0.13, 0.008, DARK, s * 0.07, 0.13, -0.1, 0.001))), slab(0.17, 0.01, 0.17, WHITE, 0, 0.26, -0.035, 0.004));
  return g;
}
const ASPHALT = 0x3b3e47, ORANGE = 0xf0661e;
const cone = (): THREE.Group => { const c = new THREE.Mesh(new THREE.ConeGeometry(0.021, 0.082, 10), new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.7 })), ring = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0155, 0.02, 10), new THREE.MeshStandardMaterial({ color: WHITE, roughness: 0.6 })); c.position.y = 0.049; ring.position.y = 0.05; return group(box(0.052, 0.009, 0.052, ORANGE, 0, 0, 0, 0.004), c, ring); };
// Across the end of the closed lane: red and white boards, and a blue sign that sends the cars round. It faces +z.
function barrier(): THREE.Group {
  const g = group(both(s => group(box(0.012, 0.14, 0.012, TRIM, s * 0.095, 0, 0, 0), box(0.04, 0.014, 0.09, DARK, s * 0.095, 0, 0, 0.003))));
  for (const y of [0.05, 0.105]) for (let i = 0; i < 6; i++) g.add(box(0.036, 0.034, 0.01, i % 2 ? WHITE : RED, (i - 2.5) * 0.036, y, 0.008, 0));
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.008, 20), new THREE.MeshStandardMaterial({ color: 0x2f6fc0, roughness: 0.6 })); disc.rotation.x = Math.PI / 2; disc.position.set(0, 0.185, 0.008);
  g.add(box(0.01, 0.07, 0.01, TRIM, 0, 0.13, 0, 0), disc, beam([0.018, 0.203, 0.014], [-0.014, 0.17, 0.014], 0.009, WHITE), beam([-0.016, 0.168, 0.014], [0.006, 0.168, 0.014], 0.008, WHITE), beam([-0.016, 0.168, 0.014], [-0.016, 0.19, 0.014], 0.008, WHITE));
  return g;
}
// The light that lets one side through at a time, on a foot of its own. It faces +z.
const roadLight = (go: boolean): THREE.Group => { const g = group(box(0.09, 0.03, 0.09, YELLOW, 0, 0, 0, 0.006), box(0.014, 0.2, 0.014, TRIM, 0, 0.03, 0, 0), box(0.05, 0.12, 0.034, DARK, 0, 0.2, 0, 0.006)); for (const [y, c] of [[0.288, go ? 0x5a2320 : 0xff3b30], [0.232, go ? 0x35d06a : 0x1f4a30]] as const) { const l = cylinder(0.018, 0.006, c, 0, 0, 0, 14, { emissive: c, emissiveIntensity: 0.5 }); l.rotation.x = Math.PI / 2; l.position.set(0, y, 0.016); g.add(l); } return g; };
// What is left of a wall: grey and brick, in a heap.
const rubble = (): THREE.Group => { const g = group(heap(0.24, 0.13, 0xa9a39a), heap(0.17, 0.1, 0xb08a78, 0.17, 0.06)); for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.06 + 0.2 * ((i * 0.37) % 1), o = box(0.05, 0.03, 0.035, [CONCRETE, 0xb5654d, 0x8d8a84, WOOD][i % 4]!, Math.cos(a) * r, 0.11 * (1 - r / 0.28), Math.sin(a) * r, 0.002); o.rotation.set(i, i * 1.7, i * 0.6); g.add(o); } return g; };

// A square lattice of rods along y.
function lattice(high: number, wide: number, color: number, r = 0.012): THREE.Group {
  const g = group(), h = wide / 2, n = Math.max(1, Math.round(high / wide)), step = high / n, corners = [[-h, -h], [h, -h], [h, h], [-h, h]] as const;
  for (const [x, z] of corners) g.add(box(r, high, r, color, x, 0, z, 0));
  for (let i = 0; i < n; i++) corners.forEach(([x, z], k) => { const [u, v] = corners[(k + 1) % 4]!, up = (i + k) % 2 ? step : 0; g.add(beam([x, i * step + up, z], [u, i * step + step - up, v], r * 0.6, color), beam([x, i * step, z], [u, i * step, v], r * 0.6, color)); });
  return g;
}
// A tower crane: its mast so high, its arm pointing `turn` (radians, 0: +x), the load hanging `drop` under it.
export function towerCrane(high: number, reach: number, turn: number, out: number, drop: number): THREE.Group {
  const g = group(slab(0.42, 0.05, 0.42, CONCRETE, 0, 0, 0, 0.004), lattice(high, 0.15, YELLOW)), top = group();
  const arm = lattice(reach, 0.1, YELLOW, 0.011); arm.rotation.z = -Math.PI / 2; arm.position.y = 0.1;
  const back = lattice(reach * 0.34, 0.1, YELLOW, 0.011); back.rotation.z = Math.PI / 2; back.position.y = 0.1;
  const peak: P = [0, 0.52, 0];
  top.add(cylinder(0.1, 0.05, DARK, 0, 0, 0), arm, back, lattice(0.46, 0.1, YELLOW).translateY(0.06), beam(peak, [reach * 0.72, 0.16, 0], 0.008, DARK), beam(peak, [reach * 0.36, 0.16, 0], 0.008, DARK), beam(peak, [-reach * 0.3, 0.16, 0], 0.008, DARK));
  top.add(box(0.2, 0.2, 0.15, CONCRETE, -reach * 0.29, -0.08, 0), box(0.12, 0.14, 0.11, WHITE, 0.03, -0.02, 0.12), box(0.1, 0.07, 0.113, GLASS, 0.05, 0.03, 0.12));
  top.add(box(0.1, 0.03, 0.1, DARK, out, 0.02, 0), beam([out, 0.02, 0], [out, -drop, 0], 0.007, DARK));
  for (const s of [-1, 1]) top.add(beam([out, -drop + 0.1, 0], [out + s * 0.13, -drop, 0], 0.005, DARK));
  for (let i = 0; i < 3; i++) top.add(box(0.34, 0.02, 0.03, RUST, out, -drop - 0.02, (i - 1) * 0.036, 0));
  top.position.y = high; top.rotation.y = turn;
  g.add(top);
  return g;
}

// The bare frame of some floors: a slab, columns to the next, the core, and the rods that stick out on top.
export function frame(from: number, floors: number, size: (floor: number) => [w: number, d: number], high = 0.37): THREE.Group {
  const g = group();
  for (let i = from; i < from + floors; i++) {
    const [w, d] = size(i), y = i * high, last = i === from + floors - 1, nx = Math.max(2, Math.round(w / 0.62)), nz = Math.max(2, Math.round(d / 0.62));
    g.add(box(w, 0.045, d, last ? WET : CONCRETE, 0, y, 0, 0));
    for (let a = 0; a <= nx; a++) for (let b = 0; b <= nz; b++) if (a % nx === 0 || b % nz === 0) {
      const x = (a / nx - 0.5) * (w - 0.08), z = (b / nz - 0.5) * (d - 0.08);
      if (last) for (const o of [-0.018, 0.018]) g.add(box(0.007, 0.17, 0.007, RUST, x + o, y, z + o, 0)); else g.add(box(0.06, high, 0.06, CONCRETE, x, y, z, 0));
    }
    g.add(box(w * 0.28, last ? high * 0.8 : high, d * 0.28, WET, 0, y, -d * 0.12, 0));
    if (last) for (const s of [-1, 1]) { g.add(box(w, 0.012, 0.01, RED, 0, y + 0.15, s * d / 2, 0), box(0.01, 0.012, d, RED, s * w / 2, y + 0.15, 0, 0)); }
  }
  return g;
}
// A floor of this part of a building in bare concrete, at this height: the part's own shape, made flat.
export function slabOf(part: THREE.Mesh, y: number, thick = 0.045): THREE.Mesh {
  part.updateWorldMatrix(true, false);
  const g = part.geometry.clone().applyMatrix4(part.matrixWorld);
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!, tall = max.y - min.y || 1;
  g.translate(0, -min.y, 0).scale(1, thick / tall, 1).translate(0, y, 0);
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: CONCRETE, roughness: 1, side: THREE.DoubleSide }));
}
// Columns round its edge, about 0.6 apart; the top floor has rods and a red rail instead.
export function columns(part: THREE.Mesh, y: number, high: number, top: boolean): THREE.Group {
  part.updateWorldMatrix(true, false);
  const at = part.geometry.getAttribute('position'), v = new THREE.Vector3(), all: [number, number][] = [], g = group();
  for (let i = 0; i < at.count; i++) { v.fromBufferAttribute(at, i).applyMatrix4(part.matrixWorld); all.push([v.x, v.z]); }
  const ring = hull(all), mx = ring.reduce((n, q) => n + q[0], 0) / ring.length, mz = ring.reduce((n, q) => n + q[1], 0) / ring.length;
  let left = 0;
  ring.forEach(([x, z], i) => {
    const [u, w] = ring[(i + 1) % ring.length]!, long = Math.hypot(u - x, w - z), step = long > 0.5 ? long / Math.round(long / 0.6 || 1) : 0.6;
    if (long > 0.5) left = 0;
    for (; left < long - 0.05; left += step) {
      const k = left / long, px = (x + (u - x) * k - mx) * 0.97 + mx, pz = (z + (w - z) * k - mz) * 0.97 + mz;
      if (top) for (const o of [-0.018, 0.018]) g.add(box(0.007, high, 0.007, RUST, px + o, y, pz, 0)); else g.add(box(0.06, high, 0.06, CONCRETE, px, y, pz, 0));
    }
    left = Math.max(0, left - long);
    if (top) g.add(beam([x, y + 0.15, z], [u, y + 0.15, w], 0.012, RED));
  });
  return g;
}
// The points round the outside, one after another.
function hull(points: [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), side = (list: typeof p) => { const o: typeof p = []; for (const q of list) { while (o.length > 1 && (o.at(-1)![0] - o.at(-2)![0]) * (q[1] - o.at(-2)![1]) - (o.at(-1)![1] - o.at(-2)![1]) * (q[0] - o.at(-2)![0]) <= 1e-6) o.pop(); o.push(q); } o.pop(); return o; };
  const out = [...side(p), ...side(p.reverse())];
  return out.filter((q, i) => { const n = out[(i + 1) % out.length]!; return Math.hypot(q[0] - n[0], q[1] - n[1]) > 0.02; });
}

// Poles, planks and a net on the two sides we see, w by d and so high; round: on all four.
export function scaffolding(w: number, d: number, from: number, to: number, round = false): THREE.Group {
  const g = group(), o = 0.07, step = 0.185, net = { transparent: true, opacity: 0.34 };
  for (const [long, along] of [[w, true], [d, false]] as const) for (const side of round ? [1, -1] : [1]) {
    const off = (along ? d : w) / 2 + o, put = (u: number, y: number, l: number, h: number, t: number, color: number, more = {}, out = 0) => g.add(along ? box(l, h, t, color, u, y, side * (off + out), 0, more) : box(t, h, l, color, side * (off + out), y, u, 0, more));
    const n = Math.round(long / 0.3);
    for (let i = 0; i <= n; i++) put((i / n - 0.5) * (long + 0.1), from, 0.012, to - from + 0.06, 0.012, STEEL, {}, 0.035);
    for (let y = from + step; y <= to + 0.01; y += step) put(0, y, long + 0.12, 0.012, 0.08, WOOD);
    put(0, from + 0.1, long + 0.12, Math.max(0.05, to - from - step * 1.5), 0.004, NET, net, 0.045);
  }
  return g;
}
// The hoist up a wall: a mast, and the cage beside it that goes up and down.
export const hoist = (high: number): THREE.Group => lattice(high, 0.07, RED, 0.009);
const cage = (): THREE.Group => group(box(0.13, 0.17, 0.11, YELLOW, 0.1, 0, 0), box(0.132, 0.09, 0.08, DARK, 0.1, 0.05, 0));

// What moves about a site, each part by itself (client/city/siteLife.ts). Those that never leave it are drawn bigger than the
// ones that must fit a lane too.
export const HEAVY = 1.4, ROAD = 1.15;
export const MOVING = {
  tracks: [excavatorTracks, HEAVY], down: [() => excavatorTop(), HEAVY], full: [() => excavatorTop(false), HEAVY], empty: [() => excavatorTop(false, false), HEAVY],
  bulldozer: [bulldozer, HEAVY], roller: [roller, HEAVY],
  'tipper-full': [() => tipper('full'), ROAD], 'tipper-empty': [() => tipper('empty'), ROAD], 'tipper-tipping': [() => tipper('tipping'), ROAD],
  mixer: [mixer, ROAD], pump: [pumpTruck, ROAD], arm: [pumpArm, ROAD], cage: [cage, 1],
  planer: [planer, ROAD], paver: [paver, ROAD], cone: [cone, 1.25], barrier: [barrier, 1.25], 'light-stop': [() => roadLight(false), 1.25], 'light-go': [() => roadLight(true), 1.25],
} satisfies Record<string, [make: () => THREE.Group, size: number]>;

// ---- The ground
// A hoarding round a plot, w by d, open for `gate` in the middle of the front.
export function hoarding(w: number, d: number, gate = 0.6): THREE.Group {
  const g = group(), run = (long: number, x: number, z: number, along: boolean) => {
    const n = Math.max(1, Math.round(long / 0.28));
    for (let i = 0; i < n; i++) { const u = (i + 0.5) * long / n - long / 2, l = long / n - 0.008, c = i % 4 === 3 ? YELLOW : WHITE; g.add(along ? box(l, 0.17, 0.014, c, x + u, 0, z, 0) : box(0.014, 0.17, l, c, x, 0, z + u, 0), along ? box(l, 0.028, 0.016, 0x3f7fc4, x + u, 0.142, z, 0) : box(0.016, 0.028, l, 0x3f7fc4, x, 0.142, z + u, 0)); }
  };
  run(w, 0, -d / 2, true); run(d, -w / 2, 0, false); run(d, w / 2, 0, false);
  for (const s of [-1, 1]) { run((w - gate) / 2, s * (w + gate) / 4, d / 2, true); g.add(box(0.03, 0.22, 0.03, DARK, s * gate / 2, 0, d / 2)); }
  return g;
}
export function pit(w: number, d: number): THREE.Group {
  const g = group(box(w, 0.012, d, SOIL, 0, 0, 0, 0), box(w * 0.7, 0.004, d * 0.62, SOIL_DARK, 0, 0.012, -d * 0.06, 0.12));
  for (let i = 0; i < 6; i++) g.add(box(w * 0.5, 0.003, 0.014, 0x86623f, w * 0.08, 0.0125, d * 0.3 + i * 0.025, 0));
  return g;
}
export const footing = (w: number, d: number): THREE.Group => {
  const g = group(box(w, 0.05, d, WET, 0, 0.012, 0, 0)), nx = Math.round(w / 0.62), nz = Math.round(d / 0.62);
  for (const s of [-1, 1]) g.add(box(w + 0.03, 0.075, 0.025, WOOD, 0, 0.012, s * d / 2, 0), box(0.025, 0.075, d + 0.03, WOOD, s * w / 2, 0.012, 0, 0));
  for (let a = 0; a <= nx; a++) for (let b = 0; b <= nz; b++) for (const o of [-0.02, 0.02]) g.add(box(0.008, 0.2, 0.008, RUST, (a / nx - 0.5) * (w - 0.12) + o, 0.05, (b / nz - 0.5) * (d - 0.12), 0));
  return g;
};
const hut = (color: number): THREE.Group => { const g = group(); for (const y of [0.01, 0.215]) g.add(box(0.44, 0.2, 0.19, y > 0.1 ? WHITE : color, 0, y, 0, 0.004), box(0.12, 0.08, 0.004, GLASS, -0.12, y + 0.07, 0.096, 0), box(0.07, 0.14, 0.004, DARK, 0.03, y + 0.01, 0.096, 0), box(0.1, 0.08, 0.004, GLASS, 0.14, y + 0.07, 0.096, 0), box(0.45, 0.012, 0.2, TRIM, 0, y + 0.196, 0, 0)); return g; };
const pipes = (): THREE.Group => { const g = group(); for (let y = 0; y < 3; y++) for (let i = 0; i < 4 - y; i++) g.add(cylinderAlong(0.022, 0.34, (i - (3 - y) / 2) * 0.045, 0.022 + y * 0.039, 0, STEEL)); return g; };
const planks = (): THREE.Group => { const g = group(); for (let i = 0; i < 5; i++) g.add(box(0.3, 0.016, 0.15, i % 2 ? WOOD : 0xb58a50, 0, 0.012 + i * 0.019, 0, 0)); return g; };
const rods = (): THREE.Group => { const g = group(); for (let i = 0; i < 7; i++) g.add(box(0.42, 0.014, 0.012, RUST, (i % 3) * 0.012, i % 2 * 0.013, (i - 3) * 0.018, 0)); return g; };

Object.assign(MADE, {
  'site-excavator': () => excavator(), 'site-excavator-up': () => excavator(false), 'site-bulldozer': bulldozer, 'site-roller': roller, 'site-tipper': () => tipper(), 'site-mixer': mixer, 'site-pump': () => pump(), 'site-crane': mobileCrane,
  'site-tower-crane': () => towerCrane(2, 1.5, -0.6, 1.1, 0.8), 'site-hut': () => hut(0x3f7fc4), 'site-pipes': pipes, 'site-planks': planks, 'site-rods': rods,
  'road-planer': planer, 'road-paver': paver, 'road-cone': cone, 'road-barrier': barrier, 'road-stop': () => roadLight(false), 'road-go': () => roadLight(true), 'site-rubble': rubble,
  'site-soil': () => group(heap(0.24, 0.2, SOIL), heap(0.16, 0.13, SOIL_DARK, 0.2, 0.05)), 'site-sand': () => heap(0.17, 0.12, 0xe3c98e), 'site-footing': () => footing(2.44, 2.28),
});
