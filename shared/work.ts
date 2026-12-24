// Work and levels (see docs/town.md, "Work and levels"): the more work done on something, the
// more developed it gets.
//
//   work                              counted from                      gives the level of
//   per folder                        edits (and writes) of its files   its building
//   per district (modern towns)       the work of its buildings         its roads and public places
//   the whole project                 every edit                        the bridges, the next island
//   the whole project + outside trips edits, web research, installs     the harbour
//   the whole project + flights       edits, calls to connected services the airport
//
// A level goes from 0 to MAX_LEVEL. Work only goes up, so levels only go up too.
// The server counts work from the same events that move the workers (server/project.ts),
// keeps it in the saved town, and puts the levels on the map (withLevels) for the page to draw.

import { cellOf, planOf, type MasterPlan } from './masterPlan.ts';
import type { WorldEvent } from './events.ts';
import { terrainOf } from './terrain.ts';
import type { TownMap } from './town.ts';

export const MAX_LEVEL = 4;

// The work each level starts at. Tuned so a busy folder of a small project reaches level 1
// to 2 within a few sessions, and level 4 takes a long-lived project.
export const BUILDING_STEPS = [0, 10, 40, 120, 300];
export const DISTRICT_STEPS = [0, 40, 150, 500, 1200];
export const TOWN_STEPS = [0, 50, 200, 600, 1500];
export const TRIP_WORK = 3; // an outside trip (research, install) counts as this many edits for the harbour

// The airport is a late reward: its steps are far apart. A young project has one only once it has called a
// connected service (an MCP tool); a big old one has a proper airport whether it ever did or not.
export const AIRPORT_STEPS = [0, 1, 800, 2500, 6000, 12000, 20000];
const AIRPORT_FILES = [0, Infinity, 300, 1000, 3000, 5000]; // a project this big has one that far along from the first day (no more than 5000 are counted: server/town/scan.ts)
export const FLIGHT_WORK = 3; // a flight counts as this many edits for the airport

export type Work = {
  folders: Record<string, number>; // folder ('' for the root) -> edits of its files
  total: number; //                   every edit in the project
  trips: number; //                   web research and installs
  flights?: number; //                calls to connected services; none yet if missing
};

export type Levels = {
  districts: Record<number, number>; // district id (shared/masterPlan.ts) -> level; modern towns only
  town: number; //                      the bridges, the next island
  harbour: number;
};

export function noWork(): Work {
  return { folders: {}, total: 0, trips: 0 };
}

// The level this much work has reached, on these steps.
export function levelFor(work: number, steps: number[]): number {
  let level = 0;
  while (level < MAX_LEVEL && work >= steps[level + 1]!) level++;
  return level;
}

// The airport's level, 0 (none) to 6 (shared/city/airport.ts).
// files: how many the project has.
export function airportLevel(work: Pick<Work, 'total' | 'flights'>, files = 0): number {
  const flights = work.flights ?? 0, points = work.total + FLIGHT_WORK * flights;
  const level = Math.max(AIRPORT_STEPS.findLastIndex((n) => points >= n), AIRPORT_FILES.findLastIndex((n) => files >= n));
  return level > 1 || flights > 0 ? Math.max(1, level) : 0;
}

export function folderOf(file: string): string {
  const slash = file.lastIndexOf('/');
  return slash < 0 ? '' : file.slice(0, slash);
}

// Count one event (with its file relative to the project, as the server has it). Returns
// the new work, or undefined if the event isn't work.
export function countWork(work: Work, event: WorldEvent): Work | undefined {
  if (event.kind === 'edit' && event.file) {
    const folder = folderOf(event.file);
    return { ...work, folders: { ...work.folders, [folder]: (work.folders[folder] ?? 0) + 1 }, total: work.total + 1 };
  }
  if (event.kind === 'research' || event.kind === 'install') return { ...work, trips: work.trips + 1 };
  if (event.kind === 'flight') return { ...work, flights: (work.flights ?? 0) + 1 };
  return undefined;
}

// `a` without `b` (never below 0): the work done before a replayed session, say.
export function workWithout(a: Work, b: Work): Work {
  const folders: Record<string, number> = {};
  for (const [folder, n] of Object.entries(a.folders)) {
    const left = n - (b.folders[folder] ?? 0);
    if (left > 0) folders[folder] = left;
  }
  return { folders, total: Math.max(0, a.total - b.total), trips: Math.max(0, a.trips - b.trips), ...(a.flights ? { flights: Math.max(0, a.flights - (b.flights ?? 0)) } : {}) };
}

// The town with this work, and the levels it gives: on each building (`level`) and in `levels`.
// The same town back if nothing changed, so callers can tell whether to send it again.
export function withLevels(town: TownMap, work: Work, replay = false): TownMap {
  const buildings = town.buildings.map((b) => {
    const level = levelFor(work.folders[b.folder] ?? 0, BUILDING_STEPS);
    return (b.level ?? 0) === level ? b : { ...b, level };
  });
  const levels: Levels = {
    districts: districtLevels(town, work),
    town: levelFor(work.total, TOWN_STEPS),
    harbour: levelFor(work.total + TRIP_WORK * work.trips, TOWN_STEPS),
  };
  // Clearing a building cannot unbuild the district's streets. Replays count
  // from the earlier work instead, without modifying the saved town.
  if (!replay) for (const [id, level] of Object.entries(town.levels?.districts ?? {})) {
    levels.districts[+id] = Math.max(levels.districts[+id] ?? 0, level);
  }
  const same = buildings.every((b, i) => b === town.buildings[i]) && JSON.stringify(levels) === JSON.stringify(town.levels ?? null);
  if (same && JSON.stringify(work) === JSON.stringify(town.work ?? null)) return town;
  return { ...town, buildings: same ? town.buildings : buildings, levels: same ? town.levels : levels, work };
}

// True if the levels differ (not just the work): worth sending the map to the pages again.
export function levelsChanged(a: TownMap, b: TownMap): boolean {
  const key = (t: TownMap) => JSON.stringify([t.buildings.map((x) => x.level ?? 0), t.levels ?? null]);
  return key(a) !== key(b);
}

// Each district's level, from the work on the buildings standing in it.
function districtLevels(town: TownMap, work: Work): Record<number, number> {
  if (!town.world.modern) return {};
  const plan = planOf(town, terrainOf(town));
  const sums = new Map<number, number>();
  for (const b of town.buildings) {
    const district = districtAt(plan, b.rect.x, b.rect.y);
    if (district >= 0) sums.set(district, (sums.get(district) ?? 0) + (work.folders[b.folder] ?? 0));
  }
  const out: Record<number, number> = {};
  for (const [district, sum] of sums) {
    const level = levelFor(sum, DISTRICT_STEPS);
    if (level > 0) out[district] = level;
  }
  return out;
}

function districtAt(plan: MasterPlan, x: number, y: number): number {
  const c = cellOf({ x, y });
  if (c.x < 0 || c.y < 0 || c.x >= plan.cols || c.y >= plan.rows) return -1;
  return plan.district[c.y * plan.cols + c.x]!;
}
