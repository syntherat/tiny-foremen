// Weather follows health: the town's sky says how the recent test runs and
// builds went. All passing: sunny. A failure not long ago: cloudy. The last
// one failed: rain. Two or more failed in a row: a storm.
//
// The weather also dims the day and night tint (see daylight.ts), so a bad
// run makes the town a little darker and greyer on top of the time of day.

export type Weather = 'sunny' | 'cloudy' | 'rain' | 'storm';

// How many recent results count. Old failures are forgiven after this many
// runs, so the sky clears once things have been fine for a while.
export const WEATHER_MEMORY = 6;

// `results`: oldest first, true = passed.
export function weatherOf(results: boolean[]): Weather {
  const recent = results.slice(-WEATHER_MEMORY);
  if (recent.length === 0) return 'sunny';
  const last = recent[recent.length - 1];
  const before = recent[recent.length - 2];
  if (!last && before === false) return 'storm';
  if (!last) return 'rain';
  if (recent.includes(false)) return 'cloudy';
  return 'sunny';
}

// Per channel multipliers [red, green, blue]. Blue is kept a bit higher than
// red so the dimmer skies lean grey-blue rather than plain dark.
const DIM: Record<Weather, [number, number, number]> = {
  sunny: [1, 1, 1],
  cloudy: [0.88, 0.9, 0.94],
  rain: [0.74, 0.78, 0.86],
  storm: [0.58, 0.62, 0.7],
};

// The daylight tint (0xRRGGBB, drawn with a MULTIPLY blend) darkened for the
// weather. Multiplying the tint is the same as laying a second grey over it,
// so one shade rectangle still does both.
export function weatherTint(tint: number, weather: Weather): number {
  const [r, g, b] = DIM[weather];
  const channel = (shift: number, k: number) => Math.round(((tint >> shift) & 0xff) * k) << shift;
  return channel(16, r) | channel(8, g) | channel(0, b);
}

export const WEATHER_ICON: Record<Weather, string> = {
  sunny: '☀️',
  cloudy: '⛅',
  rain: '🌧️',
  storm: '⛈️',
};
