// Where snow lies along a street (docs/weather.md): on its kerbs and the strip beside them, never on the lanes.
// Every street's picture paints those in colours of their own, so they are found by colour.
import { noise } from '../noise.ts';

const KERB = [194, 198, 228], STRIP = [87, 88, 100], RIM = [157, 135, 101]; // the rim: a gravel lane's
const NEAR = 9, REACH = 4, LEAST = 40; // how alike a colour must be; pixels it lies in from a rim; fewer pixels of rim are pebbles
const WHEELS = 4; // pixels from a lane where it gets less

// For each pixel how readily snow lies there, 0 to 255: less towards the lanes, where wheels throw it aside.
export function sidesOf(data: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const like = (i: number, c: number[]) => data[i * 4 + 3]! > 200 && c.every((v, k) => Math.abs(data[i * 4 + k]! - v) <= NEAR);
  const paved = new Uint8Array(w * h), rim = new Uint8Array(w * h);
  for (let i = 0; i < paved.length; i++) { if (like(i, KERB) || like(i, STRIP)) paved[i] = 1; else if (like(i, RIM)) rim[i] = 1; }
  // Painted lines are too thin to count: what is left is where a small cross fits.
  const on = new Uint8Array(w * h), cross = [0, 1, -1, w, -w];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (cross.every(d => paved[i + d])) for (const d of cross) on[i + d] = 1; }
  // A rim is a long line; from it the snow reaches a little way in.
  const seen = new Uint8Array(w * h);
  for (let start = 0; start < rim.length; start++) {
    if (!rim[start] || seen[start]) continue;
    const line = [start];
    seen[start] = 1;
    for (let n = 0; n < line.length; n++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = line[n]! % w + dx, y = Math.floor(line[n]! / w) + dy, j = y * w + x;
      if (x >= 0 && x < w && y >= 0 && y < h && rim[j] && !seen[j]) { seen[j] = 1; line.push(j); }
    }
    if (line.length < LEAST) continue;
    for (const i of line) for (let dy = -REACH; dy <= REACH; dy++) for (let dx = -REACH * 2; dx <= REACH * 2; dx++) {
      const x = i % w + dx, y = Math.floor(i / w) + dy, j = y * w + x;
      if (Math.abs(dx) / 2 + Math.abs(dy) <= REACH && x >= 0 && x < w && y >= 0 && y < h && data[j * 4 + 3]! > 200) on[j] = 1;
    }
  }
  const much = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!on[i]) continue;
    let lane = 0;
    for (let dy = -WHEELS; dy <= WHEELS; dy++) for (let dx = -WHEELS; dx <= WHEELS; dx++) {
      const j = i + dy * w + dx;
      if (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h && !on[j] && data[j * 4 + 3]! > 200) lane++;
    }
    much[i] = 255 - Math.min(200, Math.round(lane / (WHEELS * 2 + 1) ** 2 * 400));
  }
  return much;
}

// How deep it lies at a place in a street's cell, 0 to 1 each way: where a kerb runs on into the next cell every
// variant is the same, so patches cross from one to the next.
export function drift(u: number, v: number, variant: number): number {
  const at = (n: number, salt: number) => {
    const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), s = (t: number) => t * t * (3 - 2 * t), a = s(x - i), b = s(y - j);
    const node = (p: number, q: number) => {
      const i = ((p % n) + n) % n, j = ((q % n) + n) % n, corner = (k: number) => Math.min(k, n - k) <= n / 4 + 1;
      return noise(i, j, salt + ((i === 0 && corner(j)) || (j === 0 && corner(i)) ? 0 : 1 + variant));
    };
    return (node(i, j) * (1 - a) + node(i + 1, j) * a) * (1 - b) + (node(i, j + 1) * (1 - a) + node(i + 1, j + 1) * a) * b;
  };
  return at(4, 660) * 0.62 + at(10, 680) * 0.38;
}
