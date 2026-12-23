// The posts of a level crossing (docs/trains.md): a crossed sign and two lamps, out here (the page lights
// them), on a box the arm turns in. The page draws the arm. Facing +z; units are street cells.
import * as THREE from 'three';
import { FLASH, PIVOT } from '../../shared/city/barriers.ts';
import { box, cylinder, group, MADE } from './made.ts';

const steel = 0x8b929c, dark = 0x2b3038, white = 0xfaf6ec, red = 0xd4322c, wood = 0x8d6844, woodDark = 0x6c4e33;

function crossed(y: number, back: number): THREE.Group {
  const g = group();
  for (const lean of [0.62, -0.62]) {
    const board = group(box(0.16, 0.026, 0.008, back, 0, -0.013, 0, 0.002), box(0.028, 0.0265, 0.009, red, -0.066, -0.01325, 0, 0.001), box(0.028, 0.0265, 0.009, red, 0.066, -0.01325, 0, 0.001));
    board.rotation.z = lean; board.position.set(0, y, lean > 0 ? 0.017 : 0.022);
    g.add(board);
  }
  return g;
}
function post(old: boolean): THREE.Group {
  const { up, over } = FLASH, pole = old ? wood : steel, g = group(
    box(0.1, 0.03, 0.09, old ? woodDark : 0xb9b6ab, 0, 0, 0, 0.006),
    old ? box(0.03, 0.44, 0.03, pole, 0, 0.02, 0, 0.003) : cylinder(0.014, 0.44, pole, 0, 0.02, 0, 12),
    box(0.06, 0.085, 0.055, old ? woodDark : 0x59616c, 0, PIVOT - 0.05, 0, 0.006), // the arm turns in it
    box(over * 2 + 0.01, 0.012, 0.012, dark, 0, up - 0.006, 0.006, 0.001),
    crossed(0.425, white),
  );
  for (const x of [-over, over]) {
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 18).rotateX(Math.PI / 2).translate(x, up, 0.014), new THREE.MeshStandardMaterial({ color: dark, roughness: 0.6 })),
      new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.008, 18).rotateX(Math.PI / 2).translate(x, up, 0.023), new THREE.MeshStandardMaterial({ color: 0x4d201f, roughness: 0.5 })),
      box(0.05, 0.005, 0.026, dark, x, up + 0.022, 0.03, 0.001));
  }
  return g;
}
Object.assign(MADE, { 'crossing-post': () => post(false), 'crossing-post-old': () => post(true) });
