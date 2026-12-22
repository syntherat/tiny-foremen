// For a world whose plan has no plot for the hall: a civic parcel, found before ordinary plots are cut.
import { BUILT_SHARE, OPEN, ZONES, type CityPlan, type CityPlot } from '../../../shared/city/cityPlan.ts';
import { clearance } from '../../../shared/city/clearance.ts';
import { Grid, STEPS } from '../../../shared/city/planGrid.ts';
import { walks } from '../../../shared/city/selection.ts';
import { cells, frontage } from '../../../shared/city/siteFit.ts';
import type { Terrain } from '../../../shared/terrain.ts';

// track: cells under the drawn railway, when the hall must also stay clear of it.
export function hallParcel(p: CityPlan, terrain: Terrain, track = new Set<number>()) {
  const grid = new Grid(terrain, terrain.world);
  const c = p.centres[0]!.cell, distance = walks(p, grid.at(c));
  let best = Infinity, result: { lot: CityPlot; court: number[] } | undefined;
  const depth = Math.ceil(3 / BUILT_SHARE.civic[1]);
  for (let i = 0; i < p.road.length; i++) {
    if (distance[i]! < 0 || distance[i]! >= best) continue;
    const { x, y } = grid.point(i);
    for (const [front, dx, dy] of STEPS) {
      const rect = { x: x - 1 - dx * 2, y: y - 1 - dy * 2, w: 3, h: 3 };
      const parcel = grid.cellsOf({
        x: rect.x - Math.max(dx, 0) * (depth - 3), y: rect.y - Math.max(dy, 0) * (depth - 3),
        w: dx ? depth : 3, h: dy ? depth : 3,
      });
      if (!parcel || parcel.some(j => track.has(j) || !grid.buildable[j] || p.open[j] !== OPEN.none ||
          p.zone[j]! < 0 || p.rail[j] || p.road[j] || ZONES[p.zone[j]!] === 'village')) continue;
      if (!cells(frontage(rect, front), p.cols).every(j => distance[j]! >= 0 && !(track.size && (track.has(j) || p.rail[j])))) continue;
      if (!parcel.every(j => clearance(p, p.zone, j, 'civic', 'Town hall or headquarters'))) continue;
      const footprint = cells(rect, p.cols);
      best = distance[i]!;
      result = { lot: { rect, front, zone: 'civic', district: -1 }, court: parcel.filter(j => !footprint.includes(j)) };
    }
  }
  return result;
}
