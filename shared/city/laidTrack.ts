// The railway as it is laid: every line's curve, in tiles, with no track drawn twice. Where two
// lines come together, the later one runs on until it is exactly on the earlier one's track and
// stops there, so nothing ends loose beside it; the last stretch is a junction, on shared sleepers.
import type { Point } from '../town.ts';
import type { CityPlan } from './cityPlan.ts';
import { dense } from './drawnTrack.ts';
import { CELL } from './planGrid.ts';

export type Run = { points: Point[]; double: boolean; junction: boolean; line: number }; // line: the earlier ones lie on top where tracks meet
export type Line = Pick<CityPlan['lines'][number], 'curve' | 'tracks'> & { exact?: boolean; laid?: boolean }; // laid: one finished run already. exact: where lines share track their curves are the same, so nothing needs drawing in

const ONE = 0.02; //            cells apart: the same track
const DRAWN_IN = [0.1, 0.5]; // nearer than this and running the same way, a line is drawn in to the other, so junctions stay short
const JUNCTION = 0.4; //        cells apart: their beds are one
const SELF = 40; //             points along its own line that don't count as another track
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// A line's curve as points a tenth of a cell apart. Its last point stops a cell short of its first: joined here.
export function loop(curve: Point[]): Point[] {
  const a = curve[0], b = curve.at(-1);
  return dense(a && b && Math.hypot(a.x - b.x, a.y - b.y) < 2 ? [...curve, a] : curve);
}

type Laid = Point & { dx: number; dy: number; line: number; i: number };

export function laidTrack(lines: Line[]): Run[] {
  const cells = new Map<string, Laid[]>(), runs: Run[] = [];
  const nearest = (p: Point, line: number, i: number, n: number) => {
    let best: { x: number; y: number; d: number; dx: number; dy: number } | undefined;
    const cx = Math.floor(p.x), cy = Math.floor(p.y);
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) for (const q of cells.get(x + ',' + y) ?? []) {
      if (q.line === line && (i - q.i < SELF || n - i + q.i < SELF)) continue;
      const along = Math.max(-0.08, Math.min(0.08, (p.x - q.x) * q.dx + (p.y - q.y) * q.dy)), at = { x: q.x + q.dx * along, y: q.y + q.dy * along };
      const d = Math.hypot(p.x - at.x, p.y - at.y);
      if (!best || d < best.d) best = { ...at, d, dx: q.dx, dy: q.dy };
    }
    return best;
  };
  lines.forEach(({ curve, tracks, exact, laid: finished }, line) => {
    if (finished) { runs.push({ points: curve.map(p => ({ x: p.x * CELL, y: p.y * CELL })), double: tracks === 2, junction: false, line }); return; }
    const points = exact ? dense(curve) : loop(curve), n = points.length, kinds: (0 | 1 | 2)[] = [], laid: Point[] = [];
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)]!, b = points[Math.min(n - 1, i + 1)]!, long = Math.hypot(b.x - a.x, b.y - a.y) || 1, dx = (b.x - a.x) / long, dy = (b.y - a.y) / long;
      const near = nearest(p, line, i, n), same = near ? smooth(0.93, 0.985, Math.abs(dx * near.dx + dy * near.dy)) : 0;
      let at: Point = { x: p.x, y: p.y }, gap = Infinity;
      if (near && exact) gap = same > 0 ? near.d : Infinity;
      else if (near && same > 0) {
        const stay = 1 - same * (1 - smooth(DRAWN_IN[0]!, DRAWN_IN[1]!, near.d));
        at = { x: near.x + (p.x - near.x) * stay, y: near.y + (p.y - near.y) * stay };
        gap = near.d * stay;
      }
      kinds.push(gap < ONE ? 0 : gap < JUNCTION ? 1 : 2);
      laid.push(at);
      const key = Math.floor(at.x) + ',' + Math.floor(at.y), own: Laid = { ...at, dx, dy, line, i };
      const list = cells.get(key);
      if (list) list.push(own); else cells.set(key, [own]);
    });
    const tile = (p: Point) => ({ x: p.x * CELL, y: p.y * CELL });
    for (let i = 0; i < n;) {
      let j = i;
      while (j + 1 < n && kinds[j + 1] === kinds[i]) j++;
      // Each run reaches the first point of what comes next, and starts from the last of what came before.
      if (kinds[i]) runs.push({ points: laid.slice(Math.max(0, i - 1), j + 2).map(tile), double: tracks === 2, junction: kinds[i] === 1, line });
      i = j + 1;
    }
  });
  return runs.filter(r => r.points.length > 1);
}
