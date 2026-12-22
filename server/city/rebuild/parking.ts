import { walks } from '../../../shared/city/selection.ts';
import type { Choice, Placement } from '../../../shared/city/placement.ts';
import type { DevelopmentLevel } from '../../../shared/city/designRules.ts';
import type { Terrain } from '../../../shared/terrain.ts';
import { frontageLots } from './frontage.ts';
import { neighbours } from './ferries.ts';

export const workplaces = ['Office', 'Workshop or garage', 'Mixed use'];

// Shared boundary along a side or the rear guarantees the same block.
function adjacent(b: Choice, lot: Choice) {
  const a = b.rect, r = lot.rect, f = b.lot.front;
  const across = a.x < r.x+r.w && r.x < a.x+a.w;
  const along = a.y < r.y+r.h && r.y < a.y+a.h;
  return (across && ((f !== 'S' && a.y+a.h === r.y) || (f !== 'N' && r.y+r.h === a.y))) ||
    (along && ((f !== 'E' && a.x+a.w === r.x) || (f !== 'W' && r.x+r.w === a.x)));
}

export type Demand = { id: string; edits: number; level: number };
// Approved 2026-12-21: a building with no edits may share an existing lot but never gets new parking.
export function parking(city: Placement, terrain: Terrain, demand: Demand[], reserved = new Map<string,Choice>()) {
  const p = city.plan;
  const lots = reserved;
  const integrated = new Set<string>();
  if (city.designs.some(d => d.collection === 'parking-sites')) {
    for (const {id,level,edits} of demand) {
      if (edits <= 0) continue;
      const host = city.sites.get(id);
      if (host && workplaces.includes(host.design.kind) && city.integrateParking(id,level as DevelopmentLevel))
        integrated.add(id);
    }
  }
  const original = city.lots;
  city.lots = [...original,...frontageLots(city,terrain,true)];
  const links: { building: string; lot: string; route: number[]; adjacent: boolean }[] = [];
  const missing: string[] = [];
  const waiting = new Set<string>();
  for (const { id, level, edits } of demand.slice().sort((a,b) => b.edits-a.edits)) {
    const site = city.sites.get(id);
    if (!site || ![...workplaces,'Town hall or headquarters'].includes(site.design.kind)) continue;
    if (integrated.has(id)) {
      links.push({building:id, lot:id, route:[site.door], adjacent:false});
      continue;
    }
    const d = walks(p,site.door);
    function rank(c: Choice) {
      const steps = d[c.door]!;
      if (steps < 0 || steps > 4 || c.extra.length || p.rail[c.door]) return;
      return [adjacent(site!,c) ? 0 : 1,steps,c.rect.w*c.rect.h];
    }
    const shared = [...lots].filter(([,c]) => rank(c)).sort(([,a],[,b]) =>
      rank(a)![0]! - rank(b)![0]! || d[a.door]!-d[b.door]!)[0];
    if (edits <= 0 && !shared) { missing.push(id); waiting.add(id); continue; }
    // Its own lot, unless the building has since moved out of reach of it.
    const mine = 'parking-' + id, own = lots.get(mine);
    const key = own && rank(own) ? mine : shared?.[0] ?? (own ? mine + '-2' : mine);
    const lot = lots.get(key) ?? city.parking(key,level as DevelopmentLevel,rank);
    if (!lot) { missing.push(id); continue; }
    lots.set(key,lot);
    const route = [lot.door];
    while (route.at(-1) !== site.door) {
      const j = route.at(-1)!;
      route.push(neighbours(j,p.cols,d.length).find(i => d[i] === d[j]!-1)!);
    }
    links.push({ building: id, lot: key, route, adjacent: adjacent(site,lot) });
  }
  city.lots = original;
  return { links, missing, waiting, lots, integrated };
}
