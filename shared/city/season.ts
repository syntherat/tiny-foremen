// The winter of the cities (docs/christmas.md), every year and in every climate, by the clock of whoever looks:
// it snows from 1 December to 10 January, Christmas is up from 19 to 26 December, and New Year from the eve to 10 January.
import { noise } from '../noise.ts';

export const snowSeason = (d: Date): boolean => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 10);
export const christmas = (d: Date): boolean => d.getMonth() === 11 && d.getDate() >= 19 && d.getDate() <= 26;
// What the city is decorated for, and how much of it is up, 0 to 1. It is never switched on: Christmas comes in the half
// hour after midnight on the 19th, New Year in the half hour before its midnight, and both go again as slowly.
export type Feast = 'christmas' | 'newyear';
export const COMES = 30 * 60; // seconds
export type Decor = { feast: Feast; up: number; since: number; going: boolean }; // since: seconds since it began to come, or, going, to go
export function decorOf(d: Date): Decor | undefined {
  const winter = d.getMonth() ? d.getFullYear() : d.getFullYear() - 1; // the year its December is in
  for (const [feast, from, till] of [['christmas', new Date(winter, 11, 19), new Date(winter, 11, 27)], ['newyear', new Date(winter, 11, 31, 23, 30), new Date(winter + 1, 0, 11)]] as const) {
    const come = (d.getTime() - from.getTime()) / 1000, go = (d.getTime() - till.getTime()) / 1000, up = Math.min(1, come / COMES, 1 - go / COMES);
    if (up > 0) return { feast, up, since: go > 0 ? go : come, going: go > 0 };
  }
  return undefined;
}
// When something this far from the heart of the city has its turn, 0 to 1: it begins there and spreads. away: 0 to 1; luck: its own, 0 to 1.
const FADES = 5; // seconds in which one thing appears
export const turnOf = (away: number, luck: number): number => (0.72 * Math.min(1, away) + 0.28 * luck) * (1 - FADES / COMES);
// How much of it is there, 0 to 1.
export const shownAt = (up: number, turn: number): number => { const k = Math.max(0, Math.min(1, (up - turn) * COMES / FADES)); return k * k * (3 - 2 * k); };
// Which show is in the sky for whoever opens a city now, and for which year; and on the last night of the year, how many seconds are left of it.
export function showOf(d: Date): { feast: Feast; year: number; left: number } | undefined {
  if (christmasDay(d)) return { feast: 'christmas', year: d.getFullYear(), left: 0 };
  if (d.getMonth() === 0 && d.getDate() <= 10) return { feast: 'newyear', year: d.getFullYear(), left: 0 };
  const left = (new Date(d.getFullYear() + 1, 0, 1).getTime() - d.getTime()) / 1000;
  return left <= COUNTS ? { feast: 'newyear', year: d.getFullYear() + 1, left } : undefined;
}
export const COUNTS = 10; // seconds that are counted down
export const christmasDay = (d: Date): boolean => d.getMonth() === 11 && d.getDate() === 25;

// Santa's flights.
const EVERY = 750, SHIFTS = 150; // seconds: from one to the next, on average, and how much that varies: 10 to 15 minutes
export const CROSSES = 60; //       how long he is over a city at most: over a small one he is sooner across
// When he sets off, in ms, the first time from then on that isn't over yet.
export function flightAt(now: number, lasts = CROSSES): number {
  const starts = (k: number) => (k * EVERY + (noise(k, 25, 1224) - 0.5) * SHIFTS) * 1000;
  let k = Math.floor(now / 1000 / EVERY) - 1;
  while (starts(k) + lasts * 1000 < now) k++;
  return starts(k);
}
