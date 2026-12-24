// Supporting buildings: homes, shops, schools and the rest, which the city builds for its people
// (docs/population.md). Real edits earn them, one per EDITS_EACH. The city then builds what is
// needed most, by the same placing rules as every building. What is built never moves.
//
// The server uses it only for worlds where it has been turned on (people.ts).
import { type CityPlan, type CityPlot, type Zone } from '../../shared/city/cityPlan.ts';
import { CAPACITY, capacityOf, type Need } from '../../shared/city/capacity.ts';
import { catalogue } from '../../shared/city/catalogue.ts';
import { FEEDS as SUPPLIES, outOfTown, supplyOf, type Supply } from '../../shared/city/goods.ts';
import type { DevelopmentLevel } from '../../shared/city/designRules.ts';
import type { Choice, Placement } from '../../shared/city/placement.ts';
import { GARDEN } from '../../shared/city/scenery.ts';
import { populationOf, type Place, type Population } from '../../shared/city/population.ts';
import { noise } from '../../shared/noise.ts';
import { cells, frontage } from '../../shared/city/siteFit.ts';
import { ofStadium } from '../../shared/city/stadiumGround.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { CARE } from '../../shared/city/services.ts';
import { utilitiesOf, utilityNeeds, type UtilityNeed } from '../../shared/city/utilities.ts';
import { levelFor, TOWN_STEPS } from '../../shared/work.ts';
import { planWorld } from '../../shared/city/planWorld.ts';
import { clearOfTrack, levelCrossingsOf, placementOf } from './grow.ts';
import { streetsTo } from './rebuild/carry.ts';
import { travel } from './rebuild/ferries.ts';
import { anywhere, Emergency, isEmergency, stationLots, type EmergencyNeed } from './emergency.ts';
import { siteOf, type City } from './rebuild/rebuild.ts';
import { optionsFor, type Option } from './supply.ts';
import { hallOf, joinFerries, sideStreets, streetPlots, suburbsOf, withStreets } from './spread.ts';
import { Choices, GARDEN_IN, type Home } from './choices.ts';
import { isUtility, isWorks, utilityOptions, worksSite } from './utilities.ts';

export const EDITS_EACH = 10;
const FILLS = 2, FLATS = 3, SPREADS = 4, ROUNDS = 40; // the city's level from which it fills the land along its streets, builds flats round its centres, and spreads over farmland, ring by ring while there is land (ROUNDS only stops a runaway)
const KEPT_ROOM = 60; // plots at most that a grown city keeps free for folders to come
const STATION_WAYS = 8; // new streets at most, in one go, that lead to a police or fire station
const NEARBY = 12; // cells: about how far people go for a school or a shop
type Wanted = Need | Supply | UtilityNeed['need'] | EmergencyNeed;
export type Built = { site: string; kind: string; need: Wanted | 'gardens'; reason: string };

// What answers each need, the first that fits and is wanted enough. Transport waits for step 11.
const ANSWERS: Partial<Record<Need, string[]>> = {
  homes: ['Apartments', 'House', 'Villa'],
  shops: ['Shopping mall', 'Shop', 'Restaurant', 'Mixed use'],
  industry: ['Factory', 'Warehouse'],
  schools: ['University', 'School'],
  health: ['Hospital'],
  entertainment: ['Stadium', 'Arena', 'Theatre', 'Museum', 'Hotel', 'Church'],
};
const WORK: Zone[] = ['downtown', 'commercial', 'industrial', 'village']; // where folders get their buildings

// The city's level: the edits of the whole project, so it never falls.
const levelOf = (edits: number) => levelFor(edits, TOWN_STEPS) as DevelopmentLevel;

// Every building as the population sees it. Supporting ones are at the city's level.
export function placesOf(city: City, edits = city.work.total): Place[] {
  const levels = new Map(city.addresses.map(a => [a.id, a.level]));
  return city.sites.filter(s => !s.reserved && CAPACITY[s.kind]).map(s => ({ id: s.id, kind: s.kind, area: s.rect.w * s.rect.h, district: s.district,
    level: s.use === 'support' ? levelOf(edits) : levels.get(s.id.split('/')[0]!) ?? 0 }));
}
export const peopleOf = (city: City, edits?: number): Population => populationOf(placesOf(city, edits));

// Workplace plots kept free for the project's next folders. None is taken while a folder is still sharing.
// A grown city's sharing folders have tried every plot and street front there is (grow.ts), so what
// is left there suits none of them, and only some of it is kept for folders to come (keptPlots).
export function keptForFolders(city: City, level: number = levelOf(city.work.total)): number {
  if (level >= FILLS) return Math.min(KEPT_ROOM, Math.max(5, Math.ceil(city.addresses.length * 0.15)));
  if (city.addresses.some(a => a.how === 'parent')) return Infinity;
  return Math.max(5, Math.ceil(city.addresses.length * 0.15));
}

// Which plots those are, in a grown city: the nearest free ones where any folder can go, each on a street.
// A count of free land isn't enough: what homes and shops leave is industrial, or has no street.
function keptPlots(p: Placement, most: number): number[] {
  const { plan } = p, taken = new Set<number>();
  const far = (l: CityPlot) => Math.min(...cells(frontage(l.rect, l.front), plan.cols).filter(i => plan.road[i] && p.distance[i]! >= 0 && !p.noDoors.has(i)).map(i => p.distance[i]!));
  const near = p.lots.filter(l => (l.zone === 'downtown' || l.zone === 'commercial') && cells(l.rect, plan.cols).every(i => p.isFree(i))).map(l => ({ l, d: far(l) })).filter(x => x.d < Infinity);
  let n = 0;
  for (const { l } of near.sort((a, b) => a.d - b.d || a.l.rect.y - b.l.rect.y || a.l.rect.x - b.l.rect.x)) {
    const own = cells(l.rect, plan.cols);
    if (n === most || own.some(i => taken.has(i))) continue;
    for (const i of own) taken.add(i);
    n++;
  }
  return [...taken];
}

const supports = (city: City) => city.sites.filter(s => s.use === 'support').length;
export const earnedBy = (city: City, edits = city.work.total) => Math.floor(edits / EDITS_EACH) + (city.goods?.given ?? 0) + (city.utilities?.given ?? 0);

// A city's first farms and industry (docs/goods.md): what its people need by now, at once. What its
// work has earned and not used pays for it first; the rest is given, and written down, so that
// the next edits go on earning as before.
export function withGoods(plan: CityPlan, was: City, avoid?: Set<number>): { city: City; built: Built[] } {
  return firstOf('goods', plan, was, avoid);
}
// And its first power, water and recycling (docs/utilities.md), police and fire stations (docs/emergency.md), in the same way.
export const withUtilities = (plan: CityPlan, was: City, avoid?: Set<number>) => firstOf('utilities', plan, was, avoid);

function firstOf(what: 'goods' | 'utilities', plan: CityPlan, was: City, avoid?: Set<number>): { city: City; built: Built[] } {
  const had = was[what]?.given ?? 0, { city, built } = support(plan, { ...was, [what]: { given: had } }, was.work.total, what, avoid);
  return { city: { ...city, [what]: { given: had + Math.max(0, supports(city) - earnedBy(was)) } }, built };
}

// Every building as its power, water and recycling see it, and each district's use of them.
export function usesOf(city: City, places = placesOf(city), sites = city.sites, level = levelOf(city.work.total)) {
  const at = new Map(sites.map(s => [s.id, { x: s.rect.x + s.rect.w / 2, y: s.rect.y + s.rect.h / 2 }])), hall = city.sites.find(s => s.id === city.addresses.find(a => !a.folder)?.id) ?? city.sites.find(s => s.reserved)!;
  return utilitiesOf(places.map(p => ({ ...p, at: at.get(p.id)! })), new Map(city.districts.map(d => [d.id, d.level])), level, at.get(hall.id)!);
}

// `edits`: the work to build for, normally all of it. first: only farms and industry, or only power, water, recycling and stations, whatever was earned. avoid: street cells no new door may open onto. fronts: the land before its stations, which stays theirs.
export function support(saved: CityPlan, was: City, edits = was.work.total, first?: 'goods' | 'utilities', avoid = new Set<number>(), fronts?: () => Set<number>, most = Infinity): { city: City; built: Built[] } {
  let plan = withStreets(saved, was);
  const terrain = terrainOf(planWorld(plan)), city = joinFerries(plan, was, terrain);
  const built: Built[] = [];
  const goods = !!was.goods && first !== 'utilities', utilities = !!was.utilities && first !== 'goods';
  let count = supports(city);
  const earned = first ? Infinity : Math.min(count + most, earnedBy(was, edits));
  if (count >= earned) return { city, built };
  let p = placementOf(plan, city), added = city.streets.added ?? [], suburbs = city.streets.suburbs ?? [];
  const level = levelOf(edits), places = placesOf(city, edits);
  const hall = hallOf(city);
  let spare = 0; // land the working districts may still give: plots, or in a grown city the cells they may still build on
  const ready = () => {
    clearOfTrack(p, plan);
    for (const i of avoid) p.noDoors.add(i);
    for (const i of fronts?.() ?? []) p.protectedCells.add(i);
    p.distance = travel(plan, hall, city.ferries);
    if (level >= FILLS) p.lots = [...p.lots, ...streetPlots(p, terrain, level >= FLATS, goods || utilities)];
    if (level >= FILLS) for (const i of keptPlots(p, kept)) p.protectedCells.add(i);
    if (goods) p.designs = p.designs.map(outOfTown);
    if (utilities) p.designs = p.designs.map(anywhere);
    spare = level >= FILLS ? p.roomIn(WORK) : p.freeLots(l => WORK.includes(l.zone));
  };
  const kept = keptForFolders(city, level);
  ready();
  const full = new Set<string>(), sites = [...city.sites];
  const widen = (ways: number[]) => {
    added = [...new Set([...added, ...ways])].sort((a, b) => a - b);
    const so = { ...city, sites, streets: { ...city.streets, added, suburbs } };
    plan = withStreets(saved, so);
    p = placementOf(plan, so);
    ready();
  };
  // Land of its own isn't taken from the working districts.
  const sizeOf = (c: Choice) => c.lot.reservedFor || !WORK.includes(c.lot.zone) ? 0 : level >= FILLS ? c.rect.w * c.rect.h : 1;
  const where = new Map(sites.map(s => [s.id, s.rect]));
  const at = (id: string) => { const r = where.get(id)!; return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };

  const streets = new Set(city.streets.built);
  const choices = first || !was.byLand ? undefined : new Choices(plan, city, sites, level), gardens = was.byLand ? Math.floor((edits - was.byLand.edits) / EDITS_EACH / GARDEN_IN) : 0; // how many its work has earned since
  let laid = 0; // new streets laid for stations
  let last = -1;
  const homesNow = () => places.filter(x => capacityOf(x.kind, x.area, x.level).residents > 0).map(x => ({ ...at(x.id), people: capacityOf(x.kind, x.area, x.level).residents }));
  const room = (c: Choice) => !sizeOf(c) || spare - sizeOf(c) >= kept;
  const keep = (id: string, c: Choice, kind: string, need: Built['need'], reason: string) => {
    spare -= sizeOf(c);
    sites.push(siteOf(id, c, 'support', c.design.name, false));
    where.set(id, c.rect);
    for (const part of kind === 'Stadium' ? p.parkingRound(id) : []) sites.push(siteOf(part, p.sites.get(part)!, 'parking', p.sites.get(part)!.design.name, false));
    if (CAPACITY[kind]) places.push({ id, kind, area: c.rect.w * c.rect.h, level, district: c.lot.district });
    built.push({ site: id, kind, need, reason });
    count++;
  };
  const garden = (homes: Home[]) => {
    if (!choices || sites.filter(s => s.use === 'support' && s.kind === GARDEN).length >= gardens) return false;
    const id = 'support-' + (count + 1), c = choices.garden(p, id, homes, room);
    if (c) keep(id, c, GARDEN, 'gardens', 'people here have no garden near');
    return !!c;
  };
  for (let round = level < FILLS ? Infinity : 0; count < earned;) {
    const people = populationOf(places);
    const uses = utilities ? usesOf(city, places, sites, level) : [], help = utilities && new Emergency(plan, streets, places, sites);
    const wants: { need: Wanted; wanted: number; have: number; score: number; reason: string }[] = [
      ...(utilities ? utilityNeeds(uses, places, level) : []), ...(help ? help.needs() : []), ...(goods ? supplyOf(places, people) : []), ...(first ? [] : people.demand.filter(d => ANSWERS[d.need]))].filter(d => d.score > 0).sort((a, b) => b.score - a.score);
    // A grown city goes on growing when nobody is short of homes: people move in, and the rest follows them.
    if (!first && level >= FLATS && !wants.some(w => w.need === 'homes')) wants.push({ need: 'homes', have: people.residents, wanted: people.residents + 150, score: 0, reason: 'more people want to live here' });
    const homes = homesNow();
    choices?.look(plan);
    if (count % GARDEN_IN === GARDEN_IN - 1 && garden(homes)) continue;
    // The stadium comes when enough people go out for a quarter of its seats to be used, on the land the plan kept for it. Hotels
    // and theatres alone would do otherwise, one small one after another.
    if (!first && p.grounds && !full.has('ground') && !sites.some(s => s.kind === 'Stadium')) {
      const { rect } = p.lots.find(l => l.back)!, out = people.demand.find(d => d.need === 'entertainment')!.wanted;
      if (out >= capacityOf('Stadium', rect.w * rect.h, 0).serves / 4) {
        const id = 'support-' + (count + 1), c = p.support(id, 'Stadium', level, () => []);
        if (c) { keep(id, c, 'Stadium', 'entertainment', `${out.toLocaleString('en')} people go out and there is no stadium`); continue; }
        full.add('ground');
      }
    }
    let done = false;
    for (const { need, wanted, have, reason } of wants) {
      if (isWorks(need) && !full.has(need)) {
        full.add(need); // looked for once
        const site = worksSite(need, p, terrain, hall);
        if (site?.way.length) widen(site.way);
        for (const i of site?.edge ?? []) p.protectedCells.delete(i);
        if (site) p.lots = [...p.lots.filter(l => l.reservedFor !== site.lots[0]!.reservedFor), ...site.lots];
      }
      if (isEmergency(need) && !full.has(CARE[need])) p.lots = [...p.lots.filter(l => l.reservedFor !== CARE[need]), ...stationLots(need, p, terrain, level)];
      const options: Option[] = isUtility(need) ? utilityOptions(need, p, uses, sites) : isEmergency(need) ? help ? help.options(need, p) : [] : isSupply(need) ? optionsFor(need, sites.filter(s => !s.reserved), () => p.freePlots('farmland'), choices ? c => choices.smoke(c, homes) : undefined) :
        (need === 'homes' ? homeKinds(plan.seed, count, wanted - have) : ANSWERS[need]!).filter(k => enough(k, need, wanted - have, level)).map(kind => {
          const alike = places.filter(x => x.kind === kind).map(x => at(x.id));
          return { key: kind, kind, rank: choices && need === 'homes' ? choices.homes(kind) : choices && need === 'industry' ? c => [...rank(c, need, homes, alike), choices.smoke(c, homes)] : c => rank(c, need, homes, alike) };
        });
      // Land of high value gets a villa before a house.
      const house = options.findIndex(o => o.kind === 'House');
      if (choices && need === 'homes' && house >= 0) options.splice(house, 0, { key: 'Villa on high land', kind: 'Villa', rank: choices.homes('Villa', true) });
      for (const { key, kind, rank } of options) {
        if (full.has(key)) continue;
        const id = 'support-' + (count + 1), c = p.support(id, kind, level, c => room(c) ? rank(c) : undefined);
        if (!c) {
          const way = isEmergency(need) && help && laid < STATION_WAYS ? help.street(need, p, terrain) : undefined;
          if (way) { laid++; widen(way); done = true; break; } // once more, now that a street leads there
          full.add(key); // nothing is freed while building, so it stays full
          continue;
        }
        keep(id, c, kind, need, reason);
        done = true;
        break;
      }
      if (done) break;
    }
    if (done) continue;
    if (first || !wants.length || round > (level >= SPREADS ? ROUNDS : 0)) break; // nothing is needed, or nothing fits: the rest stays earned for later
    // Every plot on every street is taken: side streets into the land between, and after that suburbs.
    const wider = round++ ? suburbsOf(p) : [];
    if (wider.length) {
      suburbs = [...suburbs, ...wider];
      plan = withStreets(saved, { streets: { ...city.streets, added, suburbs } });
      p = placementOf(plan, { ...city, sites });
      ready();
    }
    const ways = sideStreets(p, terrain);
    if (round > 1 && !wider.length && !ways.length) { // all of its land is in use
      if (last === count) break;
      last = count; // what was full before may have room since, now that others have been built
      full.clear();
      continue;
    }
    widen(ways);
    full.clear();
  }
  // A city with no room for more buildings still has some for gardens.
  while (count < earned && garden(homesNow()));
  if (!built.length) return { city, built };
  // Their streets come with them.
  const fresh = sites.slice(city.sites.length).map(s => s.door), islands = new Set(fresh.map(d => plan.isle[d]!));
  const more = streetsTo(plan, [hall, ...city.ferries.map(f => f.to)], [...fresh, ...city.ferries.filter(f => islands.has(f.island)).flatMap(f => [f.from, f.to])], city.streets.built);
  // A stadium's ground has a street all round it, so its car parks have their ways in.
  const ground = saved.sites.find(s => s.kind === 'stadium')?.rect;
  if (ground && sites.some((s, i) => i >= city.sites.length && ofStadium(s.id)))
    for (const i of cells({ x: ground.x - 1, y: ground.y - 1, w: ground.w + 2, h: ground.h + 2 }, plan.cols)) if (plan.road[i]) more.add(i);
  const next: City = { ...city, sites, streets: { ...city.streets, ...(added.length ? { added } : {}), ...(suburbs.length ? { suburbs } : {}), built: [...new Set([...city.streets.built, ...more])].sort((a, b) => a - b) } };
  if (plan.laid) next.crossings = levelCrossingsOf(plan, next);
  return { city: next, built };
}

const isSupply = (need: Wanted): need is Supply => need in SUPPLIES;

// Flats while many workers are missing, then a mix with houses and villas.
function homeKinds(seed: number, n: number, missing: number) {
  const roll = noise(n, 73, seed), kinds = ANSWERS.homes!;
  const first = missing > 200 || roll < 0.3 ? 'Apartments' : roll < 0.7 ? 'House' : 'Villa';
  return [first, ...kinds.filter(k => k !== first)];
}

// Big things only when at least half of the smallest one would be used.
function enough(kind: string, need: Need, missing: number, level: DevelopmentLevel) {
  const smallest = Math.min(...catalogue.filter(d => d.kind === kind && d.minLevel <= level).map(d => d.width * d.depth));
  if (smallest === Infinity) return false;
  const c = capacityOf(kind, smallest, 0);
  return missing >= (need === 'homes' ? c.residents * 0.55 : need === 'industry' ? c.jobs : c.serves) / 2;
}

// Homes near the centre's jobs; services where most people live near and none of the kind is.
function rank(c: Choice, need: Need, homes: { x: number; y: number; people: number }[], alike: { x: number; y: number }[]): number[] {
  const preferred = c.design.preferred.includes(c.lot.zone) ? 0 : 1;
  if (need === 'homes' || need === 'industry') return [preferred];
  const x = c.rect.x + c.rect.w / 2, y = c.rect.y + c.rect.h / 2, near = (q: { x: number; y: number }) => Math.hypot(q.x - x, q.y - y) <= NEARBY;
  const people = homes.reduce((n, h) => n + (near(h) ? h.people : 0), 0);
  return [preferred, -Math.round(people / (1 + alike.filter(near).length) / 20)];
}
