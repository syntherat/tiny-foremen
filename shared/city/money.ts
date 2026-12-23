// What a city earns and spends in a day, worked out from what stands in it (docs/money.md). Only numbers
// to look at: money never stops, slows or hurries anything. Coins, starting values, to tune.
import type { CityView } from './view.ts';

export const INCOME = ['homes', 'shops', 'industry', 'trade'] as const, COSTS = ['transport', 'care', 'schools', 'power', 'upkeep'] as const;
export type Income = typeof INCOME[number];
export type Cost = typeof COSTS[number];
export type Books = { income: Record<Income, number>; costs: Record<Cost, number> }; // a whole day's

const SHOPS = ['Shop', 'Shopping mall', 'Restaurant', 'Hotel', 'Motel', 'Mixed use', 'Theatre', 'Stadium', 'Arena', 'Studio', 'Museum'];
const OFFICES = ['Office', 'Data centre', 'Skyscraper', 'Landmark tower', 'Convention centre'];
const INDUSTRY = ['Workshop or garage', 'Factory', 'Industrial campus', 'Food plant', 'Barn', 'Silo', 'Farmhouse', 'Greenhouse', 'Laboratory'];
const CARE = ['Hospital', 'Police station', 'Fire station'], LEARN = ['School', 'University', 'Library or archive'];

// A young city's hospital is built for more people than it has: it pays its share, by residents.
export function booksOf({ sites, streets, stations }: Pick<CityView, 'sites' | 'streets' | 'stations'>): Books {
  const jobs = (kinds?: string[]) => sites.reduce((n, s) => n + (!kinds || kinds.includes(s.kind) ? s.people?.jobs ?? 0 : 0), 0);
  const people = sites.reduce((n, s) => n + (s.people?.residents ?? 0), 0);
  return {
    income: { homes: people * 11, shops: jobs(SHOPS) * 95 + jobs(OFFICES) * 60, industry: jobs(INDUSTRY) * 70, trade: jobs(['Warehouse']) * 130 + 9000 },
    costs: { transport: streets.built.length * 14 + stations.length * 150, care: Math.min(jobs(CARE) * 95, people * 6) + people * 4, schools: jobs(LEARN) * 100 + people * 3, power: people * 5 + jobs() * 6, upkeep: sites.length * 70 },
  };
}

const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

// What one edit adds to the savings: a hundredth of what a day leaves over, never less than 10.
export const perEdit = ({ income, costs }: Books): number => Math.max(10, Math.round((sum(income) - sum(costs)) / 1000) * 10);
// What a city starts with, for the edits it has had: about what they'd have added while it grew.
export const opening = (books: Books, edits: number): number => edits * perEdit(books) / 2;

// ---------- the hours of a day ----------

// How much of the day's sum falls in each hour. bump: most at this hour, less the further from it.
const bump = (h: number, most: number, wide: number) => Math.exp(-(((h - most) / wide) ** 2));
const hours = (of: (h: number) => number) => { const all = Array.from({ length: 24 }, (_, h) => of(h)), day = all.reduce((a, b) => a + b, 0); return all.map(n => n / day); };
const HOURS: Record<Income | Cost, number[]> = {
  homes: hours(h => 0.4 + bump(h, 8, 2) + 1.3 * bump(h, 19, 3)),
  shops: hours(h => 0.08 + bump(h, 12.5, 3) + 0.9 * bump(h, 18, 2.5)),
  industry: hours(h => 0.2 + bump(h, 12, 4.5)),
  trade: hours(h => 0.5 + bump(h, 11, 4)),
  transport: hours(h => 0.3 + bump(h, 8, 1.8) + bump(h, 17.5, 1.8)),
  care: hours(() => 1),
  schools: hours(h => 0.05 + bump(h, 11.5, 3)),
  power: hours(h => 0.7 + 0.5 * bump(h, 19.5, 3) + 0.3 * bump(h, 11, 4)),
  upkeep: hours(h => 0.3 + bump(h, 11, 4)),
};

export type Day = {
  rows: Record<Income | Cost, number>; //  since midnight, whole coins
  income: number; costs: number; //        their sums, so the card always adds up
  bars: { income: number; costs: number }[]; // each hour of the whole day
};
export function dayOf(books: Books, hour: number): Day {
  const all: Record<Income | Cost, number> = { ...books.income, ...books.costs }, keys = Object.keys(all) as (Income | Cost)[];
  const so = (k: Income | Cost) => Math.round(all[k] * HOURS[k].reduce((n, part, h) => n + part * Math.min(1, Math.max(0, hour - h)), 0));
  const rows = Object.fromEntries(keys.map(k => [k, so(k)])) as Day['rows'], add = (list: readonly (Income | Cost)[], of: (k: Income | Cost) => number) => list.reduce((n, k) => n + of(k), 0);
  return { rows, income: add(INCOME, k => rows[k]), costs: add(COSTS, k => rows[k]),
    bars: Array.from({ length: 24 }, (_, h) => ({ income: add(INCOME, k => all[k] * HOURS[k][h]!), costs: add(COSTS, k => all[k] * HOURS[k][h]!) })) };
}
