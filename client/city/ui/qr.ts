// A QR code of a text, as rows of dark and light (ISO/IEC 18004): bytes, the lowest correction ("L"), the smallest size it fits.
const EXTRA = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28]; // correction bytes in a block, sizes 1 to 20
const BLOCKS = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8];

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
];

// Bits a size has room for, beside its fixed patterns.
function room(v: number): number {
  const n = v > 1 ? Math.floor(v / 7) + 2 : 0;
  return (16 * v + 128) * v + 64 - (n ? (25 * n - 10) * n - 55 : 0) - (v >= 7 ? 36 : 0);
}

const times = (a: number, b: number): number => { let r = 0; for (let i = 7; i >= 0; i--) { r = (r << 1) ^ ((r >> 7) * 0x11d); if (b >> i & 1) r ^= a; } return r; };

// What is left of the data, divided by a polynomial with these many powers of 2 as roots.
function correction(data: number[], n: number): number[] {
  const by: number[] = Array.from({ length: n }, (_, i) => i === n - 1 ? 1 : 0);
  for (let i = 0, root = 1; i < n; i++, root = times(root, 2)) for (let k = 0; k < n; k++) by[k] = times(by[k]!, root) ^ (by[k + 1] ?? 0);
  const left = Array<number>(n).fill(0);
  for (const b of data) { const f = b ^ left.shift()!; left.push(0); for (let k = 0; k < n; k++) left[k]! ^= times(by[k]!, f); }
  return left;
}

export function qr(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1;
  const holds = () => Math.floor(room(v) / 8) - EXTRA[v - 1]! * BLOCKS[v - 1]!, wide = () => v < 10 ? 8 : 16;
  while (4 + wide() + bytes.length * 8 > holds() * 8) if (++v > EXTRA.length) throw new Error('too long for a QR code');

  // The text: "bytes follow", how many, they, the end, and filling.
  const bits: number[] = [], put = (value: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push(value >> i & 1); };
  put(4, 4); put(bytes.length, wide());
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, holds() * 8 - bits.length)); put(0, -bits.length & 7);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let fill = 0xec; data.length < holds(); fill ^= 0xec ^ 0x11) data.push(fill);

  // In blocks, the longer ones last, each with its correction; then a byte of each in turn.
  const n = BLOCKS[v - 1]!, all = Math.floor(room(v) / 8), short = Math.floor(all / n) - EXTRA[v - 1]!, few = n - all % n, blocks: number[][] = [], ends: number[][] = [];
  for (let i = 0, at = 0; i < n; i++) { const size = short + (i < few ? 0 : 1); blocks.push(data.slice(at, at += size)); ends.push(correction(blocks[i]!, EXTRA[v - 1]!)); }
  const mixed: number[] = [], mix = (from: number[][], most: number) => { for (let k = 0; k < most; k++) for (const b of from) if (k < b.length) mixed.push(b[k]!); };
  mix(blocks, short + 1); mix(ends, EXTRA[v - 1]!);

  // The fixed patterns. `own`: no data there.
  const size = v * 4 + 17, dark = Array.from({ length: size }, () => Array<boolean>(size).fill(false)), own = dark.map(r => r.map(() => false));
  const set = (x: number, y: number, on: boolean) => { if (x >= 0 && y >= 0 && x < size && y < size) { dark[y]![x] = on; own[y]![x] = true; } };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const far = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, far !== 2 && far !== 4); }
  if (v > 1) {
    const count = Math.floor(v / 7) + 2, step = Math.ceil((v * 4 + 4) / (count * 2 - 2)) * 2, at = [6];
    for (let i = count - 2; i >= 0; i--) at.push(size - 7 - i * step);
    for (const cy of at) for (const cx of at) if (!(cx === 6 && cy === 6) && !(cx === 6 && cy === size - 7) && !(cx === size - 7 && cy === 6)) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  }
  if (v >= 7) {
    let left = v;
    for (let i = 0; i < 12; i++) left = (left << 1) ^ ((left >> 11) * 0x1f25);
    for (let i = 0, is = v << 12 | left; i < 18; i++) { const a = size - 11 + i % 3, b = Math.floor(i / 3); set(a, b, !!(is >> i & 1)); set(b, a, !!(is >> i & 1)); }
  }
  const format = (mask: number) => {
    const what = 1 << 3 | mask; // 1: the lowest correction
    let left = what;
    for (let i = 0; i < 10; i++) left = (left << 1) ^ ((left >> 9) * 0x537);
    const is = (what << 10 | left) ^ 0x5412, bit = (i: number) => !!(is >> i & 1);
    for (let i = 0; i < 6; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0);

  // The data, two columns at a time from the right, up and down.
  let i = 0;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    const up = (right + 1 & 2) === 0;
    for (let k = 0; k < size; k++) for (const x of [right, right - 1]) {
      const y = up ? size - 1 - k : k;
      if (!own[y]![x]) { dark[y]![x] = !!((mixed[i >> 3] ?? 0) >> (7 - (i & 7)) & 1); i++; }
    }
  }

  // Of the eight masks, the one a camera reads most easily.
  const flip = (m: number) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!own[y]![x] && MASKS[m]!(x, y)) dark[y]![x] = !dark[y]![x]; };
  let best = 0, least = Infinity;
  for (let m = 0; m < 8; m++) { flip(m); format(m); const bad = trouble(dark); if (bad < least) { least = bad; best = m; } flip(m); }
  flip(best); format(best);
  return dark;
}

// Long runs, squares of one colour, what looks like a corner, and too much of either colour.
function trouble(dark: boolean[][]): number {
  const size = dark.length;
  let bad = 0, ink = 0;
  for (const at of [(a: number, b: number) => dark[a]![b]!, (a: number, b: number) => dark[b]![a]!]) for (let a = 0; a < size; a++) {
    let run = 0, line = '';
    for (let b = 0; b < size; b++) { run = b && at(a, b) === at(a, b - 1) ? run + 1 : 1; bad += run === 5 ? 3 : run > 5 ? 1 : 0; line += at(a, b) ? '1' : '0'; }
    for (const corner of ['10111010000', '00001011101']) for (let from = line.indexOf(corner); from >= 0; from = line.indexOf(corner, from + 1)) bad += 40;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (dark[y]![x]) ink++;
    if (x && y && dark[y]![x] === dark[y]![x - 1] && dark[y]![x] === dark[y - 1]![x] && dark[y]![x] === dark[y - 1]![x - 1]) bad += 3;
  }
  return bad + 10 * Math.floor(Math.abs(ink / size / size - 0.5) * 20);
}
