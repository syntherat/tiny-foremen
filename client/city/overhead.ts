// What the weather over a new city is doing now (docs/weather.md): it passes over from one sky into the next, wets the streets
// and dims the light. shared/city/sky.ts says what it should be; the city in pictures (sky.ts) and in 3D (client/three/weather.ts) draw it.
import type { Light } from '../../shared/daylight.ts';
import { noise } from '../../shared/noise.ts';
import type { Sky } from '../../shared/city/sky.ts';

const TURNS = 5; //          seconds the weather takes to turn
const SOAKS = 15, DRIES = 90; // seconds till the streets are wet, and dry again
const STEPS = 40; //         the light changes in so many steps: each one tints every picture again
const DARK = [0.5, 0.57, 0.7]; // the darkest a storm makes the day: red, green, blue
const FLASH = { from: 7, to: 16, fade: 0.45, alpha: 0.26 };
export const DROPS = 620, FLAKES = 900, FULL = 1440 * 900; // on a screen of this size
export const PATCH = 240; // the clouds' picture, which repeats. No power of two: those get mipmaps, which draw a line where it does
export const ACROSS = 1.4; // so many of it side by side at most: from further away a bigger one takes over, or you'd see it repeat
export const FEW = matchMedia('(prefers-reduced-motion: reduce)');
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class Overhead {
  now?: Sky;
  wet = 0;
  blown = 0; //      how far the wind has carried the clouds
  age = 0; //        seconds
  private next = 3; //       seconds till it flashes
  private flashed = Infinity;

  get wind(): number { return this.now?.wind ?? 0; }

  // Towards this weather; the first time at once.
  turn(to: Sky, dt: number): void {
    const now = this.now ??= { ...to }, k = Math.min(1, dt / TURNS);
    if (this.age === 0) this.wet = to.snow || to.fall < 0.04 ? 0 : 1;
    this.age += dt;
    const { cloud, fall, fog, wind } = now, near = (a: number, b: number) => a + Math.max(-k, Math.min(k, b - a));
    // Rain stops before it snows.
    const turned = to.snow !== now.snow, falls = near(fall, turned ? 0 : to.fall);
    this.now = { ...to, snow: turned && falls > 0 ? now.snow : to.snow, cloud: near(cloud, to.cloud), fog: near(fog, to.fog), wind: near(wind, to.wind), fall: falls };
    const soaked = now.snow ? 0 : Math.min(1, now.fall * 2.5);
    this.wet = soaked > this.wet ? Math.min(soaked, this.wet + dt / SOAKS) : Math.max(soaked, this.wet - dt / DRIES);
    this.blown += dt * (10 + 60 * now.wind);
  }

  // The day's or night's light, under this sky. In a storm the lamps come on.
  over(light: Light): Light {
    const now = this.now;
    if (!now) return light;
    const step = (n: number) => Math.round(n * STEPS) / STEPS, heavy = Math.max(0, now.fall - 0.65) / 0.35;
    const dark = step(Math.min(1, now.cloud ** 2 * 0.26 + now.fall * (now.snow ? 0.12 : 0.26) + heavy * (now.snow ? 0.2 : 0.42)) * (1 - 0.55 * light.glow));
    let tint = 0;
    [16, 8, 0].forEach((s, i) => { tint |= Math.round((light.tint >> s & 255) * lerp(1, DARK[i]!, dark)) << s; });
    return { ...light, tint, glow: Math.max(light.glow, step(heavy * 0.55)), wet: step(this.wet) };
  }

  // How dark the clouds' shadows are, how thick the mist is, and how bright it flashes just now.
  shadow(light: Light): number { return this.now ? 0.24 * (1 - light.glow) * bump(this.now.cloud) : 0; }
  get thick(): number { const { now } = this; return now ? now.fog + (now.snow ? Math.max(0, now.fall - 0.6) * 0.9 : now.fall * 0.12) : 0; }
  flash(dt: number): number {
    if (this.now?.storm && this.now.fall > 0.8 && !FEW.matches && (this.next -= dt) < 0) { this.next = lerp(FLASH.from, FLASH.to, Math.random()); this.flashed = 0; }
    this.flashed += dt;
    return Math.max(0, FLASH.alpha * (1 - this.flashed / FLASH.fade));
  }
}

const bump = (cloud: number) => Math.max(0, Math.min(1, cloud / 0.35, (0.95 - cloud) / 0.25));

// Which of the clouds' pictures, for a view so wide: each step further out it is four times as big, one fading into the next.
export function stepsOf(wide: number, scale: number): { size: number; shows: number }[] {
  const far = Math.max(0, Math.log(wide / (PATCH * scale * ACROSS)) / Math.log(4)), step = Math.floor(far), next = Math.min(1, (far - step) / 0.4);
  return [1 - next, next].map((shows, i) => ({ shows, size: scale * 4 ** (step + i) }));
}

// Soft patches that repeat without a seam. from, to: where they begin, and where they are at their thickest.
export function patches(colour: string, from: number, to: number): ImageData {
  const image = new ImageData(PATCH, PATCH), [r, g, b] = colour.split(',').map(Number) as [number, number, number];
  const at = (x: number, y: number, n: number, salt: number) => { // a value for each of n x n squares, smooth between
    const u = x / PATCH * n, v = y / PATCH * n, i = Math.floor(u), j = Math.floor(v), s = (q: number) => q * q * (3 - 2 * q), a = s(u - i), c = s(v - j), h = (p: number, q: number) => noise(p % n, q % n, salt);
    return lerp(lerp(h(i, j), h(i + 1, j), a), lerp(h(i, j + 1), h(i + 1, j + 1), a), c);
  };
  for (let y = 0, k = 0; y < PATCH; y++) for (let x = 0; x < PATCH; x++, k += 4) {
    const n = at(x, y, 4, 631) * 0.55 + at(x, y, 9, 632) * 0.28 + at(x, y, 19, 633) * 0.17, q = Math.min(1, Math.max(0, (n - from) / (to - from)));
    image.data.set([r, g, b, 255 * q * q * (3 - 2 * q)], k);
  }
  return image;
}
