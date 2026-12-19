// The sea chart: every project as an island, to travel between (client/atlas.ts).

import { buildingKind } from './kinds.ts';
import type { ProjectInfo, TownMap } from './town.ts';

// started: it has a town. fog: known from Claude's records, never started.
// hidden: in the fog, and off the chart.
export type ProjectState = 'started' | 'fog' | 'hidden';

export type ChartIsland = ProjectInfo & {
  used: number; //   ms: when Claude last worked there, or you last visited
  // Its saved town's version, for GET /api/island: the picture only needs
  // drawing again when this changes. '' if there is no saved town to draw.
  sketch: string;
  files: number;
  buildings: number;
};

export type FogIsland = { folder: string; name: string; used: number; hidden: boolean };

export type Chart = { islands: ChartIsland[]; fog: FogIsland[] };

export type SortBy = 'recent' | 'busy' | 'name';

// Islands that need you come first when sorting by busy: a raised hand, then workers.
export function sortIslands<T extends { name: string; used: number; workers?: number; asking?: number }>(islands: T[], by: SortBy): T[] {
  const recent = (a: T, b: T) => b.used - a.used;
  const orders: Record<SortBy, (a: T, b: T) => number> = {
    recent,
    busy: (a, b) => (b.asking ?? 0) - (a.asking ?? 0) || (b.workers ?? 0) - (a.workers ?? 0) || recent(a, b),
    name: (a, b) => a.name.localeCompare(b.name),
  };
  return [...islands].sort(orders[by]);
}

// A town with its files taken out: enough to draw it small, and much less to send.
export function sketchOf(town: TownMap): TownMap {
  return {
    ...town,
    buildings: town.buildings.map((b) => ({ ...b, planned: b.planned ?? { kind: buildingKind(b), files: b.desks.length + b.hiddenFiles }, desks: [] })),
  };
}
