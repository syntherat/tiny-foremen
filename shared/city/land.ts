// How clean the air is and what the land is worth (docs/land.md), for every cell of a city: 0 to 100. Worked out in the
// page from what stands there; nothing is saved, and neither ever takes a building or a level away. A cell is some 10 m.
import type { CityView } from './view.ts';

export type Why = { what: string; by: number }; // by: how much it helps, or hurts (below 0)
type Site = CityView['sites'][number];
type Seen = Pick<CityView, 'cols' | 'rows' | 'isle' | 'road' | 'rail' | 'sites' | 'stations' | 'streets'>;
type Source = { x: number; y: number; much: number; far: number };
const middle = (r: { x: number; y: number; w: number; h: number }) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

// What smokes: how much right beside it, and how many cells it carries. A workshop counts for a usual day, also while it rests.
const SMOKE: Record<string, [number, number]> = { 'Power station': [75, 15], Factory: [60, 12], 'Industrial campus': [60, 13], 'Food plant': [38, 9], 'Recycling centre': [32, 8], Warehouse: [20, 6], Depot: [22, 6], 'Workshop or garage': [9, 4] };
const KILN = [22, 6] as const, CLEAN = new Set(['power1']); // sun and wind don't smoke
const GREEN: Record<string, [number, number]> = { Garden: [16, 5], 'Botanic garden': [22, 7], Playground: [9, 4], Fountain: [5, 3], Pasture: [10, 5] };
export const isGreen = (s: Pick<Site, 'kind'>) => /^(Garden|Botanic garden|Playground)$/.test(s.kind); // where people go to sit or play
export const smokeOf = (s: Pick<Site, 'kind' | 'design'>) => CLEAN.has(s.design) ? undefined : s.design === 'compact-kiln' ? KILN : SMOKE[s.kind];

export type Land = ReturnType<typeof landOf>;
export function landOf(view: Seen) {
  const { cols, rows, isle, road, sites } = view, n = cols * rows, field = () => new Float32Array(n);
  // Near a source it's nearly all, at `far` cells nothing. max: the nearest one counts, else they add up.
  const spread = (to: Float32Array, s: Source, max = false) => {
    for (let y = Math.max(0, Math.floor(s.y - s.far)); y < Math.min(rows, s.y + s.far); y++) for (let x = Math.max(0, Math.floor(s.x - s.far)); x < Math.min(cols, s.x + s.far); x++) {
      const d = Math.hypot(x + 0.5 - s.x, y + 0.5 - s.y) / s.far;
      if (d >= 1) continue;
      const v = s.much * (1 - d * d) ** 2, i = y * cols + x;
      to[i] = max ? Math.max(to[i]!, v) : to[i]! + v;
    }
  };
  const all = (to: Float32Array, of: (s: Site) => readonly [number, number] | undefined, max = false) => { for (const s of sites) { const q = of(s); if (q) spread(to, { ...middle(s.rect), much: q[0], far: q[1] }, max); } return to; };
  const smoke = all(field(), smokeOf), green = all(field(), s => GREEN[s.kind]), traffic = field(), built = new Set(view.streets.built);
  for (const i of built) if (road[i]) spread(traffic, { x: i % cols + 0.5, y: Math.floor(i / cols) + 0.5, much: view.streets.upgrades[i]?.kind === 'avenue' ? 9 : [0, 1.2, 2.6, 6][road[i]!]!, far: 3 });

  const water = field(), parks = all(field(), s => GREEN[s.kind] && [s.kind === 'Fountain' ? 10 : 22, 10], true), stops = field(), care = all(field(), s => s.kind === 'School' || s.kind === 'Hospital' ? [12, 22] : undefined, true);
  const shops = all(field(), s => /^(Shop|Restaurant|Hotel|Theatre|Mixed use|Office)$/.test(s.kind) ? [4, 9] : undefined), sights = all(field(), s => /^(Town hall|Tv tower|Monument|Stadium|Theatre|Library|Water tower)/.test(s.kind) ? [9, 10] : undefined, true);
  const works = all(field(), s => /^(Workshop|Warehouse|Factory|Industrial|Depot|Power|Recycling|Food plant)/.test(s.kind) ? [6, 6] : undefined), track = field();
  for (const s of view.stations) spread(stops, { ...middle(s.rect), much: 18, far: 14 }, true);
  for (let i = 0; i < n; i++) if (view.rail[i]) spread(track, { x: i % cols + 0.5, y: Math.floor(i / cols) + 0.5, much: 7, far: 3 }, true);
  for (let i = 0; i < n; i++) if (isle[i]! < 0 && [i - 1, i + 1, i - cols, i + cols].some(j => isle[j]! >= 0)) spread(water, { x: i % cols + 0.5, y: Math.floor(i / cols) + 0.5, much: 24, far: 9 }, true);

  const air = field(), value = field(), up = (v: number, most: number) => Math.min(v, most), clean = (i: number) => Math.max(4, Math.min(100, 90 + up(green[i]!, 20) - up(smoke[i]!, 85) - up(traffic[i]!, 34)));
  const airWhy = (i: number): Why[] => [{ what: 'Smoke', by: -up(smoke[i]!, 85) }, { what: 'Traffic', by: -up(traffic[i]!, 34) }, { what: 'Green', by: up(green[i]!, 20) }];
  const valueWhy = (i: number): Why[] => [{ what: 'Water', by: water[i]! }, { what: 'Parks', by: parks[i]! }, { what: 'Trains', by: stops[i]! }, { what: 'School, hospital', by: care[i]! }, { what: 'Shops, offices', by: up(shops[i]!, 16) },
    { what: 'Sights', by: sights[i]! }, { what: 'Air', by: -(100 - clean(i)) * 0.3 }, { what: 'Noise', by: -up(works[i]! + track[i]!, 18) }];
  for (let i = 0; i < n; i++) if (isle[i]! >= 0) { air[i] = clean(i); value[i] = Math.max(3, Math.min(100, 30 + valueWhy(i).reduce((a, w) => a + w.by, 0))); }
  // The ground people live on: within four cells of a building or a street.
  const lived = new Uint8Array(n), mark = (x0: number, y0: number, x1: number, y1: number) => { for (let y = Math.max(0, y0); y < Math.min(rows, y1); y++) for (let x = Math.max(0, x0); x < Math.min(cols, x1); x++) if (isle[y * cols + x]! >= 0) lived[y * cols + x] = 1; };
  for (const { rect: r } of sites) mark(r.x - 4, r.y - 4, r.x + r.w + 4, r.y + r.h + 4);
  for (const i of built) { const x = i % cols, y = Math.floor(i / cols); mark(x - 2, y - 2, x + 3, y + 3); }
  const at = (s: Site) => { const p = middle(s.rect); return Math.floor(p.y) * cols + Math.floor(p.x); };
  return { air, value, lived, airWhy, valueWhy, at };
}
export type Scale = { from: number[]; names: string[]; colours: string[] };
export const AIR: Scale = { from: [85, 70, 50, 30, 0], names: ['Fresh', 'Good', 'Fair', 'Smoky', 'Bad'], colours: ['#2f9c8f', '#8cc9a1', '#f3dc8c', '#ee9a4a', '#b8452f'] };
export const VALUE: Scale = { from: [72, 58, 44, 30, 0], names: ['Highest', 'High', 'Middle', 'Low', 'Lowest'], colours: ['#ffd23c', '#c9b765', '#8f9f86', '#5b82a0', '#33618e'] };
export const step = (scale: Scale, v: number) => scale.from.findIndex(f => v >= f);

// Of all residents, how many live on ground of the two best steps.
export function wellOff(land: Land, sites: Seen['sites'], what: 'air' | 'value'): number {
  let all = 0, well = 0;
  for (const s of sites) { const n = s.people?.residents ?? 0; all += n; if (step(what === 'air' ? AIR : VALUE, land[what][land.at(s)]!) < 2) well += n; }
  return all ? well / all : 1;
}
