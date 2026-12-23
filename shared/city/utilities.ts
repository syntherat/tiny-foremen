// Power, water and recycling (docs/utilities.md): what each district uses, and what it gets from the
// works that are there. Worked out from the buildings alone, like the people (population.ts): nothing here
// is saved, and too little never closes or slows anything. One unit is what one resident uses.
import type { Point } from '../town.ts';
import { capacityOf, INDUSTRIAL } from './capacity.ts';
import { catalogue, type Design } from './catalogue.ts';
import type { Place } from './population.ts';
import type { Architecture } from './selection.ts';

export const SERVICES = ['power', 'water', 'recycling'] as const;
export type Service = typeof SERVICES[number];
export const WORKS = { power: 'Power station', water: 'Water works', recycling: 'Recycling centre' } as const;
export const SUBSTATION = 'Substation';
export type PlacedAt = Place & { at: Point }; // the middle of it, in cells

// How much a job uses beside a resident. In industry more power; and everything a little more in a district that has risen.
const JOB: Record<Service, number> = { power: 1, water: 0.4, recycling: 0.5 };
const HEAVY = 3, RISEN = 0.1; // times the power of any other job; more with each level of the district
// Without any works: a cable from out of town, wells, a cart. Enough for a village.
export const VILLAGE = 500;
// What one of each gives at the city's level, 0 to 4, and what one substation can pass on. The station passes on as much itself.
export const GIVES: Record<Service, readonly number[]> = { power: [3000, 7000, 15000, 30000, 70000], water: [2500, 6000, 12000, 25000, 55000], recycling: [2500, 6000, 12000, 25000, 55000] };
export const PASSES = [1000, 1500, 2000, 3000, 4000] as const;

export type Got = { uses: number; gets: number };
export type DistrictUse = { id: number; at: Point; residents: number; jobs: number } & Record<Service, Got>;
type Source = { at: Point; room: number };

// levels: each district's; level: the city's; home: the town hall, where the village's own supply is.
export function utilitiesOf(places: PlacedAt[], levels: ReadonlyMap<number, number>, level: number, home: Point): DistrictUse[] {
  const all = new Map<number, DistrictUse & { n: number }>(), loose: PlacedAt[] = [];
  const add = (p: PlacedAt, id: number) => {
    const { residents, jobs } = capacityOf(p.kind, p.area, p.level), n = residents + jobs, risen = 1 + RISEN * (levels.get(id) ?? 0);
    if (!n) return;
    let d = all.get(id);
    if (!d) all.set(id, d = { id, at: { x: 0, y: 0 }, n: 0, residents: 0, jobs: 0, power: { uses: 0, gets: 0 }, water: { uses: 0, gets: 0 }, recycling: { uses: 0, gets: 0 } });
    d.at = { x: (d.at.x * d.n + p.at.x * n) / (d.n + n), y: (d.at.y * d.n + p.at.y * n) / (d.n + n) };
    d.n += n; d.residents += residents; d.jobs += jobs;
    for (const s of SERVICES) d[s].uses += (residents + jobs * JOB[s] * (s === 'power' && INDUSTRIAL.includes(p.kind) ? HEAVY : 1)) * risen;
  };
  for (const p of places) if (p.district < 0) loose.push(p); else add(p, p.district);
  // Big sites have land of their own, in no district: they count with the nearest.
  const near = (at: Point) => [...all.values()].reduce<DistrictUse | undefined>((a, b) => !a || gap(b.at, at) < gap(a.at, at) ? b : a, undefined)?.id ?? 0;
  for (const [p, id] of loose.map(p => [p, near(p.at)] as const)) add(p, id);
  const out = [...all.values()].map(({ n: _, ...d }) => d).sort((a, b) => a.id - b.id);
  const at = (kind: string) => places.filter(p => p.kind === kind).map(p => p.at);
  for (const s of SERVICES) {
    const works = at(WORKS[s]), village = { at: home, room: VILLAGE };
    if (s === 'power') share(out, s, [village, ...works.length ? [...works, ...at(SUBSTATION)].map(at => ({ at, room: PASSES[level]! })) : []], VILLAGE + works.length * GIVES.power[level]!);
    else share(out, s, [village, ...works.map(at => ({ at, room: GIVES[s][level]! }))]);
  }
  return out;
}

// The nearest first, until a source has no more: so it is the outer districts that run short.
function share(districts: DistrictUse[], s: Service, sources: Source[], most = Infinity) {
  const pairs = districts.flatMap(d => sources.map(from => ({ d, from, far: gap(d.at, from.at) }))).sort((a, b) => a.far - b.far || a.d.id - b.d.id);
  for (const { d, from } of pairs) {
    const n = Math.min(d[s].uses - d[s].gets, from.room, most);
    if (n > 0) { d[s].gets += n; from.room -= n; most -= n; }
  }
}
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export const totalOf = (districts: DistrictUse[], s: Service): Got => districts.reduce((n, d) => ({ uses: n.uses + d[s].uses, gets: n.gets + d[s].gets }), { uses: 0, gets: 0 });

export type UtilityNeed = { need: Service | 'substations'; wanted: number; have: number; score: number; reason: string };
const SHORT = 0.02; // of what is used: less than this isn't worth a building

// What the city could build against a shortage: the first of each works, and substations. What works
// there are give more as the city rises.
export function utilityNeeds(districts: DistrictUse[], places: Pick<Place, 'kind'>[], level: number): UtilityNeed[] {
  const has = (kind: string) => places.some(p => p.kind === kind), whole = (n: number) => Math.round(n).toLocaleString('en-US');
  return SERVICES.flatMap((s): UtilityNeed[] => {
    const { uses, gets } = totalOf(districts, s), built = has(WORKS[s]), score = uses > 0 ? 1 - gets / uses : 0;
    if (built && (s !== 'power' || gets >= VILLAGE + GIVES.power[level]! - 1)) return [];
    const need = built ? 'substations' : s;
    return score > SHORT ? [{ need, wanted: Math.round(uses), have: Math.round(gets), score, reason: `${s} for ${whole(uses)}, and ${whole(gets)} gets there` }] : [];
  });
}

// One look for a whole city, by its style.
export function utilityDesign(kind: string, styles: Architecture, seed: number): Design {
  const all = catalogue.filter(d => d.kind === kind), style = styles.dominant;
  return all.find(d => d.primary === style) ?? all.find(d => d.secondary.includes(style)) ?? all[Math.abs(seed) % all.length]!;
}
