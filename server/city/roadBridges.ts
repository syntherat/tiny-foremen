// Building road bridges over the sea (shared/city/roadBridges.ts, docs/sea.md). A city whose work has earned one builds it
// where it fits best between two islands no road joins yet, one at a time. Its land is kept from then on, and nothing that
// stands moves. A city has none until they are turned on for it, which only the user's own command does.
import fs from 'node:fs';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import { bridgePlaces, bridgesEarned, clearOfPiers, ROAD_BRIDGE, type RoadBridgeSite } from '../../shared/city/roadBridges.ts';
import { sceneryOf } from '../../shared/city/scenery.ts';
import { terrainOf } from '../../shared/terrain.ts';
import type { TownMap } from '../../shared/town.ts';
import { backupStore } from './persistence/backup.ts';
import { loadCity, updateCity } from './persistence/cities.ts';
import { backupDir, inTransaction, openStore, storeFile } from './persistence/store.ts';
import { allWorlds, eventsOf, loadPlan } from './persistence/worlds.ts';
import { gentlePlan } from './railway/gentle.ts';
import type { City } from './rebuild/rebuild.ts';
import { viewOf } from './view.ts';

type Grown = { city: City; changes: { kind: string; data: Record<string, unknown> }[] };
type Town = Parameters<typeof viewOf>[2];

const TRIED = 24; // places looked at closely, best first: each takes a moment

// The city with the next bridge it has earned, if there is a place for one. now: when it begins to build, in ms;
// left out, it stands there already, and all it has earned are built.
export function withRoadBridges(plan: CityPlan, city: City, town: Town, now?: number): Grown {
  let next = city; const changes: Grown['changes'] = [];
  while (next.roadBridges && next.roadBridges.length < bridgesEarned(town.levels?.town ?? 0, plan.seed)) {
    if (now !== undefined && next.roadBridges.some(b => b.since && now - b.since < ROAD_BRIDGE * 1000)) break; // the crew is still at the last one
    const view = viewOf(plan, next, town), terrain = terrainOf(view), had = next.roadBridges;
    const place = bridgePlaces(view, terrain, sceneryOf(view, terrain)).slice(0, TRIED).find(({ ends }) => clearOfPiers(sceneryOf({ ...view, roadBridges: [...had, { ends }] }, terrain)));
    if (!place) break;
    const site: RoadBridgeSite = { ends: place.ends, ...(now === undefined ? {} : { since: now }) }, { cells, kind } = sceneryOf({ ...view, roadBridges: [...had, site] }, terrain).roadBridges.at(-1)!;
    next = { ...next, roadBridges: [...next.roadBridges, site], kept: { ...next.kept, cells: [...new Set([...next.kept.cells, ...cells])].sort((a, b) => a - b) } };
    changes.push({ kind: 'built', data: { what: 'Road bridge', bridge: kind, cells: cells.filter(i => !city.kept.cells.includes(i)) } });
    if (now !== undefined) break;
  }
  return { city: next, changes };
}

const ON = 'bridges-on', OFF = 'bridges-off'; // in a city's history
export type BridgesTurned = { backup: string; worlds: { name: string; bridges: number }[] };

// The user's own command: every city builds road bridges from now on, and gets those it has earned at once; or they go again.
export function setRoadBridges(dir: string, on: boolean, townOf: (project: string) => TownMap | undefined): BridgesTurned {
  const file = storeFile(dir);
  if (!fs.existsSync(file)) throw Error('there are no cities yet: start a project first');
  const db = openStore(file);
  try {
    const backup = backupStore(db, backupDir(dir), { label: on ? 'before-bridges' : 'before-bridges-off' });
    return { backup, worlds: inTransaction(db, () => allWorlds(db).flatMap(({ id, name, project }) => {
      const city = loadCity(db, id)!, plan = gentlePlan(loadPlan<CityPlan>(db, id)!, city.sites);
      if (!!city.roadBridges === on) return [];
      if (on) {
        const town = townOf(project), start: City = { ...city, roadBridges: [] };
        const { city: now, changes } = town ? withRoadBridges(plan, start, town) : { city: start, changes: [] };
        updateCity(db, id, city, now, [{ kind: ON, data: {} }, ...changes]);
        return [{ name, bridges: now.roadBridges!.length }];
      }
      const { roadBridges = [], ...rest } = city, own = new Set(eventsOf(db, id).filter(e => e.kind === 'built' && e.data.bridge).flatMap(e => e.data.cells as number[]));
      updateCity(db, id, city, { ...rest, kept: { ...city.kept, cells: city.kept.cells.filter(i => !own.has(i)) } }, [{ kind: OFF, data: {} }]);
      return [{ name, bridges: roadBridges.length }];
    })) };
  } finally { db.close(); }
}
