// Large projects take minutes to go up, in stages (docs/building-works.md). Only the look: what agents earned is
// saved and counts at once. When one began is kept in the city's history (server/city/begun.ts), so a reload or a
// closed page carries on where it is.
import type { CityView } from './view.ts';
import { BOWLS, FAIR } from './stands.ts';

const TALL = new Set(['landmark', 'twins', 'twist', 'tower', 'gardenTower', 'roundTower', 'hotel2', 'icon2', 'hall2', 'office', 'courtOffice', 'crescent']);
const CAMPUS = new Set(['hospital2', 'university1', 'university2', 'mall2', 'arena', 'fieldHouse', 'wave', 'studio', 'campus0', 'campus1', 'campus2', 'expo1', 'expo2', 'factory2', 'theatre2', 'power0', 'power1', 'power2', 'waterworks0', 'waterworks1', 'waterworks2']);

export const TOWER = 10 * 60, STADIUM = 20 * 60, LONGEST = STADIUM; // seconds
export const AT_ONCE = 4; // large projects in one city; any more go up like a small building

// How long a building of this design takes, in seconds. Undefined: it isn't a large one.
export function secondsFor(design: string): number | undefined {
  if (design in BOWLS && design !== FAIR) return STADIUM;
  return TALL.has(design) || CAMPUS.has(design) || /^tower-.*-high-/.test(design) ? TOWER : undefined;
}

export type Step = 'digging' | 'footing' | 'frame' | 'clearing';
export const STEPS: Record<Step, readonly [from: number, to: number]> = { digging: [0, 0.14], footing: [0.14, 0.24], frame: [0.24, 0.93], clearing: [0.93, 1] };
export const stepAt = (p: number): Step => (Object.keys(STEPS) as Step[]).find(s => p < STEPS[s][1]) ?? 'clearing';
// How far along that step is, 0 to 1.
export const within = (p: number, step: Step): number => Math.max(0, Math.min(1, (p - STEPS[step][0]) / (STEPS[step][1] - STEPS[step][0])));

// How high the bare frame and the finished walls are, 0 to 1 of the building. The frame leads.
export function risen(p: number): { frame: number; walls: number } {
  const k = within(p, 'frame');
  return { frame: Math.min(1, k * 1.2), walls: Math.max(0, Math.min(1, (k - 0.16) / 0.84)) };
}

// Which large buildings of `after` are new, or of another design than before.
export function begunIn(before: CityView, after: CityView): string[] {
  const had = new Map(before.sites.map(s => [s.id, s.design]));
  return after.sites.filter(s => secondsFor(s.design) && had.get(s.id) !== s.design).map(s => s.id);
}

export type Begun = Record<string, number>; // site -> when, in ms
// The view with when each large project began, for those still going up at this time.
export function withBegun(view: CityView, begun: Begun, now: number): CityView {
  const on = (id: string, design: string) => begun[id] !== undefined && now - begun[id] < (secondsFor(design) ?? 0) * 1000;
  return view.sites.some(s => on(s.id, s.design)) ? { ...view, sites: view.sites.map(s => on(s.id, s.design) ? { ...s, since: begun[s.id]! } : s) } : view;
}
