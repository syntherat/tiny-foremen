// Supporting buildings: homes, shops, schools and the rest, which the city builds for its people
// (docs/population.md). Real edits earn them, one per EDITS_EACH. The city then builds what is
// needed most, by the same placing rules as every building. What is built never moves.
//
// The server uses it only for worlds where it has been turned on (people.ts).
import { CITY_GROW, type CityPlan, type Zone } from '../../shared/city/cityPlan.ts';
import { CAPACITY, capacityOf, type Need } from '../../shared/city/capacity.ts';
import { catalogue } from '../../shared/city/catalogue.ts';
import { FEEDS, outOfTown, supplyOf, type Supply } from '../../shared/city/goods.ts';
import type { DevelopmentLevel } from '../../shared/city/designRules.ts';
import type { Choice, Placement } from '../../shared/city/placement.ts';
import { populationOf, type Place, type Population } from '../../shared/city/population.ts';
import { noise } from '../../shared/noise.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { levelFor, TOWN_STEPS } from '../../shared/work.ts';
import { modernWorld } from '../../shared/worldShape.ts';
import { clearOfTrack, levelCrossingsOf, placementOf } from './grow.ts';
import { streetsTo } from './rebuild/carry.ts';
import { travel } from './rebuild/ferries.ts';
import { siteOf, type City } from './rebuild/rebuild.ts';
import { optionsFor, type Option } from './supply.ts';
import { hallOf, joinFerries, sideStreets, streetPlots, suburbsOf, withStreets } from './spread.ts';

export const EDITS_EACH = 10;
const FILLS = 2, FLATS = 3, SPREADS = 4, ROUNDS = 40; // the city's level from which it fills the land along its streets, builds flats round its centres, and spreads over farmland, ring by ring while there is land (ROUNDS only stops a runaway)
const KEPT_ROOM = 20; // cells of room to build that a grown city's working districts keep for folders
const NEARBY = 12; // cells: about how far people go for a school or a shop
export type Built = { site: string; kind: string; need: Need | Supply; reason: string };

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
// is left there suits none of them, and only some of it is kept for folders to come.
export function keptForFolders(city: City, level: number = levelOf(city.work.total)): number {
  if (level >= FILLS) return Math.min(KEPT_ROOM, Math.max(5, Math.ceil(city.addresses.length * 0.15)));
  if (city.addresses.some(a => a.how === 'parent')) return Infinity;
  return Math.max(5, Math.ceil(city.addresses.length * 0.15));
}

const supports = (city: City) => city.sites.filter(s => s.use === 'support').length;
export const earnedBy = (city: City, edits = city.work.total) => Math.floor(edits / EDITS_EACH) + (city.goods?.given ?? 0);

// A city's first farms and industry (docs/goods.md): what its people need by now, at once. What its
// work has earned and not used pays for it first; the rest is given, and written down, so that
// the next edits go on earning as before.
export function withGoods(plan: CityPlan, was: City, avoid?: Set<number>): { city: City; built: Built[] } {
  const { city, built } = support(plan, { ...was, goods: was.goods ?? { given: 0 } }, was.work.total, true, avoid);
  return { city: { ...city, goods: { given: Math.max(was.goods?.given ?? 0, supports(city) - Math.floor(was.work.total / EDITS_EACH)) } }, built };
}

// `edits`: the work to build for, normally all of it. first: only farms and industry, whatever was earned. avoid: street cells no new door may open onto.
export function support(saved: CityPlan, was: City, edits = was.work.total, first = false, avoid = new Set<number>()): { city: City; built: Built[] } {
  let plan = withStreets(saved, was);
  const terrain = terrainOf(modernWorld(plan.seed, CITY_GROW)), city = joinFerries(plan, was, terrain);
  const built: Built[] = [];
  const goods = !!was.goods;
  let count = supports(city);
  const earned = first ? Infinity : earnedBy(was, edits);
  if (count >= earned) return { city, built };
  let p = placementOf(plan, city), added = city.streets.added ?? [], suburbs = city.streets.suburbs ?? [];
  const level = levelOf(edits), places = placesOf(city, edits);
  const hall = hallOf(city);
  let spare = 0; // land the working districts may still give: plots, or in a grown city the cells they may still build on
  const ready = () => {
    clearOfTrack(p, plan);
    for (const i of avoid) p.noDoors.add(i);
    p.distance = travel(plan, hall, city.ferries);
    if (level >= FILLS) p.lots = [...p.lots, ...streetPlots(p, terrain, level >= FLATS, goods)];
    if (goods) p.designs = p.designs.map(outOfTown);
    spare = level >= FILLS ? p.roomIn(WORK) : p.freeLots(l => WORK.includes(l.zone));
  };
  ready();
  const kept = keptForFolders(city, level), full = new Set<string>(), sites = [...city.sites];
  const sizeOf = (c: Choice) => level >= FILLS ? c.rect.w * c.rect.h : 1;
  const where = new Map(sites.map(s => [s.id, s.rect]));
  const at = (id: string) => { const r = where.get(id)!; return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };

  let last = -1;
  for (let round = level < FILLS ? Infinity : 0; count < earned;) {
    const people = populationOf(places);
    const wants: { need: Need | Supply; wanted: number; have: number; score: number; reason: string }[] = [
      ...(goods ? supplyOf(places, people) : []), ...(first ? [] : people.demand.filter(d => ANSWERS[d.need]))].filter(d => d.score > 0).sort((a, b) => b.score - a.score);
    // A grown city goes on growing when nobody is short of homes: people move in, and the rest follows them.
    if (!first && level >= FLATS && !wants.some(w => w.need === 'homes')) wants.push({ need: 'homes', have: people.residents, wanted: people.residents + 150, score: 0, reason: 'more people want to live here' });
    let done = false;
    for (const { need, wanted, have, reason } of wants) {
      const homes = places.filter(x => capacityOf(x.kind, x.area, x.level).residents > 0).map(x => ({ ...at(x.id), people: capacityOf(x.kind, x.area, x.level).residents }));
      const options: Option[] = isSupply(need) ? optionsFor(need, sites.filter(s => !s.reserved), () => p.freePlots('farmland')) :
        (need === 'homes' ? homeKinds(plan.seed, count, wanted - have) : ANSWERS[need]!).filter(k => enough(k, need, wanted - have, level)).map(kind => {
          const alike = places.filter(x => x.kind === kind).map(x => at(x.id));
          return { key: kind, kind, rank: c => rank(c, need, homes, alike) };
        });
      for (const { key, kind, rank } of options) {
        if (full.has(key)) continue;
        const id = 'support-' + (count + 1), c = p.support(id, kind, level, c => WORK.includes(c.lot.zone) && spare - sizeOf(c) < kept ? undefined : rank(c));
        if (!c) { full.add(key); continue; } // nothing is freed while building, so it stays full
        if (WORK.includes(c.lot.zone)) spare -= sizeOf(c);
        sites.push(siteOf(id, c, 'support', c.design.name, false));
        where.set(id, c.rect);
        places.push({ id, kind, area: c.rect.w * c.rect.h, level, district: c.lot.district });
        built.push({ site: id, kind, need, reason });
        count++;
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
    added = [...new Set([...added, ...ways])].sort((a, b) => a - b);
    const so = { ...city, sites, streets: { ...city.streets, added, suburbs } };
    plan = withStreets(saved, so);
    p = placementOf(plan, so);
    ready();
    full.clear();
  }
  if (!built.length) return { city, built };
  // Their streets come with them.
  const streets = streetsTo(plan, [hall, ...city.ferries.map(f => f.to)], sites.slice(city.sites.length).map(s => s.door), city.streets.built);
  const next: City = { ...city, sites, streets: { ...city.streets, ...(added.length ? { added } : {}), ...(suburbs.length ? { suburbs } : {}), built: [...new Set([...city.streets.built, ...streets])].sort((a, b) => a - b) } };
  if (plan.laid) next.crossings = levelCrossingsOf(plan, next);
  return { city: next, built };
}

const isSupply = (need: Need | Supply): need is Supply => need in FEEDS;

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
