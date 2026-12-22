import { OPEN, ZONES, type CityPlot } from '../../../shared/city/cityPlan.ts';
import { Grid, STEPS } from '../../../shared/city/planGrid.ts';
import type { Placement } from '../../../shared/city/placement.ts';
import { cells } from '../../../shared/city/siteFit.ts';
import type { Terrain } from '../../../shared/terrain.ts';

// Only offer unused, flat street frontage. Existing plots keep their boundaries.
// Candidate rectangles can overlap. Placement holds the winning plot exclusively.
export function frontageLots(city: Placement, terrain: Terrain, parking: boolean | 'retail' = false) {
  const p = city.plan, g = new Grid(terrain, terrain.world);
  const taken = new Set(p.plots.flatMap(l => cells(l.rect,p.cols)));
  const lots: CityPlot[] = [];
  const models = city.designs.filter(d => parking === 'retail' ? d.kind === 'Shopping mall' : d.family === 'Parking');
  const sizes = !parking ? [[1,1],[1,2],[2,2]] as const :
    models.some(d => d.collection === 'parking-sites') ? models.map(d => [d.width,d.depth] as const) :
    [[3,2],[4,3],[5,3],[5,4],[7,4]] as const;
  for (let i=0; i<p.road.length; i++) {
    const zone = ZONES[p.zone[i]!];
    if (!zone || taken.has(i) || p.district[i]! < 0) continue;
    if (parking && !models.some(d => d.preferred.includes(zone) || d.neighbours.includes(zone))) continue;
    if (!parking && !['downtown','commercial','industrial'].includes(zone)) continue;
    const {x,y} = g.point(i);
    for (const [front,dx,dy] of STEPS) {
      if (!g.inside({x:x+dx,y:y+dy}) || !p.road[i+dx+dy*p.cols]) continue;
      for (const [width,depth] of sizes) {
        const rect = { x: x-Math.max(0,dx)*(depth-1), y: y-Math.max(0,dy)*(depth-1),
          w: dx ? depth : width, h: dx ? width : depth };
        const area = g.cellsOf(rect);
        if (!area || area.some(j => taken.has(j) || !g.buildable[j] || p.open[j] !== OPEN.none ||
          p.rail[j] || p.road[j] || p.zone[j] !== p.zone[i] || city.protectedCells.has(j))) continue;
        const lot = { rect, front, zone, district: p.district[i]! };
        city.infill.add(lot);
        lots.push(lot);
      }
    }
  }
  return lots;
}
