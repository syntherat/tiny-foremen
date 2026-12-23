// Where police and fire stations go (docs/emergency.md): near most people first, then where help takes longest to
// get to. An island only a ferry leads to gets its own, where there is room. support.ts builds them, as it
// builds everything the city needs.
import { OPEN, ZONES, type CityPlan } from '../../shared/city/cityPlan.ts';
import { capacityOf } from '../../shared/city/capacity.ts';
import { catalogue, type Design } from '../../shared/city/catalogue.ts';
import type { Placement } from '../../shared/city/placement.ts';
import { Grid, STEPS } from '../../shared/city/planGrid.ts';
import type { Place } from '../../shared/city/population.ts';
import { drawnTrack } from '../../shared/city/drawnTrack.ts';
import { CARE, CELLS_A_MINUTE, FAR, NEAR } from '../../shared/city/services.ts';
import { utilityDesign } from '../../shared/city/utilities.ts';
import type { Terrain } from '../../shared/terrain.ts';
import type { Rect } from '../../shared/town.ts';
import { wayTo } from './spread.ts';
import type { Option } from './supply.ts';

export type EmergencyNeed = 'fire' | 'police';
type Standing = { id: string; kind: string; door: number };
type Wanted = { need: EmergencyNeed; wanted: number; have: number; score: number; reason: string };

const NEEDS: readonly EmergencyNeed[] = ['fire', 'police'];
const ENOUGH = 300; //  people, at home or at work, before a place gets a station
const SHORT = 0.05; //  of them too far away: fewer than this isn't worth a building
const EACH = 1500; //   people a station, at the most
const WAY = 10, TRIES = 24; // cells of new street that may lead to one, and places tried
const OWN_LOOK = 1.25; // what the city's own style counts for, next to people reached

export const isEmergency = (need: string): need is EmergencyNeed => (NEEDS as readonly string[]).includes(need);

// Civic land is small and soon full, and help has to be near: a station may stand on any land.
export const anywhere = (d: Design): Design => d.kind === CARE.fire || d.kind === CARE.police ? { ...d, preferred: [...ZONES] } : d;

// Cells of street from these doors, over the streets there are. A door may be on a street still to be built: the
// way leads from it (or, `to`, on to it) along that. No ferries.
function reach({ road, cols }: CityPlan, built: Set<number>, doors: number[], to = false): Map<number, number> {
  const far = new Map(doors.map(i => [i, 0])), most = FAR * CELLS_A_MINUTE;
  for (const [i, n] of far) if (n < most) for (const j of [i + 1, i - 1, i + cols, i - cols]) if (road[j] && !far.has(j) && (built.has(i) === built.has(j) || n === 0 || built.has(i) === to)) far.set(j, n + 1);
  return far;
}
// How much good a station does somebody this far away: 1 next door, 0 out of reach.
const help = (cells: number | undefined) => cells === undefined ? 0 : Math.max(0, 1 - cells / (FAR * CELLS_A_MINUTE));

// Land for one along the streets in reach, in the sizes of its designs. Most of a city is plotted for homes, too
// small for a station: it may take two such plots side by side.
export function stationLots(need: EmergencyNeed, p: Placement, terrain: Terrain, level: number): Placement['lots'] {
  const { plan } = p, { cols } = plan, g = new Grid(terrain, terrain.world), kind = CARE[need], lots: Placement['lots'] = [];
  const free = (i: number) => !!g.buildable[i] && plan.open[i] === OPEN.none && !plan.road[i] && !plan.rail[i] && p.isFree(i);
  const sizes = catalogue.filter(d => d.kind === kind && d.minLevel <= level);
  for (let i = 0; i < plan.road.length; i++) if (plan.zone[i]! >= 0 && plan.district[i]! >= 0 && free(i)) for (const [front, dx, dy] of STEPS) {
    const { x, y } = g.point(i), street = i + dx + dy * cols;
    if (!g.inside({ x: x + dx, y: y + dy }) || !plan.road[street] || p.distance[street]! < 0 || p.noDoors.has(street)) continue;
    for (const { width: along, depth: back } of sizes) {
      const rect = { x: x - Math.max(0, dx) * (back - 1), y: y - Math.max(0, dy) * (back - 1), w: dx ? back : along, h: dx ? along : back }, area = g.cellsOf(rect);
      if (area?.every(j => free(j) && plan.zone[j] === plan.zone[i])) lots.push({ rect, front, zone: ZONES[plan.zone[i]!]!, district: plan.district[i]!, reservedFor: kind });
    }
  }
  return lots;
}

export class Emergency {
  private readonly people = new Map<number, number>(); // by door
  private readonly all: number;
  private readonly far = new Map<EmergencyNeed, Map<number, number>>();
  private readonly count = new Map<EmergencyNeed, number>();
  private readonly built: Set<number>;
  private readonly plan: CityPlan;

  constructor(plan: CityPlan, built: Set<number>, places: Place[], sites: Standing[]) {
    this.plan = plan; this.built = built;
    const doors = new Map(sites.map(s => [s.id, s.door]));
    for (const p of places) { const c = capacityOf(p.kind, p.area, p.level), door = doors.get(p.id)!, n = c.residents + c.jobs; if (n) this.people.set(door, (this.people.get(door) ?? 0) + n); }
    this.all = [...this.people.values()].reduce((a, b) => a + b, 0);
    for (const need of NEEDS) {
      const at = sites.filter(s => s.kind === CARE[need]).map(s => s.door);
      this.count.set(need, at.length);
      this.far.set(need, reach(plan, built, at));
    }
  }

  // What is wanted, by how many people help doesn't get to within a minute; within two counts half.
  needs(): Wanted[] {
    return NEEDS.flatMap(need => {
      const far = this.far.get(need)!, have = this.count.get(need)!, wanted = Math.ceil(this.all / EACH);
      let missing = 0;
      for (const [door, n] of this.people) { const d = far.get(door); missing += n * (d === undefined ? 1 : d > NEAR * CELLS_A_MINUTE ? 0.5 : 0); }
      const score = missing / this.all;
      if (this.all < ENOUGH || score <= SHORT || have >= wanted) return [];
      return [{ need, wanted, have, score, reason: have ? `${CARE[need].toLowerCase()} too far from ${Math.round(missing).toLocaleString('en-US')} people` : `no ${CARE[need].toLowerCase()} yet` }];
    });
  }

  // How much good one does at each cell of street, to those who have least.
  private good(need: EmergencyNeed): Map<number, number> {
    const far = this.far.get(need)!, good = new Map<number, number>();
    for (const [door, n] of this.people) {
      const now = help(far.get(door));
      for (const [i, d] of reach(this.plan, this.built, [door], true)) { const more = help(d) - now; if (more > 0) good.set(i, (good.get(i) ?? 0) + n * more); }
    }
    return good;
  }
  private get least(): number { return this.all * SHORT / 2; }

  // Its door where it does most.
  options(need: EmergencyNeed, p: Placement): Option[] {
    const kind = CARE[need], look = utilityDesign(kind, p.styles, p.plan.seed).id, good = this.good(need);
    return [{ key: kind, kind, rank: c => { const n = good.get(c.door) ?? 0; return n < this.least ? undefined : [-Math.round(n * (c.design.id === look ? OWN_LOOK : 1) / this.all * 200)]; } }];
  }

  // Where no plot along a street is free, or none does any good: a short new street to free land near those without one.
  street(need: EmergencyNeed, p: Placement, terrain: Terrain): number[] | undefined {
    const { plan } = p, { cols } = plan, g = new Grid(terrain, terrain.world), good = this.good(need), track = drawnTrack(plan), { width: w, depth: h } = catalogue.find(d => d.kind === CARE[need] && !d.minLevel)!;
    const free = (i: number) => !!g.buildable[i] && plan.open[i] === OPEN.none && !plan.road[i] && !plan.rail[i] && !track.has(i) && p.isFree(i) && plan.district[i]! >= 0;
    // The street in reach that each cell is nearest to.
    const from = new Map([...good.keys()].filter(i => p.distance[i]! >= 0 && !p.noDoors.has(i)).map(i => [i, { i, n: 0 }]));
    for (const [i, a] of from) if (a.n < WAY) for (const [, dx, dy] of STEPS) { const j = i + dx + dy * cols; if (j >= 0 && j < plan.road.length && !from.has(j)) from.set(j, { i: a.i, n: a.n + 1 }); }
    const found: { rect: Rect; score: number }[] = [];
    for (const [i, a] of from) for (const [x, y] of [[w, h], [h, w]] as const) {
      const rect = { x: i % cols, y: Math.floor(i / cols), w: x, h: y }, area = g.cellsOf(rect), score = good.get(a.i)! * (1 - a.n / (2 * WAY));
      if (score >= this.least && area?.every(j => free(j) && plan.zone[j] === plan.zone[i] && plan.zone[j]! >= 0)) found.push({ rect, score });
    }
    found.sort((a, b) => b.score - a.score);
    const tried: Rect[] = [];
    for (const { rect } of found) {
      if (tried.some(t => Math.abs(t.x - rect.x) + Math.abs(t.y - rect.y) < 3)) continue; // much the same place
      const way = wayTo(p, terrain, rect)?.way;
      if (way?.length && way.length <= WAY + 4) return way;
      if (tried.push(rect) === TRIES) return undefined;
    }
    return undefined;
  }
}
