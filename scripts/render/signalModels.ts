// The railway's signals for the new cities (shared/city/signals.ts): a post with a ladder, and a
// head of three lamps under hoods, facing +z, or halfway to +x for tracks that run at an angle.
// Units are road cells.
import * as THREE from 'three';
import { LAMP_UP, SIGNALS } from '../../shared/city/signals.ts';
import { box, cylinder, group, MADE } from './made.ts';

const steel = 0x8b929c, black = 0x23272e, footing = 0xb9b6ab;
const LAMPS = [['green', LAMP_UP.green, 0x35e07a, 0x1d4a33], ['amber', 0.43, 0xffc043, 0x5a4a22], ['red', LAMP_UP.red, 0xff4438, 0x5a2320]] as const; // lit, dark

function signal(light: 'red' | 'green', slant: boolean): THREE.Group {
  const g = group(
    box(0.07, 0.03, 0.07, footing, 0, 0, 0, 0.004),
    cylinder(0.011, 0.4, steel, 0, 0.03, -0.012, 10),
    box(0.082, 0.165, 0.014, black, 0, 0.348, 0.006, 0.005),
    box(0.036, 0.03, 0.006, 0xf3f1ea, 0, 0.27, 0.004, 0.002), // its number plate
    box(0.07, 0.006, 0.05, steel, 0, 0.322, -0.03, 0.002), // a step behind the head
  );
  for (const x of [-0.014, 0.014]) g.add(cylinder(0.003, 0.29, steel, x, 0.03, -0.045, 6));
  for (let y = 0.06; y < 0.31; y += 0.03) g.add(box(0.03, 0.004, 0.004, steel, 0, y, -0.045, 0.001));
  for (const [name, y, on, off] of LAMPS) {
    const lit = name === light, lens = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.008, 18).rotateX(Math.PI / 2).translate(0, y, 0.016),
      new THREE.MeshStandardMaterial({ color: lit ? on : off, emissive: lit ? on : 0x000000, emissiveIntensity: 0.9, roughness: 0.4 }));
    g.add(lens, box(0.044, 0.005, 0.028, black, 0, y + 0.019, 0.026, 0.001));
  }
  g.rotation.y = slant ? Math.PI / 4 : 0;
  return group(g);
}
for (const id of SIGNALS) MADE[id] = () => signal(id.includes('red') ? 'red' : 'green', id.endsWith('slant'));
