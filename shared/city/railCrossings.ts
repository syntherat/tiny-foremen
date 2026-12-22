// Where roads meet the railway in a finished plan (docs/crossing-review.md). Measures only:
// it never changes a plan. Touching cells that hold both a road and the railway are one crossing.
// The drawn curve cuts corners by up to about a cell, so cells it runs over count as railway too.
import type { Terrain } from '../terrain.ts';
import type { Point, Rect } from '../town.ts';
import { CELL, ROAD, type CityPlan, type Site } from './cityPlan.ts';
import { dense, drawnTrack } from './drawnTrack.ts';
import { neighbours } from './planGrid.ts';

export type Pass = {
  line: string; tracks: number; freight: boolean;
  crosses: boolean; //  the road has arms on both sides of this track
  angle: number; //     degrees between road and track where they meet, 90 is square
  along: number; //     road steps that run on the track, in its direction
  shared: boolean; //   uses the same track as an earlier pass
};
export type Meeting = {
  cells: number[]; road: number; passes: Pass[]; lines: number; tracks: number; angle: number; along: number;
  kind: 'crosses' | 'runs along' | 'only touches';
  wet: boolean; used: boolean;
  platform: boolean; // beside a platform, where a standing train would block the road
  junction: number; //  road steps from the track to the nearest junction: 0 is on it (9: none near)
  station?: Site; stationGap: number; centralGap: number;
  next: number; //      road steps to the next crossing (9: none near)
  landing: number; //   cells to the nearest road bridge's end
  doors: number; nearDoors: number; //   addresses in use on the track, and one cell from it
  plots: number; //     plots whose street side touches the crossing
  bend: boolean; //     no straight way over: the road turns on the track
  deck: number; //      cells a straight bridge would span
  over: number[]; //    those cells, then the ramp cell at each end
  ramps: number; //     clear straight cells on the shorter side, up to 4
  stops: string; //     what ends that side
  lostPlots: number; // plots that would face a ramp or the deck, with two cells of ramp a side
};

const FAR = 9;
const gapTo = (r: Rect, x: number, y: number) => Math.max(r.x - x, x - (r.x + r.w - 1), r.y - y, y - (r.y + r.h - 1), 0);

export function railCrossings(p: CityPlan, terrain: Terrain, doors: Set<number>, used: Set<number>): Meeting[] {
  const n = p.road.length, at = (i: number): Point => ({ x: i % p.cols, y: Math.floor(i / p.cols) });
  const index = (x: number, y: number) => x < 0 || y < 0 || x >= p.cols || y >= p.rows ? -1 : y * p.cols + x;
  const roads = (i: number) => neighbours(i, p.cols, n).filter(j => p.road[j]);
  const drawn = drawnTrack(p);
  const both = (i: number) => !!p.road[i] && (!!p.rail[i] || drawn.has(i));
  const flat = (i: number) => {
    const { x, y } = at(i);
    for (let a = 0; a < CELL; a++) for (let b = 0; b < CELL; b++)
      if (terrain.isWater(x * CELL + a, y * CELL + b) || terrain.isHill(x * CELL + a, y * CELL + b)) return false;
    return true;
  };
  const group = new Int32Array(n).fill(-1), groups: number[][] = [];
  for (let i = 0; i < n; i++) {
    if (!both(i) || group[i]! >= 0) continue;
    const cells = [i];
    group[i] = groups.length;
    for (const a of cells) for (const b of neighbours(a, p.cols, n)) if (both(b) && group[b]! < 0) { group[b] = groups.length; cells.push(b); }
    groups.push(cells);
  }
  const fronts = plotFronts(p);
  return groups.map((cells, g) => {
    const arms = cells.flatMap(i => roads(i).filter(j => group[j] !== g).map(j => ({ i: j, from: i })));
    const passes = passesOf(p, cells, arms.map(a => a.i), roads);
    const own = passes.filter(q => !q.shared);
    const crossing = own.filter(q => q.crosses);
    const along = Math.max(0, ...passes.map(q => q.along));
    const gap = (r: Rect) => Math.min(...cells.map(i => gapTo(r, i % p.cols, Math.floor(i / p.cols))));
    const stations = p.sites.filter(s => s.kind === 'station').map(s => ({ s, d: gap(s.rect) })).sort((a, b) => a.d - b.d);
    const central = stations.find(s => s.s.name === 'Central'), near = stations.find(s => s.s.name !== 'Central');
    // Steps along the road away from the track, to the first junction and the first other crossing.
    const steps = new Map(cells.map(i => [i, 0])), queue = cells.slice();
    let junction = cells.some(i => roads(i).length > 2) ? 0 : FAR, next = FAR;
    for (const i of queue) {
      const d = steps.get(i)!;
      if (d && roads(i).length > 2) junction = Math.min(junction, d);
      if (d && both(i)) { next = Math.min(next, d); continue; }
      if (d < 4) for (const j of roads(i)) if (!steps.has(j)) { steps.set(j, d + 1); queue.push(j); }
    }
    const bridge = straightOver(cells, arms, passes);
    return {
      cells, road: Math.max(...cells.map(i => p.road[i]!)), passes, along,
      lines: new Set(passes.map(q => q.line)).size,
      platform: stations.some(({ s: { rect: r } }) => cells.some(i => {
        const { x, y } = at(i), across = x >= r.x && x < r.x + r.w, down = y >= r.y && y < r.y + r.h;
        return gapTo(r, x, y) === 1 && (across || down);
      })),
      tracks: own.reduce((s, q) => s + q.tracks, 0),
      angle: crossing.length ? Math.min(...crossing.map(q => q.angle)) : 0,
      kind: along >= 2 ? 'runs along' : crossing.length ? 'crosses' : 'only touches',
      wet: cells.some(i => terrain.isWater(at(i).x * CELL + 1, at(i).y * CELL + 1)),
      used: cells.some(i => used.has(i)),
      junction, next, station: near?.s, stationGap: near?.d ?? Infinity, centralGap: central?.d ?? Infinity,
      landing: Math.min(Infinity, ...p.bridges.flatMap(b => [b.from, b.to]).map(e => gap({ ...e, w: 1, h: 1 }))),
      doors: cells.filter(i => doors.has(i)).length, nearDoors: new Set(arms.map(a => a.i).filter(i => doors.has(i))).size,
      plots: new Set(cells.flatMap(i => fronts.get(i) ?? [])).size,
      ...bridge,
    };
  });

  // The straight way over the track with the most room for ramps.
  function straightOver(cells: number[], arms: { i: number; from: number }[], passes: Pass[]) {
    const inside = new Set(cells);
    let best = { bend: true, deck: 0, over: [] as number[], ramps: 0, stops: 'road turns on the track', lostPlots: 0 };
    for (const a of arms) {
      const step = a.from - a.i; // one cell, into the crossing
      let b = a.from, deck = 0, side = false;
      for (; inside.has(b); b += step) { deck++; if (roads(b).length > 2) side = true; }
      if (!arms.some(o => o.i === b && o.from === b - step) || step < 0) continue; // each way over once
      if (!passes.some(q => q.crosses)) continue;
      const out = [ramp(a.i, -step), ramp(b, step)].sort((q, r) => q.clear - r.clear);
      const ends = [a.i, a.i - step, b, b + step];
      const deckCells = Array.from({ length: deck }, (_, k) => a.from + k * step);
      const lost = new Set([...ends, ...deckCells].flatMap(i => fronts.get(i) ?? [])).size;
      const option = { bend: false, deck, over: [...deckCells, a.i, b], ramps: side ? 0 : out[0]!.clear, stops: side ? 'junction on the track' : out[0]!.stops, lostPlots: lost };
      if (best.bend || option.ramps > best.ramps) best = option;
    }
    return best;
  }
  function ramp(from: number, step: number) {
    let clear = 0, stops = 'none', i = from;
    for (; clear < 4; clear++, i += step) {
      stops = !p.road[i] ? 'road ends or turns' : both(i) ? 'next crossing' : !flat(i) ? 'water or hill' : doors.has(i) ? 'door in use'
        : roads(i).length > 2 ? 'junction' : !p.road[i + step] ? 'road ends or turns' : 'none';
      if (stops !== 'none') break;
    }
    return { clear, stops };
  }
}

// Road cells along each plot's front.
function plotFronts(p: CityPlan) {
  const out = new Map<number, number[]>();
  p.plots.forEach(({ rect: r, front }, k) => {
    const side = front === 'N' || front === 'S';
    for (let t = 0; t < (side ? r.w : r.h); t++) {
      const x = side ? r.x + t : front === 'W' ? r.x - 1 : r.x + r.w, y = !side ? r.y + t : front === 'N' ? r.y - 1 : r.y + r.h;
      const i = y * p.cols + x;
      if (p.road[i]) out.set(i, [...(out.get(i) ?? []), k]);
    }
  });
  return out;
}

// Each time a line's track passes through the crossing, measured on its drawn curve.
function passesOf(p: CityPlan, cells: number[], arms: number[], roads: (i: number) => number[]): Pass[] {
  const middle = (i: number) => ({ x: i % p.cols + .5, y: Math.floor(i / p.cols) + .5 });
  const inside = new Set(cells), centres = cells.map(middle), around = new Set([...cells, ...arms]);
  const edges = cells.flatMap(i => roads(i).filter(j => around.has(j) && (j > i || !inside.has(j))).map(j => [i, j] as const));
  const out: (Pass & { trace: Point[] })[] = [];
  for (const line of p.lines) {
    const points = dense(line.curve);
    const close = points.map(q => centres.some(c => Math.hypot(c.x - q.x, c.y - q.y) < 1.6));
    for (let k = 0; k < points.length; k++) {
      if (!close[k]) continue;
      let end = k;
      while (close[end + 1]) end++;
      const trace = points.slice(k, end + 1);
      k = end;
      const nearest = (q: Point) => {
        let j = 0, d = Infinity;
        trace.forEach((t, m) => { const e = Math.hypot(t.x - q.x, t.y - q.y); if (e < d) { d = e; j = m; } });
        const a = trace[Math.max(0, j - 1)]!, b = trace[Math.min(trace.length - 1, j + 1)]!;
        const dx = b.x - a.x, dy = b.y - a.y, t = trace[j]!, size = Math.hypot(dx, dy) || 1;
        return { d, dx: dx / size, dy: dy / size, side: (dx * (q.y - t.y) - dy * (q.x - t.x)) / size };
      };
      if (trace.length < 2 || Math.min(...centres.map(c => nearest(c).d)) > .75) continue; // a track beside this one
      const sides = arms.map(i => nearest(middle(i)).side);
      let along = 0, angle = 0;
      for (const [i, j] of edges) {
        const a = middle(i), b = middle(j), t = nearest({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        const turn = Math.acos(Math.min(1, Math.abs(t.dx * (b.x - a.x) + t.dy * (b.y - a.y)))) * 180 / Math.PI;
        if (turn < 22.5) { if (t.d < .5 && inside.has(j)) along++; }
        else if (t.d < .75) angle = Math.max(angle, turn);
      }
      const shared = out.some(o => trace.every(q => o.trace.some(r => Math.hypot(q.x - r.x, q.y - r.y) < .3)));
      out.push({ line: line.name, tracks: line.tracks, freight: line.kind === 'freight', trace,
        crosses: sides.some(s => s > .3) && sides.some(s => s < -.3), angle: Math.round(angle), along, shared });
    }
  }
  return out.map(({ trace: _, ...pass }) => pass);
}

// How each meeting is built. Approved 2026-12-22 (docs/crossing-review.md).
//   fence          they share a cell but the road never crosses: no crossing
//   barriers       a level crossing with lights and barriers
//   full barriers  a main road over three or more tracks with no room for ramps
//   bridge         the same with room: the road goes over, one ramp cell a side at least
//   together       road and track on one strip. Not allowed: road bridges move off the railway
export type Verdict = 'fence' | 'barriers' | 'full barriers' | 'bridge' | 'together';
export const verdictOf = (m: Meeting): Verdict =>
  m.kind === 'only touches' ? 'fence' : m.along >= 4 ? 'together' : m.road !== ROAD.main || m.tracks < 3 ? 'barriers' :
  m.ramps ? 'bridge' : 'full barriers';

export type Treatment = {
  meeting: Meeting; verdict: Verdict;
  set: number; //         crossings within two road cells share one set of barriers: the same number
  signals: boolean; //    traffic lights tied to the barriers, for a junction on the track or next to it
  clearStop: boolean; //  beside a platform: trains stop clear of the road
};
export function treatments(p: CityPlan, meetings: Meeting[]): Treatment[] {
  const owner = new Map(meetings.flatMap((m, k) => m.cells.map(i => [i, k] as const)));
  const set = meetings.map((_, k) => k), verdicts = meetings.map(verdictOf);
  const level = (k: number) => verdicts[k] === 'barriers' || verdicts[k] === 'full barriers';
  meetings.forEach((m, k) => {
    if (!level(k)) return;
    const near = new Set(m.cells);
    for (let step = 0; step < 2; step++) for (const i of [...near]) for (const j of neighbours(i, p.cols, p.road.length)) if (p.road[j]) near.add(j);
    for (const i of near) {
      const o = owner.get(i);
      if (o === undefined || !level(o) || set[o] === set[k]) continue;
      const [from, to] = [Math.max(set[o]!, set[k]!), Math.min(set[o]!, set[k]!)];
      set.forEach((s, q) => { if (s === from) set[q] = to; });
    }
  });
  return meetings.map((meeting, k) => ({ meeting, verdict: verdicts[k]!, set: set[k]!,
    signals: level(k) && meeting.junction <= 1, clearStop: level(k) && meeting.platform }));
}

export function awkward(m: Meeting): string[] {
  if (m.kind === 'only touches') return [];
  return Object.entries({
    'runs along the track': m.along >= 2, 'door on the track': m.doors > 0, 'junction on the track': m.junction === 0,
    'next to Central': m.centralGap <= 3, 'beside a platform': m.platform, 'another crossing within 2': m.next <= 2,
    'bridge landing within 3': m.landing <= 3, 'road turns on the track': m.bend, 'over water': m.wet,
  }).flatMap(([name, yes]) => yes ? [name] : []);
}

export const CLASS = { [ROAD.lane]: 'lane', [ROAD.street]: 'street', [ROAD.main]: 'main' } as Record<number, string>;
