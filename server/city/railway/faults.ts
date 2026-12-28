// What is still wrong with a laid railway, measured on what the page would draw.
import type { CityPlot } from '../../../shared/city/cityPlan.ts';
import { CELL, dist } from '../../../shared/city/planGrid.ts';
import { fromRoad, HALF_ROAD } from '../../../shared/city/roadSurface.ts';
import { sceneryOf } from '../../../shared/city/scenery.ts';
import type { CityView } from '../../../shared/city/view.ts';
import type { Terrain } from '../../../shared/terrain.ts';
import type { Point, Rect } from '../../../shared/town.ts';
import { overlap } from './land.ts';

export type Place = { cells: number[]; off: number; station: number }; // a level crossing: degrees off square, cells to the nearest station
export type Faults = {
  places: Place[];
  slanted: Place[]; close: Place[]; // the ones badly off square, or beside a station
  loose: number; //     track ends that join nothing
  under: string[]; //   buildings with track on their land
  missed: string[]; //  stations without straight track along a whole platform
  later: Rect[]; //     free plots with track on them
  switches: number; crowded: number; // junctions, and those with too many others close by
};

export const SLANTED = 15, CLOSE = 2;
export const SLANT = 200; // how much one that is badly off square counts
const BED = { 1: 0.5, 2: 1.03 }; // tiles from the middle of the track to the edge

// all: a street counts as crossed where the gravel only lies in its cell, too, and not on the road.
export function faultsOf(view: CityView, plots: CityPlot[], terrain: Terrain, all = false): Faults {
  const { cols } = view, scene = sceneryOf(view, terrain), streets = new Map(scene.streets.map(s => [s.cy * cols + s.cx, s]));
  const owner = new Map<number, string>(), decked = new Set(scene.flyovers.flatMap(f => f.cells));
  for (const s of view.sites) for (let y = s.rect.y; y < s.rect.y + s.rect.h; y++) for (let x = s.rect.x; x < s.rect.x + s.rect.w; x++) owner.set(y * cols + x, s.id);

  // Every cell the beds touch: whose land it is, or how squarely the street there is crossed.
  const under = new Set<string>(), hit = new Map<number, number>(), points = new Map<string, Point[]>();
  for (const run of scene.track) run.points.forEach((p, i) => {
    const a = run.points[Math.max(0, i - 1)]!, b = run.points[Math.min(run.points.length - 1, i + 1)]!, long = dist(a, b) || 1, half = BED[run.double ? 2 : 1];
    const here = { x: p.x / CELL, y: p.y / CELL }, key = Math.floor(here.x) + ',' + Math.floor(here.y);
    points.set(key, [...points.get(key) ?? [], here]);
    for (const o of [-half, 0, half]) {
      const x = p.x - (b.y - a.y) / long * o, y = p.y + (b.x - a.x) / long * o, c = Math.floor(y / CELL) * cols + Math.floor(x / CELL), links = streets.get(c)?.links;
      if (owner.has(c)) under.add(owner.get(c)!);
      if (!links || decked.has(c) || !all && fromRoad(links, x % CELL - CELL / 2, y % CELL - CELL / 2) > HALF_ROAD) continue; // or only past the road
      const alongX = links.has('E') || links.has('W'), alongY = links.has('N') || links.has('S'), angle = Math.atan2(Math.abs(b.y - a.y), Math.abs(b.x - a.x)) * 57.3;
      hit.set(c, Math.max(hit.get(c) ?? 0, alongX && alongY ? 90 : Math.abs(angle - (alongX ? 90 : 0))));
    }
  });
  const places: Place[] = [], seen = new Set<number>();
  for (const c of hit.keys()) {
    if (seen.has(c)) continue;
    const cells = [c];
    seen.add(c);
    for (const i of cells) for (const j of [i + 1, i - 1, i + cols, i - cols]) if (hit.has(j) && !seen.has(j)) { seen.add(j); cells.push(j); }
    const gap = (r: Rect, i: number) => { const x = i % cols, y = Math.floor(i / cols); return Math.max(r.x - x, x - r.x - r.w + 1, r.y - y, y - r.y - r.h + 1); };
    places.push({ cells, off: Math.max(...cells.map(i => hit.get(i)!)), station: Math.min(...cells.flatMap(i => view.stations.map(s => gap(s.rect, i)))) });
  }

  const ends = scene.track.flatMap((run, i) => [run.points[0]!, run.points.at(-1)!].map(p => ({ p, i })));
  const isLoop = (i: number) => dist(scene.track[i]!.points[0]!, scene.track[i]!.points.at(-1)!) < 0.25;
  const loose = ends.filter(({ p, i }) => !scene.track.some((r, j) => (j !== i || isLoop(i)) && r.points.some(q => dist(p, q) < 0.25))).length;

  const trackAt = (x: number, y: number) => [-1, 0, 1].some(b => [-1, 0, 1].some(a => points.get(Math.floor(x) + a + ',' + (Math.floor(y) + b))?.some(p => Math.hypot(p.x - x, p.y - y) < 0.3)));
  const missed = view.stations.filter(s => s.name !== 'Central').filter(({ rect: r }) => {
    const wide = r.w >= r.h, long = wide ? r.w : r.h, deep = wide ? r.h : r.w;
    return ![-0.5, deep + 0.5].some(o => Array.from({ length: long }, (_, a) => a + 0.5).every(a => wide ? trackAt(r.x + a, r.y + o) : trackAt(r.x + o, r.y + a)));
  }).map(s => s.name);

  const later = plots.map(p => p.rect).filter(q => ![...view.sites, ...view.stations].some(s => overlap(q, s.rect))).filter(q => {
    for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) {
      if (points.get(x + ',' + y)?.some(p => p.x > q.x + 0.1 && p.y > q.y + 0.1 && p.x < q.x + q.w - 0.1 && p.y < q.y + q.h - 0.1)) return true;
    }
    return false;
  });
  const junctions: Point[] = [];
  for (const { p } of ends) { const q = { x: p.x / CELL, y: p.y / CELL }; if (!junctions.some(e => dist(e, q) < 0.2)) junctions.push(q); }
  return { places, slanted: places.filter(p => p.off > SLANTED), close: places.filter(p => p.station <= CLOSE), loose, under: [...under], missed, later,
    switches: junctions.length, crowded: junctions.filter(e => junctions.filter(f => dist(e, f) < 6).length > 5).length };
}

// One number to compare two layouts by: lower is better.
export function badness(f: Faults, kept: number, cutOff: number, slant = SLANT): number {
  return f.slanted.length * slant + f.under.length * 120 + f.close.length * 25 + f.missed.length * 15 + f.later.length * 1.5 + f.crowded * 0.7 + f.switches * 0.4 +
    f.places.length + f.loose * 5 + (kept ? 60 : 0) + (cutOff ? 60 : 0);
}
