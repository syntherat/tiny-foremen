// The stadiums inside (docs/events.md): their pitch, their stands, and every seat in them. The models
// (scripts/render/stadiumModels.ts) are built from this and the audience sits by it, so they always fit.
// In road cells from the middle of the plot: x across, up, z to its front.
export type Bowl = {
  pitch: { w: number; d: number; up: number }; // always inside the lowest row
  rows: number; deep: number; rise: number; low: number; // of a row: how deep it is, how much higher than the one before; low: the first one's height
  tier?: { from: number; gap: number; up: number }; // from this row on it is the upper tier: so much further out, and higher
} & ({ shape: 'oval'; inner: number; wide: number; wave: number } | { shape: 'box' | 'sides' | 'lawn'; x: number; z: number } | Park); // inner: to the first row; wide: how much longer than broad; wave: how much its roof goes up and down; x, z: to the first row at the ends, and at the sides
// A ballpark: home plate in one corner (-x, -z), two straight stands along the foul lines with a bend behind home, and
// bleachers in a quarter circle round the outfield. x, z: the first row of the straight ones; to: where they end; bend: its radius
// at the first row; foul: from there to the foul line; fence: from home plate; bleachers: rows like the others', the first one that far behind the fence.
export type Park = { shape: 'park'; x: number; z: number; to: { x: number; z: number }; bend: number; foul: number; fence: number; bleachers: { rows: number; deep: number; rise: number; low: number; behind: number } };
export const FAIR = 'fair0'; // the festival ground (fair.ts): a field with no stands at all
export const FAIR_POLES: [x: number, z: number][] = [[-3.7, -2.75], [-1.25, -2.75], [1.25, -2.75], [3.7, -2.75], [3.7, 0], [3.7, 2.75], [1.25, 2.75], [-1.25, 2.75], [-3.7, 2.75], [-3.7, 0]]; // its strings of lights hang from these
export const BOWLS: Record<string, Bowl> = {
  [FAIR]: { shape: 'lawn', x: 3.9, z: 2.9, rows: 0, deep: 0.078, rise: 0.07, low: 0, pitch: { w: 7.7, d: 5.7, up: 0.02 } },
  ballpark0: { shape: 'park', x: -3.06, z: -2.59, to: { x: 3.7, z: 2.62 }, bend: 0.8, foul: 0.7, fence: 5, bleachers: { rows: 14, deep: 0.078, rise: 0.038, low: 0.24, behind: 0.06 },
    rows: 24, deep: 0.078, rise: 0.07, low: 0.16, tier: { from: 12, gap: -0.21, up: 0.28 }, pitch: { w: 6.3, d: 6.3, up: 0.06 } },
  football0: { shape: 'box', x: 2.5, z: 1.5, rows: 21, deep: 0.078, rise: 0.066, low: 0.18, tier: { from: 9, gap: 0.1, up: 0.14 }, pitch: { w: 4.6, d: 2.7, up: 0.08 } }, // for football only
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

// Of a ballpark: home plate, and the middle of the bend behind it.
export const homeOf = (b: Park): { x: number; z: number } => ({ x: b.x + b.foul, z: b.z + b.foul });
export const bendOf = (b: Park): { x: number; z: number } => ({ x: b.x + b.bend, z: b.z + b.bend });
export const YARD = 4.4 / 120; // in cells: an American football field with its end zones is as long as our pitch
// What is played where; anywhere else, football.
export const SPORTS: Record<string, 'baseball' | 'gridiron'> = { ballpark0: 'baseball', scaleStadium: 'gridiron' };
export const DIAMOND = 1.5; // from base to base, in cells
export const PARK = { blocks: [4, 3, 5], out: 7, aside: 0.05 } as const; // blocks of seats: along -x, in the bend, along -z, and in the outfield; and how far short of the foul lines those stop, in radians

function parkSeats(b: Bowl & Park): Omit<Seat, 'round' | 'away'>[] {
  const out: Omit<Seat, 'round' | 'away'>[] = [], c = bendOf(b), home = homeOf(b);
  // n blocks along a stretch this long, with stairs between: where each seat of a row is, 0 to 1.
  const along = (long: number, n: number, put: (u: number) => void) => { const block = long / n, k = Math.floor((block - STAIR) / APART); for (let s = 0; s < n; s++) for (let i = 0; i < k; i++) put(((s + 0.5) * block + (i - (k - 1) / 2) * APART) / long); };
  for (let row = 0; row < b.rows; row++) {
    const o = outOf(b, row) + 0.6 * b.deep, up = treadOf(b, row), r = b.bend + o;
    along(b.to.z - c.z, PARK.blocks[0], u => out.push({ x: b.x - o, z: b.to.z - u * (b.to.z - c.z), up, row, face: Math.PI / 2 }));
    along(r * Math.PI / 2, PARK.blocks[1], u => { const a = u * Math.PI / 2; out.push({ x: c.x - Math.cos(a) * r, z: c.z - Math.sin(a) * r, up, row, face: Math.atan2(Math.cos(a), Math.sin(a)) }); });
    along(b.to.x - c.x, PARK.blocks[2], u => out.push({ x: c.x + u * (b.to.x - c.x), z: b.z - o, up, row, face: 0 }));
  }
  const { bleachers: l } = b, turn = Math.PI / 2 - 2 * PARK.aside;
  for (let k = 0; k < l.rows; k++) {
    const r = b.fence + l.behind + (k + 0.6) * l.deep;
    along(r * turn, PARK.out, u => { const a = PARK.aside + u * turn; out.push({ x: home.x + Math.cos(a) * r, z: home.z + Math.sin(a) * r, up: l.low + k * l.rise, row: b.rows + k, face: Math.atan2(-Math.cos(a), -Math.sin(a)) }); });
  }
  return out;
}

const made = new Map<string, Seat[]>();
export function seatsOf(design: string): Seat[] {
  const had = made.get(design), b = BOWLS[design];
  if (had || !b) return had ?? [];
  const out: Seat[] = [], add = (x: number, z: number, row: number, face: number) => { const round = (Math.atan2(x, z) / Math.PI / 2 + 1) % 1; out.push({ x, up: treadOf(b, row), z, face, row, round, away: round > 0.63 && round < 0.74 }); };
  if (b.shape === 'park') { for (const { x, z, row, face, up } of parkSeats(b)) { add(x, z, row, face); out.at(-1)!.up = up; } made.set(design, out); return out; }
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
export const SCREENS: Record<string, { x: number; z: number; from: number; to: number; half: number }> = { ballpark0: { x: -3.44, z: 3.62, from: 0.85, to: 1.52, half: 0.68 }, football0: { x: -3.9, z: 0, from: 1.99, to: 2.66, half: 0.68 }, stands: { x: -3.105, z: 0, from: 0.62, to: 1.29, half: 0.68 } }; // from, to: how high; half: of how wide

// The outer edge of the roofs of the stadiums whose seats can be mistaken for a roof, and of the ballpark's far stand (stadiumModels.ts): where their lights hang at Christmas.
export type Spot = { x: number; up: number; z: number };
export function edgesOf(design: string): Spot[][] {
  const b = BOWLS[design];
  if (b?.shape === 'box' && design === 'football0') {
    const by = outOf(b, b.rows - 1) + b.deep + 0.2, up = treadOf(b, b.rows - 1) + 0.28;
    return [[[-1, 1], [1, 1], [1, -1], [-1, -1], [-1, 1]].map(([x, z]) => ({ x: x! * (b.x + by), up, z: z! * (b.z + by) }))];
  }
  const line = (x: number, z: number, up: number): Spot[][] => [-1, 1].map(s => (z ? [{ x: -x, up, z: s * z }, { x, up, z: s * z }] : [{ x: s * x, up, z: -2.35 }, { x: s * x, up, z: 2.35 }]));
  if (design === 'scaleStadium') return [...line(3.81, 2.85, 1.84), ...line(3.79, 0, 1.62)];
  if (design === 'stands') return line(3.01, 2.42, 1.44);
  if (b?.shape !== 'park') return [];
  const by = outOf(b, b.rows - 1) + b.deep + 0.1, up = treadOf(b, b.rows - 1) + 0.42, c = bendOf(b), home = homeOf(b), l = b.bleachers, r = b.fence + l.behind + l.rows * l.deep + 0.05, far = l.low + l.rows * l.rise + 0.08, STEPS = 24;
  const round = (at: (a: number) => Spot, from: number, to: number) => Array.from({ length: STEPS + 1 }, (_, i) => at(from + (to - from) * i / STEPS));
  return [
    [{ x: b.x - by, up, z: b.to.z + 0.06 }, ...round(a => ({ x: c.x - Math.cos(a) * (b.bend + by), up, z: c.z - Math.sin(a) * (b.bend + by) }), 0, Math.PI / 2), { x: b.to.x + 0.06, up, z: b.z - by }],
    round(a => ({ x: home.x + Math.cos(a) * r, up: far, z: home.z + Math.sin(a) * r }), PARK.aside, Math.PI / 2 - PARK.aside),
  ];
}
