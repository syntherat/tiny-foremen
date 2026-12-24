// Concerts, festivals and markets (docs/events.md): where the stage, the stalls and everybody on the ground are, what
// the band and the crowd do, and the lights. In a stadium, or on the festival ground outside (fair.ts). All from the
// clock and the seed, nothing is saved. In cells from the middle of the plot: x across, z to its front.
import { noise } from '../noise.ts';
import type { Show } from './audience.ts';
import type { BandId, CROWD_SHOWS } from './folk.ts';
import { BOWLS, FAIR, homeOf } from './stands.ts';

export const STAGE = { wide: 2, deep: 0.8, deck: 0.2, high: 1.2, walk: 0.5 } as const; // of a stage of size 1; walk: how far its walkway goes out into the crowd
// A stage: where its middle is, and which way it looks (1: to +x, 3: to -x). In its own measure, `size` cells: a to
// its side, f out from its middle. half, last: how far the crowd before it reaches to the sides, and out.
export type Place = { x: number; z: number; turn: 1 | 3; size: number; half: number; last: number };
export type Thing = { model: string; x: number; z: number; turn: number; size: number }; // turn: where its front is, quarter turns from +z
export type Area = [x0: number, z0: number, x1: number, z1: number]; // open ground, nothing in it: people walk straight across
export type Layout = { place?: Place; people: number; things: Thing[]; strollers: number; areas: Area[]; lamp: { x: number; z: number; r: number }; over?: string }; // people: how big they are, next to those in a stadium; lamp: what is lit after dark; over: what hangs above it all

export const onStage = ({ x, z, turn, size }: Place, a: number, f: number): { x: number; z: number } => turn === 1 ? { x: x + f * size, z: z - a * size } : { x: x - f * size, z: z + a * size };
export const facing = ({ turn }: Place): number => turn === 1 ? Math.PI / 2 : -Math.PI / 2; // 0 is to +z
const { sin, cos, abs, floor, PI, min, max } = Math, at = (v: number) => v - floor(v), smooth = (v: number) => { const k = min(1, max(0, v)); return k * k * (3 - 2 * k); };

// ---------- in a stadium ----------

const SMALL = 0.62, BACK = 4.1; // how big a stall is there, as people are drawn smaller too; and how far out they stand
const bowl = (x: number, z: number, turn: 1 | 3, half: number, far = BACK): Layout => {
  const place: Place = { x, z, turn, size: 1, half, last: far - 0.9 }, thing = (model: string, a: number, f: number, size = 1): Thing => ({ model, ...onStage(place, a, f), turn: turn + 2, size });
  const [p, q] = [onStage(place, -half + 0.05, far - 0.84), onStage(place, half - 0.05, far - 0.32)];
  return {
    place, people: 1, things: [thing('concert-desk', 0, 2.1), thing('stall-drinks', -0.62, far, SMALL), thing('stall-grill', 0, far, SMALL), thing('stall-drinks', 0.62, far, SMALL)],
    strollers: 46, areas: [[min(p.x, q.x), min(p.z, q.z), max(p.x, q.x), max(p.z, q.z)]], lamp: { ...onStage(place, 0, 0.45), r: 1.9 },
  };
};
const BOWL_LAYOUTS: Record<string, Layout> = {
  grounds0: bowl(-1.95, 0, 1, 1.2), oval: bowl(-1.95, 0, 1, 1.2), stands: bowl(-1.95, 0, 1, 0.98),
  scaleStadium: bowl(-1.5, 0, 1, 1.2, 3.65), // before the goalposts
  ballpark0: bowl(1.3, -0.4, 3, 1.3, 3.1), // in the outfield, looking at home plate
};
export const CONCERTS = Object.keys(BOWL_LAYOUTS);

// ---------- on the festival ground: 8 x 6, its gate in the middle of the front ----------

const OUT = 2.05, STALL = 1.12, STALLS = ['stall-fruit', 'stall-flowers', 'stall-bread', 'stall-grill', 'stall-greens', 'stall-pots', 'stall-drinks', 'stall-sweets'], FOOD = ['stall-grill', 'stall-drinks', 'stall-bread', 'stall-sweets'];
const row = (from: number, n: number, z: number, turn: number, kinds: string[], skip: (x: number) => boolean = () => false, step = 0.68): Thing[] => Array.from({ length: n }, (_, i) => ({ model: kinds[(i * 3 + turn) % kinds.length]!, x: from + i * step, z, turn, size: STALL })).filter(t => !skip(t.x));
const gate = (x: number) => abs(x) < 0.75, table = (x: number, z: number): Thing => ({ model: 'fair-table', x, z, turn: 0, size: 1 });
const loos: Thing = { model: 'fair-loos', x: -3.35, z: 2.45, turn: 1, size: 1 };
const FAIR_LAYOUTS = {
  // The big one: a stage at one end, a crowd before it, stalls and tables at the other.
  concert: { place: { x: -3, z: 0, turn: 1, size: 1.8, half: 1.15, last: 2.6 }, people: OUT, things: [{ model: 'concert-desk', x: 0.75, z: 0, turn: 3, size: 1.6 }, ...[-2.2, -1.5, -0.8, 0.8, 1.5, 2.2].map((z, i): Thing => ({ model: FOOD[i % 4]!, x: 3.6, z, turn: 3, size: STALL })), loos], strollers: 80, areas: [[1.9, -2.5, 3.15, 2.5], [1.9, -2.5, 3.15, 2.5], [-1.6, 2.35, 1.8, 2.75], [-1.6, -2.75, 1.8, -2.35]], lamp: { x: -1.5, z: 0, r: 4.2 }, over: 'fair-lights' },
  // Stalls all round, a smaller stage, and in the middle an open lawn to walk about on.
  festival: { place: { x: -3.2, z: 0, turn: 1, size: 1.4, half: 1.2, last: 1.65 }, people: OUT, things: [...row(-1.35, 8, -2.6, 0, STALLS), ...row(-2.05, 9, 2.55, 2, STALLS, gate), ...[-1.35, 0, 1.35].map(z => table(3.35, z))], strollers: 130, areas: [[-0.75, -2.1, 2.7, 2.05]], lamp: { x: -0.4, z: 0, r: 4.9 }, over: 'fair-lights-across' },
  // Two lanes between four rows of stalls.
  market: { people: OUT, things: [...row(-3.05, 10, -2.6, 0, STALLS), ...row(-3.05, 10, 2.55, 2, STALLS, gate), ...row(-2.4, 8, -0.2, 2, STALLS), ...row(-2.4, 8, 0.2, 0, STALLS)], strollers: 120, areas: [[-3.3, -2.05, 3.3, -0.75], [-3.3, 0.75, 3.3, 2]], lamp: { x: 0, z: 0, r: 5 }, over: 'fair-lights-across' },
  // An evening out: food along the edges, tables in the middle.
  food: { people: OUT, things: [...row(-3.05, 10, -2.6, 0, FOOD), ...row(-3.05, 10, 2.55, 2, FOOD, gate), ...[-2.4, -1.2, 0, 1.2, 2.4].map(x => table(x, 0))], strollers: 110, areas: [[-3.3, -2.05, 3.3, -0.55], [-3.3, 0.55, 3.3, 2]], lamp: { x: 0, z: 0, r: 5 }, over: 'fair-lights-across' },
  // The great tree, with stalls round it.
  winter: { people: OUT, things: [...row(-3.05, 10, -2.6, 0, STALLS), ...row(-3.05, 10, 2.55, 2, STALLS, gate), { model: 'fair-tree', x: 0, z: 0, turn: 0, size: 1 }, ...[-2.6, -1.9, 1.9, 2.6].flatMap((x): Thing[] => [{ model: 'stall-sweets', x, z: -0.2, turn: 2, size: STALL }, { model: 'stall-drinks', x, z: 0.2, turn: 0, size: STALL }])], strollers: 120, areas: [[-3.3, -2.05, 3.3, -0.75], [-3.3, 0.75, 3.3, 2]], lamp: { x: 0, z: 0, r: 5 }, over: 'fair-lights-across' },
} satisfies Record<string, Layout>;
export type FairKind = keyof typeof FAIR_LAYOUTS;

const EVEN = new Set(['grounds0', 'oval', 'scaleStadium', FAIR]); // the same from both ends, so the stage can stand at either
const across = (l: Layout): Layout => ({
  ...l, things: l.things.map(t => ({ ...t, x: -t.x, z: -t.z, turn: t.turn + 2 })), areas: l.areas.map(([a, b, c, d]) => [-c, -d, -a, -b]), lamp: { ...l.lamp, x: -l.lamp.x, z: -l.lamp.z },
  ...(l.place ? { place: { ...l.place, x: -l.place.x, z: -l.place.z, turn: l.place.turn === 1 ? 3 as const : 1 as const } } : {}),
});
const laid = new Map<string, Layout>();
// How it all stands in this place, seen from the side it shows when nobody has turned the city: a stage looks towards you where it can.
export function layoutIn(design: string, side: number, kind: FairKind = 'concert'): Layout | undefined {
  const l: Layout | undefined = design === FAIR ? FAIR_LAYOUTS[kind] : BOWL_LAYOUTS[design], other = !!l?.place && EVEN.has(design) && (side === 1 || side === 2), key = [design, kind, other].join();
  if (!l) return undefined;
  if (!laid.has(key)) laid.set(key, other ? turnedRound(l, design) : l);
  return laid.get(key);
}
// The gate of the festival ground stays where it is: what would stand in it goes to the other side.
const turnedRound = (l: Layout, design: string): Layout => { const o = across(l); return design === FAIR ? { ...o, things: o.things.map(t => t.z > 2 && gate(t.x) ? { ...t, z: -2.6, turn: 0 } : t) } : o; };

// Can somebody in this seat see the band? Those behind the stage stay closed: the audience is an arc, wider than half a circle.
const ARC = 0.27; // how far behind the line of the stage it reaches, for each cell to its side
export const seesStage = ({ x, z, turn }: Place, seat: { x: number; z: number }): boolean => { const f = turn === 1 ? seat.x - x : x - seat.x; return f > -ARC * abs(seat.z - z); };

// ---------- who stands before the stage ----------

const APART = 0.082, BAR = 0.16; // from one to the next, from the stage to the first
export type Stander = { x: number; z: number; near: number }; // near: 1 at the stage, 0 at the back
const stood = new WeakMap<Layout, Stander[]>();
export function standersOf(l: Layout): Stander[] {
  const had = stood.get(l), p = l.place, out: Stander[] = [];
  if (had || !p) return had ?? [];
  const apart = APART * max(1, l.people / p.size), first = STAGE.deep / 2 + BAR, rows = floor((p.last - first) / apart), wide = floor(p.half * 2 / apart), desk = l.things.find(t => t.model === 'concert-desk');
  for (let r = 0; r <= rows; r++) for (let i = 0; i <= wide; i++) {
    const n = r * 100 + i, near = 1 - r / rows, a = (i - wide / 2 + (r % 2) / 2 - 0.25 + (noise(n, 1, 760) - 0.5) * 0.5) * apart, f = first + (r + (noise(n, 2, 760) - 0.5) * 0.5) * apart, spot = onStage(p, a, f);
    if (abs(a) > p.half || abs(a) < 0.22 && f < STAGE.deep / 2 + STAGE.walk + 0.12 || desk && max(abs(spot.x - desk.x), abs(spot.z - desk.z)) < 0.24 * desk.size) continue; // the walkway, the desk
    if (noise(n, 3, 760) < 0.3 * (1 - near) ** 2) continue; // looser at the back
    out.push({ ...spot, near });
  }
  stood.set(l, out);
  return out;
}
export const cameToo = (i: number, s: Show): boolean => noise(i, s.seed, 761) < 0.98 * (s.kind === 'fair' && s.fair !== 'concert' ? min(1, s.here * 5) : s.here); // they fill it one by one; at a market people come and go, so a fifth of them at once is full

// ---------- the songs ----------

export type Move = { show: keyof typeof CROWD_SHOWS; t: number; jump: number };
const SONG = 200, GAP = 13, PART = 34; // seconds: a song, the roar after it, a verse or a chorus
export type Groove = { on: boolean; roar: boolean; loud: number; slow: boolean; beat: number; n: number }; // loud: 0 in a verse, 1 in a chorus; beat: 0 to 1, how high they are in a jump; n: which song
export function grooveAt(t: number, s: Pick<Show, 'length' | 'seed'>): Groove {
  const n = floor(t / (SONG + GAP)), u = t - n * (SONG + GAP), on = t >= 0 && t < s.length * 60, part = u / PART, k = floor(part), chorus = k % 2 === 1, slow = noise(n, s.seed, 762) < 0.25;
  return { on, roar: on && u >= SONG, loud: on && u < SONG && chorus ? smooth((part - k) * 8) * smooth((min(k + 1, SONG / PART) - part) * 8) : 0, slow, beat: abs(sin(t * PI * (slow ? 0.55 : 1.15))), n };
}
export function standing(i: number, near: number, t: number, g: Groove): Move {
  const own = noise(i, 4, 760), turn = noise(i, floor(t / 6 + own), 763), go = (show: Move['show'], pace: number, jump: number): Move => ({ show, t: at(t * pace + own * 0.25), jump }), still: Move = { show: 'stand', t: 0, jump: 0 };
  if (!g.on) return turn < 0.08 ? go('fist', 0.8, 0) : still;
  if (g.roar) return turn < 0.75 ? go('cheer', 1.4, 0.3 * abs(sin((t + own) * 4))) : go('fist', 1.4, 0);
  if (g.slow) return turn < 0.2 + 0.4 * g.loud ? go('cheer', 0.4, 0) : turn < 0.75 ? go('dance', 0.4, 0) : still; // arms up, swaying
  const wild = 0.25 + 0.55 * g.loud + 0.2 * near; // the most at the front, in a chorus
  if (turn < wild * 0.55) return go('cheer', 1.15, g.beat * (0.35 + 0.65 * g.loud));
  if (turn < wild * 0.85) return go('fist', 1.15, g.beat * (0.2 + 0.6 * g.loud));
  return turn < 0.9 ? go('dance', 1.15, g.beat * 0.25) : still;
}

// ---------- who strolls about, and who sells ----------

const LEG = 11, STEP = 0.16; // seconds from one spot to the next, and cells a second
export type Stroll = { x: number; z: number; way: { x: number; z: number }; walks: boolean; t: number };
type Spot = { x: number; z: number; way?: { x: number; z: number } };
const toward = (turn: number) => ({ x: [0, 1, 0, -1][(turn % 4 + 4) % 4]!, z: [1, 0, -1, 0][(turn % 4 + 4) % 4]! }), isStall = (t: Thing) => t.model.startsWith('stall');
const fronts = new WeakMap<Layout, Spot[][]>(); // for each area, where you stand to buy something there
export function strollAt(i: number, t: number, l: Layout): Stroll {
  let stops = fronts.get(l);
  if (!stops) fronts.set(l, stops = l.areas.map(([x0, z0, x1, z1]) => l.things.filter(isStall).flatMap(s => { const w = toward(s.turn), x = max(x0, min(x1, s.x + w.x * 0.46 * s.size)), z = max(z0, min(z1, s.z + w.z * 0.46 * s.size)); return (x - s.x) * w.x + (z - s.z) * w.z > 0 && Math.hypot(x - s.x, z - s.z) < 0.75 * s.size ? [{ x, z, way: { x: -w.x, z: -w.z } }] : []; })));
  const area = l.areas[i % l.areas.length]!, near = stops[i % l.areas.length]!, own = noise(i, 1, 764) * LEG, n = floor((t + own) / LEG), u = t + own - n * LEG, wide = (p: Spot): Spot => ({ ...p, x: max(area[0], min(area[2], p.x)), z: max(area[1], min(area[3], p.z)) });
  const spot = (k: number): Spot => near.length && noise(k, i, 765) < 0.45 ? (s => wide({ ...s, x: s.x + (noise(k, i, 767) - 0.5) * 0.3 * abs(s.way!.z), z: s.z + (noise(k, i, 767) - 0.5) * 0.3 * abs(s.way!.x) }))(near[floor(noise(k, i, 766) * near.length)]!) : { x: area[0] + (area[2] - area[0]) * noise(k, i, 766), z: area[1] + (area[3] - area[1]) * noise(k, i, 768) };
  let from = spot(n), to = spot(n + 1);
  const long = Math.hypot(to.x - from.x, to.z - from.z), lasts = min(LEG - 1, long / (STEP * l.people)), k = lasts ? min(1, u / lasts) : 1, walks = u < lasts;
  return { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k, way: walks ? { x: to.x - from.x, z: to.z - from.z } : to.way ?? { x: noise(n, i, 771) - 0.5, z: noise(n, i, 772) - 0.5 }, walks, t: at(t * 1.1 + own) };
}
// Behind every counter somebody sells.
export const sellersOf = (l: Layout): Spot[] => l.things.filter(isStall).map(s => { const way = toward(s.turn); return { x: s.x - way.x * 0.07 * s.size, z: s.z - way.z * 0.07 * s.size, way }; });

// ---------- the band ----------

export type Musician = { who: BandId; a: number; f: number; up: number; show: 'play' | 'stand' | 'walk'; way: { a: number; f: number }; t: number };
const SPOTS: Record<BandId, { a: number; f: number; up: number }> = { singer: { a: 0, f: 0.2, up: 0 }, guitar: { a: -0.42, f: 0.14, up: 0 }, bass: { a: 0.42, f: 0.14, up: 0 }, drummer: { a: 0, f: -0.18, up: 0.06 }, keys: { a: 0.68, f: -0.03, up: 0 } };
const COME = 9; // seconds to walk on, and off
export function bandAt(t: number, s: Show): Musician[] {
  const g = grooveAt(t, s), end = s.length * 60;
  if (t < -COME || t > end + 6 + COME) return [];
  const away = max(smooth(-t / COME), smooth((t - end - 6) / COME));
  return (Object.keys(SPOTS) as BandId[]).map((who, i) => {
    const spot = SPOTS[who], from = { a: 0.92, f: -0.16 };
    if (away > 0) { const coming = t < 0; return { who, a: spot.a + (from.a - spot.a) * away, f: spot.f + (from.f - spot.f) * away, up: spot.up * (1 - away), show: away < 1 ? 'walk' as const : 'stand' as const, way: coming ? { a: spot.a - from.a, f: spot.f - from.f } : { a: from.a - spot.a, f: from.f - spot.f }, t: at(t * 1.2 + i * 0.2) }; }
    // In the louder parts the singer goes out on the walkway; the guitars move about where they stand.
    const roam = who === 'singer' ? { a: 0.16 * sin(t * 0.35) * (1 - g.loud), f: 0.52 * g.loud } : who === 'guitar' || who === 'bass' ? { a: 0.09 * sin(t * 0.5 + i * 2), f: 0.05 * sin(t * 0.37 + i) } : { a: 0, f: 0 };
    const settled = smooth(t / 4) * smooth((end + 6 - t) / 4); // from their place, and back to it
    return { who, a: spot.a + roam.a * settled, f: spot.f + roam.f * settled, up: spot.up, show: g.on && !g.roar ? 'play' : 'stand', way: { a: 0, f: 1 }, t: at(t * (g.slow ? 0.55 : 1.15) + i * 0.17) };
  });
}

// ---------- the lights ----------

export type Beam = { from: [a: number, up: number, f: number]; to: [a: number, up: number, f: number]; colour: number; bright: number };
const COLOURS = [[0xff3d7f, 0x7a4dff], [0x2fb8ff, 0x57ffc8], [0xffa02e, 0xff4a3d], [0x8f5bff, 0x33d1ff], [0xffd84a, 0xff5fb0]];
export function beamsAt(t: number, s: Show): Beam[] {
  const g = grooveAt(t, s);
  if (!g.on) return [];
  const pair = COLOURS[floor(noise(g.n, floor(t / PART), 769) * COLOURS.length)]!, speed = g.slow ? 0.35 : 0.8, bright = g.roar ? 0.9 : 0.5 + 0.5 * g.loud * (g.slow ? 1 : 0.55 + 0.45 * g.beat);
  const over: Beam[] = Array.from({ length: 7 }, (_, i) => { // from the front of the roof, over the crowd
    const a = (i - 3) * 0.28;
    return { from: [a, STAGE.high - 0.1, STAGE.deep / 2 - 0.05], to: [a * 1.9 + 0.5 * sin(t * speed + i * 1.1), 0, 1.35 + 0.65 * sin(t * speed * 0.7 + i * 0.9)], colour: g.roar ? 0xfff1d0 : pair[i % 2]!, bright };
  });
  const sky: Beam[] = [-0.85, -0.45, 0.45, 0.85].map((a, i) => ({ from: [a, STAGE.high + 0.12, 0], to: [a * 2.1 + 0.5 * sin(t * speed * 0.8 + i * 1.7), STAGE.high + 1.5, 0.5 * cos(t * speed * 0.6 + i)], colour: pair[(i + 1) % 2]!, bright: bright * 0.75 }));
  return [...over, ...sky];
}

// Is it inside the grounds? For the tests: the stage and everybody on the grass must be.
export function inside(design: string, { x, z }: { x: number; z: number }): boolean {
  const b = BOWLS[design]!;
  if (b.shape === 'park') { const h = homeOf(b); return x > b.x && z > b.z && Math.hypot(x - h.x, z - h.z) < b.fence; }
  return b.shape === 'oval' ? Math.hypot(x / b.wide, z) < b.inner : abs(x) < b.x && abs(z) < b.z;
}
