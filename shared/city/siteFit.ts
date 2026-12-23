// Candidate footprints only. The caller controls land availability and commits a winner.
import type { Rect } from '../town.ts';
import type { CityPlot } from './cityPlan.ts';
import type { Design } from './catalogue.ts';

export function inside(r: Rect, x: number, y: number) {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

export function cells(r: Rect, cols: number) {
  const out: number[] = [];
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out.push(y * cols + x);
  return out;
}

// Keep the street edge. Try centred first, then slide along the frontage. Never take
// more than the missing strips, even when the design is narrower than the original site.
export function footprints({ rect: r, front }: Pick<CityPlot, 'rect' | 'front'>, design: Pick<Design, 'width' | 'depth'>) {
  const sideways = front === 'E' || front === 'W';
  const w = sideways ? design.depth : design.width, h = sideways ? design.width : design.depth;
  const slack = sideways ? r.h - h : r.w - w;
  const out: Rect[] = [];
  for (let offset = Math.min(0, slack); offset <= Math.max(0, slack); offset++) {
    const x = r.x + (sideways ? (front === 'E' ? r.w - w : 0) : offset);
    const y = r.y + (sideways ? offset : front === 'S' ? r.h - h : 0);
    out.push({ x, y, w, h });
  }
  const shift = (a: Rect) => Math.abs((sideways ? a.y - r.y : a.x - r.x) - slack / 2);
  return out.sort((a, b) => shift(a) - shift(b));
}
export function frontage(r: Rect, front: CityPlot['front'], back = 0): Rect { // back: the street lies that many cells further off
  switch (front) {
    case 'N': return { ...r, y: r.y - 1 - back, h: 1 };
    case 'S': return { ...r, y: r.y + r.h + back, h: 1 };
    case 'W': return { ...r, x: r.x - 1 - back, w: 1 };
    case 'E': return { ...r, x: r.x + r.w + back, w: 1 };
  }
}
