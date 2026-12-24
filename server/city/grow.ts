// Keeps a saved city in step with today's town: its files, its counted work and what its agents
// have built. Only that makes a city grow, so with nothing new the same city comes back.
//
//   what is built never moves, and levels never go down
//   a new folder gets an address by the same rules as in the rebuild, clear of the railway
//   a folder that is gone gives its land back; its work stays in the totals
//   counted twice is the same as counted once: a missed update is made up by the next one
//
// It works things out and writes nothing: saving is persistence/cities.ts.
import { besideMiddle } from '../../shared/city/forecourt.ts';
import { withStreets } from './spread.ts';
import { catalogue, type Design } from '../../shared/city/catalogue.ts';
import { type CityPlan } from '../../shared/city/cityPlan.ts';
import type { DevelopmentLevel } from '../../shared/city/designRules.ts';
import { develop, start, type Milestone } from '../../shared/city/development.ts';
import { bedCells, drawnTrack } from '../../shared/city/drawnTrack.ts';
import { Placement, type Choice } from '../../shared/city/placement.ts';
import { cells } from '../../shared/city/siteFit.ts';
import { railCrossings, treatments } from '../../shared/city/railCrossings.ts';
import { walks } from '../../shared/city/selection.ts';
import { fileKind, type FileKind } from '../../shared/kinds.ts';
import { terrainOf } from '../../shared/terrain.ts';
import type { Rect, TownMap } from '../../shared/town.ts';
import { BUILDING_STEPS, DISTRICT_STEPS, folderOf, levelFor, noWork } from '../../shared/work.ts';
import { planWorld } from '../../shared/city/planWorld.ts';
import { nearestSuite } from './rebuild/addresses.ts';
import { builtBridges, keepBridges, placeAll, placeHarbour, upgrade } from './rebuild/carry.ts';
import { checkCity } from './rebuild/check.ts';
import { travel } from './rebuild/ferries.ts';
import { frontageLots } from './rebuild/frontage.ts';
import { parking, workplaces } from './rebuild/parking.ts';
import { mostOf, siteOf, type Address, type City, type SiteUse } from './rebuild/rebuild.ts';

export type Change = { kind: 'folder-added' | 'folder-removed' | 'level-up' | 'built'; data: Record<string, unknown> };

const same = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

// The saved city as a Placement, as it was when it was saved: ready to place more.
export function placementOf(saved: CityPlan, city: City): Placement {
  const plan = withStreets(saved, city);
  const p = new Placement(plan, city.styles);
  for (const s of city.sites) {
    let lot = p.lots.find(l => same(l.rect, s.lot) && l.front === s.front && l.zone === s.zone && l.district === s.district);
    if (!lot) { lot = { rect: s.lot, front: s.front, zone: s.zone, district: s.district }; p.infill.add(lot); }
    const sideways = s.front === 'E' || s.front === 'W';
    const design = catalogue.find(d => d.id === s.design) ?? { id: s.design, name: s.name, kind: s.kind, collection: 'carried',
      width: sideways ? s.rect.h : s.rect.w, depth: sideways ? s.rect.w : s.rect.h } as Design;
    const inLot = new Set(cells(s.lot, plan.cols));
    p.restore(s.id, { lot, design, rect: s.rect, door: s.door, extra: cells(s.rect, plan.cols).filter(i => !inLot.has(i)) });
  }
  for (const a of city.addresses) {
    p.addresses.set(a.folder, a.site);
    if (a.how !== 'own') p.shared.set(a.id, a.site);
  }
  p.protectedCells = new Set([...city.kept.cells, ...(plan.low ?? []).filter(i => !p.occupied.has(i))]);
  p.noDoors = new Set(city.kept.doors);
  return p;
}

// Streets no new door may open onto: over the track, and on or under a flyover.
export function noDoorsOf(plan: CityPlan, track = drawnTrack(plan)): Set<number> {
  const out = new Set(plan.flyovers?.flatMap(f => f.way));
  plan.road.forEach((r, i) => { if (r && (plan.rail[i] || track.has(i))) out.add(i); });
  return out;
}

// Where nothing new may go: under the drawn track and its gravel, or opening onto a crossing or a flyover.
export function clearOfTrack(p: Placement, plan: CityPlan) {
  const track = drawnTrack(plan);
  for (const i of track) p.protectedCells.add(i);
  for (const i of bedCells(plan)) if (!p.occupied.has(i)) p.protectedCells.add(i);
  for (const i of noDoorsOf(plan, track)) p.noDoors.add(i);
  // The land right beside Central's middle stays free, on both sides, for its house (forecourt.ts).
  const central = plan.sites.find(s => s.kind === 'station')?.rect;
  if (central) for (const i of besideMiddle(central, plan.cols)) if (!p.occupied.has(i)) p.protectedCells.add(i);
}

// A saved city's addresses as the street rules (rebuild/carry.ts) read them.
export function resultOf(city: City, districts = city.districts, addresses = city.addresses) {
  const root = city.sites.find(s => s.reserved)?.id;
  const folders = addresses.map(a => ({ id: a.id, path: a.folder, host: a.site }));
  if (!addresses.some(a => !a.folder)) folders.push({ id: root!, path: '', host: root! });
  return { folders, links: city.ferries, progress: { districts } } as unknown as Parameters<typeof upgrade>[4];
}

// The level crossings of a railway that was laid round its city: every one square, none a bridge.
export function levelCrossingsOf(plan: CityPlan, city: City): City['crossings'] {
  const raised = new Set(plan.flyovers?.flatMap(f => f.way)), ground = { ...plan, road: plan.road.map((r, i) => raised.has(i) ? 0 : r) };
  const met = railCrossings(ground, terrainOf(planWorld(plan)), new Set(city.sites.map(s => s.door)), new Set(city.streets.built));
  return treatments(ground, met.filter(m => m.used)).map(c => ({ cells: c.meeting.cells, verdict: c.verdict === 'bridge' ? 'full barriers' : c.verdict, signals: c.signals, clearStop: c.clearStop, set: c.set }));
}

export function follow(saved: CityPlan, city: City, town: TownMap, files: string[]): { city: City; changes: Change[] } {
  const plan = withStreets(saved, city);
  const listed = new Map<string, FileKind[]>();
  for (const f of files) listed.set(folderOf(f), [...(listed.get(folderOf(f)) ?? []), fileKind(f)]);
  // Work only ever goes up, also when the town's own count was started over (`tiny-foremen fresh`).
  const counted = town.work ?? noWork(), folders = { ...city.work.folders };
  for (const [f, n] of Object.entries(counted.folders)) folders[f] = Math.max(n, folders[f] ?? 0);
  const work = { folders, total: Math.max(counted.total, city.work.total), trips: Math.max(counted.trips, city.work.trips), ...(counted.flights ? { flights: counted.flights } : {}) };
  const editsOf = (f: string) => folders[f] ?? 0;

  const gone = city.addresses.filter(a => !listed.has(a.folder));
  const known = new Set(city.addresses.map(a => a.folder)), added = [...listed.keys()].filter(f => !known.has(f)).sort();
  const worked = city.addresses.filter(a => listed.has(a.folder) &&
    (levelFor(editsOf(a.folder), BUILDING_STEPS) > a.level || (!a.edits && editsOf(a.folder) > 0)));
  const have = new Set(city.sites.map(s => s.id)), without = new Set(city.unplaced.map(u => u.what));
  const structures = town.structures.map((_, i) => 'structure-' + i).filter(id => !have.has(id) && !without.has(id));
  const harbourDue = !!town.harbourAt && !city.harbour && !without.has('Harbour');
  const bridgesDue = builtBridges(town).length > city.bridges.length && !without.has('Bridge');
  const counts = new Map<string, number>();
  for (const b of town.buildings) counts.set(b.folder, (counts.get(b.folder) ?? 0) + 1);
  const annexes = city.addresses.concat(added.map(f => ({ folder: f }) as Address)).filter(a => listed.has(a.folder)).flatMap(a =>
    Array.from({ length: (counts.get(a.folder) ?? 1) - 1 }, (_, n) => ({ folder: a.folder, n: n + 1, what: (a.folder || 'Project root') + ', annex ' + (n + 1) })))
    .filter(x => !without.has(x.what) && !have.has((city.addresses.find(a => a.folder === x.folder)?.id ?? '') + '/annex-' + x.n));

  const next: City = { ...city, work, addresses: city.addresses.filter(a => listed.has(a.folder)).map(a => ({ ...a, files: listed.get(a.folder)!.length, edits: editsOf(a.folder) })) };
  const changes: Change[] = [];
  const quiet = !gone.length && !added.length && !worked.length && !structures.length && !harbourDue && !bridgesDue && !annexes.length;
  if (!quiet) build();
  next.districts = districtsOf(next, city);
  const placed = new Set(next.addresses.map(a => a.folder));
  next.elsewhere = Object.entries(folders).filter(([f]) => !placed.has(f)).map(([folder, edits]) => ({ folder, edits }));
  if (!quiet) checkCity(plan, next, { folders: new Set(listed.keys()), edits: folders });
  return { city: next, changes };

  function build() {
    const world = planWorld(plan), terrain = terrainOf(world);
    const p = placementOf(plan, city), before = new Map(p.sites), addresses = next.addresses;
    clearOfTrack(p, plan);
    const root = city.addresses.find(a => !a.folder)?.id ?? city.sites.find(s => s.reserved)!.id;
    const hall = p.sites.get(root)!.door, near = walks(plan, hall), far = travel(plan, hall, city.ferries);
    const lots = [...p.lots], more = [...lots, ...frontageLots(p, terrain)];

    // Folders that are gone. Whoever shared their building looks for a new address.
    let homeless: Address[] = [];
    for (const a of gone) {
      changes.push({ kind: 'folder-removed', data: { folder: a.folder, edits: editsOf(a.folder), level: a.level } });
      p.addresses.delete(a.folder);
      p.shared.delete(a.id);
      if (a.id === root) { next.sites = next.sites.map(s => s.id === root ? { ...s, reserved: true } : s); continue; } // the hall keeps its land
      if (a.how !== 'own') continue;
      for (const id of [...p.sites.keys()]) if (id === a.id || id.startsWith(a.id + '/')) p.release(id);
      homeless.push(...addresses.filter(b => b.site === a.id));
      next.parking = next.parking.filter(l => l.building !== a.id);
    }
    for (const id of [...p.sites.keys()]) if (id.startsWith('parking-') && !next.parking.some(l => l.lot === id)) p.release(id);
    // Folders waiting for land of their own try again when some is free.
    if (gone.some(a => a.how === 'own')) homeless = [...new Set([...homeless, ...addresses.filter(a => a.how === 'parent')])];
    for (const f of added) {
      const isRoot = f === '';
      const id = isRoot ? root : 'folder-' + next.nextFolder++;
      const a: Address = { id, folder: f, files: listed.get(f)!.length, site: id, how: 'own', suite: '', edits: editsOf(f), level: 0, history: [{ level: 0, edits: 0 }] };
      addresses.push(a);
      if (isRoot) { next.sites = next.sites.map(s => s.id === root ? { ...s, reserved: false } : s); p.addresses.set('', root); }
      else homeless.push(a);
    }
    for (const a of homeless) settle(a);
    for (const f of added) { const a = addresses.find(x => x.folder === f)!; changes.push({ kind: 'folder-added', data: { folder: f, site: a.site, how: a.how } }); }

    // Levels earned since, for every building and every folder in a shared one.
    p.distance = far;
    p.lots = lots;
    const due = addresses.filter(a => levelFor(a.edits, BUILDING_STEPS) > a.level);
    for (const a of due) {
      if (a.how === 'own') {
        const design = p.sites.get(a.id)!, children = [...p.sites.keys()].filter(id => id.startsWith(a.id + '/addition-'));
        const history = a.history.map(h => ({ ...h, change: 'Opened', model: design.design.id, site: a.id }) as Milestone), n = history.length;
        develop(p, { request: { id: a.id, folder: folderFor(a), level: 0 }, original: design, history, children }, a.edits);
        for (const { change, level, model } of history.slice(n)) changes.push({ kind: 'level-up', data: { folder: a.folder, level, change, model } });
        a.history = history.map(({ level, edits }) => ({ level, edits }));
      } else {
        const reached = BUILDING_STEPS.flatMap((n, level) => level > a.level && n <= a.edits ? [{ level, edits: n }] : []);
        a.history = [...a.history, ...reached];
        for (const { level } of reached) changes.push({ kind: 'level-up', data: { folder: a.folder, level, change: 'Shared building' } });
      }
      a.level = a.history.at(-1)!.level;
    }
    // A folder the town gave another building: an annex, as in the rebuild.
    for (const { folder, n, what } of annexes) {
      const a = addresses.find(x => x.folder === folder)!, site = p.sites.get(a.id);
      if (!site) continue;
      const got = p.place({ id: a.id + '/annex-' + n, kind: site.design.kind, level: a.level as DevelopmentLevel }, undefined, site);
      if (got) built(what, a.id + '/annex-' + n);
      else noRoom(what, 'no room near it for another building of its kind');
    }

    // What the town's agents have built since.
    const result = resultOf(next, districtsOf(next, city, p));
    if (harbourDue) {
      const h = placeHarbour(town, plan, terrain, p, city.ferries);
      if (h) { next.harbour = { landing: h.landing, out: h.out }; next.ferries = h.ferries; changes.push({ kind: 'built', data: { what: 'Harbour' } }); }
      else noRoom('Harbour', 'no clear shore on its reserved site');
    }
    if (bridgesDue) {
      const { now, lost } = keepBridges(builtBridges(town), plan);
      for (const b of now.filter(b => !city.bridges.some(o => o.isles.join() === b.isles.join()))) { next.bridges = [...next.bridges, b]; changes.push({ kind: 'built', data: { what: 'Bridge', islands: b.isles } }); }
      if (lost) noRoom('Bridge', 'no crossing short enough');
    }
    const names = new Map(placeAll(town, plan, p, result, new Set(structures)).map(x => [x.id, x.name]));
    for (const id of structures) if (p.sites.has(id)) built(names.get(id)!, id); else noRoom(id, 'no free land that suits it');

    // Parking, for buildings that are new to work or have grown. What is there stays.
    const moved = new Set([...due, ...worked, ...homeless].map(a => a.site));
    const linked = new Set(next.parking.map(l => l.building));
    const demand = addresses.filter(a => a.how === 'own' && moved.has(a.id) && !linked.has(a.id)).map(a => ({ id: a.id, level: a.level,
      edits: addresses.reduce((n, b) => n + (b.site === a.id && b.how !== 'parent' ? b.edits : 0), 0) })).filter(d => d.edits > 0);
    if (demand.length) {
      const found = parking(p, terrain, demand, new Map([...p.sites].filter(([id]) => id.startsWith('parking-'))));
      next.parking = [...next.parking, ...found.links.map(({ building, lot, route }) => ({ building, lot, route }))];
    }

    result.progress = { districts: districtsOf(next, city, p) } as typeof result.progress;
    const streets = upgrade(town, world, plan, p, { ...result, links: next.ferries }, next.bridges, next.harbour?.landing, city.streets.upgrades, city.streets.built);
    next.streets = { ...next.streets, built: [...new Set([...city.streets.built, ...streets.built])].sort((x, y) => x - y), upgrades: streets.at };
    next.kept = { cells: [...p.protectedCells].sort((x, y) => x - y), doors: [...p.noDoors].sort((x, y) => x - y) };

    const old = new Map(next.sites.map(s => [s.id, s]));
    next.sites = [...p.sites].map(([id, s]) => before.get(id) === s ? old.get(id)! : siteOf(id, s, old.get(id)?.use ?? useOf(id), names.get(id) ?? s.design.name, false));
    if (plan.laid) next.crossings = levelCrossingsOf(plan, next); // a new street may have opened one

    function folderFor(a: Address) { return { path: a.folder, files: a.files, contents: mostOf(listed.get(a.folder)!) }; }

    // Plots near home first, then unused street fronts, then across the water: the rebuild's order.
    function settle(a: Address) {
      const request = { id: a.id, folder: folderFor(a), level: 0 as const };
      for (const [open, distance] of [[lots, near], [more, near], [more, far]] as const) {
        p.shared.delete(a.id);
        p.addresses.delete(a.folder);
        p.lots = [...open];
        p.distance = distance;
        start(p, request);
        if (p.sites.has(a.id)) { a.site = a.id; a.how = 'own'; a.suite = ''; return; }
      }
      const parent = p.shared.get(a.id) ?? root;
      const hosts = addresses.filter(b => b.how === 'own' && p.sites.has(b.id) && workplaces.includes(p.sites.get(b.id)!.design.kind)).map(b => b.id);
      const taken = new Map(hosts.map(h => [h, 1 + addresses.filter(b => b !== a && b.site === h && b.how === 'suite').length]));
      const host = nearestSuite(p, hosts, taken, travel(plan, p.sites.get(parent)!.door, city.ferries));
      a.site = host ?? parent;
      a.how = host ? 'suite' : 'parent';
      a.suite = host ? a.folder + ' · Suite ' + (taken.get(host)! + 1) : '';
      p.shared.set(a.id, a.site);
      p.addresses.set(a.folder, a.site);
    }
    function built(what: string, site: string) { changes.push({ kind: 'built', data: { what, site } }); }
    function noRoom(what: string, why: string) { next.unplaced = [...next.unplaced, { what, why }]; }
  }
}

const useOf = (id: string): SiteUse => id.startsWith('parking-') ? 'parking' : id.startsWith('structure-') ? 'structure' : id.includes('/') ? 'annex' : 'folder';

// Each district's edits, from the folders living in it. A level once earned stays.
export function districtsOf(city: City, before: City, p?: Placement): City['districts'] {
  const at = new Map<string, number>(city.sites.map(s => [s.id, s.district])), sums = new Map<number, number>();
  if (p) for (const [id, s] of p.sites as Map<string, Choice>) at.set(id, s.lot.district);
  for (const a of city.addresses) sums.set(at.get(a.site)!, (sums.get(at.get(a.site)!) ?? 0) + a.edits);
  const had = new Map(before.districts.map(d => [d.id, d.level]));
  const ids = new Set([...before.districts.filter(d => d.level || sums.has(d.id)).map(d => d.id), ...sums.keys()]);
  return [...ids].map(id => ({ id, edits: sums.get(id) ?? 0, level: Math.max(had.get(id) ?? 0, levelFor(sums.get(id) ?? 0, DISTRICT_STEPS)) }));
}
