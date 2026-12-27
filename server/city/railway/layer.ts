// Lays one city's railway in a thread of its own: each of the ways to look for one (TRIES) gets a
// thread too, which takes most of a minute; the railway is the same.
import { availableParallelism } from 'node:os';
import { parentPort, Worker, workerData } from 'node:worker_threads';
import type { CityPlan } from '../../../shared/city/cityPlan.ts';
import type { TownMap } from '../../../shared/town.ts';
import type { City } from '../rebuild/rebuild.ts';
import { withAirportLand } from '../airport.ts';
import { offTrack, rehomed } from './offTrack.ts';
import { bestOf, relay, TRIES, type Relaid } from './relay.ts';

export type Job = { plan: CityPlan; city: City; town: TownMap; rounds?: number; fresh?: string[]; airport?: boolean; only?: number; movable?: boolean }; // fresh: the files of a new city, not saved yet, so a building may still get another plot; airport: keep land for one; only: one of TRIES; movable: fresh, told to such a thread
const { fresh, airport, ...job } = workerData as Job, { plan, city, town, rounds, only } = job, movable = job.movable ?? !!fresh;

const alone = (k: number) => new Promise<Relaid>((resolve, reject) => {
  new Worker(new URL(import.meta.url), { workerData: { ...job, only: k, movable } satisfies Job }).once('message', resolve).once('error', reject).once('exit', () => reject(Error('a railway was left unfinished'))); // after its message this says nothing
});
const laid = only === undefined && availableParallelism() > TRIES.length ? bestOf(await Promise.all(TRIES.map((_, k) => alone(k))), movable) : relay(plan, city, town, rounds, only, movable);
const settled = fresh ? { ...laid, city: offTrack(laid.plan, laid.city, town, fresh) } : { ...laid, city: rehomed(laid.plan, laid.city) };
// The land of its airport, once the track has its place.
parentPort!.postMessage(airport ? { ...settled, city: withAirportLand(settled.plan, settled.city) } : settled);
