// Pieces no kit has, made here in the kits' style: low, chunky, flat colours, bevelled
// edges. Sizes are in road units (a road tile is 1 by 1), like the kits' after scaling.
// Farm buildings and a bus.

import * as THREE from 'three';

// Colours taken from the kits' own texture swatches, so they sit together.
const C = {
  barnRed: 0xc9524c, barnDark: 0x9e3f3c, trim: 0xf4f1ea, roof: 0x4f5262, roofLight: 0x6a6e80,
  metal: 0xa3aac2, metalDark: 0x7d8298, concrete: 0xc8c6c0, glass: 0xcfe6ff, frame: 0xf2f4f7,
  hay: 0xe8c065, hayDark: 0xc99b45, soil: 0x8a5a3c, soilDark: 0x6e4630, crop: 0x5fbf7a, cropRipe: 0xe6c24a,
  wood: 0xb0643f, busYellow: 0xffc14a, busBlue: 0x5b7fd0, window: 0x6f8fc9, tyre: 0x3a3a40, door: 0x5a4034,
};

const mat = (color: number, more: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: false, ...more });

// A box with softened edges, standing on y = 0 unless moved.
function box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, bevel = 0.012, more = {}): THREE.Mesh {
  const shape = new THREE.Shape();
  const r = Math.min(bevel, w / 4, d / 4);
  shape.moveTo(-w / 2 + r, -d / 2);
  shape.lineTo(w / 2 - r, -d / 2);
  shape.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
  shape.lineTo(w / 2, d / 2 - r);
  shape.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
  shape.lineTo(-w / 2 + r, d / 2);
  shape.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
  shape.lineTo(-w / 2, -d / 2 + r);
  shape.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 3 });
  g.rotateX(-Math.PI / 2); // extruded up
  const m = new THREE.Mesh(g, mat(color, more));
  m.position.set(x, y, z);
  return m;
}

function cylinder(r: number, h: number, color: number, x = 0, y = 0, z = 0, sides = 16, more = {}): THREE.Mesh {
  const g = new THREE.CylinderGeometry(r, r, h, sides);
  g.translate(0, h / 2, 0);
  const m = new THREE.Mesh(g, mat(color, more));
  m.position.set(x, y, z);
  return m;
}

// A prism roof along x: the cross-section (in z and y) extruded over `length`.
function prism(points: [number, number][], length: number, color: number, y: number): THREE.Mesh {
  const shape = new THREE.Shape(points.map(([z, h]) => new THREE.Vector2(z, h)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
  g.translate(0, 0, -length / 2);
  g.rotateY(Math.PI / 2); // its depth runs along x
  const m = new THREE.Mesh(g, mat(color));
  m.position.y = y;
  return m;
}

function group(...parts: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  for (const p of parts) g.add(p);
  return g;
}

// A red barn with a gambrel roof, white trim and a big double door facing +z (the viewer's left side).
function barn(long = 0.9): THREE.Group {
  const w = long, d = 0.56, wall = 0.26;
  const roof: [number, number][] = [[-d / 2 - 0.03, 0], [-d / 2 + 0.06, 0.13], [0, 0.24], [d / 2 - 0.06, 0.13], [d / 2 + 0.03, 0]];
  const g = group(
    box(w, 0.03, d + 0.04, C.concrete),
    box(w, wall, d, C.barnRed, 0, 0.03),
    prism(roof, w + 0.06, C.roof, 0.03 + wall),
  );
  // gable ends: red, under the roof
  const gable: [number, number][] = [[-d / 2, 0], [-d / 2 + 0.06, 0.12], [0, 0.22], [d / 2 - 0.06, 0.12], [d / 2, 0]];
  const end = prism(gable, w - 0.002, C.barnRed, 0.03 + wall);
  g.add(end);
  // door and trim on the long front side (+z)
  const front = d / 2 + 0.002;
  g.add(box(0.26, 0.2, 0.01, C.trim, 0, 0.03, front));
  g.add(box(0.23, 0.185, 0.012, C.barnDark, 0, 0.03, front + 0.002));
  const cross = (a: number) => { const b = box(0.29, 0.012, 0.014, C.trim, 0, 0.12, front + 0.004); b.rotation.z = a; return b; };
  g.add(cross(0.62), cross(-0.62));
  g.add(box(0.012, 0.19, 0.014, C.trim, 0, 0.03, front + 0.006));
  for (const x of [-w / 2 + 0.11, w / 2 - 0.11]) g.add(box(0.09, 0.08, 0.012, C.trim, x, 0.15, front), box(0.07, 0.06, 0.014, C.window, x, 0.16, front + 0.002));
  // hay loft door in the gable end (+x)
  g.add(box(0.012, 0.09, 0.1, C.trim, w / 2 + 0.002, 0.03 + wall + 0.02, 0), box(0.014, 0.075, 0.085, C.barnDark, w / 2 + 0.004, 0.03 + wall + 0.027, 0));
  // a vent on the ridge
  g.add(box(0.1, 0.06, 0.1, C.trim, 0, 0.03 + wall + 0.22), prism([[-0.07, 0], [0, 0.05], [0.07, 0]], 0.14, C.roof, 0.03 + wall + 0.28));
  return g;
}

// A grain silo: corrugated-looking metal cylinder with a cone top, a ladder.
function silo(h = 0.75, r = 0.14): THREE.Group {
  const g = group(cylinder(r + 0.02, 0.03, C.concrete), cylinder(r, h, C.metal, 0, 0.03, 0, 20));
  for (let y = 0.1; y < h; y += 0.12) g.add(cylinder(r + 0.004, 0.012, C.metalDark, 0, y, 0, 20));
  const cone = new THREE.Mesh(new THREE.ConeGeometry(r + 0.01, 0.12, 20), mat(C.metalDark));
  cone.position.y = 0.03 + h + 0.06;
  g.add(cone, cylinder(0.02, 0.04, C.metal, 0, 0.03 + h + 0.11, 0, 8));
  g.add(box(0.012, h, 0.05, C.metalDark, r + 0.006, 0.03, 0.04, 0.003));
  return g;
}

// Three silos in a row on a shared pad, joined by a conveyor.
function grainSilos(): THREE.Group {
  const g = group(box(1, 0.03, 0.4, C.concrete));
  [-0.32, 0, 0.32].forEach((x, i) => {
    const s = silo(0.6 + (i % 2) * 0.12, 0.13);
    s.position.x = x;
    g.add(s);
  });
  const belt = box(0.75, 0.03, 0.05, C.metalDark, 0, 0.82, 0);
  g.add(belt, box(0.03, 0.82, 0.03, C.metalDark, -0.45, 0, 0.12), box(0.03, 0.82, 0.03, C.metalDark, 0.45, 0, 0.12));
  return g;
}

// A greenhouse: white frame, glass you can see plants through.
function greenhouse(long = 0.85): THREE.Group {
  const w = long, d = 0.42, wall = 0.16;
  const glass = { transparent: true, opacity: 0.45, roughness: 0.1, metalness: 0.1 };
  const g = group(box(w + 0.04, 0.02, d + 0.04, C.concrete));
  // beds of plants inside
  for (const z of [-0.11, 0.11]) {
    g.add(box(w - 0.08, 0.05, 0.12, C.soil, 0, 0.02, z));
    for (let x = -w / 2 + 0.08; x < w / 2 - 0.05; x += 0.07) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), mat(C.crop));
      p.position.set(x, 0.09, z);
      g.add(p);
    }
  }
  g.add(box(w, wall, d, C.glass, 0, 0.02, 0, 0.004, glass));
  g.add(prism([[-d / 2, 0], [0, 0.13], [d / 2, 0]], w, C.glass, 0.02 + wall));
  (g.children.at(-1) as THREE.Mesh).material = mat(C.glass, glass);
  // frame: posts and ridge
  for (let x = -w / 2; x <= w / 2 + 0.001; x += w / 5)
    for (const z of [-d / 2, d / 2]) g.add(box(0.014, wall, 0.014, C.frame, x, 0.02, z, 0.003));
  g.add(box(w, 0.014, 0.014, C.frame, 0, 0.02 + wall + 0.125, 0, 0.003));
  for (const z of [-d / 2, d / 2]) g.add(box(w, 0.014, 0.014, C.frame, 0, 0.02 + wall, z, 0.003));
  g.add(box(0.1, 0.14, 0.01, C.frame, w / 2 + 0.003, 0.02, 0, 0.003));
  return g;
}

// A field: soil in rows, with crops at a stage (0 bare, 1 young, 2 grown, 3 ripe).
function field(stage: number, w = 1, d = 1): THREE.Group {
  const g = group(box(w, 0.02, d, C.soilDark, 0, 0, 0, 0.02));
  const rows = 7;
  for (let i = 0; i < rows; i++) {
    const z = -d / 2 + (d / rows) * (i + 0.5);
    g.add(box(w - 0.06, 0.02, d / rows - 0.04, C.soil, 0, 0.015, z, 0.01));
    if (stage === 0) continue;
    for (let x = -w / 2 + 0.06; x < w / 2 - 0.04; x += 0.08) {
      const h = [0, 0.03, 0.07, 0.09][stage]!;
      const p = new THREE.Mesh(new THREE.ConeGeometry(0.03, h, 6), mat(stage === 3 ? C.cropRipe : C.crop));
      p.position.set(x, 0.03 + h / 2, z);
      g.add(p);
    }
  }
  return g;
}

function hayBales(): THREE.Group {
  const g = new THREE.Group();
  const bale = (x: number, z: number, y = 0) => {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 14), mat(C.hay));
    b.rotation.z = Math.PI / 2;
    b.position.set(x, y + 0.07, z);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.012, 14), mat(C.hayDark));
    band.rotation.z = Math.PI / 2;
    band.position.copy(b.position);
    g.add(b, band);
  };
  bale(-0.06, 0); bale(0.06, 0); bale(0, 0.15); bale(0, 0.07, 0.12);
  return g;
}

// A livestock shed: open-fronted, metal roof, a feed trough.
function livestockShed(): THREE.Group {
  const w = 0.9, d = 0.5, h = 0.22;
  const g = group(box(w, 0.02, d, C.concrete));
  g.add(box(w, h, 0.03, C.wood, 0, 0.02, -d / 2 + 0.015), box(0.03, h, d, C.wood, -w / 2 + 0.015, 0.02, 0), box(0.03, h, d, C.wood, w / 2 - 0.015, 0.02, 0));
  for (const x of [-0.15, 0.15]) g.add(box(0.03, h, 0.03, C.wood, x, 0.02, d / 2 - 0.02));
  const roof = prism([[-d / 2 - 0.04, 0], [-d / 2 - 0.04, 0.03], [d / 2 + 0.04, 0.11], [d / 2 + 0.04, 0.08]], w + 0.06, C.roofLight, 0.02 + h);
  g.add(roof, box(w - 0.12, 0.05, 0.08, C.metalDark, 0, 0.02, d / 2 - 0.1));
  return g;
}

// A city bus: long, with a strip of windows, doors on the right side, wheels. Faces +z, like the kits' cars.
function bus(color = C.busYellow): THREE.Group {
  const l = 0.62, w = 0.13, h = 0.15, y0 = 0.035;
  const g = group(box(w, h, l, color, 0, y0, 0, 0.025));
  g.add(box(w + 0.003, 0.05, l - 0.08, C.window, 0, y0 + 0.08, -0.01, 0.02));
  g.add(box(w - 0.02, 0.055, 0.01, C.window, 0, y0 + 0.075, l / 2 - 0.002, 0.004)); // windscreen
  g.add(box(w - 0.03, 0.02, l - 0.12, C.metal, 0, y0 + h, 0, 0.01)); // roof unit
  for (const z of [l / 2 - 0.12, -0.05]) g.add(box(0.006, 0.11, 0.05, C.metalDark, -w / 2 - 0.002, y0 + 0.01, z, 0.002)); // doors
  for (const z of [l / 2 - 0.1, -l / 2 + 0.1])
    for (const x of [-w / 2, w / 2]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 12), mat(C.tyre));
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.03, z);
      g.add(wheel);
    }
  return g;
}

export const MADE: Record<string, () => THREE.Group> = {
  barn: () => barn(),
  'barn-long': () => barn(1.3),
  silo: () => silo(),
  'grain-silos': grainSilos,
  greenhouse: () => greenhouse(),
  'greenhouse-long': () => greenhouse(1.4),
  'field-bare': () => field(0),
  'field-young': () => field(1),
  'field-grown': () => field(2),
  'field-ripe': () => field(3),
  'hay-bales': hayBales,
  'livestock-shed': livestockShed,
  bus: () => bus(),
  'bus-blue': () => bus(C.busBlue),
};
