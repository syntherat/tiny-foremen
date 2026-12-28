// The weather of a new city (docs/weather.md). By itself it follows the city's climate, the date and the hour: the
// same for everybody who looks, nothing saved. When tests or builds fail, their weather takes over the whole sky:
// rain, then a storm, or where it freezes snow, then a snowstorm. A storm never comes by itself. In the snow season
// (season.ts) it snows all the time, everywhere, and failing tests bring a snowstorm at once.
import type { WorldEvent } from '../events.ts';
import { noise } from '../noise.ts';
import { snowSeason } from './season.ts';
import type { Biome } from '../terrain.ts';
import { WEATHER_MEMORY, weatherOf, type Weather } from '../weather.ts';

// All 0 to 1. fall: how hard it rains or snows; wind: how hard it blows.
export type Sky = { cloud: number; fall: number; fog: number; wind: number; snow: boolean; storm: boolean; warm: number; season?: true; failed?: Checks };
export type Checks = 'tests' | 'build'; // what failed last

// Degrees: the year's middle, how far summer and winter are from it, and day and night. wet: how much of the time
// it rains or snows. fog: how often in the early morning.
const CLIMATE: Record<Biome, { mean: number; year: number; day: number; wet: number; fog: number }> = {
  meadow: { mean: 10, year: 10, day: 5, wet: 0.2, fog: 0.25 }, autumn: { mean: 9, year: 11, day: 5, wet: 0.24, fog: 0.4 },
  boreal: { mean: 3, year: 16, day: 5, wet: 0.24, fog: 0.25 }, desert: { mean: 25, year: 9, day: 9, wet: 0.02, fog: 0.02 },
  tropics: { mean: 28, year: 2, day: 4, wet: 0.28, fog: 0.1 }, blossom: { mean: 12, year: 11, day: 5, wet: 0.2, fog: 0.25 },
};
const HOUR = 3600e3, DAY = 24 * HOUR, FREEZING = 1, GENTLE = 0.5; // by itself it never falls harder than this
const clamp = (n: number) => Math.min(1, Math.max(0, n)), smooth = (t: number) => t * t * (3 - 2 * t);

// Drifts between 0 and 1, evenly spread, a new value every `hours`.
function drift(at: number, hours: number, seed: number, salt: number): number {
  const t = at / hours, i = Math.floor(t), a = noise(i, seed, salt), b = noise(i + 1, seed, salt);
  return a + (b - a) * smooth(t - i);
}

// By the city's own clock: hours since 1970 there, whatever its time zone.
const hoursOf = (d: Date) => (d.getTime() - d.getTimezoneOffset() * 60e3) / HOUR;
export function degrees(biome: Biome, seed: number, now: Date): number {
  const c = CLIMATE[biome], at = hoursOf(now), day = (now.getTime() - new Date(now.getFullYear(), 0, 1).getTime()) / DAY;
  return c.mean - c.year * Math.cos((day - 15) / 365.25 * Math.PI * 2) - c.day * Math.cos((at % 24 - 3) / 24 * Math.PI * 2) + (drift(at, 40, seed, 601) - 0.5) * 6;
}

export function naturalSky(biome: Biome, seed: number, now: Date): Sky {
  const c = CLIMATE[biome], at = hoursOf(now), hour = at % 24, warm = degrees(biome, seed, now);
  const front = drift(at, 9, seed, 602) * 0.75 + drift(at, 3, seed, 603) * 0.25; // how unsettled it is
  // Its middle values are the likely ones: where the line lies for this much of the time to be wet.
  const line = 0.86 - c.wet * 0.85, fall = clamp((front - line) / 0.16) * GENTLE;
  const veil = 0.2 + c.wet, cloud = clamp((front - line + veil) / veil), calm = 1 - drift(at, 7, seed, 604);
  if (snowSeason(now)) return { cloud: 0.85, fall: 0.3 + 0.2 * drift(at, 3, seed, 606), fog: 0, wind: 0.1 + 0.3 * (1 - calm), snow: true, storm: false, warm: Math.min(warm, -2), season: true };
  const early = clamp(1 - Math.abs(hour - 6) / 3.5), misty = noise(Math.floor(at / 24), seed, 605) < c.fog;
  return { cloud, fall, fog: misty ? early * (1 - fall) * 0.8 : 0, wind: clamp(0.65 * (1 - calm) + fall * 0.4), snow: warm < FREEZING, storm: false, warm };
}

// ---------- snow that lies ----------

const FILLS = 200, THAWS = 420, STAYS = 1800, AGO = 3 * HOUR; // seconds: till all lies that will at the hardest snow, till it is gone, and gone where it still freezes
const USUAL = 0.6; // as much as lies without a storm: grass, shores and roofs still show here and there
export function lying(amount: number, { snow, fall, warm, storm }: Pick<Sky, 'snow' | 'fall' | 'warm' | 'storm'>, seconds: number): number {
  const most = storm ? 1 : USUAL, less = amount - seconds / (warm < FREEZING ? STAYS : THAWS);
  if (!snow || fall <= 0.02) return Math.max(0, less);
  return amount > most ? Math.max(most, less) : Math.min(most, amount + seconds * fall / FILLS); // what a storm left goes slowly
}
// How much the city's own weather has left by now, for a page just opened.
export function lyingNow(biome: Biome, seed: number, now: Date): number {
  let amount = 0;
  for (let t = now.getTime() - AGO; t < now.getTime(); t += 60e3) amount = lying(amount, naturalSky(biome, seed, new Date(t)), 60);
  return amount;
}

// What failed tests make of it. Passed ones leave it as it is.
const RESULTS: Record<Exclude<Weather, 'sunny'>, Pick<Sky, 'cloud' | 'fall' | 'wind' | 'storm'>> = {
  cloudy: { cloud: 0.85, fall: 0, wind: 0.3, storm: false }, rain: { cloud: 1, fall: 0.65, wind: 0.5, storm: false }, storm: { cloud: 1, fall: 1, wind: 1, storm: true },
};
export function withResults(sky: Sky, results: Weather, failed: Checks = 'tests'): Sky {
  if (results === 'sunny') return sky;
  const r = sky.season && results === 'rain' ? { ...RESULTS.storm, fall: 0.9 } : RESULTS[results];
  return { ...sky, cloud: Math.max(sky.cloud, r.cloud), fall: Math.max(sky.fall, r.fall), wind: Math.max(sky.wind, r.wind), fog: r.fall ? 0 : sky.fog, storm: r.storm, failed };
}

export const nameOfSky = ({ cloud, fall, fog, snow, storm, warm, wind }: Sky): string =>
  storm ? snow ? 'Snowstorm' : 'Storm' : fall > 0.55 ? snow ? 'Snow' : 'Rain' : fall > 0.04 ? snow ? 'Light snow' : 'Light rain' : fog > 0.25 ? 'Fog' :
  cloud > 0.8 ? 'Overcast' : cloud > 0.4 ? 'Cloudy' : wind > 0.6 ? 'Windy' : warm > 30 ? 'Hot' : 'Clear';

// As the name plate says it, with the reason if it isn't the weather's own.
export const sayingOfSky = (sky: Sky): string => !sky.failed ? nameOfSky(sky) : !sky.fall ? `${nameOfSky(sky)}: ${sky.failed} failed lately` :
  `${nameOfSky(sky)}: ${sky.failed} ${sky.fall < 1 ? 'failed' : sky.failed === 'build' ? 'keeps failing' : 'keep failing'}`;

// Skies to try: ?weather=storm (docs/weather.md).
export const SAMPLES: Record<string, Partial<Sky>> = {
  clear: {}, hot: { warm: 34 }, cloudy: { cloud: 0.6 }, overcast: { cloud: 1 }, drizzle: { cloud: 0.9, fall: 0.3 }, rain: { cloud: 1, fall: 0.65, wind: 0.5 }, fog: { fog: 0.8 },
  storm: { cloud: 1, fall: 1, wind: 1, storm: true }, snow: { cloud: 0.9, fall: 0.45, snow: true, warm: -4 }, snowstorm: { cloud: 1, fall: 1, wind: 1, snow: true, storm: true, warm: -8 },
};
export const sampleSky = (name: string): Sky | undefined => SAMPLES[name] && { cloud: 0, fall: 0, fog: 0, wind: 0.2, snow: false, storm: false, warm: 15, ...SAMPLES[name] };

// ---------- the results ----------

const FORGOTTEN = HOUR; // a failure nobody has come back to since

// How the last test runs and builds went, from what the agents do.
export class Results {
  private readonly jobs = new Map<string, WorldEvent>(); // each agent's last one
  private list: { ok: boolean; at: number }[] = [];
  failed: Checks = 'tests';
  tell(e: WorldEvent): void {
    const agent = `${e.sessionId}:${e.agentId}`, job = this.jobs.get(agent);
    if (e.kind === 'ask') return; // it still has to be allowed
    if (e.kind === 'leave') { this.jobs.delete(agent); return; }
    if (e.kind !== 'done') { this.jobs.set(agent, e); return; }
    this.jobs.delete(agent);
    if (e.ok === undefined || (job?.kind !== 'test' && job?.kind !== 'build') || e.time <= (this.list.at(-1)?.at ?? -1)) return; // told again when the page reconnects
    if (!e.ok) this.failed = job.kind === 'test' ? 'tests' : 'build';
    this.list = [...this.list, { ok: e.ok, at: e.time }].slice(-WEATHER_MEMORY);
  }
  weather(now: number): Weather {
    const last = this.list.at(-1);
    return !last || now - last.at > FORGOTTEN ? 'sunny' : weatherOf(this.list.map(r => r.ok));
  }
}
