// The railway grows with the city (docs/growing-up.md): one line on a single track at first, then
// more lines, each reaching further along its route, then second tracks, and stations to match. The plan holds the finished railway from
// the start, so nothing ever moves: this only says how much of it there is at a level of the city.
import type { CityPlan } from './cityPlan.ts';

// How a station looks: a wooden halt, a brick station, the same with canopies and a square, the
// great shed at half its width, and all of it. Small stations are only ever 0, 1 or 4.
export type Stage = 0 | 1 | 2 | 3 | 4;
export type RailAge = {
  line: (0 | 1 | 2)[]; //   tracks each of the plan's lines has now: none yet, one, two
  stops: number[]; //      how many of its stops each line reaches by now, Infinity for its whole loop (server/city/railway/reach.ts)
  station: Map<number, { opened: number; stage?: Stage }>; // by site: the line that opens it, and its look once it's open
};

export function railAge({ lines, sites }: Pick<CityPlan, 'lines' | 'sites'>, level: number): RailAge {
  const loops = lines.flatMap((l, i) => l.kind === 'loop' ? [i] : []), n = loops.length;
  const open = level >= 3 ? n : Math.min(n, level === 0 ? 1 : level === 1 ? 2 : Math.max(2, Math.ceil(n * 0.6)));
  const double = level >= 3 ? n : level === 2 ? Math.ceil(open / 2) : 0;
  // They open in the plan's order. Where two share track, it was laid for the one that opens first.
  const line = lines.map((l, i): 0 | 1 | 2 => {
    const k = loops.indexOf(i);
    return k < 0 ? (level >= 3 ? l.tracks : 0) : k >= open ? 0 : k < double ? l.tracks : 1;
  });
  // A line starts with a third of its stops, reaches two thirds at the next level, then closes its loop.
  const openedAt = (k: number) => k < Math.min(n, 1) ? 0 : k < Math.min(n, 2) ? 1 : 2;
  const stops = lines.map((l, i) => {
    const k = loops.indexOf(i), third = level - openedAt(k) + 1;
    return k < 0 || k < double || third >= 3 ? Infinity : Math.max(1, Math.ceil((new Set(l.stops).size - 1) * third / 3));
  });
  const station: RailAge['station'] = new Map();
  sites.forEach((s, i) => {
    if (s.kind !== 'station') return;
    if (s.name === 'Central') { station.set(i, { opened: -1, stage: Math.min(4, level) as Stage }); return; }
    const by = lines.findIndex(l => l.kind === 'loop' && l.stops.includes(i)), opened = by < 0 ? lines.length : by; // on no line: with the last
    const tracks = by < 0 ? (level >= 3 ? 2 : 0) : line[by]!;
    station.set(i, { opened, ...(tracks ? { stage: level === 0 ? 0 : tracks < 2 && level < 3 ? 1 : 4 } : {}) });
  });
  return { line, stops, station };
}
