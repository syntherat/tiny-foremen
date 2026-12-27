// Christmas in the cities (docs/christmas.md): fir trees with lights, snowmen, gifts, candy canes, what hangs on the
// lamp posts, the arches of light over the streets, and Santa's sleigh with its reindeer. Sizes are in road cells, as
// made.ts has them; `y` 0 is the ground, the front is +z. What shines has a glowing material: at night only that is
// drawn again, bright (client/city/modelShot.ts).
import * as THREE from 'three';
import { group, MADE } from './made.ts';

const RED = 0xd8283a, DEEP = 0xa81828, GOLD = 0xf2bd4b, WHITE = 0xf7fafd, FIR = [0x1f6b45, 0x268052, 0x2f945f], WOOD = 0x6e4630, SKIN = 0xf0bd96, BROWN = 0x8b5a36, DARK = 0x4a2f20, COAL = 0x2a2a30;
const BULBS = [0xff4a4a, 0xffc94d, 0x4fe08a, 0x62b8ff, 0xff8ad0], WARM = 0xffd98a;
const tau = Math.PI * 2;

export const plain = (color: number, metal = 0, rough = 0.8) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, side: THREE.DoubleSide });
export const lit = (color: number) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.4 });
export const put = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
export const ball = (r: number, color: number, x = 0, y = 0, z = 0, flat = 1, more = plain(color)) => { const o = put(new THREE.SphereGeometry(r, 14, 10), more, x, y, z); o.scale.y = flat; return o; };
export const bulb = (r: number, color: number, x: number, y: number, z: number) => put(new THREE.SphereGeometry(r, 8, 6), lit(color), x, y, z);
export const rod = (r0: number, r1: number, h: number, color: number, x = 0, y = 0, z = 0) => put(new THREE.CylinderGeometry(r1, r0, h, 12).translate(0, h / 2, 0), plain(color), x, y, z);
export const block = (w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0) => put(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), plain(color), x, y, z);
export const tube = (points: [number, number, number][], r: number, color: number, closed = false, steps = 40) => put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed), steps, r, 7, closed), plain(color));

export function star(r: number, y: number): THREE.Mesh {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = i / 10 * tau + Math.PI / 2, q = i % 2 ? r * 0.45 : r; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
  const o = put(new THREE.ExtrudeGeometry(s, { depth: r * 0.3, bevelEnabled: true, bevelSize: r * 0.08, bevelThickness: r * 0.08, bevelSegments: 1 }).translate(0, 0, -r * 0.15), lit(0xffd257), 0, y, 0);
  o.rotation.y = Math.PI / 4; // to the corner everybody looks from
  return o;
}

// One skirt of branches: its rim goes in and out, and the tips hang.
function skirt(r: number, y: number, h: number, points: number, color: number, spin: number, from = 0): THREE.Mesh {
  const at: number[] = [], index: number[] = [], rows = 5, n = points * 2;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) {
    const k = from + (1 - from) * j / rows, a = i / n * tau + spin, tip = i % 2 ? 1 : 1 - 0.24 * k * k, q = r * k * tip;
    at.push(Math.cos(a) * q, y + h * (1 - k ** 0.8) - (i % 2 ? h * 0.13 * k ** 3 : 0), Math.sin(a) * q);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const p = j * (n + 1) + i, q = p + n + 1; index.push(p, p + 1, q, p + 1, q + 1, q); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(index); g.computeVertexNormals();
  return put(g, plain(color));
}

// A fir this high, with snow on its branches, balls, a spiral of lights and a star.
function fir(high: number, { layers = 5, balls = 14, lights = 30, topped = true, wide = 0.33 } = {}): THREE.Group {
  const g = new THREE.Group(), trunk = high * 0.1, body = high - trunk, points = 9 + layers;
  g.add(rod(high * 0.035, high * 0.03, trunk * 1.6, WOOD));
  const reach = (y: number) => Math.max(0, 1 - (y - trunk) / body) ** 0.92 * high * wide; // how far out the branches are up there
  for (let i = 0; i < layers; i++) {
    const k = i / layers, y = trunk + body * k * 0.88, r = reach(y), h = body * (1.55 - k * 0.45) / layers;
    // Dark boughs below, light ones over them, and snow only on their tips.
    g.add(skirt(r, y, h, points + 3, FIR[0]!, i * 0.7), skirt(r * 0.94, y + h * 0.07, h * 0.98, points, FIR[1 + i % 2]!, i * 0.7 + 0.2), skirt(r * 0.95, y + h * 0.115, h * 0.96, points, WHITE, i * 0.7 + 0.2, 0.8));
  }
  const spot = (t: number, turns: number, out: number): [number, number, number] => { const y = trunk + body * (0.05 + 0.8 * t), a = t * turns * tau, r = reach(y) * out; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  const turns = layers * 0.62; // a golden garland wound round it
  g.add(tube(Array.from({ length: layers * 9 }, (_, i, { length } = { length: layers * 9 }) => { const [x, y, z] = spot(i / (length - 1), turns, 0.93); return [x, y - (i % 3 ? 0.012 : 0) * high, z] as [number, number, number]; }), high * 0.0065, GOLD, false, layers * 26));
  for (let i = 0; i < balls; i++) { const [x, y, z] = spot((i + 0.5) / balls, 3.7, 0.95); g.add(rod(high * 0.006, high * 0.006, high * 0.01, GOLD, x, y + high * 0.021, z), ball(high * 0.022, [RED, GOLD, 0x3f7fd0, WHITE][i % 4]!, x, y, z, 1, plain([RED, GOLD, 0x3f7fd0, WHITE][i % 4]!, 0.25, 0.3))); }
  for (let i = 0; i < lights; i++) { const [x, y, z] = spot((i / lights) ** 1.12, layers + 1.5, 0.97); g.add(bulb(high * (0.01 + 0.012 / Math.max(1, high * 2)), BULBS[i % BULBS.length]!, x, y, z)); }
  if (topped) g.add(star(high * 0.075, high * 1.025));
  return g;
}

function bow(size: number, color = RED): THREE.Group {
  const g = new THREE.Group();
  for (const d of [-1, 1]) { const o = put(new THREE.TorusGeometry(size * 0.3, size * 0.13, 6, 14), plain(color), d * size * 0.42, size * 0.1, 0); o.scale.set(1.25, 0.8, 1.3); o.rotation.z = d * 0.45; g.add(o); const t = block(size * 0.24, size * 0.8, size * 0.08, color, d * size * 0.26, -size * 0.85, 0); t.rotation.z = d * 0.32; g.add(t); }
  g.add(ball(size * 0.22, DEEP, 0, 0, size * 0.1));
  return g;
}
function gift(w: number, h: number, d: number, color: number, ribbon: number, x: number, z: number, turn = 0, y = 0): THREE.Group {
  const g = group(block(w, h, d, color), block(w * 1.03, h * 1.02, d * 0.16, ribbon), block(w * 0.16, h * 1.02, d * 1.03, ribbon), block(w * 1.06, h * 0.12, d * 1.06, color, 0, h * 0.9)), b = bow(w * 0.42, ribbon);
  b.position.y = h * 1.12; g.add(b); if (w > 0.05) for (const s of [-1, 1]) for (const t of [-1, 1]) for (const y of [0.28, 0.66]) g.add(ball(w * 0.05, ribbon, s * w * 0.3, h * y, t * d * 0.5, 1), ball(w * 0.05, ribbon, t * w * 0.5, h * y, s * d * 0.3, 1)); g.position.set(x, y, z); g.rotation.y = turn;
  return g;
}
const COLOURS: [number, number][] = [[RED, GOLD], [0x2f8f5b, RED], [0x3f7fd0, WHITE], [GOLD, RED], [WHITE, RED], [0x8a4fb5, GOLD]];
function gifts(n: number, from: number, to: number, size: number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) { const a = i / n * tau + 0.3, r = from + (to - from) * (i * 0.618 % 1), s = size * (0.75 + 0.5 * (i * 0.37 % 1)), [c, b] = COLOURS[i % COLOURS.length]!; g.add(gift(s, s * (0.6 + 0.5 * (i * 0.71 % 1)), s, c, b, Math.cos(a) * r, Math.sin(a) * r, a * 2)); }
  return g;
}

// Round its step: low red posts with gold tops, a rope from one to the next, and a lamp on every other one.
function ring(high: number): THREE.Group {
  const g = new THREE.Group(), n = high > 2 ? 14 : 10, r = high * 0.262, spot = (i: number) => [Math.cos(i / n * tau) * r, Math.sin(i / n * tau) * r] as const;
  for (let i = 0; i < n; i++) {
    const [x, z] = spot(i), [mx, mz] = spot(i + 0.5), [bx, bz] = spot(i + 1); g.add(rod(0.012, 0.01, 0.12, RED, x, 0.05, z), i % 2 ? ball(0.017, GOLD, x, 0.18, z) : bulb(0.02, WARM, x, 0.182, z));
    g.add(tube([[x, 0.155, z], [mx, 0.115, mz], [bx, 0.155, bz]], 0.005, GOLD, false, 8));
  }
  return g;
}
// The tree of a city, or of a square: on a round step with snow, gifts all round.
const cityTree = (high: number) => group(ring(high),rod(high * 0.27, high * 0.25, 0.05, 0xb9bec8), rod(high * 0.25, high * 0.235, 0.075, WHITE), (() => { const t = fir(high, { layers: 8, balls: 46, lights: 120, wide: 0.27 }); t.position.y = 0.06; return t; })(), (() => { const p = gifts(14, high * 0.17, high * 0.22, high * 0.055); p.position.y = 0.075; p.userData.lift = p.userData.last = true; return p; })());

const snowman = () => group(snowBody(RED), rod(0.056, 0.056, 0.008, COAL, 0, 0.3), rod(0.034, 0.038, 0.062, COAL, 0, 0.305), rod(0.0366, 0.0366, 0.015, RED, 0, 0.31), ball(0.008, 0xe03a3a, 0.01, 0.322, 0.036), ball(0.012, FIR[2]!, -0.008, 0.32, 0.034, 0.5), ball(0.012, FIR[2]!, 0.026, 0.326, 0.03, 0.5), broom());
const broom = () => { const g = group(rod(0.005, 0.005, 0.3, WOOD), put(new THREE.ConeGeometry(0.032, 0.075, 9), plain(0xd9ab5b), 0, 0.31, 0), rod(0.016, 0.016, 0.012, RED, 0, 0.33)); g.position.set(0.135, 0.01, 0.02); g.rotation.z = -0.06; return g; };
// One without a hat.
export function snowBody(scarfed: number): THREE.Group {
  const g = group(ball(0.13, WHITE, 0, 0, 0, 0.16), ball(0.085, WHITE, 0, 0.07, 0, 0.9), ball(0.062, WHITE, 0, 0.18, 0), ball(0.045, WHITE, 0, 0.265, 0));
  for (const y of [0.15, 0.18, 0.21]) g.add(ball(0.007, COAL, 0, y, 0.06));
  for (const x of [-0.016, 0.016]) g.add(ball(0.007, COAL, x, 0.275, 0.042), ball(0.008, 0xf5b5ad, x * 1.75, 0.257, 0.034)); for (let i = 0; i < 5; i++) { const a = (i / 4 - 0.5) * 1.5; g.add(ball(0.0035, COAL, Math.sin(a) * 0.022, 0.252 - Math.cos(a) * 0.009, 0.043)); } // cheeks and a smile
  const nose = put(new THREE.ConeGeometry(0.009, 0.05, 8).rotateX(Math.PI / 2), plain(0xf08a35), 0, 0.262, 0.065); g.add(nose);
  const scarf = put(new THREE.TorusGeometry(0.043, 0.012, 8, 18).rotateX(Math.PI / 2), plain(scarfed), 0, 0.226, 0); g.add(scarf, block(0.024, 0.075, 0.01, scarfed, 0.03, 0.145, 0.055));
  for (const d of [-1, 1]) g.add(tube([[d * 0.05, 0.19, 0], [d * 0.1, 0.22, 0.01], [d * 0.13, 0.26, 0.01]], 0.005, WOOD, false, 6), tube([[d * 0.105, 0.225, 0.01], [d * 0.135, 0.225, 0.015]], 0.004, WOOD, false, 4));
  return g;
}

// A stick with a red band wound round it.
export function striped(high: number, r: number, turns: number, hook = 0, one = WHITE, two = RED): THREE.Group {
  const path: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, high * 0.5, 0), new THREE.Vector3(0, high, 0)];
  if (hook) for (let i = 1; i <= 8; i++) { const a = i / 8 * Math.PI * 1.08; path.push(new THREE.Vector3(hook - Math.cos(a) * hook, high + Math.sin(a) * hook, 0)); }
  // Its sides go round with the bands, so their edges are clean.
  const curve = new THREE.CatmullRomCurve3(path), rings = 72, round = 12, frames = curve.computeFrenetFrames(rings), g = new THREE.Group(), at: THREE.Vector3[] = [], parts: number[][] = [[], []];
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= round; j++) { const a = (j / round + i / rings * turns) * tau; at.push(curve.getPointAt(i / rings).addScaledVector(frames.normals[i]!, Math.cos(a) * r).addScaledVector(frames.binormals[i]!, Math.sin(a) * r)); }
  for (let i = 0; i < rings; i++) for (let j = 0; j < round; j++) { const p = i * (round + 1) + j, q = p + round + 1; parts[j < round / 2 ? 0 : 1]!.push(p, q, p + 1, p + 1, q, q + 1); }
  parts.forEach((index, k) => { const q = new THREE.BufferGeometry().setFromPoints(at); q.setIndex(index); q.computeVertexNormals(); g.add(put(q, plain(k ? two : one, 0, 0.4))); });
  return g;
}
const canes = () => { const g = new THREE.Group(); for (const d of [-1, 1]) { const c = striped(0.2, 0.014, 5, 0.04); c.rotation.set(0, d > 0 ? 0 : Math.PI, d * 0.12); c.position.x = d * 0.004; g.add(c); } const b = bow(0.06); b.position.set(0, 0.1, 0.02); g.add(b); return group(g, ball(0.075, WHITE, 0, 0, 0, 0.3)); };

function wreath(r: number, color = FIR[1]!): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 26; i++) { const a = i / 26 * tau, o = put(new THREE.ConeGeometry(r * 0.24, r * 0.5, 6), plain(i % 3 ? color : FIR[2]!), Math.cos(a) * r, Math.sin(a) * r, 0); o.rotation.z = a + (i % 2 ? 0.5 : -0.5); g.add(o); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * tau + 0.2; g.add(bulb(r * 0.13, i % 2 ? WARM : BULBS[0]!, Math.cos(a) * r, Math.sin(a) * r, r * 0.22)); }
  const b = bow(r * 0.62); b.position.set(0, -r * 0.95, r * 0.25); g.add(b);
  return g;
}

// Over the lamp post, which stays as it is: a red and white pole, a wreath to both sides.
const lampDress = () => { const pole = striped(0.44, 0.021, 7), g = group(pole); for (const d of [0, 1]) { const w = wreath(0.062); w.position.set(0, 0.36, d ? -0.03 : 0.03); w.rotation.y = d * Math.PI; g.add(w); } g.add(ball(0.05, WHITE, 0, 0, 0, 0.35)); return g; };

// A street's arch of light, across x: its two posts and what hangs between them are pictures of their own.
const HALF = 0.47, ARCH = 0.5;
const archPost = () => { const g = group(striped(ARCH, 0.017, 7), ball(0.05, WHITE, 0, 0, 0, 0.35), ball(0.03, GOLD, 0, ARCH + 0.012, 0)); return g; };
function archSpan(): THREE.Group {
  const g = new THREE.Group(), at = (t: number): [number, number, number] => [-HALF + 2 * HALF * t, ARCH + Math.sin(t * Math.PI) * 0.17, 0];
  g.add(tube([0, 0.25, 0.5, 0.75, 1].map(at), 0.015, FIR[1]!));
  for (let i = 1; i < 44; i++) { const [x, y] = at(i / 44), a = i * 2.4, o = put(new THREE.ConeGeometry(0.012, 0.042, 5), plain(FIR[i % 3]!), x, y + Math.cos(a) * 0.014, Math.sin(a) * 0.014); o.rotation.set(Math.sin(a) * 1.2, 0, i % 2 ? 1.2 : -1.2); g.add(o); } // its twigs
  for (const t of [0.09, 0.91]) { const b = bow(0.05); b.position.set(...at(t)); b.position.z = 0.022; g.add(b); }
  for (let i = 1; i < 16; i++) { const [x, y] = at(i / 16); g.add(bulb(0.017, i % 2 ? WARM : BULBS[Math.floor(i / 2) % 4]!, x, y + 0.004, 0.017)); }
  for (const [t, drop] of [[0.2, 0.07], [0.35, 0.1], [0.65, 0.1], [0.8, 0.07]] as const) { const [x, y] = at(t); for (let k = 1; k <= 3; k++) g.add(bulb(k > 2 ? 0.014 : 0.0085, 0xffe6ae, x, y - drop * k / 3, 0)); }
  const s = star(0.085, ARCH + 0.13); s.rotation.y = 0; g.add(s);
  return g;
}

const pots = () => { const t = fir(0.27, { layers: 4, balls: 7, lights: 16 }); t.position.y = 0.035; return group(rod(0.035, 0.045, 0.055, RED), rod(0.047, 0.047, 0.012, GOLD, 0, 0.045), t); };

// ---------- Santa ----------

function reindeer(leads: boolean, step: number): THREE.Group {
  const g = new THREE.Group(), body = ball(0.075, BROWN, 0, 0.21, 0); body.scale.set(0.78, 0.85, 1.65); g.add(body);
  const chest = ball(0.055, 0xa87148, 0, 0.215, 0.09); g.add(chest, tube([[0, 0.23, 0.1], [0, 0.29, 0.145], [0, 0.335, 0.165]], 0.03, BROWN, false, 8));
  const head = ball(0.04, BROWN, 0, 0.35, 0.195); head.scale.set(0.8, 0.85, 1.35); g.add(head, ball(0.022, 0xc99a6d, 0, 0.338, 0.24));
  g.add(leads ? bulb(0.016, 0xff3030, 0, 0.345, 0.262) : ball(0.011, COAL, 0, 0.345, 0.26));
  for (const d of [-1, 1]) {
    const ear = ball(0.016, BROWN, d * 0.04, 0.375, 0.17, 0.6); ear.scale.x = 1.7; g.add(ear, ball(0.006, COAL, d * 0.028, 0.36, 0.217));
    g.add(tube([[d * 0.014, 0.375, 0.18], [d * 0.05, 0.43, 0.155], [d * 0.075, 0.485, 0.17], [d * 0.06, 0.53, 0.19]], 0.0075, 0xd9b98a, false, 14));
    for (const [y, x] of [[0.43, 0.05], [0.475, 0.072]] as const) g.add(tube([[d * x, y, 0.16], [d * (x + 0.025), y + 0.035, 0.195]], 0.006, 0xd9b98a, false, 5));
    // The gallop: fore legs reach out as the hind ones push back.
    const fore = 0.09 * step, hind = -0.09 * step, side = d * 0.036;
    g.add(tube([[side, 0.19, 0.085], [side, 0.115, 0.13 + fore + d * 0.012], [side, 0.05, 0.1 + fore * 1.7 + d * 0.02]], 0.0125, BROWN, false, 8), ball(0.015, COAL, side, 0.045, 0.1 + fore * 1.7 + d * 0.02));
    g.add(tube([[side, 0.19, -0.085], [side, 0.125, -0.12 + hind], [side, 0.05, -0.1 + hind * 1.7 - d * 0.02]], 0.0135, BROWN, false, 8), ball(0.015, COAL, side, 0.045, -0.1 + hind * 1.7 - d * 0.02));
  }
  const strap = put(new THREE.TorusGeometry(0.063, 0.008, 8, 20), plain(RED), 0, 0.212, 0.045); strap.scale.y = 1.08; g.add(strap, ball(0.02, WHITE, 0, 0.225, -0.13));
  for (const a of [-0.9, -0.3, 0.3, 0.9]) g.add(ball(0.009, GOLD, Math.sin(a) * 0.064, 0.212 + Math.cos(a) * 0.069, 0.047));
  return g;
}

function sleigh(): THREE.Group {
  const g = new THREE.Group(), side = new THREE.Shape(); // its side, z along the bottom
  side.moveTo(-0.2, 0.07); side.lineTo(0.14, 0.07); side.bezierCurveTo(0.24, 0.08, 0.25, 0.19, 0.21, 0.24); side.bezierCurveTo(0.17, 0.27, 0.15, 0.2, 0.1, 0.17); side.bezierCurveTo(0.02, 0.14, -0.05, 0.15, -0.09, 0.22); side.bezierCurveTo(-0.13, 0.31, -0.2, 0.33, -0.25, 0.32); side.bezierCurveTo(-0.23, 0.22, -0.25, 0.12, -0.2, 0.07);
  const hull = put(new THREE.ExtrudeGeometry(side, { depth: 0.24, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 14 }).translate(0, 0, -0.12).rotateY(-Math.PI / 2), plain(RED, 0.05, 0.35)); g.add(hull);
  const rim: [number, number, number][] = side.getPoints(12).slice(10, 62).map(p => [0, p.y, p.x]);
  for (const d of [-1, 1]) {
    g.add(tube(rim.map(([, y, z]) => [d * 0.128, y, z] as [number, number, number]), 0.008, GOLD, false, 60));
    g.add(tube([[d * 0.1, 0.015, -0.27], [d * 0.1, 0.012, 0], [d * 0.1, 0.012, 0.2], [d * 0.1, 0.045, 0.3], [d * 0.1, 0.115, 0.32], [d * 0.1, 0.13, 0.275]], 0.0095, GOLD, false, 40));
    for (const z of [-0.14, 0.1]) g.add(rod(0.007, 0.007, 0.065, GOLD, d * 0.1, 0.012, z));
    const swirl = put(new THREE.TorusGeometry(0.034, 0.006, 6, 18, 5), plain(GOLD, 0.2, 0.35), d * 0.131, 0.13, 0.02); swirl.rotation.y = Math.PI / 2; g.add(swirl);
    for (let i = 0; i < 6; i++) g.add(bulb(0.0085, BULBS[i % 5]!, d * 0.134, 0.09, -0.17 + i * 0.062));
  }
  // The sack, full, and gifts round it.
  const sack = ball(0.12, 0x9a5b32, 0, 0.27, -0.15, 1.05); g.add(sack, put(new THREE.TorusGeometry(0.055, 0.016, 8, 18).rotateX(Math.PI / 2), plain(GOLD), 0, 0.385, -0.15), ball(0.062, 0x9a5b32, 0, 0.4, -0.15, 0.6));
  g.add(gift(0.075, 0.07, 0.075, 0x2f8f5b, GOLD, 0.03, -0.14, 0.5, 0.41), gift(0.06, 0.09, 0.06, 0x3f7fd0, WHITE, -0.045, -0.17, 0.2, 0.4), gift(0.07, 0.06, 0.07, GOLD, RED, 0.085, -0.22, 0.8, 0.3), gift(0.07, 0.065, 0.07, WHITE, RED, -0.085, -0.225, 0.3, 0.3), gift(0.055, 0.05, 0.055, 0x8a4fb5, GOLD, 0.0, -0.215, 1.1, 0.4));
  const bear = group(ball(0.03, 0xb98555, 0, 0, 0), ball(0.024, 0xb98555, 0, 0.042, 0.004), ball(0.009, 0xb98555, -0.018, 0.062, 0), ball(0.009, 0xb98555, 0.018, 0.062, 0), ball(0.01, 0xe6c9a0, 0, 0.038, 0.022)); bear.position.set(0.075, 0.35, -0.09); g.add(bear);
  return g;
}

function santa(wave: boolean): THREE.Group {
  const g = new THREE.Group(), belly = ball(0.072, RED, 0, 0.225, 0.02, 1.1); g.add(belly);
  const belt = put(new THREE.TorusGeometry(0.069, 0.012, 8, 24).rotateX(Math.PI / 2), plain(COAL), 0, 0.212, 0.02); g.add(belt, block(0.032, 0.028, 0.012, GOLD, 0, 0.198, 0.092), block(0.024, 0.1, 0.02, WHITE, 0, 0.225, 0.078));
  g.add(put(new THREE.TorusGeometry(0.035, 0.017, 8, 18).rotateX(Math.PI / 2), plain(WHITE), 0, 0.298, 0.02), ball(0.042, SKIN, 0, 0.335, 0.026));
  const beard = ball(0.04, WHITE, 0, 0.308, 0.05, 1.15); beard.scale.z = 0.75; g.add(beard, ball(0.017, WHITE, -0.016, 0.323, 0.07, 0.6), ball(0.017, WHITE, 0.016, 0.323, 0.07, 0.6), ball(0.0095, 0xe8896f, 0, 0.336, 0.071), ball(0.0055, COAL, -0.016, 0.348, 0.063), ball(0.0055, COAL, 0.016, 0.348, 0.063));
  g.add(put(new THREE.TorusGeometry(0.037, 0.013, 8, 20).rotateX(Math.PI / 2), plain(WHITE), 0, 0.363, 0.024), tube([[0, 0.365, 0.024], [0, 0.405, 0.012], [0.012, 0.425, -0.02], [0.028, 0.405, -0.052]], 0.019, RED, false, 14), put(new THREE.ConeGeometry(0.04, 0.05, 16), plain(RED), 0, 0.388, 0.021), ball(0.017, WHITE, 0.031, 0.397, -0.06));
  const arm = (d: number, hand: [number, number, number], elbow: [number, number, number]) => { g.add(tube([[d * 0.055, 0.272, 0.02], elbow, hand], 0.02, RED, false, 10), ball(0.0225, WHITE, ...hand), ball(0.018, 0x2b5a3c, hand[0], hand[1] + 0.012, hand[2] + 0.014)); };
  arm(-1, [-0.045, 0.24, 0.15], [-0.09, 0.225, 0.08]);
  if (wave) arm(1, [0.125, 0.385, 0.03], [0.115, 0.28, 0.02]); else arm(1, [0.045, 0.24, 0.15], [0.09, 0.225, 0.08]);
  for (const d of [-1, 1]) g.add(tube([[d * 0.03, 0.18, 0.03], [d * 0.034, 0.185, 0.1], [d * 0.034, 0.12, 0.13]], 0.024, RED, false, 8), ball(0.023, COAL, d * 0.034, 0.112, 0.14));
  return g;
}

const TEAM = 4, GAP = 0.42, AHEAD = 0.62; // pairs of reindeer, from one to the next, and from the sleigh to the first, in cells
// The whole train of them, the sleigh in the middle of its plot. step: -1 to 1 in the gallop.
function ride(step: number, wave: boolean): THREE.Group {
  const g = group(sleigh(), santa(wave));
  for (let i = 0; i < TEAM; i++) for (const d of [-1, 1]) {
    const r = reindeer(false, i % 2 ? -step : step), lift = Math.max(0, step * (i % 2 ? -1 : 1)) * 0.03; r.position.set(d * 0.085, 0.02 + i * 0.015 + lift, AHEAD + i * GAP); g.add(r);
  }
  const first = reindeer(true, step), z = AHEAD + TEAM * GAP; first.position.set(0, 0.02 + TEAM * 0.015, z); g.add(first);
  // The reins, from his hands to the first, and a shaft between the pairs.
  for (const d of [-1, 1]) g.add(tube([[d * 0.045, 0.24, 0.15], [d * 0.04, 0.27, 0.4], [d * 0.03, 0.3, AHEAD + 0.6], [d * 0.03, 0.34, z - 0.2], [d * 0.03, 0.385, z + 0.19]], 0.0045, DARK, false, 60));
  g.add(tube([[0, 0.13, 0.25], [0, 0.19, AHEAD], [0, 0.26, z]], 0.007, GOLD, false, 30));
  return g;
}

const CHRISTMAS = ['tree-grand', 'tree-town', 'fir', 'snowman', 'gifts', 'canes', 'pot', 'lamp', 'arch-post', 'arch-span'] as const;
Object.assign(MADE, {
  'xmas-tree-grand': () => cityTree(2.3), 'xmas-tree-town': () => cityTree(1.35), 'xmas-fir': () => fir(0.55, { layers: 5, balls: 12, lights: 30 }), 'xmas-snowman': snowman,
  'xmas-gifts': () => group(gift(0.11, 0.1, 0.11, RED, GOLD, 0, 0, 0.3), gift(0.085, 0.07, 0.085, 0x2f8f5b, WHITE, 0.1, 0.05, 0.9), gift(0.075, 0.11, 0.075, 0x3f7fd0, WHITE, -0.085, 0.06, 0.1), gift(0.07, 0.06, 0.07, GOLD, RED, 0.01, 0.01, 0.8, 0.115)),
  'xmas-canes': canes, 'xmas-pot': pots, 'xmas-lamp': lampDress, 'xmas-arch-post': archPost, 'xmas-arch-span': archSpan,
  ...Object.fromEntries([0, 1, 2, 3].flatMap(k => [false, true].map(w => [`xmas-santa-${k}${w ? '-wave' : ''}`, () => ride(Math.sin(k / 4 * tau + 0.6), w)]))),
});
