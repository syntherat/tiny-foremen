// The cars that belong to a police or fire station or a hospital (docs/emergency.md): each has its own space in
// front of it, and nobody else parks there. Police cars drive a round now and then and come home; fire
// engines and ambulances stand ready. On the street they are cars like any other, and count as such.
import type { Path } from './lanes.ts';
import type { Space } from './parking.ts';
import type { Car } from './traffic.ts';
import type { Trips } from './trips.ts';

export type Round = { calls: number; since: number }; // streets it still has to come by, and when it set out
const REST = [80, 300] as const, CALLS = [2, 4] as const; // seconds at the station between two rounds, and streets on one
const ROUND = [30, 130] as const; // tiles: how far off the next street is, at least and at most, if there is one
const LONGEST = 900; //              seconds; then it is taken home (traffic.ts)

export const restOf = (car: Pick<Car, 'kind'>, luck: number): number => car.kind.id === 'police' ? REST[0] + (REST[1] - REST[0]) * luck : Infinity;
export const setOut = (car: Car, clock: number, luck: number): void => { car.due = Infinity; car.round = { calls: CALLS[0] + Math.floor(luck * (CALLS[1] - CALLS[0] + 1)), since: clock }; };
export const overdue = (car: Car, clock: number): boolean => !!car.round && clock - car.round.since > LONGEST;

// Where it goes now: to another street, or home. Nothing: no way leads there.
export function nextOn(car: Car, home: Space | undefined, stops: { path: Path }[], trips: Trips, luck: () => number): Car['to'] {
  const { round } = car;
  if (round && round.calls > 0 && stops.length) {
    round.calls--;
    let best: { far: Map<Path, number>; off: number } | undefined;
    for (let n = 0; n < 4; n++) {
      const { path } = stops[Math.floor(luck() * stops.length)]!, far = trips.to(path, [path]), d = far.get(car.path);
      if (d === undefined) continue;
      const off = Math.max(0, ROUND[0] - d, d - ROUND[1]);
      if (!best || off < best.off) best = { far, off };
    }
    if (best) return { far: best.far, near: false };
  }
  if (!home?.in) return undefined;
  const far = trips.to(home, [home.in.lane.path]);
  return far.has(car.path) ? { place: home.place, far, near: false } : undefined;
}
