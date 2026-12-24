// Moves a station beside its line where the new tracks don't run straight along its whole platform.
// It keeps its name and its lines, and its size if there is room, and goes no further than it has to. One that is served
// well already stays. Central never moves.
import { OPEN } from '../../../shared/city/cityPlan.ts';
import { dense } from '../../../shared/city/drawnTrack.ts';
import { STEPS } from '../../../shared/city/planGrid.ts';
import { cells } from '../../../shared/city/siteFit.ts';
import type { Rect } from '../../../shared/town.ts';
import type { Land } from './land.ts';
import type { Route } from './tracks.ts';

export const FURTHEST = 18; // cells it may move
export const APART = 8; //     cells from the middle of one station to the next, at least
const SHORT = 3; //            cells of platform at least, where its full length finds no room
const STREET = 4; //           cells to a street before it counts as out of the way
const PAST = 3; //             cells from its line at most, where there is no straight track for it
const NEAR = 3; //             a crossing closer than this would have to close
const HALF = 4; //              tenths of a cell that must be straight: a curve may end at its middle

export type Stations = {
  rects: Map<number, Rect>; // every station's land, by its place in plan.sites
  unserved: number; //         lines that call at a station without straight track along a platform
  stranded: Rect[]; //         where a station was meant to move, but couldn't: its line comes nowhere near it now
};

const middle = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
export const apart = (a: Rect, b: Rect) => Math.hypot(middle(a).x - middle(b).x, middle(a).y - middle(b).y);

// Ground a station could stand on, whatever track is laid.
export function roomFor(land: Land, r: Rect): boolean {
  const { view, cols, inside, taken, round, doors, outside, flat, ways, at } = land, isle = view.isle[at(r.x, r.y)];
  return inside(r.x, r.y) && inside(r.x + r.w - 1, r.y + r.h - 1) && isle! >= 0 &&
    cells(r, cols).every(i => !taken[i] && !round.has(i) && !ways.has(i) && !doors.has(i) && !outside.has(i) && view.isle[i] === isle && flat(i));
}

export function placeStations(land: Land, routes: Route[]): Stations {
  const { plan, view, cols, at, inside, taken, round, later, doors, outside, flat, step } = land;
  const streets = new Set([...view.streets.built, ...outside]); // not the ones only drawn for a station where it was
  const rects = new Map(plan.sites.flatMap((s, i) => s.kind === 'station' ? [[i, s.rect] as const] : []));
  // Per line, the cells its track runs straight through the middle of: along x, and along y.
  const track = new Set<number>(), straight = routes.map(({ curve, line }) => {
    const seen = [new Map<number, number>(), new Map<number, number>()], half = line.tracks === 2 ? 0.35 : 0.17, points = dense(curve);
    points.forEach((p, i) => {
      const q = points[i + 1] ?? points[i - 1]!, cell = at(Math.floor(p.x), Math.floor(p.y)), level = (v: number) => Math.abs(v - Math.floor(v) - 0.5) < 0.01;
      for (const [dx, dy] of [[0, 0], [half, half], [half, -half], [-half, half], [-half, -half]] as const) track.add(at(Math.floor(p.x + dx), Math.floor(p.y + dy)));
      if (Math.abs(p.y - q.y) < 1e-6 && level(p.y)) seen[0]!.set(cell, (seen[0]!.get(cell) ?? 0) + 1);
      if (Math.abs(p.x - q.x) < 1e-6 && level(p.x)) seen[1]!.set(cell, (seen[1]!.get(cell) ?? 0) + 1);
    });
    return seen.map(m => new Set([...m].filter(([, n]) => n >= HALF).map(([i]) => i)));
  });
  // Does this line run straight along a whole platform of it?
  const serves = (r: Rect, line: number) => {
    const wide = r.w >= r.h, on = straight[line]![wide ? 0 : 1]!;
    return (wide ? [r.y - 1, r.y + r.h] : [r.x - 1, r.x + r.w]).some(side =>
      Array.from({ length: wide ? r.w : r.h }, (_, k) => wide ? at(r.x + k, side) : at(side, r.y + k)).every(i => on.has(i)));
  };
  // The cells of a line between the stops before and after one, so stations stay in their order.
  const calls = routes.map(r => new Map(r.stops)); // how far along its line each stop is, kept up to date as they move
  const between = (line: number, stop: number) => {
    const { path } = routes[line]!, stops = calls[line]!, k = stops.get(stop), all = [...stops.values()];
    if (k === undefined) return new Set<number>();
    return new Set(path.slice(Math.max(0, ...all.filter(v => v < k)), Math.min(path.length, ...all.filter(v => v > k)) + 1).map(p => at(p.x, p.y)));
  };
  const crossings = [...streets].filter(i => track.has(i)).map(i => ({ x: i % cols, y: Math.floor(i / cols) }));

  // What a spot costs, or nothing if a station can't stand there.
  const costOf = (r: Rect, from: Rect, self: number): number | undefined => {
    if (!inside(r.x, r.y) || !inside(r.x + r.w - 1, r.y + r.h - 1) || apart(r, from) > FURTHEST) return undefined;
    const own = cells(r, cols);
    if (own.some(i => taken[i] || round.has(i) || track.has(i) || streets.has(i) || doors.has(i) || !flat(i) || view.isle[i] !== view.isle[own[0]!] || view.isle[i]! < 0)) return undefined;
    for (const [k, o] of rects) if (k !== self && (apart(r, o) < Math.min(APART, apart(rects.get(self)!, o)) || cells(o, cols).some(i => own.includes(i)))) return undefined;
    // Reached from the side away from its track, or an end: some street close by, and clear ground to get there.
    let far = 0;
    for (let edge = own, seen = new Set(own); far < 12; far++) {
      edge = edge.flatMap(i => STEPS.map(([, dx, dy]) => step(i, dx, dy))).filter(i => i >= 0 && !seen.has(i) && !taken[i] && !track.has(i) && seen.add(i));
      if (!edge.length) { far = 12; break; }
      if (edge.some(i => streets.has(i))) break;
    }
    const close = crossings.filter(c => Math.max(r.x - c.x, c.x - r.x - r.w + 1, r.y - c.y, c.y - r.y - r.h + 1) <= NEAR).length;
    return apart(r, from) + Math.max(0, far - STREET) * 1.5 + close * 4 + own.filter(i => later[i]).length * 0.5 + own.filter(i => view.road[i]).length * 2 + (own.some(i => view.open[i] === OPEN.natural) ? 3 : 0);
  };

  // Does the line still come past, between the stops before and after?
  const passes = (r: Rect, line: number, stop: number) => [...between(line, stop)].some(i => Math.max(r.x - i % cols, i % cols - r.x - r.w + 1, r.y - Math.floor(i / cols), Math.floor(i / cols) - r.y - r.h + 1) <= PAST);
  // First all the moves the tracks were laid for, at once, so none is in another's way. Then the rest.
  const lies = (r: Rect) => cells(r, cols).every(i => !track.has(i) && !streets.has(i));
  for (const r of routes) for (const [k, spot] of r.spots) if (lies(spot)) rects.set(k, spot);
  let unserved = 0;
  const stranded: Rect[] = [];
  for (const [k, now] of rects) {
    const from = plan.sites[k]!.rect;
    const lines = routes.flatMap((r, i) => r.line.kind === 'loop' && r.line.stops.includes(k) ? [i] : []);
    if (plan.sites[k]!.name === 'Central' || !lines.length) continue;
    let best = { rect: now, served: lines.filter(l => serves(now, l)).length, cost: 0 };
    const deep = Math.min(from.w, from.h);
    const stretch = new Map(lines.map(l => [l, between(l, k)]));
    // Its full length first. Shorter only where that serves more of its lines.
    for (let long = Math.max(from.w, from.h), had = best.served; long >= SHORT && best.served < lines.length; long--, had = best.served) {
      for (const l of lines) for (const wide of [true, false]) for (const i of straight[l]![wide ? 0 : 1]!) {
        if (!stretch.get(l)!.has(i)) continue;
        const x = i % cols, y = Math.floor(i / cols);
        for (const side of [-deep, 1]) {
          const rect = wide ? { x, y: y + side, w: long, h: deep } : { x: x + side, y, w: deep, h: long };
          if (apart(rect, from) > FURTHEST || !serves(rect, l)) continue;
          const served = lines.filter(m => serves(rect, m)).length;
          if (served <= had || served < best.served) continue;
          const cost = costOf(rect, from, k);
          if (cost !== undefined && (served > best.served || cost < best.cost)) best = { rect, served, cost };
        }
      }
    }
    rects.set(k, best.rect);
    if (best.rect !== now) for (const l of lines) {
      const r = best.rect, was = calls[l]!.get(k), all = [...calls[l]!.values()];
      if (was === undefined) continue;
      const first = Math.max(0, ...all.filter(v => v < was)), last = Math.min(routes[l]!.path.length, ...all.filter(v => v > was));
      const at = routes[l]!.path.findIndex((p, i) => i >= first && i <= last && Math.max(r.x - p.x, p.x - r.x - r.w + 1, r.y - p.y, p.y - r.y - r.h + 1) <= 1);
      if (at >= 0) calls[l]!.set(k, at);
    }
    unserved += lines.length - best.served;
    for (const l of lines) if (!passes(best.rect, l, k)) stranded.push(routes[l]!.spots.get(k) ?? best.rect);
  }
  return { rects, unserved, stranded };
}
