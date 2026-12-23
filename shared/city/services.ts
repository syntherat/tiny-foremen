// What the services view of the map shows (docs/utilities.md): for each district the power, water and
// recycling it gets, and how long help takes to get there. Worked out in the page from what stands in
// the city; nothing of it is saved.
import type { Point } from '../town.ts';
import { totalOf, utilitiesOf, utilityNeeds, SERVICES, type DistrictUse, type Got, type PlacedAt, type Service, type UtilityNeed } from './utilities.ts';
import type { CityView, ViewSite } from './view.ts';

export const CARE = { fire: 'Fire station', police: 'Police station', health: 'Hospital' } as const;
export type Care = keyof typeof CARE;
export type Tab = Service | Care;
export const TABS: readonly Tab[] = [...SERVICES, 'fire', 'police', 'health'];
export const isCare = (t: Tab): t is Care => t in CARE;

// good: enough, or within a minute. part: some, or within two. none: nothing yet, or longer.
export type State = 'good' | 'part' | 'none';
export const CELLS_A_MINUTE = 75; // a cell is some 10 m, and an engine drives 45 km/h
const ENOUGH = 0.95, NOTHING = 0.05;
export const NEAR = 1, FAR = 2; // minutes

export type DistrictService = DistrictUse & { [K in Care]?: number }; // minutes from the nearest one there is; Infinity: no street leads there
// at: which district a building counts with.
export type Services = { at: Map<string, number>; districts: Map<number, DistrictService>; totals: Record<Service, Got>; needs: UtilityNeed[] };
type Seen = Pick<CityView, 'cols' | 'district' | 'levels' | 'road' | 'sites' | 'streets' | 'townLevel'>;

const centre = ({ rect: r }: ViewSite): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export function servicesOf(view: Seen): Services {
  const { cols, sites } = view, of = (s: ViewSite) => s.district ?? view.district[Math.floor(centre(s).y) * cols + Math.floor(centre(s).x)] ?? -1; // from a server of before: the ground it stands on
  const places: PlacedAt[] = sites.filter(s => s.people).map(s => ({ id: s.id, kind: s.kind, area: s.rect.w * s.rect.h, level: s.level, district: of(s), at: centre(s) }));
  const hall = sites.find(s => s.folders?.some(f => !f.path)) ?? sites[0];
  if (!hall) return { at: new Map(), districts: new Map(), totals: { power: { uses: 0, gets: 0 }, water: { uses: 0, gets: 0 }, recycling: { uses: 0, gets: 0 } }, needs: [] };
  const uses = utilitiesOf(places, new Map(view.levels.map((l, i) => [i, l])), view.townLevel, centre(hall)), districts = new Map<number, DistrictService>(uses.map(d => [d.id, d]));
  for (const care of Object.keys(CARE) as Care[]) {
    const from = sites.filter(s => s.kind === CARE[care]);
    if (!from.length) continue;
    const far = drive(view, from.map(s => s.door)), ways = new Map<number, number[]>();
    for (const s of sites) { const n = far.get(s.door); if (n !== undefined) ways.set(of(s), [...ways.get(of(s)) ?? [], n]); }
    for (const d of districts.values()) { const all = ways.get(d.id); d[care] = all ? all.reduce((a, b) => a + b, 0) / all.length / CELLS_A_MINUTE : Infinity; }
  }
  return { at: new Map(sites.map(s => [s.id, of(s)])), districts, totals: { power: totalOf(uses, 'power'), water: totalOf(uses, 'water'), recycling: totalOf(uses, 'recycling') }, needs: utilityNeeds(uses, places, view.townLevel) };
}

// How many cells of street from the nearest of these doors. No ferries: help drives.
function drive({ cols, road, streets }: Seen, doors: number[]): Map<number, number> {
  const open = new Set(streets.built), far = new Map(doors.map(i => [i, 0])), todo = [...far.keys()];
  for (const i of todo) for (const j of [i + 1, i - 1, i + cols, i - cols]) if (road[j] && open.has(j) && !far.has(j)) { far.set(j, far.get(i)! + 1); todo.push(j); }
  return far;
}

// Nothing: there is no such station yet.
export function stateOf(d: DistrictService, tab: Tab): State | undefined {
  if (isCare(tab)) { const t = d[tab]; return t === undefined ? undefined : t <= NEAR ? 'good' : t <= FAR ? 'part' : 'none'; }
  const { uses, gets } = d[tab], share = uses > 0 ? gets / uses : 1;
  return share > ENOUGH ? 'good' : share > NOTHING ? 'part' : 'none';
}

// Of all residents, how many live where this is so.
export function reached({ districts }: Services, tab: Tab, ...states: State[]): number {
  let all = 0, some = 0;
  for (const d of districts.values()) { all += d.residents; if (states.includes(stateOf(d, tab)!)) some += d.residents; }
  return all ? some / all : 0;
}
