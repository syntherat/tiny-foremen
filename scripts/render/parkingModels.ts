import { Box3, Group } from 'three';
import { box, cylinder, MADE } from './made.ts';
import { chalk, glass, ink, plot, slate, teal, copper } from './scale.ts';
import { masonry, tree } from './styles.ts';
import { bays, gable, panels, place, ribbon } from './districts.ts';
import { parkingStudy } from '../../shared/city/parkingDesigns.ts';

function asphalt(g: Group, w: number, d: number, x = 0, z = 0) {
  g.add(box(w, 0.018, d, 0x59636b, x, 0, z));
}
function stalls(g: Group, count: number, x: number, z: number, step = 0.42, y = 0) {
  for (let i = 0; i <= count; i++)
    g.add(box(0.021, 0.009, 0.72, chalk, x + (i - count/2)*step, y+0.019, z));
  for (let i = 0; i < count; i++)
    g.add(box(0.26, 0.035, 0.055, 0xe6b34a, x + (i + 0.5 - count/2)*step, y+0.02, z - 0.34));
}
function sign(g: Group, x: number, z: number) {
  g.add(cylinder(0.014, 0.41, slate, x, 0, z), box(0.17, 0.18, 0.035, 0x2d659f, x, 0.3, z));
  for (const s of [-1, 1]) {
    g.add(box(0.024, 0.12, 0.01, chalk, x-0.031, 0.33, z+s*0.02),
      box(0.078, 0.07, 0.01, chalk, x, 0.38, z+s*0.02),
      box(0.035, 0.03, 0.012, 0x2d659f, x+0.006, 0.4, z+s*0.022));
  }
}
function deck(g: Group, w: number, d: number, floors: number) {
  const trim = floors === 3 ? 0xa45642 : floors === 5 ? teal : 0x32659c;
  const h = 0.48*floors;
  asphalt(g,w-0.12,d-0.1);
  for (let j=0;j<floors;j++) {
    const y = j*0.48;
    g.add(box(w-0.25,0.08,d-0.32,chalk,0,y+0.4),
      box(w-0.36,0.022,d-0.43,slate,0,y+0.48));
    for (const s of [-1,1]) {
      if (j) g.add(box(w-0.26,0.11,0.04,trim,0,y+0.02,s*(d/2-0.16)));
      for (let x=1;x<w;x++) {
        g.add(box(0.095,0.42,0.1,trim,x-w/2,y,s*(d/2-0.28)));
        if (floors===5 && j && x%2) g.add(box(0.8,0.13,0.15,0x659953,x-w/2,y+0.06,s*(d/2-0.11)));
      }
      for (let k=1;k<d;k++) g.add(box(0.12,0.43,0.12,trim,s*(w/2-0.2),y,k-d/2));
    }
    const ramp=box(1.92,0.055,0.55,0x98a3a8,0,y+0.2);
    ramp.rotation.z = j%2 ? -0.24 : 0.24;
    g.add(ramp);
  }
  for (const s of [-1,1]) {
    g.add(box(w-0.26,0.13,0.055,chalk,0,h,s*(d/2-0.17)));
    stalls(g,2*w-4,0,s*(d/2-0.65),0.46,h+0.01);
  }
  g.add(box(0.5,h+0.35,0.58,trim,-w/2+0.4,0,d/2-0.47),
    box(0.32,h+0.19,0.04,glass,-w/2+0.4,0,d/2-0.17),
    box(1.5,0.12,0.25,trim,0,0.38,d/2-0.13));
  sign(g,-0.76,d/2-0.06);
  if (floors===7) for (const s of [-1,1]) {
    for (const x of [-1.65,1.65]) g.add(cylinder(0.04,0.57,slate,x,h,s*1.25));
    panels(g,8,s*1.25,h+0.57,1);
  }
  if (floors===5) for (let k=-2;k<=2;k++) g.add(tree(1.96,k*0.55,h+0.025));
}

function retail(g: Group,w: number,d: number) {
  const front = 2.7-d/2, paint = w===8 ? copper : w===10 ? teal : 0x396ca2;
  const h = w===10 ? 1.65 : 1.15;
  g.add(box(w-0.6,h,2.46,0xd9c4a3,0,0,front-1.23),
    box(w-0.48,0.11,2.58,chalk,0,h,front-1.23),
    box(w-0.74,0.04,2.31,slate,0,h+0.11,front-1.23),
    box(w-0.52,0.23,0.14,paint,0,0.68,front));
  for (let x=1;x<w;x++) {
    g.add(box(0.87,0.48,0.05,glass,x-w/2,0.1,front));
    if (x%2) g.add(box(0.59,0.19,0.7,0xb4c0bf,x-w/2,h+0.15,front-1.45));
  }
  g.add(box(1.94,h+0.43,0.46,paint,0,0,front-0.12),box(1.24,0.64,0.07,ink,0,0,front+0.13),
    box(2.1,0.09,0.47,chalk,0,0.64,front+0.21));
  for (let x=-2;x<=2;x++) g.add(box(0.18,0.24,0.05,chalk,x*0.27,h,front+0.13));
  asphalt(g,w-0.16,d-3,0,1.5);
  for (let row=0;row<(d-3)/2;row++) {
    const z=4.26-d/2+row*2;
    for (const s of [-1,1]) {
      stalls(g,w-3,s*(0.38+(w-3)/4),z,0.5);
      const x=s*(w/2-1);
      if (row%2===0) {
        g.add(cylinder(0.027,0.87,slate,x,0,z-0.45),box(0.32,0.06,0.13,chalk,x,0.87,z-0.45));
      } else g.add(tree(x,z-0.51));
      if (w===12 && row%2) {
        for (const dx of [-1.7,1.7]) g.add(cylinder(0.035,0.66,slate,s*2.63+dx,0,z-0.34));
        const rack = new Group();
        panels(rack,8,0,0.66,0.92);
        place(g,rack,s*2.63,z);
      }
    }
    g.add(box(0.59,0.052,1.09,chalk,0,0,z));
    for (let k=0;k<5;k++) g.add(box(0.54,0.009,0.085,chalk,0,0.024,z-1.34+k*0.17));
    if (row) g.add(tree(0.23,z-0.29));
  }
  sign(g,-w/2+0.19,d/2-0.25);
}

const models: Record<typeof parkingStudy[number][2][number][0], (g: Group) => void> = {
  brickDeck: g => deck(g,4,3,3),
  greenDeck: g => deck(g,5,4,5),
  sunDeck: g => deck(g,6,4,7),
  marketLot: g => retail(g,8,9),
  mallLot: g => retail(g,10,11),
  plazaLot: g => retail(g,12,13),
  pocket(g) {
    asphalt(g, 0.92, 0.96, 0, 0.02);
    stalls(g, 2, 0, -0.06);
    sign(g, -0.39, 0.39);
    g.add(box(0.92, 0.095, 0.065, chalk, 0, 0, -0.465));
  },
  lane(g) {
    asphalt(g, 0.94, 1.93, 0.025, 0.035);
    for (let i = 0; i <= 4; i++)
      g.add(box(0.57, 0.012, 0.022, chalk, -0.155, 0.02, -0.83+i*0.405));
    g.add(box(0.98, 0.07, 0.14, 0x579357, 0, 0, -0.92), tree(-0.34,-0.88), tree(0.34,-0.88));
    sign(g,-0.39,0.89);
  },
  solar(g) {
    asphalt(g,1.92,1.94,0,0.03);
    stalls(g,4,0,-0.51);
    stalls(g,1,0.68,0.55);
    for (const x of [-0.88,0.88]) g.add(box(0.05,0.64,0.72,teal,x,0,-0.53));
    panels(g,3,-0.53,0.64,0.86);
    g.add(box(1.87,0.055,0.88,slate,0,0.61,-0.53),tree(-0.8,0.8));
    sign(g,-0.55,0.87);
  },
  side(g) {
    place(g,masonry(1.12,0.64,3,0xa45642),-0.34,-0.09);
    asphalt(g,0.65,0.94,0.62,0.03);
    stalls(g,1,0.62,0,0.54);
    sign(g,0.88,0.38);
    g.add(tree(-0.83,0.35));
  },
  rear(g) {
    asphalt(g,1.9,1.06,0,-0.4);
    asphalt(g,0.56,0.88,0.67,0.56);
    stalls(g,3,-0.195,-0.53);
    g.add(box(1.21,0.74,0.5,0xa45642,-0.31,0,0.58));
    place(g,gable(1.22, 0.51, slate, 0xa45642),-0.31,0.58,0.74);
    const doors = new Group();
    bays(doors,2,0,teal,0.43);
    place(g,doors,-0.31,0.83);
    for (const x of [-0.65,-0.31,0.03]) g.add(box(0.23,0.2,0.03,glass,x,0.36,0.33));
    sign(g,0.39,0.87);
  },
  under(g) {
    asphalt(g,1.49,1.78,-0.16,0.11);
    stalls(g,3,-0.14,0.23,0.46);
    for (const x of [-0.9,0.57]) for (const z of [-0.68,0.64])
      g.add(box(0.09,0.57,0.09,chalk,x,0,z),box(0.1,0.13,0.1,copper,x,0.05,z));
    g.add(box(1.91,0.08,1.57,slate,0,0.56),box(0.31,0.56,1.44,teal,0.78,0),
      box(0.22,0.36,0.06,ink,0.78,0,0.72));
    place(g,ribbon(1.76,1.39,3,chalk,glass),0,0,0.64);
    panels(g,2,-0.14,1.87,0.83);
    sign(g,-0.9,0.86);
  },
};
for (const [,, row] of parkingStudy) for (const [key,,w,d] of row) {
  MADE['parking-'+key] = () => {
    const g = plot(w,d);
    models[key](g);
    const {min,max} = new Box3().setFromObject(g,true);
    if (Math.max(-min.x,max.x)>w/2+0.0001 || Math.max(-min.z,max.z)>d/2+0.0001) throw Error(key);
    return g;
  };
}

// ---------- the two houses, on their own ----------
// The cities show these car parks empty, in parts (parkingPaved.ts).
const part = (x: number, z: number, make: (g: Group) => void) => () => { const all = new Group(), g = new Group(); make(g); g.position.set(-x, 0, -z); all.add(g); return all; };
Object.assign(MADE, {
  'parking-side-house': part(-0.34, -0.09, g => place(g, masonry(1.12, 0.64, 3, 0xa45642), -0.34, -0.09)),
  'parking-rear-house': part(-0.31, 0.58, g => {
    g.add(box(1.21, 0.74, 0.5, 0xa45642, -0.31, 0, 0.58));
    place(g, gable(1.22, 0.51, slate, 0xa45642), -0.31, 0.58, 0.74);
    const doors = new Group();
    bays(doors, 2, 0, teal, 0.43);
    place(g, doors, -0.31, 0.83);
    for (const x of [-0.65, -0.31, 0.03]) g.add(box(0.23, 0.2, 0.03, glass, x, 0.36, 0.33));
  }),
});
