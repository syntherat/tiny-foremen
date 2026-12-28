// Laid track whose gravel lies over the edge of a road it doesn't cross, as round the corner of a street's bend, moves off it.
// All the rails near it move together, most right there and less and less further away, so switches stay joined and no bend
// gets sharp. Where a building, a platform or another street is in the way, the track stays as it is.
import type { Dir } from '../../../shared/masterPlan.ts';
import { CELL } from '../../../shared/city/planGrid.ts';
import { fromRoad, HALF_ROAD } from '../../../shared/city/roadSurface.ts';
import { SHARP, sharpest } from '../../../shared/city/smoothTrack.ts';
import type { Point, Rect } from '../../../shared/town.ts';
import { BED } from './gentle.ts';
import { gap, type Laid } from './slide.ts';

const CLEAR = HALF_ROAD + 0.18; //   tiles from the middle of the road: past its kerb
const CROSSES = 0.6; //              nearer than this the track crosses the road, and stays
const ROUND = [7, 5, 3.5]; //        cells round the spot that move: the more, the gentler
const TILT = 4; //                   degrees it may turn the track at most, so crossings close by stay square
const OVER = 1.15; //                a bit more than it takes, since the track beside the spot moves less

type Near = { d: number; at: Point; away: Point }; // how near the gravel comes to the middle of the road; there; the way off it

export function offRoads(laid: Laid[], plots: Rect[], platforms: Rect[], streets: number[], cols: number): Laid[] {
  const street = new Set(streets), linksOf = (c: number) => ([['E', c + 1], ['W', c - 1], ['S', c + cols], ['N', c - cols]] as [Dir, number][]).filter(([, i]) => street.has(i)).map(([d]) => d);
  // For each street cell the gravel of these points lies on: where it comes nearest to the middle of the road.
  const roads = (curve: Point[], tracks: 1 | 2, out = new Map<number, Near>()) => {
    curve.forEach((p, i) => {
      const a = curve[Math.max(0, i - 1)]!, b = curve[Math.min(curve.length - 1, i + 1)]!, long = Math.hypot(b.x - a.x, b.y - a.y) || 1, half = BED[tracks] / CELL;
      for (const o of [-1, -0.5, 0, 0.5, 1]) {
        const at = { x: p.x - (b.y - a.y) / long * half * o, y: p.y + (b.x - a.x) / long * half * o }, cx = Math.floor(at.x), cy = Math.floor(at.y), c = cy * cols + cx;
        if (!street.has(c)) continue;
        const links = linksOf(c), x = (at.x - cx - 0.5) * CELL, y = (at.y - cy - 0.5) * CELL, d = fromRoad(links, x, y);
        if (d >= (out.get(c)?.d ?? Infinity)) continue;
        const dx = fromRoad(links, x + 0.01, y) - fromRoad(links, x - 0.01, y), dy = fromRoad(links, x, y + 0.01) - fromRoad(links, x, y - 0.01), n = Math.hypot(dx, dy) || 1;
        out.set(c, { d, at, away: { x: dx / n, y: dy / n } });
      }
    });
    return out;
  };
  const onPlatform = (p: Point) => platforms.some(r => gap(r, p.x, p.y) < 1);
  const inPlot = (p: Point, half: number) => Math.max(0, ...plots.map(r => half - gap(r, p.x, p.y)));

  let out = laid;
  const all = new Map<number, Near>();
  for (const l of laid) roads(l.curve, l.tracks, all);
  for (const [c, was] of [...all].sort((a, b) => a[0] - b[0])) {
    if (was.d >= CLEAR || was.d < CROSSES) continue;
    const now = new Map<number, Near>();
    const touching = out.filter(l => l.curve.some(p => Math.hypot(p.x - was.at.x, p.y - was.at.y) < 2));
    for (const l of touching) roads(l.curve, l.tracks, now);
    const { d, at, away } = now.get(c) ?? was, push = (CLEAR - d) / CELL * OVER;
    if (d >= CLEAR || d < CROSSES) continue; // another one moved it already
    for (const round of ROUND) {
      if (push * 1.54 / round * 57.3 > TILT) continue;
      const moved = out.map(l => {
        if (!l.curve.some(p => Math.hypot(p.x - at.x, p.y - at.y) < round)) return l;
        return { ...l, curve: l.curve.map(p => { const w = Math.max(0, 1 - ((p.x - at.x) ** 2 + (p.y - at.y) ** 2) / round ** 2) ** 2 * push; return w ? { x: p.x + away.x * w, y: p.y + away.y * w } : p; }) };
      });
      const fits = moved.every((l, k) => {
        const old = out[k]!;
        if (l === old) return true;
        const half = BED[l.tracks] / CELL, before = roads(old.curve, old.tracks);
        return l.curve.every((p, i) => { const q = old.curve[i]!; return p === q || !(Math.hypot(p.x - q.x, p.y - q.y) > 0.02 && onPlatform(q)) && inPlot(p, half) <= inPlot(q, half) + 1e-3; }) &&
          sharpest(l.curve) <= Math.max(SHARP, sharpest(old.curve)) && [...roads(l.curve, l.tracks)].every(([i, n]) => n.d >= CLEAR || (before.get(i)?.d ?? Infinity) <= Math.max(n.d + 0.02, CROSSES));
      });
      if (!fits) continue;
      out = moved;
      break;
    }
  }
  return out;
}
