// The fire hydrant (docs/emergency.md): red, a white band and bonnet, two caps for the hoses and a bigger one
// to the road. Facing +z; units are street cells, a little larger than life so that you can find one.
import { box, cylinder, group, MADE } from './made.ts';

const red = 0xd0342c, dark = 0x9e231f, white = 0xf4f0e6, steel = 0xc3c8cc, stone = 0xb9b6ab;

function hydrant() {
  const g = group(cylinder(0.04, 0.008, stone, 0, 0, 0, 16), cylinder(0.029, 0.013, dark, 0, 0.008, 0, 12), cylinder(0.0195, 0.075, red, 0, 0.02, 0, 16), cylinder(0.0205, 0.012, white, 0, 0.034, 0, 16),
    cylinder(0.027, 0.01, dark, 0, 0.093, 0, 12), cylinder(0.0215, 0.013, white, 0, 0.103, 0, 16), cylinder(0.0135, 0.009, white, 0, 0.116, 0, 14), box(0.0085, 0.011, 0.0085, dark, 0, 0.125, 0, 0.001));
  const cap = (r: number, long: number, x: number, z: number, y: number) => {
    const neck = cylinder(r, long, red, 0, 0, 0, 12), lid = cylinder(r * 1.25, 0.008, steel, 0, long, 0, 8), arm = group(neck, lid);
    arm.rotation.z = -Math.sign(x) * Math.PI / 2; arm.rotation.x = z ? Math.PI / 2 : 0;
    arm.position.set(x * 0.014, y, z * 0.014);
    g.add(arm);
  };
  cap(0.0095, 0.021, 1, 0, 0.076); cap(0.0095, 0.021, -1, 0, 0.076); cap(0.0125, 0.019, 0, 1, 0.07);
  return g;
}
MADE['fire-hydrant'] = hydrant;
