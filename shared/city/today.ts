// What the name plate and the map say about today's events (docs/events.md): what is on, and what still comes.
import type { Terrain } from '../terrain.ts';
import type { Point } from '../town.ts';
import { eventsOn, type CityEvent } from './events.ts';
import { FAIR_ID, fairIn, withFair, withStub } from './fair.ts';
import { CELL } from './planGrid.ts';
import type { CityView } from './view.ts';

export type Happening = CityEvent & { on: boolean; at: Point; place: string }; // at: the middle of it, in tiles

// `bare`: where nothing wild grows, if somebody has that already: looking for land is quicker with it.
export function todayIn(view: CityView, land: Terrain, now: Date, bare?: Uint8Array): Happening[] {
  const t = now.getTime(), list = (v: CityView) => [-1, 0].flatMap(k => eventsOn(v, land.biome, new Date(now.getFullYear(), now.getMonth(), now.getDate() + k))).filter(e => !e.off && t < e.ends);
  const there = view.sites.some(s => s.id === FAIR_ID);
  let city = view, events = list(there ? view : withStub(view));
  // Something on the festival ground: where is that? A city without room for one has it on a square.
  if (!there && events.some(e => e.site === FAIR_ID)) { fairIn(view, land, bare); city = withFair(view, land); events = list(city); }
  const rank = (e: Happening) => (e.kind === 'film' ? 2 : 0) + (e.on ? 0 : 1); // a film is on every evening: what is special comes first
  return events.flatMap((e): Happening[] => {
    const s = city.sites.find(s => s.id === e.site);
    return s ? [{ ...e, on: t >= e.starts, place: s.kind, at: { x: (s.rect.x + s.rect.w / 2) * CELL, y: (s.rect.y + s.rect.h / 2) * CELL } }] : [];
  }).sort((a, b) => rank(a) - rank(b) || a.starts - b.starts);
}

const clock = (t: number) => { const d = new Date(t); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
export function whenWords(e: Pick<Happening, 'on' | 'starts' | 'ends'>, now: number): string {
  const minutes = Math.ceil((e.starts - now) / 6e4);
  return e.on ? `until ${clock(e.ends)}` : minutes <= 60 ? `in ${minutes} min` : `at ${clock(e.starts)}`;
}
