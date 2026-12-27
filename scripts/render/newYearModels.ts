// New Year in the cities (docs/christmas.md): the year in big golden numbers, balls of light, starbursts, balloons and
// party hats, in gold, silver and midnight blue. Each takes the place of something of Christmas (christmasModels.ts), in the same size.
import * as THREE from 'three';
import { ball, block, bulb, lit, plain, put, rod, snowBody, star, striped, tube } from './christmasModels.ts';
import { NUMBERS } from '../../shared/city/deco.ts';
import { letters } from './details.ts';
import { group, MADE } from './made.ts';

const GOLD = 0xe9b949, SILVER = 0xd5dde8, WHITE = 0xf7fafd, NIGHT = 0x23305e, STONE = 0xb9bec8;
const LIGHTS = [0xffd27a, 0xfff3d6, 0xffc04d, 0xcfe4ff];
const tau = Math.PI * 2, CORNER = Math.PI / 4; // to the corner everybody looks from
const shiny = (color: number) => plain(color, 0.35, 0.3), golden = () => { const m = lit(0xf0b83e); m.emissiveIntensity = 0.34; m.roughness = 0.25; m.userData.quiet = true; return m; }; // it shines at night, softly by day

// A firework that stands still: rays to all sides with a light at each end.
function burst(r: number, y: number, n = 34): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const up = 1 - 2 * (i + 0.5) / n, a = i * 2.39996, q = Math.sqrt(1 - up * up), long = r * (i % 3 ? 1 : 0.68), dir = new THREE.Vector3(Math.cos(a) * q, up, Math.sin(a) * q);
    const ray = put(new THREE.CylinderGeometry(r * 0.012, r * 0.03, long, 5).translate(0, long / 2, 0), lit(i % 3 ? 0xffcf70 : 0xe4eeff)); ray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); g.add(ray);
    g.add(bulb(r * (i % 3 ? 0.07 : 0.05), LIGHTS[i % 4]!, dir.x * long, dir.y * long, dir.z * long));
  }
  g.add(bulb(r * 0.13, 0xfff3d6, 0, 0, 0)); g.position.y = y;
  return g;
}

function digit(n: number, high: number): THREE.Group {
  const g = new THREE.Group();
  for (const line of NUMBERS[n]!.lines) {
    const at = line.map(([x, y]) => new THREE.Vector3((x - NUMBERS[n]!.wide / 2) * high, y * high, 0));
    let since = 0;
    for (let i = 1; i < at.length; i++) {
      const a = at[i - 1]!, b = at[i]!, d = b.clone().sub(a), long = d.length();
      const part = put(new THREE.CylinderGeometry(high * 0.068, high * 0.068, long, 10).translate(0, long / 2, 0), golden(), a.x, a.y, a.z); part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      g.add(part, put(new THREE.SphereGeometry(high * 0.068, 10, 8), golden(), b.x, b.y, b.z)); // rounded where they meet
      if (i === 1) g.add(put(new THREE.SphereGeometry(high * 0.068, 10, 8), golden(), a.x, a.y, a.z));
      for (; since < long; since += high * 0.082) g.add(bulb(high * 0.027, 0xfffaf0, a.x + d.x * since, a.y + d.y * since, high * 0.062));
      since -= long;
    }
  }
  return g;
}
// The year on a square: it looks to the corner everybody looks from, with starbursts over it.
function yearSign(year: number): THREE.Group {
  const HIGH = 0.72, STEP = 0.52, g = new THREE.Group(), all = String(year).split('').map(Number);
  g.add(block(STEP * 3.96, 0.16, 0.42, NIGHT), block(STEP * 4, 0.05, 0.46, WHITE, 0, 0.15), block(STEP * 4.06, 0.05, 0.5, GOLD));
  const words = new THREE.Group(); letters(words, 'HAPPY NEW YEAR', 0, 0.055, 0.212, 0.095, 0xffe2a0); words.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = lit(0xffe2a0); m.userData.quiet = true; } }); g.add(words); // on its foot, between two rows of lights
  for (let i = 0; i <= 26; i++) g.add(bulb(0.013, LIGHTS[i % 4]!, (i / 26 - 0.5) * STEP * 3.9, 0.176, 0.232));
  all.forEach((n, i) => { const d = digit(n, HIGH); d.position.set((i - (all.length - 1) / 2) * STEP, 0.27, 0); d.userData.lift = true; g.add(d); });
  for (const [x, up, r] of [[-0.85, 1.3, 0.23], [0, 1.62, 0.36], [0.85, 1.36, 0.25]] as const) { const b = burst(r, up, r > 0.3 ? 54 : 36); b.position.x = x; b.position.z = -0.1; b.userData.lift = true; g.add(rod(0.016, 0.012, up, SILVER, x, 0.1, -0.1), b); }
  g.rotation.y = CORNER; g.name = 'flat';
  return group(rod(1.02, 1, 0.04, STONE), g);
}

// Its little mirrors, each in one of four colours; some of them shine.
function mirrors(r: number, up: number): THREE.Group {
  const g = new THREE.Group(), all = new THREE.IcosahedronGeometry(r, 3).getAttribute('position').array, some: number[][] = [[], [], [], []];
  for (let i = 0; i < all.length; i += 9) some[(i / 9 * 7 + Math.floor(i / 63)) % 4]!.push(...Array.from(all.slice(i, i + 9)));
  some.forEach((at, i) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); q.computeVertexNormals(); g.add(put(q, i === 3 ? golden() : plain([SILVER, 0xf3dfa8, 0x9fb2d6][i]!, 0.45, 0.2), 0, up, 0)); });
  return g;
}
// A ball of light on a column, as it comes down at midnight.
function lightBall(): THREE.Group {
  const R = 0.21, UP = 1.02, g = group(rod(0.2, 0.18, 0.07, STONE), rod(0.18, 0.165, 0.03, WHITE, 0, 0.07), rod(0.035, 0.022, UP, NIGHT), mirrors(R, UP));
  for (let i = 0; i < 110; i++) { const up = 1 - 2 * (i + 0.5) / 110, a = i * 2.39996, q = Math.sqrt(1 - up * up); g.add(bulb(0.017, LIGHTS[i % 4]!, Math.cos(a) * q * R, UP + up * R, Math.sin(a) * q * R)); }
  for (let i = 0; i < 26; i++) { const t = i / 26, a = t * 5 * tau; g.add(bulb(0.011, LIGHTS[i % 2]!, Math.cos(a) * 0.038, 0.12 + t * (UP - 0.36), Math.sin(a) * 0.038)); }
  g.add(rod(0.05, 0.03, 0.05, GOLD, 0, UP + R - 0.015), star(0.09, UP + R + 0.13));
  return g;
}

function balloons(at: readonly (readonly [number, number, number, number])[], size: number): THREE.Group {
  const g = group(ball(size * 0.5, GOLD, 0, size * 0.2, 0, 0.6));
  for (const [x, y, z, color] of at) {
    const b = ball(size, color, x, y, z, 1.18, plain(color, 0.15, 0.25)); g.add(b, put(new THREE.ConeGeometry(size * 0.16, size * 0.2, 8), plain(color), x, y - size * 1.22, z), tube([[x, y - size * 1.2, z], [x * 0.5, y * 0.5, z * 0.5], [0, size * 0.3, 0]], 0.003, WHITE, false, 8));
    g.add(bulb(size * 0.13, 0xfff3d6, x + size * 0.5, y + size * 0.66, z + size * 0.7)); // the light in it
  }
  return g;
}
const bunch = () => balloons([[0, 0.5, 0, GOLD], [0.1, 0.4, 0.03, SILVER], [-0.09, 0.41, 0.05, NIGHT], [0.03, 0.36, -0.1, WHITE], [0.02, 0.33, 0.11, GOLD]], 0.066);

const hat = (r: number, high: number, color: number, band: number): THREE.Group => { const g = group(put(new THREE.ConeGeometry(r, high, 14).translate(0, high / 2, 0), plain(color))); for (const k of [0.12, 0.42, 0.68]) g.add(rod(r * (1 - k) * 1.05, r * (0.9 - k) * 1.05, high * 0.1, band, 0, high * k)); for (let i = 0; i < 12; i++) { const k = 0.27 + (i % 3) * 0.24, a = i * 2.4, q = r * (1 - k) * 1.02; g.add(ball(r * 0.09, band, Math.cos(a) * q, high * k, Math.sin(a) * q)); } g.add(bulb(r * 0.32, 0xffd27a, 0, high, 0)); return g; };
const partyMan = () => { const g = snowBody(GOLD), h = hat(0.036, 0.1, NIGHT, GOLD); h.position.y = 0.298; h.rotation.z = 0.12; g.add(h); return g; };
const hats = () => { const g = new THREE.Group(); for (const [x, z, r, h, c, b] of [[0, 0, 0.055, 0.17, NIGHT, GOLD], [0.11, 0.03, 0.042, 0.12, GOLD, WHITE], [-0.09, 0.06, 0.04, 0.11, SILVER, NIGHT]] as const) { const q = hat(r, h, c, b); q.position.set(x, 0, z); g.add(q); } return g; };
const wands = () => { const g = group(ball(0.06, WHITE, 0, 0, 0, 0.35)); for (const [d, high] of [[-1, 0.2], [1, 0.3]] as const) { const s = star(0.052, high + 0.035); s.position.x = d * 0.05; g.add(rod(0.007, 0.006, high, d < 0 ? SILVER : GOLD, d * 0.05), s); } return g; };
// A round little tree in a pot, white with frost and full of lights.
const pot = () => { const g = group(rod(0.035, 0.045, 0.06, NIGHT), rod(0.047, 0.047, 0.012, GOLD, 0, 0.05), rod(0.008, 0.008, 0.08, 0x6e4630, 0, 0.055), ball(0.066, 0xdfe8ea, 0, 0.18, 0)); for (let i = 0; i < 22; i++) { const up = 1 - 2 * (i + 0.5) / 22, a = i * 2.39996, q = Math.sqrt(1 - up * up); g.add(bulb(0.0085, LIGHTS[i % 4]!, Math.cos(a) * q * 0.068, 0.18 + up * 0.068, Math.sin(a) * q * 0.068)); } return g; };

const lampDress = () => { const g = group(striped(0.44, 0.021, 5, 0, NIGHT, GOLD), ball(0.05, WHITE, 0, 0, 0, 0.35)), b = burst(0.085, 0.37, 26); g.add(b); return g; };
const HALF = 0.47, ARCH = 0.5; // as Christmas has them
const archPost = () => group(striped(ARCH, 0.017, 5, 0, NIGHT, GOLD), ball(0.05, WHITE, 0, 0, 0, 0.35), ball(0.03, SILVER, 0, ARCH + 0.012, 0));
function archSpan(): THREE.Group {
  const g = new THREE.Group(), at = (t: number): [number, number, number] => [-HALF + 2 * HALF * t, ARCH + Math.sin(t * Math.PI) * 0.17, 0];
  g.add(tube([0, 0.25, 0.5, 0.75, 1].map(at), 0.014, GOLD));
  for (let i = 1; i < 20; i++) { const [x, y] = at(i / 20); g.add(bulb(0.013, LIGHTS[i % 4]!, x, y + 0.004, 0.014)); }
  for (const [t, drop] of [[0.18, 0.08], [0.34, 0.12], [0.66, 0.12], [0.82, 0.08]] as const) { const [x, y] = at(t), s = star(0.03, y - drop); s.rotation.y = 0; s.position.x = x; g.add(s, rod(0.002, 0.002, drop - 0.02, SILVER, x, y - drop + 0.02)); }
  g.add(burst(0.12, ARCH + 0.17, 30));
  return g;
}

Object.assign(MADE, {
  'newyear-tree-town': lightBall, 'newyear-fir': bunch, 'newyear-snowman': partyMan, 'newyear-gifts': hats, 'newyear-canes': wands, 'newyear-pot': pot, 'newyear-lamp': lampDress, 'newyear-arch-post': archPost, 'newyear-arch-span': archSpan,
  ...Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`newyear-tree-grand-${2026 + i}`, () => yearSign(2026 + i)])),
});
