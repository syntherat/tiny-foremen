// Where the power station, water works, recycling centre and substations go (docs/utilities.md). support.ts
// builds them, as it builds everything the city needs. The first three stand on the plot every plan keeps for them,
// or near it.
import { HOMES, OPEN, RULES, ZONES, type SiteKind, type Zone } from '../../shared/city/cityPlan.ts';
import { clearance } from '../../shared/city/clearance.ts';
import { bedCells, drawnTrack } from '../../shared/city/drawnTrack.ts';
import type { Choice, Placement } from '../../shared/city/placement.ts';
import { Grid, STEPS } from '../../shared/city/planGrid.ts';
import { cells, frontage } from '../../shared/city/siteFit.ts';
import { walks } from '../../shared/city/selection.ts';
import { SERVICES, SUBSTATION, utilityDesign, WORKS, type DistrictUse, type Service, type UtilityNeed } from '../../shared/city/utilities.ts';
import type { Terrain } from '../../shared/terrain.ts';
import type { Dir } from '../../shared/masterPlan.ts';
import type { Rect } from '../../shared/town.ts';
import { wayTo, type Access } from './spread.ts';
import type { Option } from './supply.ts';

const PLOT: Record<Service, SiteKind> = { power: 'powerPlant', water: 'waterTreatment', recycling: 'recycling' };
const HOUSES = new Set(['House', 'Villa', 'Apartments', 'Farmhouse', 'Mixed use']);
const TRIES = 200, OFF = 1e4, FERRY = 1e5; // other places tried; what being nearer to homes counts for, and only a ferry leading there
const AROUND = 10; // cells: how far off a substation still counts for most
const STOPS = 3; //   cells of street along a front, so that a lorry can stop at the door
const APART = 5; //   cells between two of them

export const isWorks = (need: string): need is Service => (SERVICES as readonly string[]).includes(need);
export const isUtility = (need: string): need is UtilityNeed['need'] => isWorks(need) || need === 'substations';

// Where one of them stands, and the new street that leads there, if none in reach does. On its own plot. Where the
// railway or water keeps every street away from that, or a corner of it is under the gravel, on free land as
// near to it as can be, just as far from homes. In a full city: as far from homes as a factory; then its own plot
// after all, if only the gravel's edge touches it (it is drawn clear of that: client/city/trim.ts); and water
// works, which trouble nobody, also near homes. Always where the town hall's streets lead, if there is land
// there, as no lorry gets on a ferry. Nothing: there is no such land.
export function worksSite(need: Service, p: Placement, terrain: Terrain, hall: number): { lots: Placement['lots']; way: number[]; edge?: number[] } | undefined {
  const { plan } = p, { cols } = plan, plot = plan.sites.find(s => s.kind === PLOT[need])?.rect;
  if (!plot) return undefined;
  const own = new Set(cells(plot, cols)), track = drawnTrack(plan), g = new Grid(terrain, terrain.world), land = (i: number) => ['industrial', 'farmland'].includes(ZONES[plan.zone[i]!]!);
  const free = (i: number) => !!g.buildable[i] && !plan.road[i] && !plan.rail[i] && !track.has(i) && p.isFree(i) && (own.has(i) || (plan.open[i] === OPEN.none && land(i)));
  const zoneOf = (rect: Rect): Zone => rect !== plot && cells(rect, cols).every(i => ZONES[plan.zone[i]!] === 'farmland') ? 'farmland' : 'industrial';
  const lotsOf = (rect: Rect, only?: Dir) => STEPS.filter(([f]) => !only || f === only).map(([front]) => ({ front, rect, reservedFor: WORKS[need], zone: zoneOf(rect), district: rect === plot ? -1 : plan.district[rect.y * cols + rect.x]! }));
  // A street that runs along a front, or a new one that does; else any that touches it.
  const wayFrom = (rect: Rect): Access | undefined => {
    const beside = STEPS.map(([front]) => ({ front, n: cells(frontage(rect, front), cols).filter(i => plan.road[i] && p.distance[i]! >= 0 && !p.noDoors.has(i)).length })).sort((a, b) => b.n - a.n)[0]!;
    return beside.n >= STOPS ? { way: [], front: beside.front } : wayTo(p, terrain, rect) ?? (beside.n ? { way: [], front: beside.front } : wayTo(p, terrain, rect, true));
  };
  const clear = [...own].every(free) && wayFrom(plot);
  if (clear) return { lots: lotsOf(plot, clear.front), way: clear.way };
  const bed = bedCells(plan), edge = [...own].filter(i => !free(i)), onEdge = edge.every(i => bed.has(i) && !track.has(i) && !plan.rail[i]) && wayFrom(plot);
  const homes = g.distanceTo(i => HOMES.includes(ZONES[plan.zone[i]!]!) || HOUSES.has(p.sites.get(p.occupied.get(i) ?? '')?.design.kind ?? '')), streets = g.distanceTo(i => !!plan.road[i] && p.distance[i]! >= 0 && !p.noDoors.has(i));
  const planned = new Set(plan.plots.flatMap(l => cells(l.rect, cols))), found: { rect: Rect; score: number }[] = [];
  for (let y = 0; y + plot.h <= plan.rows; y++) for (let x = 0; x + plot.w <= cols; x++) {
    const rect = { x, y, w: plot.w, h: plot.h }, all = cells(rect, cols);
    if (!all.every(i => free(i) && homes[i]! > (need === 'water' ? 0 : RULES.industryFromHomes))) continue;
    found.push({ rect, score: OFF * [RULES.heavyFromHomes, RULES.industryFromHomes].filter(n => all.some(i => homes[i]! <= n)).length + Math.hypot(x - plot.x, y - plot.y) + 2 * Math.min(...all.map(i => streets[i]!)) + all.filter(i => planned.has(i)).length / 2 });
  }
  // Land its street could come over, from the streets the town hall is on.
  const town = walks(plan, hall), open = new Set([...plan.road.keys()].filter(i => plan.road[i] && town[i]! >= 0 && p.distance[i]! >= 0 && !p.noDoors.has(i)));
  for (const i of open) for (const [, dx, dy] of STEPS) { const j = i + dx + dy * cols; if (free(j)) open.add(j); }
  for (const f of found) if (!STEPS.some(([front]) => cells(frontage(f.rect, front), cols).some(i => open.has(i)))) f.score += FERRY;
  let tries = 0;
  for (const { rect, score } of found.sort((a, b) => a.score - b.score)) {
    if (onEdge && score >= OFF * 2) break;
    const zone = zoneOf(rect);
    if (!cells(rect, cols).every(i => clearance(plan, p.zones, i, zone, WORKS[need]))) continue;
    const way = wayFrom(rect);
    if (way) return { lots: lotsOf(rect, way.front), way: way.way };
    if (++tries === TRIES) break;
  }
  if (!onEdge) return undefined;
  return { lots: lotsOf(plot, onEdge.front), way: onEdge.way, edge };
}

export function utilityOptions(need: UtilityNeed['need'], p: Placement, uses: DistrictUse[], standing: { kind: string; rect: Rect }[]): Option[] {
  const kind = isWorks(need) ? WORKS[need] : SUBSTATION, look = utilityDesign(kind, p.styles, p.plan.seed).id;
  if (isWorks(need)) return [{ key: kind, kind, rank: c => c.lot.reservedFor && c.design.id === look ? [] : undefined }];
  // Where the most power is missing round it.
  const short = uses.map(d => ({ ...d.at, n: d.power.uses - d.power.gets })).filter(d => d.n > 1), others = standing.filter(s => s.kind === SUBSTATION).map(s => middle(s.rect));
  return [{ key: kind, kind, rank: (c: Choice) => {
    const at = middle(c.rect), far = (q: { x: number; y: number }) => Math.hypot(q.x - at.x, q.y - at.y);
    if (c.design.id !== look || others.some(o => far(o) < APART)) return undefined;
    return [-Math.round(short.reduce((n, d) => n + d.n * Math.exp(-far(d) / AROUND), 0) / 20)];
  } }];
}
const middle = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
