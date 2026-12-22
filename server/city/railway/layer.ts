// Lays one city's railway in a thread of its own: it takes a minute or two (switch.ts).
import { parentPort, workerData } from 'node:worker_threads';
import type { CityPlan } from '../../../shared/city/cityPlan.ts';
import type { TownMap } from '../../../shared/town.ts';
import type { City } from '../rebuild/rebuild.ts';
import { relay } from './relay.ts';

export type Job = { plan: CityPlan; city: City; town: TownMap; rounds?: number };
const { plan, city, town, rounds } = workerData as Job;
parentPort!.postMessage(relay(plan, city, town, rounds));
