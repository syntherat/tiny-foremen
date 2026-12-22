// Reads one saved town of any age and gets it ready to rebuild. Nothing is written, and the
// project's own folder is never opened: the file list is the one in the save.
//
//   a modern town (version 2)   the repairs the app makes when it opens it, on a copy
//   an older island town        its folders, at level 0 (it never counted work), with the yards,
//                               depot and structures the app gives a town of that size today
//   anything else               refused with the reason: its file stays as it is
import { withAvenues } from '../../town/avenues.ts';
import { buildModernTown, mendTown, withHarbour, withOutside } from '../../town/planned.ts';
import { isIgnored } from '../../town/scan.ts';
import { TOWN_VERSION } from '../../town/saved.ts';
import type { TownMap } from '../../../shared/town.ts';
import { noWork, withLevels } from '../../../shared/work.ts';

export type Prepared = {
  version: number;
  original: TownMap; // as it was saved
  town: TownMap; //     what is rebuilt
  notes: string[]; //   what was done to it, in plain words
};
export class Unreadable extends Error {}

// ignored: the project's own .tinyforemenignore, for what it asked to leave out since the save.
export function prepare(json: string, ignored: string[] = []): Prepared {
  let version: number, original: TownMap;
  try {
    ({ version, town: original } = JSON.parse(json) as { version: number; town: TownMap });
  } catch {
    throw new Unreadable('the file is not whole');
  }
  if (version > TOWN_VERSION) throw new Unreadable(`saved by newer code (version ${version})`);
  if (!original?.world || !original.project || !Array.isArray(original.buildings)) throw new Unreadable('there is no town in the file');
  const notes: string[] = [];
  const kept = without(original, ignored), left = original.buildings.length - kept.buildings.length;
  if (left) notes.push(`${left} folders left out, as the project's ignore file asks`);
  const town = original.world.modern ? repaired(structuredClone(kept), notes) : modernised(kept, notes);
  return { version, original, town, notes };
}

function without(town: TownMap, ignored: string[]): TownMap {
  if (!ignored.length) return town;
  const buildings = town.buildings.map(b => ({ ...b, desks: b.desks.filter(d => !isIgnored(d.file, ignored)) }))
    .filter((b, i) => b.desks.length || !town.buildings[i]!.desks.length);
  return { ...town, buildings, fileCount: buildings.reduce((n, b) => n + b.desks.length + b.hiddenFiles, 0) };
}

function repaired(saved: TownMap, notes: string[]): TownMap {
  const mended = mendTown(withOutside(saved));
  const town = withAvenues(withHarbour(withLevels(mended, mended.work ?? noWork())));
  if (!saved.depot && town.depot) notes.push('Got the outside road and depot it was missing');
  const more = town.structures.length - saved.structures.length;
  if (more > 0) notes.push(`Got ${more} structures its buildings had already earned`);
  if (!saved.work) notes.push('Saved before work was counted: every level is 0');
  return town;
}

function modernised(saved: TownMap, notes: string[]): TownMap {
  const today = buildModernTown(saved.project, saved.buildings.flatMap(b => b.desks.map(d => d.file)), saved.truncated);
  notes.push('An older island town: rebuilt from its folders at level 0, because it never counted work');
  notes.push(`Its ${saved.structures.length} old structures give way to the ${today.structures.length} modern ones a town of its size gets today`);
  return {
    ...today, buildings: saved.buildings.map(b => ({ ...b, level: 0 })), fileCount: saved.fileCount,
    roads: [], // it never built a bridge to another island, so it carries none
  };
}
