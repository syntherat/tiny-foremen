// The stadiums inside (docs/events.md): their pitch, their stands, and every seat in them. The models
// (scripts/render/stadiumModels.ts) are built from this and the audience sits by it, so they always fit.
// In road cells from the middle of the plot: x across, up, z to its front.
export type Bowl = {
  pitch: { w: number; d: number; up: number }; // always inside the lowest row
  rows: number; deep: number; rise: number; low: number; // of a row: how deep it is, how much higher than the one before; low: the first one's height
  tier?: { from: number; gap: number; up: number }; // from this row on it is the upper tier: so much further out, and higher
} & ({ shape: 'oval'; inner: number; wide: number; wave: number } | { shape: 'box' | 'sides'; x: number; z: number }); // inner: to the first row; wide: how much longer than broad; wave: how much its roof goes up and down; x, z: to the first row at the ends, and at the sides
export const BOWLS: Record<string, Bowl> = {
  grounds0: { shape: 'oval', inner: 2.68, wide: 1.12, wave: 0.24, rows: 19, deep: 0.078, rise: 0.074, low: 0.2, tier: { from: 10, gap: 0.1, up: 0.16 }, pitch: { w: 4.6, d: 2.7, up: 0.08 } },
  oval: { shape: 'oval', inner: 2.42, wide: 1.3, wave: 0.12, rows: 10, deep: 0.078, rise: 0.08, low: 0.2, pitch: { w: 4.6, d: 2.7, up: 0.08 } }, // where there is no room for the big one
  scaleStadium: { shape: 'box', x: 2.5, z: 1.5, rows: 14, deep: 0.077, rise: 0.064, low: 0.55, tier: { from: 7, gap: 0.1, up: 0.14 }, pitch: { w: 4.6, d: 2.7, up: 0.45 } },
  stands: { shape: 'sides', x: 2.85, z: 1.26, rows: 12, deep: 0.078, rise: 0.074, low: 0.16, pitch: { w: 4.7, d: 2.2, up: 0.08 } },
};
export const SECTORS = 16; // of an oval: between two of them a stairway
export const BLOCKS = 6; //    of a straight stand
export const APART = 0.075, STAIR = 0.13; // from seat to seat; a stairway's width

export type Seat = { x: number; up: number; z: number; face: number; row: number; round: number; away: boolean }; // face: where it looks, 0 to the front (+z), a quarter turn to +x; round: how far round the ground, 0 to 1; away: in the visitors' corner
// How high somebody's feet are in this row, and how far out it begins.
export const treadOf = (b: Bowl, row: number): number => b.low + row * b.rise + (b.tier && row >= b.tier.from ? b.tier.up : 0);
// Of an oval: how far out its stands end, and how high its roof is all the way round (at: an angle, 0 is its front): it goes up and down four times.
export const rimOf = (b: Bowl & { shape: 'oval' }): { out: number; high: (at: number) => number } => ({ out: b.inner + outOf(b, b.rows - 1) + b.deep, high: at => treadOf(b, b.rows - 1) + 0.25 + b.wave * (1 + Math.cos(4 * at)) });
export const outOf = (b: Bowl, row: number): number => row * b.deep + (b.tier && row >= b.tier.from ? b.tier.gap : 0);

const made = new Map<string, Seat[]>();
export function seatsOf(design: string): Seat[] {
  const had = made.get(design), b = BOWLS[design];
  if (had || !b) return had ?? [];
  const out: Seat[] = [], add = (x: number, z: number, row: number, face: number) => { const round = (Math.atan2(x, z) / Math.PI / 2 + 1) % 1; out.push({ x, up: treadOf(b, row), z, face, row, round, away: round > 0.63 && round < 0.74 }); };
  for (let row = 0; row < b.rows; row++) {
    const by = outOf(b, row) + 0.6 * b.deep; // the seat itself: towards the back of its row
    if (b.shape === 'oval') {
      const r = b.inner + by, half = Math.PI / SECTORS;
      for (let s = 0; s < SECTORS; s++) {
        // Evenly along the ellipse, from one stairway to the next.
        const from = s * half * 2, at = (a: number) => ({ x: Math.sin(a) * r * b.wide, z: Math.cos(a) * r }), steps = 60, sums = [0];
        for (let k = 1; k <= steps; k++) { const p = at(from + half * 2 * (k - 1) / steps), q = at(from + half * 2 * k / steps); sums.push(sums[k - 1]! + Math.hypot(q.x - p.x, q.z - p.z)); }
        const long = sums[steps]! - STAIR - APART, n = Math.floor(long / APART) + 1;
        for (let i = 0; i < n; i++) {
          const want = (STAIR + APART) / 2 + (long - (n - 1) * APART) / 2 + i * APART, k = sums.findIndex(v => v >= want), a = from + half * 2 * (k - (sums[k]! - want) / (sums[k]! - sums[k - 1]!)) / steps, { x, z } = at(a);
          add(x, z, row, Math.atan2(-x, -z));
        }
      }
      continue;
    }
    const line = (half: number, put: (u: number) => void) => { // blocks, with stairs between
      const block = half * 2 / BLOCKS, n = Math.floor((block - STAIR) / APART);
      for (let s = -BLOCKS / 2; s < BLOCKS / 2; s++) for (let i = 0; i < n; i++) put((s + 0.5) * block + (i - (n - 1) / 2) * APART);
    };
    for (const side of [-1, 1]) {
      line(b.shape === 'box' ? b.x + outOf(b, row) : b.x, u => add(u, side * (b.z + by), row, side > 0 ? Math.PI : 0));
      if (b.shape === 'box') line(b.z + outOf(b, row), u => add(side * (b.x + by), u, row, side > 0 ? -Math.PI / 2 : Math.PI / 2));
    }
  }
  made.set(design, out);
  return out;
}

// Spots all over the pitch, to know which of it can be seen from a side: a near stand hides some.
export const GRASS = { across: 24, deep: 16 };
export function grassOf(design: string): { x: number; up: number; z: number }[] {
  const { pitch: { w, d, up } } = BOWLS[design]!;
  return Array.from({ length: GRASS.across * GRASS.deep }, (_, i) => ({ x: ((i % GRASS.across + 0.5) / GRASS.across - 0.5) * w, up, z: ((Math.floor(i / GRASS.across) + 0.5) / GRASS.deep - 0.5) * d }));
}
export const grassAt = (design: string, x: number, z: number): number => {
  const { w, d } = BOWLS[design]!.pitch, i = Math.floor((x / w + 0.5) * GRASS.across), k = Math.floor((z / d + 0.5) * GRASS.deep);
  return i < 0 || k < 0 || i >= GRASS.across || k >= GRASS.deep ? -1 : k * GRASS.across + i;
};

// Which seats and which grass can be seen from a side, as the picture's manifest has it: four of them to a letter.
export const packSeen = (seen: boolean[]): string => Array.from({ length: Math.ceil(seen.length / 4) }, (_, i) => [0, 1, 2, 3].reduce((n, k) => n | (seen[i * 4 + k] ? 1 << k : 0), 0).toString(16)).join('');
export const seenAt = (packed: string, i: number): boolean => (parseInt(packed[i >> 2] ?? '0', 16) >> (i & 3) & 1) === 1;

// The big screen of a stadium that has one: its face, from the middle of the plot. It looks along x, at the pitch.
export const SCREENS: Record<string, { x: number; from: number; to: number; half: number }> = { stands: { x: -3.105, from: 0.62, to: 1.29, half: 0.68 } }; // from, to: how high; half: of how wide
