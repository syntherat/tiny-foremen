// Grow a town in place when files are added or removed.
//
// The town you are watching should never reshuffle, so nothing that is
// already built ever moves:
//
//   file removed      -> its desk goes (the spot is free for a new file)
//   building emptied  -> the building goes (the land is free again)
//   file added        -> the first free desk in its folder's building
//   no free desk,     -> a new building on free land, as near as possible to its
//   or a new folder      folder's building (or its nearest parent folder's), with
//                        a new path or road, and now and then a structure
//
// It's the same placing as for a new town (settle.ts). An emptied building's
// lot stays cleared, filled land, free to build on again. Roads, paths and
// structures stay, and new ones are added after them. When an island has no good
// land left, a new one opens nearby, joined to it by a big bridge (isles.ts); the
// map gets bigger for it, at its right and bottom edges only.

import path from 'node:path';
import { lotOf, type Building, type Point, type TownMap } from '../../shared/town.ts';
import { buildingBlockSize, deskSlots, raiseBuilding } from './layout.ts';
import { raiseModern } from './planned.ts';
import { Settler } from './settle.ts';

const NEW_FOLDER_SPARE = 4; // free desks in a new folder's building

export function growTown(town: TownMap, files: string[], truncated: boolean): TownMap {
  const wanted = new Set(files);
  const onMap = new Set(town.buildings.flatMap((b) => b.desks.map((d) => d.file)));
  const added = files.filter((f) => !onMap.has(f)).sort();
  const removed = [...onMap].some((f) => !wanted.has(f));
  if (added.length === 0 && !removed) return town; // nothing changed

  // 1. Removed files lose their desks; empty buildings go, and leave a cleared lot.
  const kept = town.buildings.map((b) => ({ ...b, desks: b.desks.filter((d) => wanted.has(d.file)) }));
  const buildings = kept.filter((b) => b.desks.length > 0);
  const emptied = kept.filter((b) => b.desks.length === 0).map((b) => lotOf(b.rect));
  const grown: TownMap = { ...town, buildings, cleared: [...town.cleared, ...emptied], fileCount: files.length, truncated };

  // 2. Added files take the free desks of their folder.
  const homeless = new Map<string, string[]>();
  for (const [folder, newFiles] of groupByFolder(added)) {
    const homes = buildings.filter((b) => b.folder === folder);
    const left = newFiles.filter((file) => !seat(file, homes));
    if (left.length > 0) homeless.set(folder, left);
  }
  if (homeless.size === 0) return grown;

  // 3. The rest get new buildings. A modern town takes plots from its plan (planned.ts).
  if (town.world.modern) return raiseModern(grown, homeless);
  //    Else a brand-new folder is usually being filled right now, so it gets room for a few more files.
  const settler = new Settler(grown, { spreads: true });
  for (const [folder, newFiles] of homeless) {
    const isNewFolder = !buildings.some((b) => b.folder === folder);
    raiseBuilding(settler, folder, newFiles, buildingBlockSize(newFiles.length, isNewFolder ? NEW_FOLDER_SPARE : undefined));
  }
  return settler.town;
}

// Give a file the first free desk in these buildings. False if there is none.
function seat(file: string, homes: Building[]): boolean {
  for (const home of homes) {
    const slot = freeSlot(home);
    if (!slot) continue;
    home.desks.push({ file, ...slot });
    return true;
  }
  return false;
}

function groupByFolder(files: string[]): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const file of files) {
    const folder = path.posix.dirname(file) === '.' ? '' : path.posix.dirname(file);
    groups.set(folder, [...(groups.get(folder) ?? []), file]);
  }
  return groups;
}

function freeSlot(b: Building): Point | undefined {
  const used = new Set(b.desks.map((d) => `${d.x},${d.y}`));
  return deskSlots(b.rect).find((s) => !used.has(`${s.x},${s.y}`));
}
