// Ruins: what a deletion leaves behind. When a file goes, its desk becomes a
// little pile of rubble for a while; when a whole folder goes, its building's
// lot is left strewn with rubble. This file only works out where the rubble
// goes, by comparing the town before and after; client/ruins.ts draws it.

import type { Rect, TownMap } from './town.ts';

export type RuinSpot = {
  x: number; // tile
  y: number;
  label: string; // what was there: 'src/old.ts', or 'src/legacy/ (folder)'
  // For a deleted file in a building that still stands: that building's
  // folder. The rubble sits inside it on purpose, so it must not count as the
  // land being built over (see ruinCovered).
  home?: string;
};

// More ruins than this at once is not someone deleting files: it's a branch
// switch, a big checkout or a relayout, where much of the town moves at once.
// Rubble everywhere would be noise, and wrong, so we show none.
export const MAX_RUINS = 40;

export function ruinsBetween(before: TownMap, after: TownMap): RuinSpot[] {
  const filesAfter = new Set(after.buildings.flatMap((b) => b.desks.map((d) => d.file)));
  const standing = new Set(after.buildings.map((b) => `${b.rect.x},${b.rect.y}`));

  const spots: RuinSpot[] = [];
  for (const b of before.buildings) {
    if (!standing.has(`${b.rect.x},${b.rect.y}`)) {
      // The whole building is gone: rubble over its floor, not per desk.
      spots.push(...floorSpots(b.rect, `${b.folder ? b.folder + '/' : './'} (folder)`));
      continue;
    }
    for (const d of b.desks) {
      if (!filesAfter.has(d.file)) spots.push({ x: d.x, y: d.y, label: d.file, home: b.folder });
    }
  }

  const left = spots.filter((s) => !ruinCovered(s, after));
  return left.length > MAX_RUINS ? [] : left;
}

// Has the land under this ruin been reused in `map`? True if a desk now
// stands on its tile, or the tile is inside a building other than the one
// the ruin belongs to. Used both when ruins appear and to clear them later.
export function ruinCovered(spot: RuinSpot, map: TownMap): boolean {
  for (const b of map.buildings) {
    if (!inRect(spot.x, spot.y, b.rect)) continue;
    if (b.folder !== spot.home) return true;
    if (b.desks.some((d) => d.x === spot.x && d.y === spot.y)) return true;
  }
  return false;
}

// Every other tile of the floor (inside the walls), in a checker pattern, so
// the lot looks strewn rather than paved. Always at least one spot.
function floorSpots(r: Rect, label: string): RuinSpot[] {
  const inner = { x: r.x + 1, y: r.y + 1, w: Math.max(1, r.w - 2), h: Math.max(1, r.h - 2) };
  const spots: RuinSpot[] = [];
  for (let x = inner.x; x < inner.x + inner.w; x++) {
    for (let y = inner.y; y < inner.y + inner.h; y++) {
      if ((x + y) % 2 === 0) spots.push({ x, y, label });
    }
  }
  if (spots.length === 0) spots.push({ x: inner.x, y: inner.y, label });
  return spots;
}

function inRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}
