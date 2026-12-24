// A city's track without sharp bends (shared/city/smoothTrack.ts), clear of what stands beside it where that can be.
import type { CityPlan } from '../../../shared/city/cityPlan.ts';
import { dense } from '../../../shared/city/drawnTrack.ts';
import { CELL } from '../../../shared/city/planGrid.ts';
import { SHARP, sharpest, smoothed } from '../../../shared/city/smoothTrack.ts';
import type { Point, Rect } from '../../../shared/town.ts';

export const BED = { 1: 0.5, 2: 1.03 }; // tiles from the middle of the track to the edge

export function gentle(curve: Point[], tracks: 1 | 2, beside: (p: Point) => Rect[]): Point[] {
  const half = BED[tracks] / CELL;
  return smoothed(curve, p => Math.max(0, ...beside(p).map(r => half - Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.w), Math.max(r.y - p.y, 0, p.y - r.y - r.h)))));
}

// A saved city's, as it is read: cities from before tracks were kept gentle have a few sharp bends. Its save stays as it is.
export function gentlePlan(plan: CityPlan, sites: { rect: Rect }[]): CityPlan {
  const bad = (curve: Point[]) => sharpest(curve) > SHARP, near = (p: Point) => sites.map(s => s.rect).filter(r => p.x > r.x - 1 && p.x < r.x + r.w + 1 && p.y > r.y - 1 && p.y < r.y + r.h + 1);
  const freight = plan.lines.map(l => l.kind === 'freight' ? dense(l.curve) : undefined);
  if (!plan.laid?.some(l => bad(l.curve)) && !freight.some(c => c && bad(c))) return plan;
  return { ...plan, ...(plan.laid ? { laid: plan.laid.map(l => bad(l.curve) ? { ...l, curve: gentle(l.curve, l.tracks, near) } : l) } : {}),
    lines: plan.lines.map((l, i) => { const c = freight[i]; return c && bad(c) ? { ...l, curve: gentle(c, l.tracks, near) } : l; }) };
}
