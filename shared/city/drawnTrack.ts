import type { Point } from '../town.ts';
import type { CityPlan } from './cityPlan.ts';

// Cells the drawn curves run over, leaving out a graze of a cell's edge. A freight line keeps its land
// from the start, also where it isn't laid yet.
export function drawnTrack(p: Pick<CityPlan, 'lines' | 'cols' | 'laid'>) {
  const out = new Set<number>();
  for (const l of p.laid ? [...p.laid, ...p.lines.filter(l => l.kind === 'freight')] : p.lines) for (const q of dense(l.curve)) {
    const x = Math.floor(q.x), y = Math.floor(q.y);
    if (Math.abs(q.x - x - .5) < .4 && Math.abs(q.y - y - .5) < .4) out.add(y * p.cols + x);
  }
  return out;
}

// A curve as points a tenth of a cell apart.
export function dense(curve: Point[]) {
  const out: Point[] = [];
  curve.forEach((a, k) => {
    const b = curve[k + 1];
    if (!b) { out.push(a); return; }
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / .1));
    for (let j = 0; j < n; j++) out.push({ x: a.x + (b.x - a.x) * j / n, y: a.y + (b.y - a.y) * j / n });
  });
  return out;
}
