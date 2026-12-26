// What is on in a city, and when (docs/events.md): matches, films, markets and festivals. Worked out from what the
// city has built, its seed and the date, as its weather is: the same for everybody who looks, nothing saved. It only
// says what there is; it never builds anything, closes anything or holds up an agent.
import { BOWLS, SPORTS } from './stands.ts';
import { noise } from '../noise.ts';
import type { Biome } from '../terrain.ts';
import { naturalSky } from './sky.ts';
import { cityName, type CityView, type ViewSite } from './view.ts';

export type EventKind = 'match' | 'concert' | 'film' | 'market' | 'food' | 'festival' | 'winter' | 'newYear';
export type CityEvent = {
  id: string; kind: EventKind; name: string; site: string; // site: where, one of the city's
  starts: number; ends: number; //  ms, by the clock of whoever looks
  crowd: number; //                 how many come in all
  off?: 'rain' | 'frost'; //        called off for the city's own weather
};

type Rule = {
  at: string[]; //       kinds of building or place, the best first
  share: number; //      of everybody who lives here, how many come
  most: number; //       and never more than this; a stadium or cinema has its own number of seats
  early: number; late: number; // minutes: from when they come before it starts, till all have left after it ends
  stay?: number; //      minutes each stays, where people come and go all the time. Without it they stay to the end
  open?: true; //        in the open: called off in steady rain or hard frost
};
// On the festival ground (fair.ts), or on a square where a city has no room for one.
const GROUND = 'Festival ground', SQUARE = [GROUND, 'Fountain', 'Monument'], MIDDLE = [GROUND, 'Town hall or headquarters', 'Monument', 'Fountain'];
const RULES: Record<EventKind, Rule> = {
  match: { at: ['Stadium', 'Arena'], share: 0.3, most: 30000, early: 90, late: 50 },
  concert: { at: ['Stadium', 'Arena'], share: 0.25, most: 30000, early: 120, late: 60 },
  film: { at: ['Theatre'], share: 0.03, most: 400, early: 30, late: 20 },
  market: { at: SQUARE, share: 0.06, most: 900, early: 15, late: 20, stay: 45, open: true },
  food: { at: SQUARE, share: 0.05, most: 700, early: 10, late: 30, stay: 70, open: true },
  festival: { at: MIDDLE, share: 0.15, most: 4000, early: 30, late: 45, stay: 120, open: true },
  winter: { at: MIDDLE, share: 0.06, most: 1200, early: 10, late: 30, stay: 60 },
  newYear: { at: MIDDLE, share: 0.25, most: 6000, early: 90, late: 60 },
};
const WET = 0.3, FROST = -8, USED = -15; // how hard it falls, and degrees, from which nobody sets up a stall; where winters are long they are used to more

// The year's festivals: the month, and which Saturday of it. The city's own is on a date of its own.
const FESTIVALS: { name: string; month: number; week: number; at?: string[] }[] = [
  { name: 'Flower festival', month: 3, week: 3, at: [GROUND, 'Botanic garden', ...SQUARE] }, { name: 'Midsummer fair', month: 5, week: 2 }, { name: 'Harvest fair', month: 9, week: 0 },
];

const DAY = 864e5, SUN = 0, WED = 3, FRI = 5, SAT = 6;
const dayNumber = (d: Date) => Math.round((d.getTime() - d.getTimezoneOffset() * 60e3) / DAY); // days since 1970 here, of a midnight
const midnight = (t: number, on = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + on); };

// Everything that starts on this day.
export function eventsOn(view: CityView, biome: Biome, when: Date): CityEvent[] {
  const day = midnight(when.getTime()), seed = view.world.seed, n = dayNumber(day), week = Math.floor((n + 3) / 7); // weeks begin on Monday
  const month = day.getMonth(), date = day.getDate(), weekday = day.getDay(), nth = Math.floor((date - 1) / 7), luck = (salt: number, of = n) => noise(of, seed, salt);
  const living = view.sites.reduce((sum, s) => sum + (s.people?.residents ?? 0), 0) || view.sites.length * 10;
  const out: CityEvent[] = [];
  // Always the first of its kind, the oldest: a new one doesn't move it. which: another one, where there is.
  // Not a stadium without seats for a crowd (stands.ts), such as one that stands for a file: it would stay empty.
  const place = (kinds: string[], which = 0): ViewSite | undefined => { for (const k of kinds) { const all = view.sites.filter(s => s.kind === k && (k !== 'Stadium' || !!BOWLS[s.design])); if (all.length) return all[Math.min(which, all.length - 1)]; } return undefined; };
  const add = (kind: EventKind, name: string, from: number, hours: number, { at = RULES[kind].at, which = 0, busy = 1, open = RULES[kind].open } = {}) => {
    const { share, most } = RULES[kind], site = place(at, which);
    if (!site) return;
    const starts = new Date(day.getFullYear(), month, date, 0, Math.round(from * 60)).getTime(), seats = kind === 'match' || kind === 'concert' || kind === 'film' ? site.people?.serves || most : most;
    const sky = open && naturalSky(biome, seed, new Date(starts)), off = !sky ? undefined : sky.fall >= WET && !sky.season ? 'rain' : sky.warm < (biome === 'boreal' ? USED : FROST) ? 'frost' : undefined;
    out.push({ id: `${n}:${kind}:${site.id}:${from}`, kind, name, site: site.id, starts, ends: starts + hours * 36e5, crowd: Math.round(Math.min(most, seats, living * share) * busy * (0.75 + 0.25 * luck(711))), ...(off ? { off } : {}) });
  };

  // Festivals: a Saturday and its Sunday.
  const saturday = weekday === SUN ? n - 1 : n, sat = new Date(day.getFullYear(), month, date - (weekday === SUN ? 1 : 0)), own = 27 + Math.floor(luck(701, 0) * 9); // the city's own: a week in July or August
  const weekend = weekday === SAT || weekday === SUN, ofYear = Math.floor((saturday - dayNumber(new Date(sat.getFullYear(), 0, 1))) / 7);
  const festival = weekend ? ofYear === own ? { name: `${cityName(view)} festival` } : FESTIVALS.find(f => f.month === sat.getMonth() && f.week === Math.floor((sat.getDate() - 1) / 7)) : undefined;
  if (festival) add('festival', festival.name, 11, weekday === SAT ? 11 : 7, 'at' in festival && festival.at ? { at: festival.at } : {});

  const ground = place(['Stadium', 'Arena'])?.design ?? '', sport = SPORTS[ground], baseball = sport === 'baseball', concert = ground !== 'football0' && (month === 5 || month === 6) && weekday === SAT && nth % 2 === 1 && !festival;
  // The football ground has football only, no concerts.
  // Matches from August to May, baseball from April to October, American football from September to February: every other weekend at home, now and then in the week under the lights. Never on a festival.
  const season = baseball ? month >= 3 && month <= 9 && !concert : sport ? month >= 8 || month <= 1 : month >= 7 || month <= 4, holiday = month === 11 && (date === 24 || date === 25), home = (week + Math.round(luck(702, 0))) % 2 === 0, sunday = luck(703, week) < 0.3;
  if (season && !holiday && !festival) {
    if (home && weekday === (sunday ? SUN : SAT)) add('match', baseball ? 'Baseball game' : sport ? 'American football game' : 'Match', luck(704, week) < 0.4 ? 19.5 : 15, 2);
    if (!home && weekday === WED && luck(705, week) < 0.45) add('match', baseball ? 'Evening baseball game' : sport ? 'Evening American football game' : 'Evening match', 19.75, 2);
  }
  if (concert) add('concert', 'Open-air concert', 20, 3);
  // On the festival ground from May to September: the first, third and fifth Saturday, so never on the evening of one in the stadium.
  const green = month >= 4 && month <= 8 && weekday === SAT && nth % 2 === 0 && !festival && !!place([GROUND]);
  if (green) add('concert', 'Concert on the green', 19.5, 3.5, { at: [GROUND], open: true });

  // The cinema: every evening, fuller at the weekend.
  add('film', 'Film', 20, 2.25, { busy: weekday === FRI || weekday === SAT ? 1 : 0.5 });
  if (weekend) add('film', 'Afternoon film', 14.5, 2, { busy: 0.7 });

  // The market on Saturday morning, and on some Fridays food stalls (on another square, without a festival ground). In December there is the winter market.
  if (weekday === SAT && !festival && !holiday && !green) add('market', 'Saturday market', 9, 5);
  if (weekday === FRI && month !== 11 && luck(706, week) < (month >= 3 && month <= 8 ? 0.8 : 0.35)) add('food', 'Street food evening', 18, 4.5, { which: 1 });

  // December: Fridays to Sundays, and every day in the last week before the 24th.
  if (month === 11 && date <= 23 && (date >= 17 || weekend || weekday === FRI)) add('winter', 'Winter market', 15, 7, { busy: weekend || weekday === FRI ? 1 : 0.6 });
  if (month === 11 && date === 31) add('newYear', 'New Year\'s Eve', 22, 2.75);
  return out.sort((a, b) => a.starts - b.starts);
}

// How full it is at this moment, 0 to 1, and which way people go: coming, or going home.
export type Crowd = { here: number; coming: number; leaving: number }; // coming, leaving: of all, per minute
export function crowdAt(e: CityEvent, now: number): Crowd {
  const { early, late, stay } = RULES[e.kind], share = (from: number, to: number, t: number) => { const k = Math.min(1, Math.max(0, (t - from) / (to - from))); return k * k * (3 - 2 * k); };
  if (e.off) return { here: 0, coming: 0, leaving: 0 };
  const M = 60e3, first = e.starts - early * M, last = e.ends + late * M;
  // Where they stay to the end all come before it and leave after; else each comes some time and leaves a while later.
  const came = (t: number) => stay ? share(first, e.ends - stay * M / 2, t) : share(first, e.starts + 5 * M, t), left = (t: number) => stay ? share(first + stay * M, last, t) : share(e.ends - 5 * M, last, t);
  return { here: Math.max(0, came(now) - left(now)), coming: came(now + M / 2) - came(now - M / 2), leaving: left(now + M / 2) - left(now - M / 2) };
}

// What is on now, from when people set out till the last have left; late ones from yesterday too.
export function eventsNow(view: CityView, biome: Biome, now: Date): CityEvent[] {
  const t = now.getTime();
  return [-1, 0, 1].flatMap(on => eventsOn(view, biome, midnight(t, on))).filter(e => !e.off && t >= e.starts - RULES[e.kind].early * 60e3 && t <= e.ends + RULES[e.kind].late * 60e3);
}
