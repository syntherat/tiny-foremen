// The chimneys that smoke (docs/land.md), and when. A power station, a factory and a cannery always do. A workshop
// does while an agent works there, and now and then by itself, thinner.
import { noise } from '../noise.ts';

// at: the tops, measured in the models (scripts/render): cells from the middle of the plot, across, up, and to its front.
// big: how wide the plume gets. steam: white. works: only while there is work.
export type Stack = { at: [number, number, number][]; big: number; steam?: boolean; works?: boolean };
export const STACKS: Record<string, Stack> = {
  power0: { at: [[-1.75, 3.96, -2.05], [0.25, 3.96, -2.05]], big: 1.6 },
  power2: { at: [[-1.6, 2.65, -1.75], [0.35, 2.65, -1.75]], big: 2.4, steam: true },
  factory0: { at: [[-1.31, 2.53, -0.92], [1.31, 2.53, -0.92]], big: 1.2 },
  campus0: { at: [[-2.09, 2.53, -1.42], [2.09, 2.53, -1.42]], big: 1.2 },
  foodPlant2: { at: [[1.19, 1.98, -1.08]], big: 1 },
  'compact-kiln': { at: [[0.29, 1.38, -0.82]], big: 0.8, works: true },
};

export const LINGERS = 20; //                   seconds a workshop still smokes after the agent's last work
const SPELL = 90, CHANCE = 0.12, THIN = 0.45; // by itself: in one spell of 90 seconds out of eight, less than half as thick

// How thick the smoke is, 0 to 1. seed: the building's own; since: seconds since an agent worked there; clock: seconds.
export function smoking(stack: Stack, seed: number, since: number, clock: number): number {
  if (!stack.works || since < LINGERS) return 1;
  const own = clock + noise(seed, 1, 641) * SPELL; // each begins its spells at its own time
  return noise(seed, Math.floor(own / SPELL), 640) < CHANCE ? THIN : 0;
}
