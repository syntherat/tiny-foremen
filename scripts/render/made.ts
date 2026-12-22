// Pieces no kit has, made here in the kits' style: low, chunky, flat colours, bevelled
// edges. Sizes are in road units (a road tile is 1 by 1), like the kits' after scaling.
// Farm buildings and a bus; the yards' and the town's structures and landmarks.

import * as THREE from 'three';

// Colours taken from the kits' own texture swatches, so they sit together.
const C = {
  barnRed: 0xc9524c, barnDark: 0x9e3f3c, trim: 0xf4f1ea, roof: 0x4f5262, roofLight: 0x6a6e80,
  metal: 0xa3aac2, metalDark: 0x7d8298, concrete: 0xc8c6c0, glass: 0xcfe6ff, frame: 0xf2f4f7,
  hay: 0xe8c065, hayDark: 0xc99b45, soil: 0x8a5a3c, soilDark: 0x6e4630, crop: 0x5fbf7a, cropRipe: 0xe6c24a,
  wood: 0xb0643f, busYellow: 0xffc14a, busBlue: 0x5b7fd0, window: 0x6f8fc9, tyre: 0x3a3a40, door: 0x5a4034,
  pitch: 0x6fb45a, pitchDark: 0x5ea24c, line: 0xf7f7f2, seat: 0xd8584e, seatBlue: 0x5b7fd0, water: 0x6fb7e8,
  stone: 0xd9d4c7, stoneDark: 0xa9a396, bronze: 0x8c6a45, play: 0xf2b134, playRed: 0xe0604f, sand: 0xe8d6a0,
  lamp: 0xfff2b0, mast: 0xd94f45, leaf: 0x58a65c, crane: 0x3f6fb5, craneDark: 0x2c4f86,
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

// A floodlight: a slim pole with a bank of lamps on top, turned to face the middle.
function floodlight(x: number, z: number, h = 0.42): THREE.Group {
  const g = group(cylinder(0.012, h, C.metalDark, 0, 0, 0, 8), box(0.09, 0.05, 0.02, C.metal, 0, h, 0.0, 0.004));
  g.add(box(0.08, 0.04, 0.008, C.lamp, 0, h + 0.005, 0.012, 0.002, { emissive: C.lamp, emissiveIntensity: 0.4 }));
  g.position.set(x, 0, z);
  g.lookAt(0, 0, 0);
  return g;
}

// The testing ground: a sports pitch with white lines, two goals and floodlights at the corners.
function sportsField(): THREE.Group {
  const w = 1.1, d = 0.8;
  const g = group(box(w + 0.08, 0.015, d + 0.08, C.concrete), box(w, 0.02, d, C.pitch, 0, 0.005));
  for (let i = 0; i < 6; i++) if (i % 2) g.add(box(w / 6, 0.002, d, C.pitchDark, -w / 2 + (w / 6) * (i + 0.5), 0.025, 0, 0)); // mown stripes
  const line = (lw: number, ld: number, x = 0, z = 0) => g.add(box(lw, 0.003, ld, C.line, x, 0.027, z, 0));
  line(w - 0.04, 0.008, 0, -d / 2 + 0.02); line(w - 0.04, 0.008, 0, d / 2 - 0.02);
  line(0.008, d - 0.04, -w / 2 + 0.02); line(0.008, d - 0.04, w / 2 - 0.02); line(0.008, d - 0.04);
  for (const sx of [-1, 1]) {
    line(0.008, 0.3, sx * (w / 2 - 0.15)); line(0.13, 0.008, sx * (w / 2 - 0.085), -0.15); line(0.13, 0.008, sx * (w / 2 - 0.085), 0.15);
    g.add(box(0.012, 0.07, 0.16, C.line, sx * (w / 2 - 0.02), 0.025, 0, 0.003)); // goal
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.004, 4, 24), mat(C.line));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.028;
  g.add(ring);
  for (const x of [-w / 2 - 0.02, w / 2 + 0.02]) for (const z of [-d / 2 - 0.02, d / 2 + 0.02]) g.add(floodlight(x, z));
  return g;
}

// A bus stop: a glass shelter with a bench, a sign on a pole.
function busStop(): THREE.Group {
  const glass = { transparent: true, opacity: 0.45, roughness: 0.1 };
  const g = group(box(0.5, 0.02, 0.24, C.concrete));
  g.add(box(0.36, 0.17, 0.01, C.glass, 0, 0.02, -0.08, 0.002, glass));
  for (const x of [-0.18, 0.18]) g.add(box(0.012, 0.18, 0.16, C.metalDark, x, 0.02, 0, 0.003));
  g.add(box(0.4, 0.015, 0.2, C.roof, 0, 0.2, 0, 0.004), box(0.26, 0.04, 0.06, C.wood, 0, 0.02, -0.05, 0.004));
  g.add(cylinder(0.008, 0.26, C.metalDark, 0.23, 0.02, 0.06, 8), box(0.012, 0.06, 0.06, C.busYellow, 0.23, 0.24, 0.06, 0.004));
  return g;
}

// A playground: a sandpit, a slide, swings and a climbing frame on soft ground.
function playground(): THREE.Group {
  const g = group(box(0.9, 0.02, 0.7, C.pitchDark), box(0.3, 0.025, 0.25, C.sand, -0.25, 0.005, 0.15, 0.03));
  // swings
  for (const x of [0.12, 0.38]) g.add(box(0.015, 0.22, 0.015, C.playRed, x, 0.02, -0.2, 0.003));
  g.add(box(0.28, 0.015, 0.015, C.playRed, 0.25, 0.235, -0.2, 0.003));
  for (const x of [0.2, 0.3]) g.add(box(0.004, 0.14, 0.004, C.metalDark, x, 0.1, -0.2, 0), box(0.05, 0.01, 0.03, C.tyre, x, 0.09, -0.2, 0.002));
  // slide: a tower and a chute
  g.add(box(0.12, 0.16, 0.12, C.play, 0.25, 0.02, 0.18, 0.01), box(0.14, 0.06, 0.14, C.playRed, 0.25, 0.18, 0.18, 0.01));
  const chute = box(0.07, 0.012, 0.28, C.seatBlue, 0.25, 0.1, 0.36, 0.004);
  chute.rotation.x = 0.5;
  g.add(chute);
  // a climbing dome
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), mat(C.seatBlue, { wireframe: true }));
  dome.position.set(-0.25, 0.03, -0.15);
  g.add(dome);
  return g;
}

// A fountain: a round stone basin of water, a tiered spout in the middle.
function fountain(): THREE.Group {
  const g = group(box(0.8, 0.02, 0.8, C.stone, 0, 0, 0, 0.06));
  g.add(cylinder(0.3, 0.06, C.stoneDark, 0, 0.02, 0, 28), cylinder(0.27, 0.062, C.water, 0, 0.02, 0, 28));
  g.add(cylinder(0.04, 0.16, C.stone, 0, 0.02, 0, 12), cylinder(0.12, 0.025, C.stoneDark, 0, 0.12, 0, 20), cylinder(0.1, 0.027, C.water, 0, 0.12, 0, 20));
  g.add(cylinder(0.025, 0.1, C.stone, 0, 0.14, 0, 10));
  const jet = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.08, 10), mat(C.water, { transparent: true, opacity: 0.7 }));
  jet.position.y = 0.27;
  g.add(jet);
  return g;
}

// A monument: a statue on a tall plinth in a paved square, with low hedges.
function monument(): THREE.Group {
  const g = group(box(0.8, 0.02, 0.8, C.stone, 0, 0, 0, 0.03));
  g.add(box(0.26, 0.05, 0.26, C.stoneDark, 0, 0.02), box(0.18, 0.2, 0.18, C.stone, 0, 0.07));
  g.add(box(0.07, 0.12, 0.05, C.bronze, 0, 0.27, 0, 0.02), cylinder(0.03, 0.04, C.bronze, 0, 0.39, 0, 10));
  g.add(box(0.03, 0.08, 0.02, C.bronze, 0.05, 0.33, 0, 0.008));
  for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]] as const) g.add(box(0.14, 0.06, 0.14, C.leaf, x, 0.02, z, 0.04));
  return g;
}

// A radio mast: a red and white lattice tower with dishes, a hut at its foot.
function radioMast(): THREE.Group {
  const g = group(box(0.5, 0.02, 0.5, C.concrete), box(0.16, 0.1, 0.12, C.metal, 0.15, 0.02, 0.15, 0.01));
  const h = 1.3, parts = 6;
  for (let i = 0; i < parts; i++) {
    const r = 0.06 * (1 - i / parts) + 0.015;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, h / parts, 3, 1, true), mat(i % 2 ? C.line : C.mast, { wireframe: true }));
    seg.position.y = 0.02 + (h / parts) * (i + 0.5);
    g.add(seg, cylinder(0.006, h / parts, i % 2 ? C.line : C.mast, 0, 0.02 + (h / parts) * i, 0, 6));
  }
  for (const [y, a] of [[0.7, 0.4], [0.95, 2.4]] as const) {
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.02, 14), mat(C.line));
    dish.rotation.set(Math.PI / 2, 0, a);
    dish.position.set(Math.cos(a) * 0.05, y, Math.sin(a) * 0.05);
    g.add(dish);
  }
  g.add(cylinder(0.012, 0.02, C.mast, 0, 0.02 + h, 0, 8, { emissive: C.mast, emissiveIntensity: 0.6 }));
  return g;
}

// A stadium: an oval bowl of stands round a pitch, a roof over the long sides, floodlights.
function stadium(): THREE.Group {
  const w = 1.5, d = 1.1;
  const g = group(box(w + 0.1, 0.02, d + 0.1, C.concrete), box(w - 0.5, 0.02, d - 0.45, C.pitch, 0, 0.01));
  g.add(box(0.008, 0.003, d - 0.5, C.line, 0, 0.032, 0, 0));
  const tiers = 4;
  for (let t = 0; t < tiers; t++) {
    const y = 0.02 + t * 0.05, inset = 0.25 - t * 0.055;
    for (const sz of [-1, 1]) g.add(box(w - 2 * inset, 0.05, 0.06, t % 2 ? C.seat : C.seatBlue, 0, y, sz * (d / 2 - inset + 0.03), 0.004));
    for (const sx of [-1, 1]) g.add(box(0.06, 0.05, d - 2 * inset, t % 2 ? C.seat : C.seatBlue, sx * (w / 2 - inset + 0.03), y, 0, 0.004));
  }
  for (const sz of [-1, 1]) {
    g.add(box(w - 0.1, 0.24, 0.04, C.concrete, 0, 0.02, sz * (d / 2 + 0.01), 0.006));
    const roof = box(w - 0.2, 0.015, 0.22, C.metal, 0, 0.28, sz * (d / 2 - 0.08), 0.004);
    roof.rotation.x = sz * -0.12;
    g.add(roof);
  }
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) g.add(floodlight(x, z, 0.5));
  return g;
}

// A TV tower: a tall concrete shaft with a pod and a mast on top, a low hall at its foot.
function tvTower(): THREE.Group {
  const g = group(box(0.9, 0.02, 0.9, C.stone, 0, 0, 0, 0.04), box(0.5, 0.1, 0.24, C.concrete, 0, 0.02, 0.25, 0.02));
  g.add(box(0.48, 0.03, 0.22, C.glass, 0, 0.05, 0.25, 0.005));
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.07, 1.5, 16), mat(C.concrete));
  shaft.position.y = 0.02 + 0.75;
  g.add(shaft);
  const pod = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), mat(C.metal));
  pod.position.y = 1.35;
  g.add(pod, cylinder(0.135, 0.04, C.glass, 0, 1.33, 0, 20, { emissive: C.lamp, emissiveIntensity: 0.15 }));
  g.add(cylinder(0.012, 0.45, C.line, 0, 1.47, 0, 8), cylinder(0.014, 0.05, C.mast, 0, 1.75, 0, 8));
  for (const [x, z] of [[-0.32, -0.3], [0.32, -0.3]] as const) g.add(box(0.14, 0.08, 0.14, C.leaf, x, 0.02, z, 0.05));
  return g;
}

// A botanic garden: a great glass dome among lawns, beds and paths.
function botanicGarden(): THREE.Group {
  const glass = { transparent: true, opacity: 0.5, roughness: 0.1, metalness: 0.1 };
  const g = group(box(1.3, 0.02, 1.1, C.pitch, 0, 0, 0, 0.05));
  g.add(box(1.2, 0.004, 0.08, C.stone, 0, 0.02, 0.3, 0), box(0.08, 0.004, 1, C.stone, 0.3, 0.02, 0, 0));
  for (const [x, z] of [[-0.35, 0.42], [0.05, 0.42], [0.5, 0.42], [0.5, -0.1], [0.5, -0.4]] as const) {
    g.add(box(0.2, 0.03, 0.12, C.soil, x, 0.02, z, 0.02));
    for (const dx of [-0.06, 0, 0.06]) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), mat(dx === 0 ? C.playRed : C.play));
      f.position.set(x + dx, 0.07, z);
      g.add(f);
    }
  }
  g.add(cylinder(0.33, 0.03, C.concrete, -0.2, 0.02, -0.15, 28));
  for (let i = 0; i < 5; i++) {
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mat(C.leaf));
    p.position.set(-0.2 + Math.cos(i * 1.3) * 0.15, 0.1 + (i % 2) * 0.06, -0.15 + Math.sin(i * 1.3) * 0.15);
    g.add(p);
  }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(C.glass, glass));
  dome.position.set(-0.2, 0.05, -0.15);
  const ribs = new THREE.Mesh(new THREE.SphereGeometry(0.322, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), mat(C.frame, { wireframe: true }));
  ribs.position.copy(dome.position);
  g.add(dome, ribs);
  return g;
}

// A ship-to-shore container crane: a portal on four legs straddling the quay, its boom
// reaching out over the water (+z, its front), the machinery house at the back. Its trolley,
// ropes and the container they lift are drawn in the town, moving (client/modernStructures.ts).
function containerCrane(): THREE.Group {
  const g = new THREE.Group();
  const legH = 0.55, w = 0.36, d = 0.3;
  for (const x of [-w / 2, w / 2]) {
    for (const z of [-d / 2, d / 2]) g.add(box(0.035, legH, 0.035, C.crane, x, 0, z, 0.006));
    g.add(box(0.03, 0.03, d + 0.04, C.craneDark, x, 0.18, 0, 0.006), box(0.05, 0.025, d + 0.1, C.metalDark, x, 0, 0, 0.006)); // a brace, the rail bogies
  }
  g.add(box(w + 0.04, 0.035, 0.035, C.crane, 0, legH, -d / 2, 0.006), box(w + 0.04, 0.035, 0.035, C.crane, 0, legH, d / 2, 0.006));
  // the boom: from behind the portal far out to sea, on two girders
  for (const x of [-0.07, 0.07]) g.add(box(0.03, 0.04, 1.15, C.crane, x, legH + 0.035, 0.22, 0.006));
  g.add(box(0.1, 0.12, 0.16, C.line, 0, legH + 0.075, -d / 2 - 0.04, 0.01)); // machinery house
  g.add(box(0.06, 0.18, 0.06, C.crane, 0, legH + 0.075, -0.02, 0.006)); // the A-frame's top
  for (const z of [-0.2, 0.5]) {
    const stay = box(0.012, 0.012, 0.45, C.craneDark, 0, legH + 0.2, z * 0.55, 0.002);
    stay.rotation.x = z < 0 ? 0.35 : -0.35;
    g.add(stay);
  }
  return g;
}

// ---------- gravel streets (step 8: a level 0 street, before it's paved) ----------
//
// The same shapes and sides as the City Kit's road pieces, so a gravel street runs on into an asphalt
// one: a road unit square, the lane 0.6 across (the kit's asphalt), +x E, -x W, +z S, -z N.
// Packed gravel with two wheel ruts and loose stones, a soft soil edge, no kerbs.
const G = { gravel: 0xbcae92, rut: 0xa69779, stone: 0xd6ccb5, dark: 0x8f8268, soil: 0x9a8566 };
const ROAD = { asphalt: 0x666b80, line: 0x8e95b3, gutter: 0x515566, pavement: 0xbdc6ee, kerb: 0x9da4c4 }; // the kit's own colours
const LANE = 0.3; // half the lane's width (the kit's asphalt)

// A flat shape (x, z on the ground) raised `h` at height `y`.
function flat(shape: THREE.Shape, h: number, color: number, y: number): THREE.Mesh {
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 24 });
  g.rotateX(Math.PI / 2); // shape's y becomes z, extruded down
  g.translate(0, y + h, 0);
  return new THREE.Mesh(g, mat(color));
}
const rect = (x0: number, z0: number, x1: number, z1: number) => {
  const s = new THREE.Shape();
  s.moveTo(x0, z0).lineTo(x1, z0).lineTo(x1, z1).lineTo(x0, z1).closePath();
  return s;
};
// A quarter ring round the corner (-0.5, 0.5): the bend from W to S.
const ring = (r0: number, r1: number) => {
  const s = new THREE.Shape(), cx = -0.5, cz = 0.5;
  s.moveTo(cx + r0, cz).lineTo(cx + r1, cz);
  s.absarc(cx, cz, r1, 0, -Math.PI / 2, true);
  s.lineTo(cx, cz - r0);
  s.absarc(cx, cz, r0, -Math.PI / 2, 0, false);
  return s;
};
const disc = (r: number) => {
  const s = new THREE.Shape();
  s.absarc(0, 0, r, 0, Math.PI * 2, false);
  return s;
};

// Stones scattered over the lane, the same every time: `inside` says where the lane is.
function stones(g: THREE.Group, inside: (x: number, z: number) => boolean, seed: number): void {
  let n = seed;
  const next = () => ((n = (n * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 140; k++) {
    const x = next() - 0.5, z = next() - 0.5, size = 0.012 + next() * 0.016;
    if (!inside(x, z)) continue;
    g.add(box(size, 0.006, size * (0.7 + next() * 0.6), next() < 0.55 ? G.stone : G.dark, x, 0.008, z, 0.003));
  }
}

type Arm = 'E' | 'W' | 'S' | 'N';
// The lane's rectangle out to one side, from the middle (widened by `out`).
function arm(side: Arm, w: number, from = 0): THREE.Shape {
  switch (side) {
    case 'E': return rect(from, -w, 0.5, w);
    case 'W': return rect(-0.5, -w, -from, w);
    case 'S': return rect(-w, from, w, 0.5);
    case 'N': return rect(-w, -0.5, w, -from);
  }
}

// A gravel street piece with lanes out to these sides (two opposite: straight; one: a dead end, rounded).
function gravel(arms: Arm[], seed: number): THREE.Group {
  const g = new THREE.Group();
  const layer = (w: number, color: number, y: number, h: number) => {
    for (const a of arms) g.add(flat(arm(a, w), h, color, y));
    if (arms.length > 1) g.add(flat(rect(-w, -w, w, w), h, color, y)); // the middle
    else g.add(flat(disc(w), h, color, y)); // a rounded end
  };
  layer(LANE + 0.05, G.soil, 0, 0.004); //  the soft edge
  layer(LANE, G.gravel, 0, 0.008);
  // Wheel ruts along each arm, a little in from the edges.
  for (const a of arms) for (const off of [-0.13, 0.13]) {
    const along = a === 'E' || a === 'W';
    const r = arm(a, 0.025, arms.length > 1 ? 0 : 0);
    const shift = new THREE.Shape(r.getPoints().map((p) => new THREE.Vector2(along ? p.x : p.x + off, along ? p.y + off : p.y)));
    g.add(flat(shift, 0.002, G.rut, 0.008));
  }
  const inLane = (x: number, z: number) => arms.some((a) =>
    a === 'E' ? x >= -LANE && Math.abs(z) < LANE - 0.02 : a === 'W' ? x <= LANE && Math.abs(z) < LANE - 0.02
      : a === 'S' ? z >= -LANE && Math.abs(x) < LANE - 0.02 : z <= LANE && Math.abs(x) < LANE - 0.02)
    && (arms.length > 1 || Math.hypot(Math.min(0, x), z) < LANE - 0.02);
  stones(g, inLane, seed);
  return g;
}

// The bend, W to S, as the kit's: a quarter ring round the corner.
function gravelBend(): THREE.Group {
  const g = group(flat(ring(0.5 - LANE - 0.05, 0.5 + LANE + 0.05), 0.004, G.soil, 0), flat(ring(0.5 - LANE, 0.5 + LANE), 0.008, G.gravel, 0));
  for (const r of [0.37, 0.63]) g.add(flat(ring(r - 0.025, r + 0.025), 0.002, G.rut, 0.008));
  stones(g, (x, z) => { const d = Math.hypot(x + 0.5, z - 0.5); return x > -0.5 && z < 0.5 && d > 0.5 - LANE + 0.02 && d < 0.5 + LANE - 0.02; }, 7);
  return g;
}

// Where a gravel street meets a paved one: gravel from W, the kit's asphalt, gutters and pavements
// from E. The asphalt ends in a worn, broken edge with gravel washed over it, and the pavements end in a
// ramp down, so it changes over as a real one does. Turned round, it's the join the other way.
function gravelJoin(): THREE.Group {
  const g = new THREE.Group();
  // Gravel up to the middle, a little under the asphalt.
  g.add(flat(rect(-0.5, -LANE - 0.05, 0.08, LANE + 0.05), 0.004, G.soil, 0));
  g.add(flat(rect(-0.5, -LANE, 0.08, LANE), 0.008, G.gravel, 0));
  for (const off of [-0.13, 0.13]) g.add(flat(rect(-0.5, off - 0.025, 0.0, off + 0.025), 0.002, G.rut, 0.008));
  // The asphalt, from a broken edge: bites out of it, each a little different.
  const edge = new THREE.Shape();
  const bites = [0.03, -0.02, 0.05, 0.0, 0.04, -0.03, 0.02, 0.06, 0.01];
  edge.moveTo(0.5, -LANE);
  edge.lineTo(0.5, LANE);
  bites.forEach((b, i) => edge.lineTo(0.02 + b, LANE - ((2 * LANE) * i) / (bites.length - 1)));
  edge.closePath();
  g.add(flat(edge, 0.01, ROAD.asphalt, 0));
  g.add(flat(rect(0.2, -0.01, 0.5, 0.01), 0.001, ROAD.line, 0.01)); // the middle line starts once it's whole
  // Gutters and pavements, on both sides, from a ramped end.
  for (const side of [-1, 1]) {
    g.add(flat(rect(0.06, side > 0 ? LANE : -0.4, 0.5, side > 0 ? 0.4 : -LANE), 0.01, ROAD.gutter, 0));
    g.add(flat(rect(0.16, side > 0 ? 0.4 : -0.5, 0.5, side > 0 ? 0.5 : -0.4), 0.02, ROAD.pavement, 0));
    g.add(flat(rect(0.1, side > 0 ? 0.4 : -0.5, 0.16, side > 0 ? 0.5 : -0.4), 0.011, ROAD.kerb, 0)); // the ramp down
  }
  // Loose stones washed onto the asphalt's edge.
  stones(g, (x, z) => x > -0.45 && x < 0.16 && Math.abs(z) < LANE - 0.02, 11);
  return g;
}

// A compact avenue fits between existing plots. Its approaches taper to a normal
// street at the west end, or spread to two City Kit carriageways at the east end.
function avenue(kind: 'straight' | 'merge' | 'split'): THREE.Group {
  const g = group();
  const merge = kind === 'merge', split = kind === 'split';
  for (const side of [-1, 1]) {
    // A strip between two pairs of offsets, measured outwards from the centre line.
    const strip = (a: number, b: number, c: number, d: number, color: number, height: number) => {
      const s = new THREE.Shape();
      s.moveTo(-0.5, side * a).lineTo(-0.5, side * b).lineTo(0.5, side * d).lineTo(0.5, side * c).closePath();
      g.add(flat(s, height, color, 0));
    };
    const west = merge ? 0.3 : 0.4, east = split ? 0.8 : 0.4;
    strip(0, west, 0, east, ROAD.asphalt, 0.01);
    strip(west, merge ? 0.4 : 0.43, east, split ? 0.9 : 0.43, ROAD.gutter, 0.01);
    strip(merge ? 0.4 : 0.43, 0.5, split ? 0.9 : 0.43, split ? 1 : 0.5, ROAD.pavement, 0.02);
    if (split) {
      strip(0, 0.012, 0, 0.2, ROAD.gutter, 0.012);
      strip(0, 0.01, 0, 0.1, ROAD.pavement, 0.02);
      strip(0.19, 0.21, 0.49, 0.51, ROAD.line, 0.012);
    } else {
      strip(0, 0.012, 0, 0.012, ROAD.pavement, 0.012);
      for (let i = merge ? 2 : 0; i < 4; i++) {
        const x = -0.45 + i * 0.25;
        g.add(flat(rect(x, side * 0.2 - 0.012, x + 0.14, side * 0.2 + 0.012), 0.002, C.line, 0.01));
      }
    }
  }
  return g;
}

// A mini-roundabout with a raised centre and dashed circulation markings.
function miniRoundabout(): THREE.Group {
  const g = group(flat(rect(-0.5, -0.5, 0.5, 0.5), 0.01, ROAD.asphalt, 0));
  for (let i = 0; i < 4; i++) {
    const corner = group(flat(rect(0.3, 0.3, 0.5, 0.5), 0.002, ROAD.gutter, 0.01),
      flat(rect(0.4, 0.4, 0.5, 0.5), 0.01, ROAD.pavement, 0.01),
      flat(rect(0.39, -0.01, 0.5, 0.01), 0.002, ROAD.line, 0.01));
    corner.rotation.y = i * Math.PI / 2;
    g.add(corner);
  }
  for (let i = 0; i < 16; i++) {
    const mark = flat(rect(-0.035, 0.315, 0.035, 0.335), 0.002, ROAD.pavement, 0.01);
    mark.rotation.y = i * Math.PI / 8;
    g.add(mark);
  }
  g.add(flat(disc(0.19), 0.004, ROAD.gutter, 0.01), flat(disc(0.155), 0.027, ROAD.pavement, 0.01),
    flat(disc(0.115), 0.012, C.pitch, 0.037));
  return g;
}

export const MADE: Record<string, () => THREE.Group> = {
  avenue: () => avenue('straight'),
  'avenue-merge': () => avenue('merge'),
  'avenue-split': () => avenue('split'),
  'mini-roundabout': miniRoundabout,
  'gravel-straight': () => gravel(['E', 'W'], 3),
  'gravel-bend': gravelBend,
  'gravel-intersection': () => gravel(['W', 'S', 'E'], 5),
  'gravel-crossroad': () => gravel(['N', 'E', 'S', 'W'], 9),
  'gravel-end-round': () => gravel(['E'], 13),
  'gravel-join': gravelJoin,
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
  'sports-field': sportsField,
  'bus-stop': busStop,
  playground,
  fountain,
  monument,
  'radio-mast': radioMast,
  stadium,
  'tv-tower': tvTower,
  'botanic-garden': botanicGarden,
  'container-crane': containerCrane,
};

// Shared geometry for the separate scale study.
export { box, cylinder, group, prism, floodlight };
