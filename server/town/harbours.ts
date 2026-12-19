// Gives a town saved before harbours had designs one of its own.
//
// Its pier stays where it is (its road ends there), and nothing that's built may be
// in the way, so we go through designs until one fits: first of the size the town's
// seed asks for, then of any size. Never one with fewer berths than it had. If none
// fits, it keeps the harbour it has.

import { harbourOf, planHarbour, settled, type Harbour } from '../../shared/harbour.ts';
import { CLASSIC, designOf, type HarbourDesign } from '../../shared/harbourDesign.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { deckOf, lotOf, yardsOf, type Rect, type TownMap } from '../../shared/town.ts';

const TRIES = 40; // of each kind

export function withHarbourDesign(town: TownMap): TownMap {
  if (town.harbour) return town;
  const old = harbourOf({ ...town });
  if (!old) return { ...town, harbour: CLASSIC };
  return { ...town, harbour: designFor(town, old) };
}

function designFor(town: TownMap, old: Harbour): HarbourDesign {
  const terrain = terrainOf(town), { seed } = town.world;
  const { size } = designOf(seed);
  const lots = [...town.buildings, ...yardsOf(town), ...town.structures].map((b) => lotOf(b.rect));
  const decks = (town.bridges ?? []).map((b) => lotOf(deckOf(b)));
  const onWay = new Set([...town.roads, ...town.paths].flatMap((w) => w.points).map((p) => `${p.x},${p.y}`));
  const onPier = new Set(old.pier.map((p) => `${p.x},${p.y}`));

  const fits = (h: Harbour) => {
    if (h.berths.length < old.berths.length) return false;
    if ([...lots, ...decks].some((r) => overlap(r, h.area))) return false;
    if (h.frontage.some((r) => anyTile(r, (x, y) => onWay.has(`${x},${y}`)))) return false;
    // No bridge or path over the berths' water.
    return !anyTile(h.area, (x, y) => {
      const k = (x - h.landing.x) * h.out.x + (y - h.landing.y) * h.out.y;
      return k > 1 && onWay.has(`${x},${y}`) && !onPier.has(`${x},${y}`);
    });
  };
  for (const wanted of [size, undefined]) {
    for (let n = 0; n < TRIES; n++) {
      const plan = planHarbour(terrain, town, old.landing, old.out, designOf(seed + n * 31, wanted));
      if (fits(plan)) return settled(plan);
    }
  }
  return settled(old);
}

function overlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function anyTile(r: Rect, test: (x: number, y: number) => boolean): boolean {
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (test(x, y)) return true;
  return false;
}
