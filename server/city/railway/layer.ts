// Lays one city's railway in a thread of its own: it takes a minute or two (switch.ts).
import { parentPort, workerData } from 'node:worker_threads';
import type { CityPlan } from '../../../shared/city/cityPlan.ts';
import type { TownMap } from '../../../shared/town.ts';
import type { City } from '../rebuild/rebuild.ts';
import { offTrack } from './offTrack.ts';
import { relay } from './relay.ts';

export type Job = { plan: CityPlan; city: City; town: TownMap; rounds?: number; fresh?: string[] }; // fresh: the files of a new city, not saved yet, so a building may still get another plot
const { plan, city, town, rounds, fresh } = workerData as Job;
const laid = relay(plan, city, town, rounds);
parentPort!.postMessage(fresh ? { ...laid, city: offTrack(laid.plan, laid.city, town, fresh) } : laid);
