// What the wind and the sun give the city just now (docs/utilities.md). Only told on the map's power tab: the power
// station makes up whatever they don't, so the weather never leaves anybody without power.
import { GIVES, WORKS } from './utilities.ts';
import type { Sky } from './sky.ts';

export type Works = { turbines: number; courts: number; park: boolean; level: number }; // the wind turbines' plots, the car parks under solar roofs, and whether the power station itself is a sun and wind park
export type Renewables = { wind?: number; sun?: number; makes: number }; // of all they could give, 0 to 1; makes: in units (utilities.ts)

const PARK = 'power1', COURT = 'parking-solar';
const TURBINES = 900, SOLAR = 120, SHARE = 0.35; // units at full: a plot of turbines, a solar roof; and of what a sun and wind park gives, each of the two
const clamp = (n: number) => Math.min(1, Math.max(0, n));

export const worksOf = (sites: { name: string; kind: string; design: string }[], level: number): Works => ({
  turbines: sites.filter(s => s.name === 'Wind turbine').length, courts: sites.filter(s => s.design.startsWith(COURT)).length,
  park: sites.some(s => s.kind === WORKS.power && s.design === PARK), level,
});

// They turn from a light breeze on, and give all they can in a strong wind.
export const windNow = ({ wind }: Pick<Sky, 'wind'>): number => clamp((wind - 0.05) / 0.75) ** 1.5;
// By how high the sun is, through the clouds and the fog. lies: the snow on the panels, 0 to 1.
export const sunNow = ({ cloud, fog }: Pick<Sky, 'cloud' | 'fog'>, hour: number, lies = 0): number =>
  Math.max(0, Math.sin(clamp((hour - 6) / 13.5) * Math.PI)) * (1 - 0.8 * cloud) * (1 - 0.6 * fog) * (1 - 0.7 * lies);

export function renewables(w: Works, sky: Sky, hour: number, lies = 0): Renewables {
  const park = w.park ? GIVES.power[w.level]! * SHARE : 0, wind = w.turbines * TURBINES + park, sun = w.courts * SOLAR + park, blows = windNow(sky), shines = sunNow(sky, hour, lies);
  return { ...(wind ? { wind: blows } : {}), ...(sun ? { sun: shines } : {}), makes: wind * blows + sun * shines };
}
