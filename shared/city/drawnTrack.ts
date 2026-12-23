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

// Cells the gravel under the track lies on, also where only its edge does, as beside a bend. In cells: half as
// wide as client/city/flats.ts paints it, and a hand's breadth more.
const BED = { one: 0.5 / 3 + 0.03, two: 1.03 / 3 + 0.03 };
export function bedCells(p: Pick<CityPlan, 'lines' | 'cols' | 'laid'>): Set<number> {
  const out = new Set<number>();
  for (const l of p.laid ? [...p.laid, ...p.lines.filter(l => l.kind === 'freight')] : p.lines) {
    const half = l.tracks > 1 ? BED.two : BED.one;
    for (const q of dense(l.curve)) for (let y = Math.floor(q.y - half); y <= Math.floor(q.y + half); y++) for (let x = Math.floor(q.x - half); x <= Math.floor(q.x + half); x++) {
      if (Math.hypot(Math.max(x - q.x, 0, q.x - x - 1), Math.max(y - q.y, 0, q.y - y - 1)) < half) out.add(y * p.cols + x);
    }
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
