// When the large projects of a city began (shared/city/bigWorks.ts), from its history.
import { AT_ONCE, begunIn, LONGEST, type Begun } from '../../shared/city/bigWorks.ts';
import type { CityView } from '../../shared/city/view.ts';
import { eventsOf } from './persistence/worlds.ts';
import type { Store } from './persistence/store.ts';

export const BEGUN = 'works-begun';

export function begunOf(db: Store, id: string, now = Date.now()): Begun {
  return Object.fromEntries(eventsOf(db, id).filter(e => e.kind === BEGUN && now - e.at < LONGEST * 1000).flatMap(e => (e.data.sites as string[]).map(s => [s, e.at])));
}

// What begins now, as the line for the history: no more than the city has crews for.
export function begin(before: CityView, after: CityView, begun: Begun, now: number): string[] {
  const busy = Object.values(begun).filter(at => now - at < LONGEST * 1000).length;
  return begunIn(before, after).slice(0, Math.max(0, AT_ONCE - busy));
}
