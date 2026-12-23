// Where farms, food plants, warehouses and factories go (docs/goods.md). support.ts builds them, as
// it builds everything the city needs; this says what the next one is and which place is best.
import { RULES } from '../../shared/city/cityPlan.ts';
import { FARM, type Supply } from '../../shared/city/goods.ts';
import type { Choice } from '../../shared/city/placement.ts';
import type { Rect } from '../../shared/town.ts';

const YARD = 7; //   cells: how far from its house a farm's other buildings may be
const APART = 11; // cells between two farmhouses, so each has fields of its own
const HOMES = new Set(['House', 'Villa', 'Apartments', 'Mixed use']);
const WORKS = new Set(['Factory', 'Industrial campus', 'Warehouse', 'Workshop or garage', 'Data centre']);

type Standing = { id: string; kind: string; design: string; rect: Rect };
// key: what is full when it fits nowhere, so it isn't tried again.
export type Option = { key: string; kind: string; rank: (c: Choice) => number[] | undefined };

// Whole cells between two rectangles.
export const gap = (a: Rect, b: Rect) => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));
const nearest = (r: Rect, to: Standing[]) => to.reduce((n, s) => Math.min(n, gap(r, s.rect)), Infinity);
const near = (n: number) => Number.isFinite(n) ? Math.round(n) : 0;

// land: plots on farmland nobody has taken. smoke: how many people theirs would reach, where that counts (choices.ts).
export function optionsFor(need: Supply, standing: Standing[], land: () => Rect[], smoke?: (c: Choice) => number): Option[] {
  const of = (kinds: Set<string>) => standing.filter(s => kinds.has(s.kind));
  const homes = of(HOMES), away = (c: Choice) => nearest(c.rect, homes) > RULES.industryFromHomes;
  const alike = (c: Choice) => standing.filter(s => s.design === c.design.id).length; // so they don't all look the same
  const bother = (c: Choice) => smoke ? [smoke(c)] : [];
  const houses = of(new Set(['Farmhouse']));
  if (need === 'farms') {
    // How much of a farm there is room for beside this house: plots that don't overlap, three at most.
    const free = land(), roomFor = (r: Rect) => {
      const taken = [r];
      for (const l of free) if (taken.length < FARM.length && gap(l, r) <= YARD && taken.every(t => l.x >= t.x + t.w || t.x >= l.x + l.w || l.y >= t.y + t.h || t.y >= l.y + l.h)) taken.push(l);
      return taken.length - 1;
    };
    // First finish the farms there are: each building belongs to the house nearest to it.
    const parts = new Map(houses.map(h => [h.id, new Set<string>()]));
    for (const s of standing) if (s.kind !== 'Farmhouse' && (FARM as readonly string[]).includes(s.kind)) {
      const h = houses.reduce<Standing | undefined>((a, b) => !a || gap(s.rect, b.rect) < gap(s.rect, a.rect) ? b : a, undefined);
      if (h && gap(s.rect, h.rect) <= YARD) parts.get(h.id)!.add(s.kind);
    }
    return [
      ...houses.flatMap(h => FARM.filter(k => k !== 'Farmhouse' && !parts.get(h.id)!.has(k)).map((kind): Option => ({
        key: kind + ' ' + h.id, kind, rank: c => { const d = gap(c.rect, h.rect); return d <= YARD ? [Math.round(d)] : undefined; } }))),
      { key: 'Farmhouse', kind: 'Farmhouse', rank: c => nearest(c.rect, houses) >= APART ? [-roomFor(c.rect), nearest(c.rect, homes) > 2 ? 0 : 1] : undefined },
    ];
  }
  if (need === 'foodPlants') return [{ key: 'Food plant', kind: 'Food plant', rank: c => away(c) ? [...bother(c), alike(c), near(nearest(c.rect, houses))] : undefined }];
  if (need === 'factories') return [{ key: 'Factory', kind: 'Factory', rank: bother }];
  const works = of(WORKS);
  return [{ key: 'Warehouse', kind: 'Warehouse', rank: c => c.lot.zone !== 'farmland' ? [0, ...bother(c), 0] : away(c) ? [1, ...bother(c), near(nearest(c.rect, works))] : undefined }];
}
