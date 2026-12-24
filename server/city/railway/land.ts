// What the land holds when a city's railway is laid again (relay.ts): its buildings, stations,
// streets in use and land kept for later, cell by cell.
import { CELL, type CityPlan } from '../../../shared/city/cityPlan.ts';
import { HEAD } from '../../../shared/city/planGrid.ts';
import { sceneryOf } from '../../../shared/city/scenery.ts';
import { groundOn, opposite } from '../../../shared/city/stadiumGround.ts';
import type { CityView } from '../../../shared/city/view.ts';
import type { Terrain } from '../../../shared/terrain.ts';
import type { Point, Rect } from '../../../shared/town.ts';

export const CLEAR = { station: 3, central: 5 }; // cells round a station where no street should cross

export type Land = {
  view: CityView; plan: CityPlan; terrain: Terrain; cols: number; rows: number;
  at: (x: number, y: number) => number;
  inside: (x: number, y: number) => boolean;
  step: (i: number, dx: number, dy: number) => number; // the cell next to it, or -1 off the map
  taken: Uint8Array; //   a building, a big site kept for later, the harbour or a ferry's footpath
  round: Set<number>; //  the street round a stadium's ground: no track on it, and it stays whole
  station: Uint8Array;
  near: Uint8Array; //    1 close to a station, 2 close to Central
  stand: (stations: CityView['stations']) => Pick<Land, 'station' | 'near'>; // the two, with the stations elsewhere
  later: Uint8Array; //   a plot of the plan
  water: Uint8Array; hill: Uint8Array;
  old: Uint8Array; //     where the railway ran before
  far: Float32Array; //   steps from there
  doors: Set<number>; //  street cells a building opens onto
  ways: Map<number, number[]>; // each street cell in use, and those it joins
  outside: Set<number>;
  flat: (i: number) => boolean; // dry and level all through
};

export const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const centralOf = (plan: CityPlan) => plan.sites.find(s => s.name === 'Central')!;

// keep: more cells nothing may be laid on.
export function landOf(view: CityView, plan: CityPlan, terrain: Terrain, keep: Iterable<number> = []): Land {
  const { cols, rows } = view, n = cols * rows;
  const at = (x: number, y: number) => y * cols + x, inside = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows;
  const step = (i: number, dx: number, dy: number) => { const x = i % cols + dx, y = Math.floor(i / cols) + dy; return inside(x, y) ? at(x, y) : -1; };
  const grid = () => new Uint8Array(n);
  const fill = (g: Uint8Array, r: Rect, margin = 0, value = 1) => {
    for (let y = r.y - margin; y < r.y + r.h + margin; y++) for (let x = r.x - margin; x < r.x + r.w + margin; x++) if (inside(x, y)) g[at(x, y)] = value;
  };
  const taken = grid(), later = grid(), water = grid(), hill = grid(), old = grid(), far = new Float32Array(n).fill(99);
  for (const s of view.sites) fill(taken, s.rect);
  for (const p of plan.plots) fill(later, p.rect);
  for (const s of plan.sites) if (s.kind !== 'station' && s.kind !== 'freightYard') fill(taken, s.rect);
  for (const i of keep) taken[i] = 1;
  const ground = plan.sites.find(s => s.kind === 'stadium' && groundOn(s.rect, s.rect.w > s.rect.h ? 'S' : 'E'))?.rect, round = new Set<number>();
  if (ground) for (let y = ground.y - 1; y <= ground.y + ground.h; y++) for (let x = ground.x - 1; x <= ground.x + ground.w; x++) if (inside(x, y) && !taken[at(x, y)]) round.add(at(x, y));
  // Nor a street through the trees opposite its ways in: cars can't turn in where another street comes out.
  if (ground) for (const r of opposite(ground)) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (inside(x, y) && !plan.road[at(x, y)]) taken[at(x, y)] = 1;
  const stand = (stations: CityView['stations']) => {
    const station = grid(), near = grid();
    for (const s of stations) { fill(station, s.rect); fill(near, s.rect, CLEAR.station); }
    fill(near, centralOf(plan).rect, CLEAR.central, 2);
    return { station, near };
  };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    water[at(x, y)] = Number(terrain.isWater(x * CELL + 1, y * CELL + 1));
    hill[at(x, y)] = Number(terrain.isHill(x * CELL + 1, y * CELL + 1));
  }
  for (const l of plan.lines) for (const p of l.path) old[at(p.x, p.y)] = 1;
  let edge = [...old.keys()].filter(i => old[i]);
  for (const i of edge) far[i] = 0;
  for (let d = 1; d < 25; d++) {
    const next: number[] = [];
    for (const i of edge) for (const [dx, dy] of HEAD) { const j = step(i, dx, dy); if (j >= 0 && far[j]! > d) { far[j] = d; next.push(j); } }
    edge = next;
  }
  const flat = (i: number) => {
    const x = i % cols * CELL, y = Math.floor(i / cols) * CELL;
    for (let b = 0; b < CELL; b++) for (let a = 0; a < CELL; a++) if (terrain.isWater(x + a, y + b) || terrain.isHill(x + a, y + b)) return false;
    return true;
  };
  return { view, plan, terrain, cols, rows, at, inside, step, taken, round, ...stand(view.stations), stand, later, water, hill, old, far, flat,
    doors: new Set(view.sites.map(s => s.door)), ways: sceneryOf(view, terrain).ways, outside: new Set(view.outside.map((c: Point) => at(c.x, c.y))) };
}
