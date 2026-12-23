// A day in the city (docs/traffic.md): how busy the streets are at this hour, where people want to be, and
// what drives. Only numbers: traffic.ts and parkers.ts do the driving.
import type { Zone } from './cityPlan.ts';
import type { Draw } from './crowds.ts';
import type { Life } from './folk.ts';
import type { Sky } from './sky.ts';

export type When = { hour: number; weekend: boolean; idle?: boolean; air?: Air; draws?: Draw[] }; // hour: 0 to 24, with parts; idle: no agent is working; air: without it, the weather is fair; draws: matches and concerts people go to now
// What the weather is to people. fall: how hard it rains or snows; hot and cold: 0 to 1.
export type Air = { fall: number; snow: boolean; storm: boolean; hot: number; cold: number };
const part = (n: number) => Math.min(1, Math.max(0, n));
export const airOf = ({ fall, snow, storm, warm }: Pick<Sky, 'fall' | 'snow' | 'storm' | 'warm'>): Air => ({ fall, snow, storm, hot: part((warm - 22) / 8), cold: part((8 - warm) / 12) });
export const whenOf = (d: Date, idle = false): When => ({ hour: d.getHours() + d.getMinutes() / 60, weekend: d.getDay() % 6 === 0, idle });

type Key = [hour: number, ...values: number[]];
// The values at this hour, part way between the two times beside it.
function at(keys: Key[], hour: number): number[] {
  const h = (hour % 24 + 24) % 24, i = keys.findIndex((k, n) => h >= k[0] && h < (keys[n + 1]?.[0] ?? 25)), a = keys[i]!, b = keys[i + 1] ?? a, t = b === a ? 0 : (h - a[0]) / (b[0] - a[0]);
  return a.slice(1).map((v, n) => v + (b[n + 1]! - v) * t);
}

// ---------- how many ----------

// Of the cars at rush hour, how many drive now.
const WEEKDAY: Key[] = [[0, 0.2], [4.5, 0.2], [6, 0.45], [7.5, 1], [9, 1], [10.5, 0.5], [12, 0.62], [13.5, 0.62], [14.5, 0.5], [16, 0.65], [17.2, 1], [18.8, 1], [20.5, 0.5], [22.5, 0.3], [24, 0.2]];
const WEEKEND: Key[] = [[0, 0.28], [2.5, 0.18], [7, 0.2], [10, 0.45], [12, 0.65], [17, 0.65], [20.5, 0.5], [24, 0.28]];
const IDLE = 0.75; // while no agent works
const STORMY = 0.8; // in a storm some leave the car at home
export const busyAt = (w: When): number => at(w.weekend ? WEEKEND : WEEKDAY, w.hour)[0]! * (w.idle ? IDLE : 1) * (w.air?.storm ? STORMY : 1);

// Of the people at the busiest hour, how many are out on foot now. More at midday than cars, fewer at night.
const FEET: Key[] = [[0, 0.05], [5, 0.04], [6.5, 0.3], [8, 1], [9, 0.95], [10.5, 0.5], [12, 0.9], [13.5, 0.9], [15, 0.65], [17, 1], [18.5, 0.95], [20, 0.65], [22, 0.3], [24, 0.05]];
const FEET_FREE: Key[] = [[0, 0.12], [3, 0.04], [7, 0.12], [10, 0.6], [13, 0.95], [17, 0.95], [20, 0.7], [22.5, 0.35], [24, 0.12]];
export const afootAt = (w: When): number => at(w.weekend ? FEET_FREE : FEET, w.hour)[0]! * (w.idle ? IDLE : 1) * braving(w.air);
// Who goes out all the same: about two in three in ordinary rain, one in five in a storm. Snow puts off fewer.
const braving = (air?: Air): number => !air ? 1 : (1 - (air.snow ? 0.4 : 0.55) * air.fall) * (air.storm ? 0.45 : 1);
// How many come to sit in a park, next to a mild dry day: nobody in the rain, three to four times as many in the heat.
export function lingers({ hour, weekend, air }: When): number {
  const day = part(Math.min((hour - 7) / 2, (21.5 - hour) / 2)) * (weekend ? 1.3 : 1);
  return !air ? day : day * (1 + 2.6 * air.hot) * (1 - 0.6 * air.cold) * part(1 - 2.5 * air.fall);
}
// How fast it is safe to drive on a road that has so much snow on it (0 to 1), next to a dry one.
export const careful = (air: Air | undefined, snow: number): number => (air ? 1 - 0.15 * air.fall - (air.storm ? 0.2 : 0) : 1) * (1 - 0.3 * snow);

// ---------- where to ----------

// What a district is to somebody in a car: home, work, shops, an evening out.
const IS: Record<Zone, [home: number, work: number, shops: number, out: number]> = {
  residential: [1, 0.05, 0, 0], urbanResidential: [1, 0.1, 0.1, 0.05], village: [0.8, 0.2, 0.15, 0.1], farmland: [0.4, 0.4, 0, 0],
  industrial: [0, 0.9, 0, 0], downtown: [0.15, 1, 0.5, 0.5], commercial: [0.05, 0.7, 1, 0.4], civic: [0, 0.8, 0.2, 0.1],
  education: [0, 0.8, 0.05, 0.05], entertainment: [0, 0.2, 0.5, 1], waterfront: [0.2, 0.2, 0.4, 0.9],
};
const WANTS: Key[] = [[0, 1, 0.05, 0, 0.1], [5, 0.4, 0.5, 0.05, 0], [7, 0.15, 1, 0.1, 0], [9.5, 0.2, 0.8, 0.4, 0.05], [12, 0.25, 0.4, 1, 0.3], [14, 0.35, 0.6, 0.6, 0.2], [16.5, 0.8, 0.2, 0.5, 0.2], [18, 1, 0.05, 0.4, 0.4], [20, 0.7, 0.05, 0.2, 1], [22.5, 1, 0.05, 0, 0.4], [24, 1, 0.05, 0, 0.1]];
const FREE: Key[] = [[0, 1, 0.05, 0, 0.3], [8, 0.6, 0.2, 0.3, 0.1], [11, 0.3, 0.1, 1, 0.7], [15, 0.3, 0.1, 0.9, 1], [18, 0.7, 0.05, 0.4, 0.9], [21, 0.7, 0.05, 0.05, 1], [24, 1, 0.05, 0, 0.3]];

// How much people want to be in such a district now, 0 to about 1.
export function pull(zone: Zone | undefined, w: When): number {
  const wants = at(w.weekend ? FREE : WANTS, w.hour), is = zone ? IS[zone] : IS.commercial;
  return Math.min(1, 0.03 + wants.reduce((n, v, i) => n + v * is[i]!, 0));
}

// Where goods come from and go to.
const GOODS: Partial<Record<Zone, number>> = { industrial: 1, commercial: 0.7, downtown: 0.5, farmland: 0.3, waterfront: 0.3, village: 0.2, entertainment: 0.2 };
export const goods = (zone: Zone | undefined): number => (zone && GOODS[zone]) ?? 0.08;

// ---------- what drives ----------

const between = (h: number, from: number, to: number) => h >= from && h < to;
const FREIGHT = new Set(['delivery', 'flatbed', 'tanker', 'container']), FIELD = new Set(['tractor', 'tractor-shovel', 'harvester']);
// How many of a kind there are now, next to its usual number.
export function outNow(kind: string, { hour: h, weekend }: When): number {
  if (FIELD.has(kind)) return between(h, 6, 19) ? 1 : 0;
  if (kind === 'rubbish') return !weekend && between(h, 5, 11) ? 2 : 0;
  if (FREIGHT.has(kind)) return (weekend ? 0.5 : 1) * (between(h, 7, 9.5) || between(h, 16.5, 19) ? 1 : between(h, 19, 23) ? 0.8 : h < 7 || h >= 23 ? 2 : 2.6);
  if (kind === 'taxi') return h >= 19 || h < 3 ? 3 : 1;
  if (kind === 'sports') return weekend || h >= 19 ? 2 : 1;
  return 1;
}

// ---------- who walks ----------

// How likely somebody is to be about, next to the others. Children only by day, and on weekdays round school.
export function aboutNow(life: Life, w: When): number { return aboutDry(life, w) * (life === 'runner' || life === 'old' || life === 'child' ? 1 - 0.75 * (w.air?.fall ?? 0) : 1); }
function aboutDry(life: Life, { hour: h, weekend }: When): number {
  switch (life) {
    case 'office': return weekend ? 0.5 : between(h, 7, 10) || between(h, 16.5, 19.5) ? 3 : between(h, 11.5, 14) ? 2 : between(h, 6, 23) ? 0.6 : 0.3;
    case 'student': return between(h, 7, 24) || h < 2 ? 1.2 : 0.3;
    case 'home': return between(h, 9, 22) ? 1.4 : 0.4;
    case 'nurse': return 0.6; // shifts, day and night
    case 'runner': return between(h, 5.5, 9) || between(h, 17, 21) ? 1 : between(h, 9, 17) ? 0.3 : 0;
    case 'old': return between(h, 8, 19) ? 1 : 0;
    case 'child': return between(h, 7.3, 20) ? weekend || between(h, 7.3, 9) || between(h, 14.5, 18) ? 1 : 0.15 : 0;
  }
}

// ---------- the buses ----------

// Of the buses there are at rush hour, how many run now.
const BUSES: Key[] = [[0, 0.12], [1, 0], [4.8, 0], [6.5, 0.8], [7.5, 1], [9, 1], [10, 0.65], [15.5, 0.65], [16.5, 1], [18.5, 1], [20, 0.5], [22.5, 0.3], [24, 0.12]];
const BUSES_FREE: Key[] = [[0, 0.2], [2, 0.1], [4, 0], [7, 0.2], [10, 0.6], [19, 0.6], [22, 0.35], [24, 0.2]];
export const busesAt = (w: When): number => at(w.weekend ? BUSES_FREE : BUSES, w.hour)[0]!;
// The school buses: there in the morning, home in the afternoon.
export const schoolRuns = ({ hour: h, weekend }: When): boolean => !weekend && (between(h, 7, 8.8) || between(h, 14.5, 16.3));

// ---------- the trains ----------

// Of the trains there are at rush hour, how many run now. A few run all night (trains.ts).
const RAILS: Key[] = [[0, 0.1], [4.5, 0], [6.5, 1], [9.5, 0.75], [15.5, 0.75], [17, 1], [19, 0.75], [21.5, 0.5], [24, 0.1]];
const RAILS_FREE: Key[] = [[0, 0.25], [2.5, 0], [6, 0.1], [9, 0.6], [11, 0.75], [20, 0.75], [24, 0.25]];
export const trainsAt = (w: When): number => at(w.weekend ? RAILS_FREE : RAILS, w.hour)[0]!;
// The goods train goes when there is room: in the middle of the day, and at night.
export const goodsRuns = ({ hour: h }: When): boolean => between(h, 10, 15.5) || h >= 21.5 || h < 5.5;
