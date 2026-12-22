// Every folder's address in the new plan, then its upgrades and parking.
import { terrainOf } from '../../../shared/terrain.ts';
import { catalogue, original126 } from '../../../shared/city/catalogue.ts';
import { Placement } from '../../../shared/city/placement.ts';
import { start, develop } from '../../../shared/city/development.ts';
import { CELL } from '../../../shared/city/cityPlan.ts';
import { BUILDING_STEPS } from '../../../shared/work.ts';
import type { DevelopmentLevel } from '../../../shared/city/designRules.ts';
import { crossings, travel } from './ferries.ts';
import { frontageLots } from './frontage.ts';
import { parking, workplaces } from './parking.ts';
import { recount } from './districts.ts';
import type { CityPlan } from '../../../shared/city/cityPlan.ts';
import type { Architecture, Folder } from '../../../shared/city/selection.ts';
import type { Levels } from '../../../shared/work.ts';
import type { ModernWorld } from '../../../shared/worldShape.ts';

// One folder of the older town. annexes: further buildings it had there besides the first.
export type Row = { id: string; folder: Folder; district: number; level: number; edits: number; annexes?: number };
export type Draft = { plan: CityPlan; world: ModernWorld; overlay: { styles: Architecture; folders: Row[]; levels: Levels | null } };

// The nearest workplace with a cell to spare: one folder per cell of its footprint, its own included.
export function nearestSuite(city: Placement, hosts: string[], counts: Map<string, number>, distance: Int32Array) {
  let best = Infinity, host: string | undefined;
  for (const id of hosts) {
    const s = city.sites.get(id)!, d = distance[s.door]!;
    if ((counts.get(id) ?? 1) >= s.rect.w*s.rect.h || d < 0 || d >= best) continue;
    host = id;
    best = d;
  }
  return host;
}

export function compare(review: Draft, stage: 'compact' | 'frontage' | 'connected' = 'connected', early = true, updated = false, track?: Set<number>) {
  const { plan, world, overlay } = review;
  const terrain = terrainOf(world);
  const city = new Placement(plan,overlay.styles,original126);
  const centre = plan.centres[0]!.cell;
  const links = stage === 'connected' ? crossings(plan,terrain,centre.y*plan.cols+centre.x) : [];
  for (const link of links) for (const i of [...link.approach,...link.exit]) {
    city.protectedCells.add(Math.floor(i/terrain.width/CELL)*plan.cols + Math.floor(i%terrain.width/CELL));
  }
  // Given the drawn track, nothing is placed under it and no door opens onto it.
  if (track) {
    for (const i of track) city.protectedCells.add(i);
    plan.road.forEach((r, i) => { if (r && (plan.rail[i] || track.has(i))) city.noDoors.add(i); });
  }
  const extra = stage === 'compact' ? [] : frontageLots(city,terrain);
  const rootRow = overlay.folders.find(row => !row.folder.path);
  if (!rootRow) throw Error('Missing project root');
  const hall = start(city, { id: rootRow.id, folder: rootRow.folder, level: 0 });
  if (!hall) throw Error('No reachable root');
  const pending = overlay.folders.map(row => {
    const { id, folder } = row;
    const request = { id, folder, level: 0 } as const;
    const building = row === rootRow ? hall : start(city,request);

    return { row, building };
  });
  // Local choices, including fallbacks, have priority over all remote sites.
  const root = city.addresses.get('');
  if (!root) throw Error('No reachable root');
  const reserved = early && stage === 'connected' ? parking(city,terrain,pending.map(({row}) => row)).lots : undefined;
  function retry() {
    for (const item of pending) {
      const { id, folder } = item.row;
      if (!city.shared.delete(id)) continue;
      city.addresses.delete(folder.path);
      item.building = start(city,{ id, folder, level: 0 });
    }
  }
  if (extra.length) {
    city.lots.push(...extra);
    retry();
  }
  city.distance = travel(plan,city.sites.get(root)!.door,links);
  if (links.length) retry();
  for (const { row, building } of pending) if (building) develop(city,building,row.edits);
  // A folder that had grown into several buildings keeps one address. The others become annexes of
  // the same kind and style near it, once every folder has its address.
  for (const { row } of pending) {
    const site = city.sites.get(row.id);
    for (let n = 1; site && n <= (row.annexes ?? 0); n++)
      city.place({ id: row.id + '/annex-' + n, kind: site.design.kind, level: row.level as DevelopmentLevel }, undefined, site);
  }
  const own = pending.filter(({row}) => city.sites.has(row.id));
  const hosts = own.filter(({row}) => workplaces.includes(city.sites.get(row.id)!.design.kind));
  const counts = new Map<string,number>();
  const distances = new Map<number,Int32Array>();
  const folders = pending.map(({ row, building }) => {
    const { id, folder, edits, level, district } = row;
    let host = city.shared.get(id) ?? id;
    let suite = '';
    if (host !== id) {
      const origin = city.sites.get(host)!.door;
      if (!distances.has(origin)) distances.set(origin,travel(plan,origin,links));
      const near = nearestSuite(city, hosts.map(({row: h}) => h.id), counts, distances.get(origin)!);
      if (near) {
        host = near;
        const number = (counts.get(host) ?? 1)+1;
        counts.set(host,number);
        city.shared.set(id,host);
        city.addresses.set(folder.path,host);
        suite = folder.path + ' · Suite ' + number;
      }
    }
    const site = city.sites.get(host)!;
    const status = host === id ? 'Own' : suite ? 'Suite' : 'Parent';
    return { id, path: folder.path, host, suite, status, level, edits, district, target: site.lot.district,
      destination: { id, door: site.door }, history: host === id ? building!.history :
        BUILDING_STEPS.flatMap((n,l) => n <= edits ? [{ level: l, edits: n }] : []) };
  });
  const demand = own.map(({row}) => ({ ...row, edits: folders.reduce((n,f) =>
    n + (f.host === row.id && f.status !== 'Parent' ? f.edits : 0),0) }));
  let parkingReview = stage === 'connected' ? parking(city,terrain,demand,reserved) : undefined;
  if (updated && parkingReview) {
    city.designs = catalogue;
    parkingReview = parking(city,terrain,demand,parkingReview.lots);
    // A lot its building no longer needs, having got parking of its own, gives its land back.
    for (const id of [...parkingReview.lots.keys()]) if (!parkingReview.links.some(l => l.lot === id)) {
      city.release(id);
      parkingReview.lots.delete(id);
    }
  }
  const suites = folders.filter(f => f.status === 'Suite').length;
  return { city, links, folders, parkingReview, own: own.length, suites, overflow: folders.length-own.length-suites,
    infill: own.filter(({row}) => extra.includes(city.sites.get(row.id)!.lot)).length,
    progress: recount(overlay.levels?.districts ?? {},folders) };
}
