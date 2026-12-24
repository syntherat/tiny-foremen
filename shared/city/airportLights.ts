// The lamps of an airport by night (docs/airport.md), as at a real one:
//
//   runways    white along both edges, yellow over the last stretch, green where one begins, red where it ends, white
//              down the middle of the great ones; before them rows of approach lights, and four lamps beside the
//              touchdown that show red and white
//   taxiways   blue along the edges, green down the middle; amber where planes hold before a runway
//   aprons     masts with floodlights, and the pool of light under each
//   the rest   lamps along the road and in the car parks, red ones on the tower and the radar, a beacon that turns
//
// A village strip has only a few oil lamps along the grass. All in the airport's own cells.
import type { Point } from '../town.ts';
import { now, reachOf, type Airport, type AirportLevel } from './airport.ts';

export type Glow = 'white' | 'warm' | 'yellow' | 'red' | 'green' | 'blue' | 'amber';
export type Lamp = Point & { glow: Glow; size: number; up?: number; pool?: number }; // size: of its glow, in cells; up: how high it hangs; pool: how wide a light it throws on the ground
export type Lights = { lamps: Lamp[]; masts: Point[]; beacon: (Point & { up: number }) | null };

const TOWER: Record<string, number> = { 'airport-lookout': 1.1, 'airport-tower': 2.5, 'airport-high': 3.65 };
export function lightsOf(a: Airport, level: AirportLevel): Lights {
  const on = <T extends { from: number; to?: number }>(list: T[]) => list.filter(s => now(s, level)), lamps: Lamp[] = [], masts: Point[] = [], add = (x: number, y: number, glow: Glow, size = 0.13, more: Partial<Lamp> = {}) => { lamps.push({ x, y, glow, size, ...more }); };
  const runs = on(a.runways).map(r => ({ ...reachOf(r, level), wide: level === 1 ? 1.2 : level === 2 ? 1.4 : r.wide })), off = (r: { a: Point; b: Point }, p: Point) => { const l = Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y), ux = (r.b.x - r.a.x) / l, uy = (r.b.y - r.a.y) / l; return { along: (p.x - r.a.x) * ux + (p.y - r.a.y) * uy, side: Math.abs((p.y - r.a.y) * ux - (p.x - r.a.x) * uy), l }; };
  const onRunway = (p: Point, room = 0.1) => runs.some(r => { const o = off(r, p); return o.side < r.wide / 2 + room && o.along > -0.2 && o.along < o.l + 0.2; }), inSlab = (p: Point, grow = 0) => on(a.aprons).some(s => p.x > s.x - grow && p.x < s.x + s.w + grow && p.y > s.y - grow && p.y < s.y + s.h + grow);
  for (const r of runs) {
    const { l } = off(r, r.b), ux = (r.b.x - r.a.x) / l, uy = (r.b.y - r.a.y) / l, put = (k: number, s: number, glow: Glow, size?: number) => add(r.a.x + ux * k - uy * s, r.a.y + uy * k + ux * s, glow, size), edge = r.wide / 2 + 0.05, n = Math.round(l / (level === 1 ? 2.4 : 1));
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) put(l * i / n, s * edge, level === 1 ? 'warm' : i / n > 0.86 ? 'yellow' : 'white', 0.17); if (level === 1) continue;
    for (let i = 0; i < 8; i++) { const s = ((i + 0.5) / 8 - 0.5) * r.wide; put(-0.06, s, 'green', 0.14); put(l + 0.06, s, 'red', 0.14); }
    if (level > 3) for (let k = 1.4; k < l - 1.4; k += 0.7) put(k, 0, k > l - 4 ? 'red' : 'white', 0.08);
    if (level > 2) for (const s of [-1, 1]) for (let k = 0; k < 4; k++) put(3.6, -(edge + 0.35 + k * 0.17), k < 2 ? 'red' : 'white', 0.12 + s * 0); // the approach angle, read by the pilot
    if (level > 3) for (let i = 1; i <= 7; i++) for (const s of i === 4 ? [-0.7, -0.5, -0.3, -0.1, 0.1, 0.3, 0.5, 0.7] : [-0.16, 0, 0.16]) put(-i * 0.42 - 0.2, s, 'white', 0.13);
  }
  for (const t of level > 1 ? on(a.taxi) : []) for (let i = 1; i < t.points.length; i++) {
    const p = t.points[i - 1]!, q = t.points[i]!, l = Math.hypot(q.x - p.x, q.y - p.y), ux = (q.x - p.x) / l, uy = (q.y - p.y) / l, n = Math.max(1, Math.round(l / 0.8)); let held = false;
    for (let k = 0; k <= n; k++) { const x = p.x + ux * l * k / n, y = p.y + uy * l * k / n; if (!onRunway({ x, y })) { if (level > 2) add(x, y, 'green', 0.07);
      for (const s of [-1, 1]) { const e = { x: x - uy * s * t.wide / 2, y: y + ux * s * t.wide / 2 }; if (!inSlab(e) && !onRunway(e, 0.2) && !on(a.taxi).some(o => o !== t && o.points.some((_, j) => { if (!j) return false; const v = off({ a: o.points[j - 1]!, b: o.points[j]! }, e); return v.side < o.wide / 2 - 0.03 && v.along > 0 && v.along < v.l; }))) add(e.x, e.y, 'blue', 0.12); } } }
    for (const r of runs) for (let k = 0; k < l; k += 0.05) { const e = { x: p.x + ux * k, y: p.y + uy * k }, o = off(r, e); if (!held && Math.abs(o.side - r.wide / 2 - 0.55) < 0.04 && o.along > -0.2 && o.along < o.l + 0.2) { held = true; for (const s of [-1, 1]) add(e.x - uy * s * (t.wide / 2 + 0.12), e.y + ux * s * (t.wide / 2 + 0.12), 'amber', 0.15); } }
  }
  // Floodlights: beside the noses of the planes, every other gate, and at the hangars.
  if (level > 1) on(a.stands).forEach((s, i) => { const v = s.turn * Math.PI / 2, ux = -Math.sin(v), uy = Math.cos(v); if (s.bridge ? i % 2 === 0 : i % 3 === 0) { const aside = s.bridge ? 1.62 : s.takes(level)[0] === 'cargo' ? 1.85 : 0.81, x = s.at.x - uy * aside - ux * 0.1, y = s.at.y + ux * aside - uy * 0.1; masts.push({ x, y }); add(x, y, 'white', 0.34, { up: 1.17 }); } if (i % 2 === 0) add(s.at.x - ux * 1.7, s.at.y - uy * 1.7, 'warm', 0, { pool: 2.9 }); });
  // Lamps along the roads past the doors, and over the cars.
  for (const r of on(a.roads)) for (let i = 1; i < r.points.length; i++) { const p = r.points[i - 1]!, q = r.points[i]!, l = Math.hypot(q.x - p.x, q.y - p.y); if (l < 1 || level === 1) continue; for (let k = 0.6; k < l; k += 1.9) add(p.x + (q.x - p.x) * k / l + (q.y - p.y) / l * (r.wide / 2 + 0.14), p.y + (q.y - p.y) * k / l - (q.x - p.x) / l * (r.wide / 2 + 0.14), 'warm', 0.2, { up: 0.5, pool: 0.95 }); }
  for (const s of on(a.parks)) for (let x = s.x + 0.9; x < s.x + s.w; x += 1.9) add(x, s.y + s.h / 2, 'white', 0.18, { up: 0.6, pool: 1.2 });
  let beacon: Lights['beacon'] = null; for (const e of on(a.pieces)) { const up = TOWER[e.design]; if (up) { beacon = { x: e.x, y: e.y, up }; add(e.x, e.y, 'red', 0.2, { up: up + 0.1 }); add(e.x, e.y, 'warm', 0, { pool: 1.5 }); } if (e.design === 'apron-radar') add(e.x, e.y, 'red', 0.16, { up: 1.1 }); if (/-(hut|barn|shelter|gate)$/.test(e.design)) add(e.x, e.y + e.d / 2 + 0.1, 'warm', 0.2, { up: 0.4, pool: 0.9 }); }
  return { lamps, masts, beacon };
}
