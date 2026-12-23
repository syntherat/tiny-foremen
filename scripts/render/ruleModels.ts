// What tells drivers when to stop (docs/traffic.md): a stop sign, a traffic light with its lamps out
// (the page lights them), and the line on the road. Facing +z; units are street cells.
import * as THREE from 'three';
import { LAMPS } from '../../shared/city/junctions.ts';
import { box, cylinder, group, MADE } from './made.ts';

const steel = 0x8b929c, dark = 0x2b3038, red = 0xd4322c, white = 0xfaf6ec, amber = 0xf0b323;

function plate(r: number, color: number, z: number, y: number): THREE.Mesh {
  return new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.012, 8).rotateY(Math.PI / 8).rotateX(Math.PI / 2).translate(0, y, z), new THREE.MeshStandardMaterial({ color, roughness: 0.6, flatShading: true }));
}
function stopSign(): THREE.Group {
  const y = 0.36, g = group(cylinder(0.011, y, steel, 0, 0.02, 0, 8), plate(0.088, white, 0.012, y), plate(0.076, red, 0.018, y));
  // S T O P, as four strokes too small to read.
  for (const [x, w] of [[-0.045, 0.018], [-0.016, 0.022], [0.016, 0.02], [0.045, 0.018]] as const) g.add(box(w, 0.036, 0.004, white, x, y - 0.018, 0.026, 0.001));
  return g;
}
type Kind = keyof typeof LAMPS;
function head(kind: Kind): THREE.Group {
  const at = LAMPS[kind], lies = at.red.over > at.green.over, g = group(), { up, over } = at.yellow, [w, h] = lies ? [0.178, 0.08] : [0.08, 0.178];
  g.add(box(w + 0.03, h + 0.03, 0.012, amber, -over, up - h / 2 - 0.015, 0, 0.006), box(w, h, 0.04, dark, -over, up - h / 2, 0.018, 0.008));
  for (const [name, off] of [['red', 0x4d201f], ['yellow', 0x4f431f], ['green', 0x1d4030]] as const) {
    const lamp = at[name], lens = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.008, 18).rotateX(Math.PI / 2).translate(-lamp.over, lamp.up, 0.041), new THREE.MeshStandardMaterial({ color: off, roughness: 0.5 }));
    g.add(lens, box(0.05, 0.006, 0.03, dark, -lamp.over, lamp.up + 0.022, 0.05, 0.001));
  }
  return g;
}
const footing = () => box(0.07, 0.035, 0.07, 0xb9b6ab, 0, 0.015, 0, 0.006);
const trafficLight = () => group(footing(), cylinder(0.014, 0.33, dark, 0, 0.03, -0.01, 10), head('made-traffic-light'));
// A tall post with a long arm, rising a little to its end.
function mast(): THREE.Group {
  const { up, over } = LAMPS['made-traffic-mast'].yellow, long = over + 0.07, beam = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, long, 10).rotateZ(Math.PI / 2 - 0.05), new THREE.MeshStandardMaterial({ color: steel, roughness: 0.6 }));
  beam.position.set(-long / 2, up, -0.014);
  return group(footing(), cylinder(0.018, up + 0.02, steel, 0, 0.03, -0.012, 12), beam, head('made-traffic-mast'));
}
Object.assign(MADE, { 'stop-sign': stopSign, 'traffic-light': trafficLight, 'traffic-mast': mast, 'stop-line': () => group(box(0.27, 0.001, 0.035, 0xf3eedf, 0, 0.0115, 0, 0)) });
