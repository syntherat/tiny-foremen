// The smoke over the chimneys (docs/land.md). shared/city/chimneys.ts says which smoke and when; here each puff rises,
// grows, leans with the wind and fades. Only over what is in view, and nothing of it is kept.

export const LIFE = 6, EVERY = 0.2, RISE = 88, FROM = 0.28; // seconds a puff lives, and between two; how high it gets in pixels, for a plume of 1; from this zoom on
export const GREY = 0xc3c7cd, WHITE = 0xffffff;

export type Puff = { age: number; way: number; thick: number }; // way: its own drift, -1 to 1

// Fast and narrow at first, then slower, wide and thin. In wind it leans over and rises less.
export function shapeOf({ age, way, thick }: Puff, big: number, wind: number): { x: number; y: number; size: number; alpha: number } {
  const t = age / LIFE, rise = 1 - (1 - t) ** 1.4;
  return { x: big * (wind * (22 * t + 95 * t * t) + way * (1 + 7 * t)), y: -2 - RISE * big * rise * (1 - 0.35 * wind), size: big * (11 + 54 * t), alpha: thick * 0.9 * Math.min(1, t * 16) * (1 - t) };
}
