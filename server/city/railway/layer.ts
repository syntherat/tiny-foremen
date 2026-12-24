// Lays one city's railway in a thread of its own: it takes a minute or two (switch.ts). For a new city, which somebody is
// waiting for, each of the ways to look for one (TRIES) gets a thread too; the railway is the same.
import { availableParallelism } from 'node:os';
import { parentPort, Worker, workerData } from 'node:worker_threads';
import type { CityPlan } from '../../../shared/city/cityPlan.ts';
import type { TownMap } from '../../../shared/town.ts';
import type { City } from '../rebuild/rebuild.ts';
import { withAirportLand } from '../airport.ts';
import { offTrack } from './offTrack.ts';
import { better, relay, TRIES, type Relaid } from './relay.ts';

export type Job = { plan: CityPlan; city: City; town: TownMap; rounds?: number; fresh?: string[]; airport?: boolean; only?: number }; // fresh: the files of a new city, not saved yet, so a building may still get another plot; airport: keep land for one; only: one of TRIES
const { fresh, airport, ...job } = workerData as Job, { plan, city, town, rounds, only } = job;

const alone = (k: number) => new Promise<Relaid>((resolve, reject) => {
  new Worker(new URL(import.meta.url), { workerData: { ...job, only: k } satisfies Job }).once('message', resolve).once('error', reject).once('exit', () => reject(Error('a railway was left unfinished'))); // after its message this says nothing
});
const laid = fresh && availableParallelism() > TRIES.length ? (await Promise.all(TRIES.map((_, k) => alone(k)))).reduce((a, b) => better(b, a) ? b : a) : relay(plan, city, town, rounds, only);
const settled = fresh ? { ...laid, city: offTrack(laid.plan, laid.city, town, fresh) } : laid;
// The land of its airport, once the track has its place.
parentPort!.postMessage(airport ? { ...settled, city: withAirportLand(settled.plan, settled.city) } : settled);
