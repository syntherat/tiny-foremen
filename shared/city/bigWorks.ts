// Large projects take minutes to go up, in stages (docs/building-works.md). Only the look: what agents earned is
// saved and counts at once. When one began is kept in the city's history (server/city/begun.ts), so a reload or a
// closed page carries on where it is.
import type { CityView, ViewSite } from './view.ts';
import { BOWLS, FAIR } from './stands.ts';

const TALL = new Set(['landmark', 'twins', 'twist', 'tower', 'gardenTower', 'roundTower', 'hotel2', 'icon2', 'hall2', 'office', 'courtOffice', 'crescent']);
const CAMPUS = new Set(['hospital2', 'university1', 'university2', 'mall2', 'arena', 'fieldHouse', 'wave', 'studio', 'campus0', 'campus1', 'campus2', 'expo1', 'expo2', 'factory2', 'theatre2', 'power0', 'power1', 'power2', 'waterworks0', 'waterworks1', 'waterworks2']);

export const TOWER = 10 * 60, STADIUM = 20 * 60, LONGEST = STADIUM; // seconds
export const AT_ONCE = 4; // large projects in one city; any more go up like a small building

// How long a building of this design takes, in seconds. Undefined: it isn't a large one.
export function secondsFor(design: string): number | undefined {
  if (design in BOWLS && design !== FAIR) return STADIUM;
  if (/^(xmas|newyear)-tree/.test(design)) return TOWER; // how long each really takes: festiveWorks.ts
  return TALL.has(design) || CAMPUS.has(design) || /^tower-.*-high-/.test(design) ? TOWER : undefined;
}

export type Step = 'digging' | 'footing' | 'frame' | 'clearing';
export const STEPS: Record<Step, readonly [from: number, to: number]> = { digging: [0, 0.14], footing: [0.14, 0.24], frame: [0.24, 0.93], clearing: [0.93, 1] };
export const stepAt = (p: number): Step => (Object.keys(STEPS) as Step[]).find(s => p < STEPS[s][1]) ?? 'clearing';
// How far along that step is, 0 to 1.
export const within = (p: number, step: Step): number => Math.max(0, Math.min(1, (p - STEPS[step][0]) / (STEPS[step][1] - STEPS[step][0])));

// Where another building stands, that is taken down first: this much of the time. down: how far along that is, 0 to 1;
// p: how far along the new one is.
export const DOWN = 0.12;
export type Now = { p: number; down?: number };
export const workAt = (p: number, old: boolean): Now => !old ? { p } : p < DOWN ? { p: 0, down: p / DOWN } : { p: (p - DOWN) / (1 - DOWN) };
// A small building that another one takes the place of: down in the first part, then up at once, without any digging.
const QUICK = [0.4, 0.93] as const;
export const quickAt = (p: number): Now => p < QUICK[0] ? { p: 0, down: p / QUICK[0] } : p < QUICK[1] ? { p: STEPS.frame[0] + (p - QUICK[0]) / (QUICK[1] - QUICK[0]) * (STEPS.frame[1] - STEPS.frame[0] - 0.001) } : { p: STEPS.clearing[0] + (p - QUICK[1]) / (1 - QUICK[1]) * (1 - STEPS.clearing[0]) };
// How much of the old one's walls and of its bare frame still stands. The walls go first, from the top.
export const fallen = (down: number): { frame: number; walls: number } => ({ walls: Math.max(0, 1 - down / 0.72), frame: Math.max(0, Math.min(1, 1 - (down - 0.12) / 0.74)) });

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

export type Was = NonNullable<ViewSite['was']>;
export type Begun = Record<string, { at: number; was?: Was | undefined }>; // site -> when, in ms, and what stood there
// The view with when each large project began, for those still going up at this time.
export function withBegun(view: CityView, begun: Begun, now: number): CityView {
  const on = (id: string, design: string) => begun[id] !== undefined && now - begun[id].at < (secondsFor(design) ?? 0) * 1000;
  return view.sites.some(s => on(s.id, s.design)) ? { ...view, sites: view.sites.map(s => on(s.id, s.design) ? { ...s, since: begun[s.id]!.at, ...(begun[s.id]!.was ? { was: begun[s.id]!.was! } : {}) } : s) } : view;
}
