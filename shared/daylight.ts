// Day and night: the real local time -> how the town is lit.
//
// The scene lays one colour over the whole view with a MULTIPLY blend: white
// changes nothing (day), a dark blue darkens everything and turns it blue
// (night), a warm orange gives dawn and dusk. `glow` says how much the
// windows of idle buildings shine (0 by day, 1 at night).
//
// Between the times below the light changes smoothly, so the town drifts
// from day to dusk to night over an hour or so, as outside.

export type Phase = 'dawn' | 'day' | 'dusk' | 'night';
export type LightMode = 'auto' | 'day' | 'night';
export type Light = { phase: Phase; tint: number; glow: number; wet?: number }; // wet: the streets, 0 to 1 (client/city/overhead.ts)

const NIGHT = 0x4a5590;
const DAWN = 0xffc9a8;
const DAY = 0xffffff;
const DUSK = 0xffa070;

// [hour of the day, tint, glow]. The first and last match, so midnight wraps.
const KEYS: [number, number, number][] = [
  [0, NIGHT, 1],
  [5, NIGHT, 1],
  [6.5, DAWN, 0.5],
  [8, DAY, 0],
  [17.5, DAY, 0],
  [19, DUSK, 0.5],
  [20.5, NIGHT, 1],
  [24, NIGHT, 1],
];

export const MODES: LightMode[] = ['auto', 'day', 'night'];

// `mode` day or night: always that, for testing (or for anyone who prefers day).
export function lightAt(date: Date, mode: LightMode = 'auto'): Light {
  if (mode === 'day') return { phase: 'day', tint: DAY, glow: 0 };
  if (mode === 'night') return { phase: 'night', tint: NIGHT, glow: 1 };

  const hour = date.getHours() + date.getMinutes() / 60;
  const i = KEYS.findIndex(([h], k) => hour >= h && hour < KEYS[k + 1]![0]);
  const [h0, tint0, glow0] = KEYS[i]!;
  const [h1, tint1, glow1] = KEYS[i + 1]!;
  const t = (hour - h0) / (h1 - h0);
  return { phase: phaseAt(hour), tint: mixColor(tint0, tint1, t), glow: glow0 + (glow1 - glow0) * t };
}

function phaseAt(hour: number): Phase {
  if (hour >= 5 && hour < 8) return 'dawn';
  if (hour >= 8 && hour < 17.5) return 'day';
  if (hour >= 17.5 && hour < 20.5) return 'dusk';
  return 'night';
}

// A colour part way (t: 0 to 1) from `a` to `b`, channel by channel.
export function mixColor(a: number, b: number, t: number): number {
  let out = 0;
  for (const shift of [16, 8, 0]) {
    const ca = (a >> shift) & 0xff, cb = (b >> shift) & 0xff;
    out |= Math.round(ca + (cb - ca) * t) << shift;
  }
  return out;
}
