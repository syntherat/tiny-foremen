// Giving the round stadium of a city its full size (docs/events.md), which only the user's own command does: it keeps
// its door and grows over empty land. Where something is in the way it stays as it is. Undo makes those small again.
import fs from 'node:fs';
import { catalogue } from '../../shared/city/catalogue.ts';
import { OPEN, type CityPlan } from '../../shared/city/cityPlan.ts';
import { cells, footprints, frontage, inside } from '../../shared/city/siteFit.ts';
import { terrainOf } from '../../shared/terrain.ts';
import type { Rect, TownMap } from '../../shared/town.ts';
import { backupStore } from './persistence/backup.ts';
import { loadCity, updateCity } from './persistence/cities.ts';
import { backupDir, inTransaction, openStore, storeFile } from './persistence/store.ts';
import { allWorlds, eventsOf, loadPlan } from './persistence/worlds.ts';
import type { City, CitySite } from './rebuild/rebuild.ts';
import { withStreets } from './spread.ts';
import { viewOf } from './view.ts';

const SMALL = catalogue.find(d => d.id === 'oval')!, BIG = catalogue.find(d => d.id === 'grounds0')!;
const holds = (a: Rect, b: Rect) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;

// Where the big one goes: round the one that stands, with the same door, on land where there is nothing.
export function roomFor(saved: CityPlan, city: City, town: TownMap, site: CitySite): Rect | undefined {
  const plan = withStreets(saved, city), view = viewOf(saved, city, town), land = terrainOf(view), { cols, rows } = plan, kept = new Set(city.kept.cells);
  const others = view.sites.filter(s => s.id !== site.id), own = plan.sites.filter(s => s.kind === 'stadium');
  const free = (i: number) => {
    const x = i % cols, y = Math.floor(i / cols);
    if (inside(site.rect, x, y)) return true;
    const ours = plan.open[i] === OPEN.reserved && own.some(s => inside(s.rect, x, y));
    return !plan.road[i] && !plan.rail[i] && !view.road[i] && !view.rail[i] && !kept.has(i) && plan.zone[i]! >= 0 && (plan.open[i] === OPEN.none || ours) &&
      !others.some(s => inside(s.rect, x, y)) && ![0, 1, 2, 3, 4, 5, 6, 7, 8].some(k => land.isWater(x * 3 + k % 3, y * 3 + Math.floor(k / 3)));
  };
  const { x, y } = site.rect, at = { rect: site.rect, front: site.front };
  // From its street back, and along it whichever way there is room.
  return footprints(at, BIG).filter(r => r.x >= 0 && r.y >= 0 && r.x + r.w <= cols && r.y + r.h <= rows && holds(r, site.rect) && cells(frontage(r, site.front), cols).includes(site.door) && cells(r, cols).every(free))
    .sort((a, b) => Math.abs(a.x - x) + Math.abs(a.y - y) - Math.abs(b.x - x) - Math.abs(b.y - y))[0];
}

export function setStadiums(dir: string, on: boolean, load: (project: string) => TownMap | undefined): { backup: string; worlds: { name: string; done: number; full: number }[] } {
  const file = storeFile(dir);
  if (!fs.existsSync(file)) throw Error('there are no cities yet: start a project first');
  const db = openStore(file);
  try {
    const backup = backupStore(db, backupDir(dir), { label: `before-stadium${on ? '' : '-off'}` });
    return { backup, worlds: inTransaction(db, () => allWorlds(db).flatMap(({ id, name, project }) => {
      const city = loadCity(db, id), town = load(project);
      if (!city || !town) return [];
      const plan = loadPlan<CityPlan>(db, id)!, past = eventsOf(db, id).filter(e => e.kind === 'stadium-grown').reverse(), changes: { kind: string; data: Record<string, unknown> }[] = [];
      let full = 0;
      const sites = city.sites.map(s => {
        if (on && s.design === SMALL.id) {
          const rect = roomFor(plan, city, town, s);
          if (!rect) { full++; return s; }
          changes.push({ kind: 'stadium-grown', data: { site: s.id, rect: s.rect, lot: s.lot, name: s.name } });
          const x = Math.min(s.lot.x, rect.x), y = Math.min(s.lot.y, rect.y);
          return { ...s, design: BIG.id, name: BIG.name, rect, lot: { x, y, w: Math.max(s.lot.x + s.lot.w, rect.x + rect.w) - x, h: Math.max(s.lot.y + s.lot.h, rect.y + rect.h) - y } };
        }
        const was = !on && s.design === BIG.id ? past.find(e => e.data.site === s.id)?.data as { rect: Rect; lot: Rect; name: string } | undefined : undefined;
        if (!was) return s;
        changes.push({ kind: 'stadium-small', data: { site: s.id } });
        return { ...s, design: SMALL.id, name: was.name, rect: was.rect, lot: was.lot };
      });
      if (changes.length) updateCity(db, id, city, { ...city, sites }, changes);
      return changes.length || full ? [{ name, done: changes.length, full }] : [];
    })) };
  } finally { db.close(); }
}
