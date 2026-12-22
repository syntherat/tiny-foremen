// The people of a city, worked out from its buildings: groups, never one person at a time.
// Nothing here is saved or changes with time: the same buildings always give the same people.
import { capacityOf, INDUSTRIAL, NEEDS, type Need } from './capacity.ts';

export type Place = { id: string; kind: string; area: number; level: number; district: number };
export type People = { residents: number; workers: number; pupils: number; jobs: number };
export type Demand = { need: Need; wanted: number; have: number; score: number; reason: string };
export type Population = People & { commuters: number; districts: ({ id: number } & People)[]; demand: Demand[] };

// Shares of the residents, and how much of each service people use. Starting values, to tune.
export const SHARE = { workers: 0.55, pupils: 0.2, workerShops: 0.3, entertainment: 0.4, goodsPerShopJob: 0.5 };

const n = (v: number) => Math.round(v).toLocaleString('en-US');

export function populationOf(places: Place[]): Population {
  const districts = new Map<number, People>(), have = Object.fromEntries(NEEDS.map(k => [k, 0])) as Record<Need, number>;
  const all: People = { residents: 0, workers: 0, pupils: 0, jobs: 0 };
  let shopJobs = 0;
  for (const p of places) {
    const c = capacityOf(p.kind, p.area, p.level), d = districts.get(p.district) ?? { residents: 0, workers: 0, pupils: 0, jobs: 0 };
    d.residents += c.residents;
    d.jobs += c.jobs;
    districts.set(p.district, d);
    if (c.need) have[c.need] += c.serves;
    if (c.need === 'shops') shopJobs += c.jobs;
    if (INDUSTRIAL.includes(p.kind)) have.industry += c.jobs;
  }
  for (const d of districts.values()) {
    d.workers = Math.round(d.residents * SHARE.workers);
    d.pupils = Math.round(d.residents * SHARE.pupils);
    for (const k of ['residents', 'workers', 'pupils', 'jobs'] as const) all[k] += d[k];
  }
  const commuters = Math.max(0, all.jobs - all.workers);
  have.homes = Math.min(all.workers, all.jobs);
  have.transport = all.jobs - commuters;
  const demand = (need: Need, wanted: number, reason: string): Demand =>
    ({ need, wanted: Math.round(wanted), have: Math.round(have[need]), score: wanted > 0 ? Math.max(0, 1 - have[need] / wanted) : 0, reason });
  return {
    ...all, commuters, districts: [...districts].map(([id, d]) => ({ id, ...d })).sort((a, b) => a.id - b.id),
    demand: [
      demand('homes', all.jobs, `${n(all.jobs)} jobs and ${n(all.workers)} workers living here`),
      demand('shops', all.residents + commuters * SHARE.workerShops, `${n(all.residents)} residents and ${n(commuters)} commuters use shops for ${n(have.shops)}`),
      demand('industry', shopJobs * SHARE.goodsPerShopJob, `shops with ${n(shopJobs)} jobs are supplied by ${n(have.industry)} industrial jobs`),
      demand('schools', all.pupils, `${n(all.pupils)} pupils and room for ${n(have.schools)}`),
      demand('health', all.residents, `${n(all.residents)} residents and hospital care for ${n(have.health)}`),
      demand('entertainment', all.residents * SHARE.entertainment, `${n(all.residents * SHARE.entertainment)} people going out and room for ${n(have.entertainment)}`),
      demand('transport', all.jobs, `${n(commuters)} people travel in for work (buses and trains come in step 11)`),
    ],
  };
}
