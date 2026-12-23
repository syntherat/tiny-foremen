// The bus stops (docs/buses.md): a sign at the kerb, on a street, on a dirt road and for a school bus, and a
// roof to wait under where there is room behind the pavement. Facing +z; units are street cells.
import * as THREE from 'three';
import { box, cylinder, group, MADE } from './made.ts';

const steel = 0x8b929c, dark = 0x2b3038, white = 0xfaf6ec, blue = 0x2f6fb0, yellow = 0xf2b632, wood = 0x8d6844, woodDark = 0x6c4e33, thatch = 0xa8553a;
const TALL = 0.35;

// A little bus from the front, on the sign.
const front = (colour: number, y: number, z: number) => group(box(0.052, 0.046, 0.004, colour, 0, y, z, 0.006), box(0.042, 0.019, 0.004, dark, 0, y + 0.02, z + 0.0012, 0.003),
  box(0.009, 0.007, 0.004, dark, -0.017, y + 0.006, z + 0.0012, 0.002), box(0.009, 0.007, 0.004, dark, 0.017, y + 0.006, z + 0.0012, 0.002), box(0.01, 0.009, 0.004, colour, -0.018, y - 0.008, z, 0.001), box(0.01, 0.009, 0.004, colour, 0.018, y - 0.008, z, 0.001));

function sign(colour: number, picture: number, pole = steel): THREE.Group {
  const board = (z: number, back = false) => { const g = group(box(0.092, 0.092, 0.006, white, 0, TALL - 0.1, z, 0.012), box(0.08, 0.08, 0.007, colour, 0, TALL - 0.094, z + 0.0008, 0.009), front(picture, TALL - 0.074, z + 0.005)); if (back) g.rotation.y = Math.PI; return g; };
  return group(cylinder(0.016, 0.012, 0xb9b6ab, 0, 0, 0, 14), cylinder(0.0085, TALL, pole, 0, 0.005, 0, 12), board(0.0085), board(0.0085, true),
    box(0.05, 0.066, 0.006, white, 0, 0.115, 0.009, 0.003), box(0.04, 0.012, 0.007, colour, 0, 0.162, 0.0095, 0.002), ...[0.125, 0.136, 0.147].map(y => box(0.036, 0.003, 0.007, 0x9aa1a8, 0, y, 0.0095, 0.0005))); // the times
}
function oldSign(): THREE.Group {
  const board = group(box(0.13, 0.062, 0.012, woodDark, 0, TALL - 0.09, 0.012, 0.004), box(0.116, 0.049, 0.012, white, 0, TALL - 0.0835, 0.0145, 0.003), front(0x9c4a32, TALL - 0.079, 0.0215));
  return group(box(0.024, TALL, 0.024, wood, 0, 0, 0, 0.003), box(0.032, 0.012, 0.032, woodDark, 0, TALL, 0, 0.003), board, cylinder(0.018, 0.02, 0x9b978c, 0, 0, 0, 9));
}

function shelter(): THREE.Group {
  const wide = 0.46, deep = 0.17, high = 0.345, back = -deep / 2, glass = { transparent: true, opacity: 0.42, roughness: 0.1 };
  const g = group(box(wide + 0.06, 0.012, deep + 0.05, 0xc9c5b9, 0, 0, 0, 0.004), box(wide - 0.02, high - 0.06, 0.005, 0x9fc4d6, 0, 0.035, back + 0.004, 0.001, glass));
  for (const x of [-wide / 2, 0, wide / 2]) g.add(box(0.01, high, 0.01, dark, x, 0.01, back, 0.002));
  for (const x of [-wide / 2, wide / 2]) g.add(box(0.005, high - 0.07, deep * 0.55, 0x9fc4d6, x, 0.035, back + deep * 0.3, 0.001, glass), box(0.009, high, 0.009, dark, x, 0.01, back + deep * 0.6, 0.002));
  g.add(box(wide + 0.05, 0.014, deep + 0.05, dark, 0, high + 0.008, 0.012, 0.005), box(wide + 0.03, 0.004, deep + 0.03, 0xdfe3e2, 0, high + 0.022, 0.012, 0.002), box(wide + 0.052, 0.007, 0.006, blue, 0, high + 0.0115, deep / 2 + 0.036, 0.001));
  g.add(box(0.25, 0.01, 0.048, wood, 0.045, 0.062, back + 0.045, 0.003), box(0.008, 0.052, 0.036, steel, -0.05, 0.01, back + 0.045, 0.002), box(0.008, 0.052, 0.036, steel, 0.14, 0.01, back + 0.045, 0.002)); // the bench
  g.add(box(0.085, 0.125, 0.007, white, -0.155, 0.05, back + 0.011, 0.003), box(0.072, 0.062, 0.008, blue, -0.155, 0.105, back + 0.0118, 0.002), box(0.072, 0.034, 0.008, yellow, -0.155, 0.06, back + 0.0118, 0.002)); // a poster
  return g;
}
function oldShelter(): THREE.Group {
  const wide = 0.4, deep = 0.17, back = -deep / 2, g = group(box(wide + 0.05, 0.012, deep + 0.05, 0xa79f8f, 0, 0, 0, 0.004));
  for (let k = 0; k < 8; k++) g.add(box(wide, 0.03, 0.01, k % 2 ? wood : 0x977150, 0, 0.014 + k * 0.031, back, 0.002));
  for (const x of [-wide / 2, wide / 2]) { g.add(box(0.016, 0.32, 0.016, woodDark, x, 0.01, back, 0.002), box(0.016, 0.305, 0.016, woodDark, x, 0.01, deep / 2, 0.002)); for (let k = 0; k < 5; k++) g.add(box(0.008, 0.03, deep * 0.9, k % 2 ? 0x977150 : wood, x, 0.014 + k * 0.031, 0, 0.002)); }
  for (const [side, colour] of [[-1, thatch], [1, 0xb7613f]] as const) { const roof = group(box(wide + 0.08, 0.013, 0.14, colour, 0, -0.0065, 0, 0.004)); roof.rotation.x = side * 0.5; roof.position.set(0, 0.347, side * 0.058); g.add(roof); }
  g.add(box(wide + 0.085, 0.012, 0.018, 0x8c4430, 0, 0.374, 0, 0.004), box(0.28, 0.012, 0.05, woodDark, 0, 0.06, back + 0.045, 0.003), box(0.012, 0.05, 0.04, woodDark, -0.11, 0.01, back + 0.045, 0.002), box(0.012, 0.05, 0.04, woodDark, 0.11, 0.01, back + 0.045, 0.002));
  return g;
}
Object.assign(MADE, { 'bus-sign': () => sign(blue, white), 'bus-sign-school': () => sign(yellow, dark), 'bus-sign-old': oldSign, 'bus-shelter': shelter, 'bus-shelter-old': oldShelter });
