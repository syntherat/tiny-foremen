// Where snow can lie in a building's picture (docs/weather.md): its roofs, at half the picture's size. Drawn from
// the 3D models by scripts/render-roofs.ts, and kept as the lengths of its runs, off and on in turn, in a short text.
export const HALF = 2; // this many times smaller than the picture
export type Roof = { x: number; y: number; w: number; h: number; on: Uint8Array }; // its box, in these small pixels

export function packRoof({ x, y, w, h, on }: Roof): string {
  const bytes: number[] = [], put = (n: number) => { for (; n > 127; n >>= 7) bytes.push(n & 127 | 128); bytes.push(n); };
  [x, y, w, h].forEach(put);
  for (let i = 0, is = 0; i < on.length; is ^= 1) { const from = i; while (i < on.length && on[i] === is) i++; put(i - from); }
  return btoa(String.fromCharCode(...bytes));
}

export function unpackRoof(text: string): Roof {
  const bytes = atob(text);
  let k = 0;
  const take = () => { let n = 0, by = 0, b; do { b = bytes.charCodeAt(k++); n |= (b & 127) << by; by += 7; } while (b > 127); return n; };
  const x = take(), y = take(), w = take(), h = take(), on = new Uint8Array(w * h);
  for (let i = 0, is = 0; i < on.length; is ^= 1) { const n = take(); if (is) on.fill(1, i, i + n); i += n; }
  return { x, y, w, h, on };
}

// The roofs in a picture drawn with them white and all else black: a small pixel counts if most of it is.
export function roofOf(data: Uint8ClampedArray, width: number, height: number, least = 30): Roof | undefined {
  const w = Math.floor(width / HALF), h = Math.floor(height / HALF), white = new Uint8Array(w * h);
  let left = w, right = 0, top = h, bottom = 0, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let j = 0; j < HALF; j++) for (let i = 0; i < HALF; i++) sum += data[((y * HALF + j) * width + x * HALF + i) * 4]!;
    if (sum >= 255 * HALF * HALF * 0.6) white[y * w + x] = 1;
  }
  // Ledges and rails are too thin to hold any: what is left is where a small cross fits.
  const all = new Uint8Array(w * h), cross = [0, 1, -1, w, -w];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (cross.every(d => white[i + d])) for (const d of cross) all[i + d] = 1; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!all[y * w + x]) continue;
    n++;
    left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
  }
  if (n < least) return undefined;
  const on = new Uint8Array((right - left) * (bottom - top));
  for (let y = top; y < bottom; y++) on.set(all.subarray(y * w + left, y * w + right), (y - top) * (right - left));
  return { x: left, y: top, w: right - left, h: bottom - top, on };
}
