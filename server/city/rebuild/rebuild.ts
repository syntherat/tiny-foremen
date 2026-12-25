// The one approved rebuild (step 8.6E): a saved town in, its city on the new plan out. It only
// works things out. Saving it is persistence/cities.ts, and nothing here reads or writes a file.
import type { RoadBridgeSite } from '../../../shared/city/roadBridges.ts';
import type { Hydrant } from '../../../shared/city/hydrants.ts';
import type { Bay } from '../../../shared/city/bays.ts';
import { cityPlan, planWithHall, type BridgeSite, type CityPlan, type CityPlot, type Zone } from '../../../shared/city/cityPlan.ts';
import { original126 } from '../../../shared/city/catalogue.ts';
import { start } from '../../../shared/city/development.ts';
import { STYLES } from '../../../shared/city/designRules.ts';
import { Placement, type Choice } from '../../../shared/city/placement.ts';
import type { Architecture } from '../../../shared/city/selection.ts';
import { fileKind, type FileKind } from '../../../shared/kinds.ts';
import { cellOf, planOf } from '../../../shared/masterPlan.ts';
import { noise } from '../../../shared/noise.ts';
import { terrainOf } from '../../../shared/terrain.ts';
import type { Point, Rect, RoadUpgrade, TownMap } from '../../../shared/town.ts';
import { noWork, type Work } from '../../../shared/work.ts';
import { newWorld } from '../../../shared/city/planWorld.ts';
import { compare, type Draft, type Row } from './addresses.ts';
import { builtBridges, carry } from './carry.ts';
import { checkCity, checkComparison } from './check.ts';
import type { Suburb } from '../spread.ts';
import type { Crossing } from './ferries.ts';
import { drawnTrack } from '../../../shared/city/drawnTrack.ts';
import { hallParcel } from './hall.ts';
import type { AirportSite } from '../../../shared/city/airportSite.ts';

export type SiteUse = 'folder' | 'annex' | 'parking' | 'yard' | 'depot' | 'structure' | 'support';
export type CitySite = {
  id: string; use: SiteUse; design: string; name: string; kind: string;
  rect: Rect; door: number; front: CityPlot['front']; zone: Zone; district: number; lot: Rect;
  reserved: boolean; // land kept, nothing built: the hall of a project with no files of its own
};
export type Address = {
  id: string; folder: string; files: number; site: string; how: 'own' | 'suite' | 'parent'; suite: string;
  edits: number; level: number; history: { level: number; edits: number }[];
};
export type City = {
  styles: Architecture;
  work: Work;
  sites: CitySite[];
  addresses: Address[];
  districts: { id: number; edits: number; level: number }[];
  unplaced: { what: string; why: string }[]; // what the older town had that found no room
  elsewhere: { folder: string; edits: number }[]; // work in folders that have no building: kept in the totals
  harbour: { landing: Point; out: Point } | null;
  ferries: Crossing[];
  bridges: BridgeSite[];
  roadBridges?: RoadBridgeSite[]; //    from island to island, over the sea (roadBridges.ts); none until turned on for this city
  parking: { building: string; lot: string; route: number[] }[];
  streets: { built: number[]; upgrades: Record<string, RoadUpgrade>; added?: number[]; suburbs?: Suburb[] }; // what a grown city has added to its plan (spread.ts)
  kept: { cells: number[]; doors: number[] }; // land no building may take, and street cells no door may open onto
  nextFolder: number; // the number of the next new folder's site: never used twice
  crossings: { cells: number[]; verdict: string; signals: boolean; clearStop: boolean; set: number }[];
  bays?: Bay[]; //                      parking and loading at the kerb (bays.ts); none until turned on for this city
  hydrants?: Hydrant[]; //              in the order they were put up (hydrants.ts); none before its first fire station
  goods?: { given: number }; //         farms and industry are on (docs/goods.md); given: how many buildings it got beyond what its work had earned
  utilities?: { given: number }; //     power, water and recycling are on (docs/utilities.md); given: as above
  byLand?: { edits: number }; //        new homes, gardens and works go by the air and the land value (choices.ts); edits: its work when that was turned on
  savings?: number; //                 coins put by (money.ts); none until turned on for this city
  airport?: AirportSite; //            its land, from the start, and how far it has got (airport.ts); none until turned on for this city
  stations?: Record<string, string>; // the names given so far, by where the station is (stationNames.ts)
};
export type Rebuilt = { plan: CityPlan; city: City; moved: { id: string; name: string }[]; losses: string[]; draft: Draft; carried: ReturnType<typeof carry> };

// The city plan's 60/30/10 mix: a main and a second style from the world's seed. Experimental
// designs are the rare accents, never the main style.
export function stylesOf(seed: number): Architecture {
  const pool = STYLES.filter(s => s !== 'experimental');
  const dominant = pool[Math.floor(noise(seed, 71, 7) * pool.length)]!;
  const rest = pool.filter(s => s !== dominant);
  return { dominant, complement: rest[Math.floor(noise(seed, 72, 7) * rest.length)]! };
}

// One row per folder, in the order they were built. The hall's row is always there.
export function rowsOf(town: TownMap): Row[] {
  const old = town.world.modern && town.roads.length ? planOf(town, terrainOf(town)) : undefined;
  const work = town.work ?? noWork(), rows = new Map<string, Row & { kinds: FileKind[] }>();
  town.buildings.forEach((b, i) => {
    const kinds = b.desks.map(d => fileKind(d.file)), files = b.desks.length + b.hiddenFiles;
    const row = rows.get(b.folder);
    if (row) {
      row.annexes = (row.annexes ?? 0) + 1;
      row.folder.files += files;
      row.kinds.push(...kinds);
      return;
    }
    const p = cellOf(b.rect);
    rows.set(b.folder, { id: 'folder-' + i, folder: { path: b.folder, files }, kinds, district: old?.district[p.y * old.cols + p.x] ?? -1,
      level: b.level ?? 0, edits: work.folders[b.folder] ?? 0 });
  });
  const out = [...rows.values()].map(({ kinds, ...row }) => ({ ...row, folder: { ...row.folder, contents: mostOf(kinds) } }));
  if (!rows.has('')) out.unshift({ id: 'hall', folder: { path: '', files: 0, contents: 'other' }, district: -1, level: 0, edits: 0 });
  return out;
}

export function mostOf(kinds: FileKind[]): FileKind {
  const counts = new Map<FileKind, number>();
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'other';
}

export function rebuild(town: TownMap, styles = stylesOf(town.world.seed)): Rebuilt {
  const world = newWorld(town.world.seed, town.world.homeGrow), terrain = terrainOf(world), earned = builtBridges(town);
  const folders = rowsOf(town), root = folders.find(r => !r.folder.path)!;
  let plan = cityPlan(world.world, terrain, earned);
  if (!start(new Placement(plan, styles, original126), { id: root.id, folder: root.folder, level: 0 })) {
    const parcel = hallParcel(plan, terrain);
    if (!parcel) throw Error('no legal site for the hall');
    plan = planWithHall(world.world, terrain, { ...parcel, previous: plan }, earned);
  }
  const draft: Draft = { plan, world, overlay: { styles, folders, levels: town.levels ?? null } };
  const hallFits = (p: CityPlan, track: Set<number>) => {
    const city = new Placement(p, styles, original126);
    for (const i of track) city.protectedCells.add(i);
    p.road.forEach((r, i) => { if (r && (p.rail[i] || track.has(i))) city.noDoors.add(i); });
    return !!start(city, { id: root.id, folder: root.folder, level: 0 });
  };
  const settle = (track?: Set<number>) => {
    const placed = compare(draft, 'connected', true, true, track);
    checkComparison(draft, placed);
    return carry({ town, world, plan }, placed);
  };
  let carried = settle();
  // Buildings under the drawn track move afterwards. In a full city there may be nowhere left to
  // move to: then the track is kept clear from the start.
  if (carried.moved.some(m => !m.to)) {
    let track = drawnTrack(plan), clear: ReturnType<typeof settle> | undefined;
    if (!hallFits(plan, track)) { // the hall's own plot is under the track: cut it a clear one
      const parcel = hallParcel(plan, terrain, track);
      const other = parcel && planWithHall(world.world, terrain, { ...parcel, previous: plan }, earned);
      if (other && hallFits(other, drawnTrack(other))) { plan = draft.plan = other; track = drawnTrack(plan); clear = settle(track); }
    } else clear = settle(track);
    if (clear) carried = clear; // otherwise what has nowhere to go stays, and is listed
  }
  const city = cityOf(town, draft, carried);
  checkCity(plan, city, { folders: new Set(town.buildings.map(b => b.folder)), edits: town.work?.folders ?? {} });
  return { plan, city, draft, carried, moved: carried.moved.filter(m => m.to).map(({ id, name }) => ({ id, name })), losses: carried.final.progress.losses };
}

export function siteOf(id: string, s: Choice, use: SiteUse, name: string, reserved: boolean): CitySite {
  return { id, use, design: s.design.id, name, kind: s.design.kind, rect: s.rect, door: s.door, front: s.lot.front, zone: s.lot.zone,
    district: s.lot.district, lot: s.lot.rect, reserved };
}

function cityOf(town: TownMap, { plan, overlay }: Draft, carried: ReturnType<typeof carry>): City {
  const { city, final, places, harbour, links, bridges, streets, crossings } = carried;
  const work = town.work ?? noWork(), rows = new Map(overlay.folders.map(r => [r.id, r]));
  const carriedNames = new Map(places.map(p => [p.id, p.name]));
  const useOf = (id: string): SiteUse => rows.has(id) ? 'folder' : id.startsWith('parking-') ? 'parking' : id.startsWith('yard-') ? 'yard' :
    id === 'depot' ? 'depot' : id.startsWith('structure-') ? 'structure' : 'annex';
  const sites = [...city.sites].map(([id, s]) => siteOf(id, s, useOf(id), carriedNames.get(id) ?? s.design.name, id === 'hall'));
  const unplaced: City['unplaced'] = [];
  for (const r of overlay.folders) for (let n = 1; n <= (r.annexes ?? 0); n++) {
    if (!city.sites.has(r.id + '/annex-' + n)) unplaced.push({ what: (r.folder.path || 'Project root') + ', annex ' + n, why: 'no room near it for another building of its kind' });
  }
  for (const p of places) if (!p.site) unplaced.push({ what: p.name, why: 'no free land that suits it' });
  for (const m of carried.moved) if (!m.to) unplaced.push({ what: m.name, why: 'still under the drawn railway, no other land fits' });
  if (town.harbourAt && !harbour) unplaced.push({ what: 'Harbour', why: 'no clear shore on its reserved site' });
  for (let i = 0; i < bridges.lost; i++) unplaced.push({ what: 'Bridge', why: 'no crossing short enough' });
  const housed = new Set(town.buildings.map(b => b.folder));
  return {
    styles: overlay.styles, work, sites, unplaced,
    addresses: final.folders.filter(f => f.id !== 'hall').map(f => ({
      id: f.id, folder: f.path, files: rows.get(f.id)!.folder.files, site: f.host, suite: f.suite,
      how: ({ Own: 'own', Suite: 'suite', Parent: 'parent' } as const)[f.status as 'Own' | 'Suite' | 'Parent'],
      edits: f.edits, level: f.level, history: f.history.map(({ level, edits }) => ({ level, edits })),
    })),
    districts: final.progress.districts.map(({ id, edits, level }) => ({ id, edits, level })),
    elsewhere: Object.entries(work.folders).filter(([f]) => !housed.has(f)).map(([folder, edits]) => ({ folder, edits })),
    harbour: harbour ? { landing: harbour.landing, out: harbour.out } : null,
    ferries: links, bridges: bridges.now,
    parking: final.parkingReview!.links.map(({ building, lot, route }) => ({ building, lot, route })),
    streets: { built: [...streets.built].sort((a, b) => a - b), upgrades: streets.at },
    kept: { cells: [...city.protectedCells].sort((a, b) => a - b), doors: [...city.noDoors].sort((a, b) => a - b) },
    nextFolder: town.buildings.length,
    crossings: crossings.map(c => ({ cells: c.meeting.cells, verdict: c.verdict, signals: c.signals, clearStop: c.clearStop, set: c.set })),
  };
}
