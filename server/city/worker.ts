// Brings one saved city at a time in step with its town, off the server's own thread (keeper.ts),
// and gives back how it looks now (view.ts), for the page.
import { parentPort, Worker, workerData } from 'node:worker_threads';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import { pack } from '../../shared/city/view.ts';
import type { TownMap } from '../../shared/town.ts';
import { firstCity } from './first.ts';
import { follow } from './grow.ts';
import { withAirportLevel } from './airport.ts';
import { withBays } from './bays.ts';
import { withRoadBridges } from './roadBridges.ts';
import { hydrantsFor, withHydrants } from './hydrants.ts';
import { chooseByLand } from './byLand.ts';
import { give, keepingBays } from './industry.ts';
import { begin as beginWorks, BEGUN, begunOf } from './begun.ts';
import { withBegun, type Begun } from '../../shared/city/bigWorks.ts';
import type { Update } from './keeper.ts';
import { loadCity, updateCity } from './persistence/cities.ts';
import { inTransaction, openStore, type Store } from './persistence/store.ts';
import { allWorlds, loadPlan, worldOf } from './persistence/worlds.ts';
import type { Job } from './railway/layer.ts';
import { gentlePlan } from './railway/gentle.ts';
import type { Relaid } from './railway/relay.ts';
import { earned, withSavings } from './money.ts';
import type { City } from './rebuild/rebuild.ts';
import { linesOf, peopleOn, turnOn } from './people.ts';
import { earnedBy, support } from './support.ts';
import { settleWorld } from './switch.ts';
import { viewBeforeRailway, viewOf, withNames } from './view.ts';

// ended: that's all for the message it answers. planning: its first plan is still being made; with a view, all but its railway is there.
export type Answer = { project: string; ended: boolean; view?: string; planning?: boolean; problem?: string };
type World = { id: string; plan: CityPlan; city: City; people: boolean; begun?: Begun; town?: TownMap; noRoom?: number }; // begun: its large projects; town: as it was last; noRoom: how many buildings its work had earned when no place was found for the next

const BATCH = 8; // new shops, homes and the like at most each time: what more its work has earned comes with the next, so nobody waits

let db: Store | undefined;
const open = new Map<string, World>();
const planning = new Map<string, Update>(); // new projects whose railway is being laid -> their latest town

const say = (a: Answer) => parentPort!.postMessage(a);
const look = (town: TownMap, w: World) => JSON.stringify(pack(withBegun(viewOf(w.plan, w.city, town), w.begun ?? {}, Date.now())));

function saved(db: Store, project: string): World | undefined {
  const found = worldOf(db, project);
  if (!found) return undefined;
  const city = loadCity(db, found.id)!;
  return { id: found.id, people: peopleOn(db, found.id), plan: gentlePlan(loadPlan<CityPlan>(db, found.id)!, city.sites), city, begun: begunOf(db, found.id) };
}

// What a new city starts with: what the user has turned on for the others. The first one gets everything.
type Joins = { airport: boolean; roadBridges: boolean; people: boolean; goods: boolean; utilities: boolean; byLand: boolean };
function joinsOf(db: Store): Joins {
  const others = allWorlds(db), cities = others.map(w => loadCity(db, w.id)), any = (has: (c: City) => unknown) => !others.length || cities.some(c => c && has(c));
  return { airport: any(c => c.airport), roadBridges: any(c => c.roadBridges), people: !others.length || others.some(w => peopleOn(db, w.id)), goods: any(c => c.goods), utilities: any(c => c.utilities), byLand: any(c => c.byLand) };
}

function settle(db: Store, town: TownMap, plan: CityPlan, first: City, { roadBridges, people, goods, utilities, byLand }: Joins): World {
  return inTransaction(db, () => {
    let city = withSavings(plan, withBays(plan, { ...first, ...(roadBridges ? { roadBridges: [] } : {}), bays: [] }, town), town);
    const id = settleWorld(db, town, plan, city);
    if (people) {
      turnOn(db, id);
      if (goods) ({ city } = give('goods', db, id, town.name, plan, city, town));
      if (utilities) ({ city } = give('utilities', db, id, town.name, plan, city, town));
      if (byLand) city = chooseByLand(db, id, city);
    }
    return { id, plan, city, people };
  });
}

// first: the city is new, and its airport stands from the start; later it goes up in stages.
function step(db: Store, world: World, { town, files }: Update, first = false): World {
  const followed = follow(world.plan, world.city, town, files), opened = withAirportLevel(world.plan, followed.city, first ? undefined : Date.now());
  // The next road bridge over the sea, looked for only when the city has grown: it takes a moment.
  const bridged = followed.changes.length || opened.changes.length || first ? withRoadBridges(world.plan, opened.city, town, first ? undefined : Date.now()) : { city: opened.city, changes: [] };
  const grown = { city: bridged.city, changes: [...followed.changes, ...opened.changes, ...bridged.changes] };
  // Looking for a place that isn't there takes a big, full city half a minute: not again till it has changed or earned more.
  const looks = world.people && (grown.changes.length > 0 || world.noRoom !== earnedBy(grown.city));
  const { city: next, built } = looks ? keepingBays(world.plan, grown.city, town, (avoid, fronts) => support(world.plan, grown.city, undefined, undefined, avoid, fronts, BATCH)) : { city: grown.city, built: [] };
  const named = withNames(world.plan, next, town.levels?.town ?? 0), levels = (c: City) => c.districts.map(d => d.id + ':' + d.level).join();
  // New bays come with what work built or raised, never by themselves.
  const laid = named.bays && (grown.changes.length || built.length || levels(named) !== levels(world.city)) ? withBays(world.plan, named, town) : named;
  // Hydrants go up as the work goes on, and make way where a street has changed.
  const more = hydrantsFor(world.city, laid), ready = more || grown.changes.length || built.length ? withHydrants(world.plan, laid, town, more) : laid;
  const city = ready.savings === undefined ? ready : earned(world.city, ready, viewOf(world.plan, ready, town));
  // Large projects that begin with this.
  const now = Date.now(), fresh = city === world.city ? { sites: [], was: {} } : beginWorks(viewOf(world.plan, world.city, world.town ?? town), viewOf(world.plan, city, town), world.begun ?? {}, now);
  updateCity(db, world.id, world.city, city, [...grown.changes, ...linesOf(built), ...(fresh.sites.length ? [{ kind: BEGUN, data: fresh }] : [])], now);
  const after: World = { ...world, city, town, noRoom: !looks ? world.noRoom : built.length ? undefined : earnedBy(city), begun: { ...world.begun, ...Object.fromEntries(fresh.sites.map(id => [id, { at: now, was: fresh.was[id] }])) } };
  open.set(town.project, after);
  return after;
}

// A project with no city yet: its world is planned now, like the user's other worlds, and kept.
// Its railway is laid in a thread of its own, which can take most of a minute: until then it gives back how the city looks without.
function begin(db: Store, update: Update): string {
  const { town, files } = update, joins = joinsOf(db), { plan, city } = firstCity(town, files, joins.people);
  planning.set(town.project, update);
  const here = import.meta.url, job: Job = { plan, city, town, fresh: files, airport: joins.airport };
  const layer = new Worker(new URL('./railway/layer' + here.slice(here.lastIndexOf('.')), here), { workerData: job });
  const end = (go: () => Omit<Answer, 'project' | 'ended'>) => {
    const answer = attempt(town.project, go);
    planning.delete(town.project);
    say({ project: town.project, ended: false, ...answer });
  };
  layer.once('message', (r: Relaid) => end(() => {
    const latest = planning.get(town.project)!; // it may have grown meanwhile
    return { view: look(latest.town, step(db, settle(db, town, r.plan, r.city, joins), latest, true)) };
  }));
  layer.once('error', err => end(() => { throw err; }));
  return JSON.stringify(pack(viewBeforeRailway(plan, city, town)));
}

function attempt(project: string, go: () => Omit<Answer, 'project' | 'ended'>): Omit<Answer, 'project' | 'ended'> {
  try { return go(); } catch (err) {
    open.delete(project); // read it again next time
    return { problem: `${project}: ${(err as Error).message}` };
  }
}

parentPort!.on('message', ({ town, files }: { town: TownMap; files?: string[] }) => {
  const { project } = town;
  say({ project, ended: true, ...attempt(project, () => {
    db ??= openStore((workerData as { file: string }).file);
    const known = open.get(project), world = known ?? saved(db, project);
    if (!files) return world ? { view: look(town, world) } : {}; // only to look at
    if (planning.has(project)) { planning.set(project, { town, files }); return { planning: true }; }
    // What comes next can take a while: the page gets the city as it was saved meanwhile, or is told that its first plan is being made.
    if (!known) say({ project, ended: false, ...(world ? { view: look(town, world) } : { planning: true }) });
    return world ? { view: look(town, step(db, world, { town, files })) } : { planning: true, view: begin(db, { town, files }) };
  }) });
});
