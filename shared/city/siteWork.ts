// Who does what on a large building site, and where (docs/building-works.md). It goes by the clock alone, so
// every side of the city shows the same, and a reload carries on. In road cells from the middle of the plot, as its
// 3D model has it: +z is its front. A `way` turns from +z towards +x.
import { noise } from '../noise.ts';

export type Machine = {
  kind: 'excavator' | 'tipper' | 'bulldozer' | 'roller' | 'mixer' | 'pump';
  x: number; z: number; way: number;
  arm?: number; //   which way an excavator's cab or a pump's arm points
  show?: 'down' | 'full' | 'empty' | 'tipping'; // an excavator's bucket, a tipper's bed
};
export const SWINGS = 64; // ways an arm can point, in its pictures
export type Box = { x0: number; z0: number; x1: number; z1: number };

const EDGE = 0.35, BACK = Math.PI, RIGHT = Math.PI / 2; // EDGE: how far from the fence a machine's middle stays
const SCOOP = 9, SCOOPS = 4, ROUND = 54; // seconds: one scoop; the tipper leaves after so many; and is back
const mix = (a: number, b: number, k: number): number => { const c = Math.max(0, Math.min(1, k)); return a + (b - a) * c * c * (3 - 2 * c); };

// The gangs that dig: an excavator that fills a tipper, and beside them a bulldozer where there is room.
type Gang = { x: number; tips: number; far: number; tipper: boolean; third: boolean };
function gangs(w: number, d: number, most = 4): Gang[] {
  const wide = w - 2 * EDGE, deep = d - 2 * EDGE, tipper = wide >= 0.45 && deep >= 0.9, n = tipper ? Math.max(1, Math.min(most, Math.round(w * d / 14), Math.floor(wide / 1.5))) : 1;
  const third = wide / n >= 0.95 && deep >= 0.9, span = third ? 0.95 : tipper ? 0.45 : 0, tips = -deep / 2 + 0.3, further = Math.max(0, deep - 3) * 0.6, step = n > 1 ? (wide - span) / (n - 1) : 0;
  return Array.from({ length: n }, (_, i) => { const from = tips + i % 2 * further; return { x: (n > 1 ? -wide / 2 + i * step : -span / 2), tips: from, far: Math.max(0, Math.min(1.2, deep / 2 - 0.05 - from - 0.45)), tipper, third }; }); // on a deep plot every other one further on
}
// Where the tippers leave the soil.
export const heapsOf = (w: number, d: number, most?: number): { x: number; z: number }[] => gangs(w, d, most).filter(g => g.tipper).map(g => ({ x: g.x + 0.45, z: g.tips - 0.32 }));

// t: seconds since it began. `rolls`: rollers instead of bulldozers, for ground that is dug already.
export function digging(w: number, d: number, t: number, luck: number, { rolls = false, most }: { rolls?: boolean; most?: number } = {}): Machine[] {
  const salt = Math.floor(luck * 1e6);
  return gangs(w, d, most).flatMap(({ x, tips, far, tipper, third }, i) => {
    const at = t + noise(i, 1, salt) * ROUND, round = Math.floor(at / ROUND), u = at % ROUND, scoop = Math.floor(u / SCOOP), s = u % SCOOP, spot = (n: number) => tipper ? tips + 0.45 + noise(i, n, salt + 7) * far : 0;
    const z = mix(spot(round), spot(round + 1), (u - 45) / 8), out: Machine[] = [];
    // Dig in front of it, turn to the tipper, let go, turn back.
    const dig = (n: number) => BACK + (noise(i, n, salt) - 0.5) * 1.1, nth = round * (ROUND / SCOOP) + scoop, here = dig(nth), next = dig(nth + 1), filling = !tipper || scoop < SCOOPS;
    const arm = !filling ? mix(here, next, (s - 7) / 1.6) : s < 4.2 ? mix(here, RIGHT, (s - 2.6) / 1.6) : mix(RIGHT, next, (s - 5.2) / 1.6);
    out.push({ kind: 'excavator', x, z, way: 0, arm, show: !filling || s < 2 || s > 7 ? 'down' : s < 4.6 ? 'full' : 'empty' });
    if (tipper) {
      const by = u < 36 ? spot(round) : u < 47 ? mix(spot(round), tips, (u - 36) / 6) : mix(tips, spot(round + 1), (u - 47) / 6);
      out.push({ kind: 'tipper', x: x + 0.45, z: by, way: 0, show: u > 42 && u < 45.5 ? 'tipping' : u > SCOOP + 4.6 && u < 44 ? 'full' : 'empty' });
    }
    if (third) { // over its lane and back again, without turning
      const long = Math.min(2.6, d - 2 * EDGE - 0.1), there = long / 0.16, back = long / 0.24, k = (t + noise(i, 3, salt) * 40) % (there + back + 3);
      out.push({ kind: rolls ? 'roller' : 'bulldozer', x: x + 0.95, z: k < there ? -long / 2 + long * k / there : k < there + 1.5 ? long / 2 : k < there + 1.5 + back ? long / 2 - long * (k - there - 1.5) / back : -long / 2, way: 0 });
    }
    return out;
  });
}

const ROOM = 0.27, LONG = 0.72; // what a lorry needs beside the footing; two of them, end to end
// The concrete: a pump beside the footing, its arm going over it, and a mixer behind the pump.
export function pouring(w: number, d: number, base: Box, t: number): Machine[] {
  const sides = [
    { room: d / 2 - base.z1, x: 0, z: (d / 2 + base.z1) / 2, way: RIGHT, to: BACK, long: w },
    { room: w / 2 - base.x1, x: (w / 2 + base.x1) / 2, z: 0, way: 0, to: -RIGHT, long: d },
    { room: base.x0 + w / 2, x: (base.x0 - w / 2) / 2, z: 0, way: 0, to: RIGHT, long: d },
    { room: base.z0 + d / 2, x: 0, z: (base.z0 - d / 2) / 2, way: RIGHT, to: 0, long: w },
  ].filter(s => s.room >= ROOM && s.long >= LONG + 0.1).sort((a, b) => b.room - a.room), s = sides[0];
  if (!s) return [];
  const two = s.long >= LONG * 2, off = two ? 0.36 : 0, ex = Math.sin(s.way), ez = Math.cos(s.way), pump: Machine = { kind: 'pump', x: s.x + ex * off, z: s.z + ez * off, way: s.way, arm: s.to + Math.sin(t / 7) * 0.75 };
  return two ? [pump, { kind: 'mixer', x: s.x - ex * off, z: s.z - ez * off, way: s.way + Math.PI }] : [pump];
}

// ---------- the builders ----------

// Along a row of places, each beside the next: from one to its neighbour, and a while of work there.
const STAY = 13, PACE = 0.32; // seconds; cells a second
export type Place = { x: number; z: number };
export function builderAt(places: Place[], i: number, of: number, t: number, luck: number): Place & { walks?: { x: number; z: number }; does: 'hammer' | 'dig' | 'stand' } {
  const n = places.length, round = Math.max(1, 2 * n - 2), at = t / STAY + noise(i, 5, Math.floor(luck * 1e6)), turn = Math.floor(at), first = Math.floor(i * round / of);
  const place = (k: number) => { const m = (k + first) % round; return places[m < n ? m : round - m]!; };
  const a = place(turn), b = place(turn + 1), long = Math.hypot(b.x - a.x, b.z - a.z), k = Math.min(1, (at - turn) * Math.max(STAY * 0.02, STAY * PACE / Math.max(0.01, long)));
  const here = { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }, pick = noise(turn, i, 11);
  return k < 1 && long > 0.01 ? { ...here, walks: { x: b.x - a.x, z: b.z - a.z }, does: 'stand' } : { ...here, does: pick < 0.45 ? 'hammer' : pick < 0.85 ? 'dig' : 'stand' };
}
// Inside the fence, along the two sides towards us (w, d: as they are seen).
export function alongFence(w: number, d: number): Place[] {
  const x = w / 2 - 0.15, z = d / 2 - 0.15, nx = Math.max(1, Math.round(w / 0.7)), nz = Math.max(1, Math.round(d / 0.7));
  return [...Array.from({ length: nx }, (_, i) => ({ x: -x + 2 * x * i / nx, z })), ...Array.from({ length: nz + 1 }, (_, i) => ({ x, z: z - 2 * z * i / nz }))];
}
// All over a flat piece, row by row there and back.
export function allOver(b: Box): Place[] {
  const nx = Math.max(1, Math.min(4, Math.round((b.x1 - b.x0) / 0.6))), nz = Math.max(1, Math.min(4, Math.round((b.z1 - b.z0) / 0.6)));
  return Array.from({ length: nx * nz }, (_, i) => { const row = Math.floor(i / nx), k = row % 2 ? nx - 1 - i % nx : i % nx; return { x: b.x0 + (b.x1 - b.x0) * (k + 0.5) / nx, z: b.z0 + (b.z1 - b.z0) * (row + 0.5) / nz }; });
}

// ---------- the crane ----------

// One lift: down for the load, up, round to where it is wanted, down, and back empty.
// round: 0 at the pile, 1 above the work; down: 0 the hook is up, 1 right down.
export const LIFT = 26; // seconds
export function lift(t: number, luck: number): { n: number; round: number; down: number; loaded: boolean } {
  const at = t / LIFT + luck, n = Math.floor(at), u = (at - n) * LIFT;
  const round = u < 14 ? mix(0, 1, (u - 6) / 6) : mix(1, 0, (u - 19) / 5), down = u < 3 ? 1 : u < 6 ? mix(1, 0, (u - 3) / 3) : u < 12 ? 0 : u < 15 ? mix(0, 1, (u - 12) / 3) : u < 17 ? 1 : u < 19 ? mix(1, 0, (u - 17) / 2) : mix(0, 1, (u - 24) / 2);
  return { n, round, down, loaded: u > 1.5 && u < 16 };
}
// The hoist's cage, 0 at the foot to 1 at the top: it waits at either end.
export const cage = (t: number): number => { const u = t % 24; return u < 12 ? mix(0, 1, (u - 4) / 8) : mix(1, 0, (u - 16) / 8); };
