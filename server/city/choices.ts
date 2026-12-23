// Where new homes, gardens and works go by what the land is like (docs/land.md): villas and the best flats
// where it is worth most, homes out of the smoke, gardens where people have none near, industry where its smoke
// meets the fewest. support.ts asks it, only for cities where that has been turned on (city.byLand).
// What stands already never moves or changes.
import type { Design } from '../../shared/city/catalogue.ts';
import type { CityPlan } from '../../shared/city/cityPlan.ts';
import { AIR, isGreen, landOf, smokeOf, VALUE, type Land } from '../../shared/city/land.ts';
import type { Choice, Placement } from '../../shared/city/placement.ts';
import { railAge } from '../../shared/city/railAge.ts';
import { GARDEN } from '../../shared/city/scenery.ts';
import type { ViewSite } from '../../shared/city/view.ts';
import type { Rect } from '../../shared/town.ts';
import type { City, CitySite } from './rebuild/rebuild.ts';

export const GARDEN_IN = 8; // one of so many supporting buildings its work earns is a garden
export type Home = { x: number; y: number; people: number };
type Rank = (c: Choice) => number[] | undefined;

const AGAIN = 8; //     new buildings before the land is looked at afresh
const BEST_FLATS = 'gardenFlats';
const [, HIGH, MIDDLE] = VALUE.from as [number, number, number], GOOD_AIR = AIR.from[1]!;
const TOP = 0.2; //     share of the land lived on that counts as high in a city with little of it
const STROLL = 6; //    cells people walk to a garden
const ENOUGH = 40; //   people without one near, for a garden to be worth its place
const ONE_IN = 14; //   cells round a landmark without another like it

const middle = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const away = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

// Landmarks the older town put up that show as small gardens: a city has real bus stops, and one fountain in a place is enough.
export function smallGardens(sites: CitySite[]): Set<string> {
  const marks = sites.filter(s => s.use === 'structure').sort((a, b) => Number(a.id.split('-')[1]) - Number(b.id.split('-')[1])), shown: CitySite[] = [], out = new Set<string>();
  for (const s of marks) if (s.name === 'Bus stop' || shown.some(o => o.name === s.name && Math.hypot(o.rect.x - s.rect.x, o.rect.y - s.rect.y) < ONE_IN)) out.add(s.id); else shown.push(s);
  return out;
}

export class Choices {
  private land!: Land;
  private high = HIGH;
  private seen = -Infinity;
  private greens: { x: number; y: number }[] = [];
  private readonly small: Set<string>;
  private readonly open: Set<number>; // the stations there are by now
  private readonly plan: CityPlan;
  private readonly city: City;
  private readonly sites: CitySite[];

  // sites: grows as the city builds.
  constructor(plan: CityPlan, city: City, sites: CitySite[], level: number) {
    this.plan = plan; this.city = city; this.sites = sites;
    this.small = smallGardens(sites);
    this.open = new Set([...railAge(plan, level).station].flatMap(([i, s]) => s.stage === undefined ? [] : [i]));
  }

  // The land as it is by now, with the streets the city has added.
  look(plan: CityPlan): void {
    const { sites } = this;
    if (sites.length - this.seen < AGAIN) return;
    this.seen = sites.length;
    const shown = sites.filter(s => !s.reserved).map(s => this.small.has(s.id) ? { ...s, kind: GARDEN } : s) as unknown as ViewSite[];
    this.land = landOf({ cols: plan.cols, rows: plan.rows, isle: plan.isle, road: plan.road, rail: plan.rail, sites: shown, streets: this.city.streets,
      stations: this.plan.sites.flatMap((s, i) => s.kind === 'station' && this.open.has(i) ? [{ name: '', rect: s.rect, routes: [] }] : []) });
    this.greens = shown.filter(isGreen).map(s => middle(s.rect));
    const worth = this.land.value.filter((_, i) => this.land.lived[i]).sort();
    this.high = Math.min(HIGH, Math.max(MIDDLE, worth[Math.floor(worth.length * (1 - TOP))] ?? HIGH));
  }

  private at({ rect }: Choice) { const m = middle(rect); return Math.floor(m.y) * this.plan.cols + Math.floor(m.x); }

  // Out of the smoke first. The best land gets villas and the best flats. A house leaves it to them if one would fit and there is other land.
  homes(kind: string, only = false): Rank {
    return c => {
      const i = this.at(c), value = this.land.value[i]!, high = value >= this.high, fine = kind === 'Villa' || c.design.id === BEST_FLATS;
      if (only && !high) return undefined;
      const fits = kind === 'Villa' ? -Math.round(value / 6) : kind === 'House' ? Number(high && Math.min(c.lot.rect.w, c.lot.rect.h) > 1) : fine ? high ? 0 : 2 : high ? 3 : 1;
      return [this.land.air[i]! < GOOD_AIR ? 1 : 0, c.design.preferred.includes(c.lot.zone) ? 0 : 1, fits];
    };
  }

  // How many people its smoke would reach, most for those right beside it. In steps, so that the rest still counts.
  smoke(c: Choice, homes: Home[]): number {
    const far = smokeOf({ kind: c.design.kind, design: c.design.id })?.[1] ?? 0, m = middle(c.rect);
    return Math.round(homes.reduce((n, h) => { const d = away(h, m) / far; return d < 1 ? n + h.people * (1 - d * d) ** 2 : n; }, 0) / 10);
  }

  // Where the most people have no garden near.
  garden(p: Placement, id: string, homes: Home[], allowed: (c: Choice) => boolean): Choice | undefined {
    // For every half cell, as a garden's middle may lie on an edge: the people round it who have none near.
    const near = new Map<number, number>(), key = (x: number, y: number) => y * 2 * 4 * this.plan.cols + x * 2, R = STROLL * 2;
    for (const h of homes) if (!this.greens.some(g => away(g, h) <= STROLL)) for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) if (a * a + b * b <= R * R) {
      const k = key(h.x + a / 2, h.y + b / 2);
      near.set(k, (near.get(k) ?? 0) + h.people);
    }
    for (const size of [2, 1]) {
      const design = { id: 'garden', name: GARDEN, kind: GARDEN, collection: 'carried', width: size, depth: size } as Design;
      const c = p.facility(id, design, c => {
        const m = middle(c.rect), people = near.get(key(m.x, m.y)) ?? 0;
        return people >= ENOUGH && allowed(c) ? [-Math.round(people / 20)] : undefined;
      });
      if (c) { this.greens.push(middle(c.rect)); return c; }
    }
    return undefined;
  }
}
