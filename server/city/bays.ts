// Which kerbs get a parking or loading bay (docs/bays.md), and turning them on and off. A world gets
// them only after they were turned on for it, which only the user's own command does for a city that
// was there before; a new one has them from the start. Both are dated in its history.
import fs from 'node:fs';
import { beside, SPACES, stretches, type Bay } from '../../shared/city/bays.ts';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import { GARDEN, sceneryOf } from '../../shared/city/scenery.ts';
import type { ViewSite } from '../../shared/city/view.ts';
import type { Dir } from '../../shared/masterPlan.ts';
import { terrainOf } from '../../shared/terrain.ts';
import type { TownMap } from '../../shared/town.ts';
import { backupStore } from './persistence/backup.ts';
import { loadCity, updateCity } from './persistence/cities.ts';
import { backupDir, inTransaction, openStore, storeFile } from './persistence/store.ts';
import { allWorlds, loadPlan } from './persistence/worlds.ts';
import type { City } from './rebuild/rebuild.ts';
import { workplaces } from './rebuild/parking.ts';
import { viewOf } from './view.ts';

const LOADING = ['Factory', 'Warehouse', 'Industrial campus', 'Workshop or garage', 'Shopping mall', 'Supermarket'];
const VISITED = ['Apartments', 'Shop', 'Hotel', 'Restaurant', 'Theatre']; // after the workplaces
const NEAR = 2, WALK = 4; // street cells from a building's door to its loading bay, and to its parking

// The city with the bays its streets and buildings have earned. Those it has stay, unless their street changed.
export function withBays(plan: CityPlan, city: City, town: TownMap): City {
  const view = viewOf(plan, { ...city, bays: [] }, town), scenery = sceneryOf(view, terrainOf(view)), { cols } = view;
  const owner = new Map<number, ViewSite>(), sites = new Map(view.sites.map(s => [s.id, s]));
  for (const s of view.sites) for (let y = s.rect.y; y < s.rect.y + s.rect.h; y++) for (let x = s.rect.x; x < s.rect.x + s.rect.w; x++) owner.set(y * cols + x, s);

  // The kerbs beside a building, but never in front of its door.
  type Row = { side?: Dir; open: Record<string, number>; used: number };
  const spots: { cell: number; side: Dir; row: Row; by: string }[] = [], raised = new Set(scenery.flyovers.flatMap(f => f.cells)), rails = new Set(scenery.railCells);
  for (const { cells, sides } of stretches(scenery.streets, cols, i => raised.has(i) || rails.has(i))) {
    const row: Row = { open: {}, used: 0 };
    for (const side of sides) for (const cell of cells.slice(1, -1)) {
      const by = owner.get(beside(cell, side, cols));
      if (!by || by.door === cell || by.kind === GARDEN || !['folder', 'annex', 'support'].includes(by.use)) continue;
      spots.push({ cell, side, row, by: by.id });
      row.open[side] = (row.open[side] ?? 0) + 1;
    }
  }
  const bays: Bay[] = [], taken = new Set<number>();
  // One side of a street only, and half of its kerb at most.
  const free = (s: typeof spots[number]) => !taken.has(s.cell) && (s.row.side ?? s.side) === s.side && s.row.used < Math.ceil(s.row.open[s.side]! / 2);
  const make = (s: typeof spots[number], use: Bay['use'], who: string[]) => { s.row.side = s.side; s.row.used++; taken.add(s.cell); bays.push({ cell: s.cell, side: s.side, use, for: who }); };
  for (const b of city.bays ?? []) { const s = spots.find(s => s.cell === b.cell && s.side === b.side); if (s && free(s)) make(s, b.use, b.for.filter(id => sites.has(id))); }

  const steps = (door: number, far: number) => {
    const d = new Map([[door, 0]]);
    for (const [i, n] of d) if (n < far) for (const j of scenery.ways.get(i) ?? []) if (!d.has(j)) d.set(j, n + 1);
    return d;
  };
  const serve = (site: ViewSite, use: Bay['use'], far: number) => {
    if (bays.some(b => b.use === use && b.for.includes(site.id))) return;
    const walk = steps(site.door, far), nearest = <T extends { cell: number }>(list: T[]) => list.filter(s => walk.has(s.cell)).sort((a, b) => walk.get(a.cell)! - walk.get(b.cell)! || a.cell - b.cell)[0];
    const own = use === 'loading' ? spots.find(s => s.by === site.id && free(s)) : undefined;
    if (own) return make(own, use, [site.id]);
    const shared = nearest(bays.filter(b => b.use === use && b.for.length < SPACES[use]));
    if (shared) { shared.for.push(site.id); return; }
    const spot = nearest(spots.filter(free));
    if (spot) make(spot, use, [site.id]);
  };
  // The busiest first.
  const order = view.sites.filter(s => sites.has(s.id)).sort((a, b) => b.level - a.level || b.rect.w * b.rect.h - a.rect.w * a.rect.h || a.door - b.door), parked = new Set(city.parking.map(l => l.building));
  for (const s of order) if (LOADING.includes(s.kind)) serve(s, 'loading', NEAR);
  for (const s of order) if (workplaces.includes(s.kind) && !parked.has(s.id)) serve(s, 'parking', WALK);
  for (const s of order) if (VISITED.includes(s.kind)) serve(s, 'parking', NEAR);
  return { ...city, bays: bays.sort((a, b) => a.cell - b.cell) };
}

const count = (bays: Bay[], use: Bay['use']) => bays.filter(b => b.use === use).length;
export type TurnedBays = { backup: string; worlds: { name: string; parking: number; loading: number }[] };

// On: every world gets the bays its streets have earned already. Off: they go, and nothing else changes.
export function setBays(dir: string, on: boolean, townOf: (project: string) => TownMap | undefined): TurnedBays {
  const file = storeFile(dir);
  if (!fs.existsSync(file)) throw Error('there are no cities yet: start a project first');
  const db = openStore(file);
  try {
    const backup = backupStore(db, backupDir(dir), { label: on ? 'before-bays' : 'before-bays-off' });
    const worlds = inTransaction(db, () => allWorlds(db).flatMap(({ id, name, project }) => {
      const city = loadCity(db, id)!, town = townOf(project);
      if (!!city.bays === on) return [];
      if (on && !town) throw Error(`the saved town of ${name} is missing`);
      const { bays, ...without } = city, now: City = on ? withBays(loadPlan<CityPlan>(db, id)!, city, town!) : without, said = now.bays ?? bays ?? [];
      const totals = { parking: count(said, 'parking'), loading: count(said, 'loading') };
      updateCity(db, id, city, now, [{ kind: on ? 'kerb-bays-on' : 'kerb-bays-off', data: totals }]);
      return [{ name, ...totals }];
    }));
    return { backup, worlds };
  } finally { db.close(); }
}
