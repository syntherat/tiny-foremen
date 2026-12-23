// Fire hydrants (docs/emergency.md): red, at the kerb, along the streets a fire station's engines reach.
// The saved city says where they stand (server/city/hydrants.ts); here is where one may, and how it is drawn.
import type { Dir } from '../masterPlan.ts';
import type { Prop, Street } from '../modernRoads.ts';
import { beside } from './bays.ts';
import { gateOf, hasYard, STALLS } from './parking.ts';
import { CELL } from './planGrid.ts';
import type { Scenery } from './scenery.ts';
import { TURN_OF } from './turned.ts';
import type { CityView } from './view.ts';

export type Hydrant = { cell: number; side: Dir }; // side: of the street
export const HYDRANT_PICTURES = ['made-fire-hydrant'];

const KERB = 1.17, ALONG = 0.85, CLEAR = 0.45; // tiles: from the street's middle, from the cell's, and from any other post
const PLAIN = new Set(['roads-road-straight', 'made-gravel-straight']);
const TOWARDS: Record<Dir, { x: number; y: number }> = { N: { x: 0, y: -1 }, E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 } };
const TURN: Record<Dir, number> = { N: 0, W: 1, S: 2, E: 3 }; // its big cap to the road

type Streets = Pick<Scenery, 'streets' | 'railCells' | 'flyovers'>;

// Where on this side of a cell one has room, clear of every lamp, sign and stop.
export function placeOf(s: Street, side: Dir): Prop | undefined {
  const out = TOWARDS[side], x = (s.cx + 0.5) * CELL, y = (s.cy + 0.5) * CELL;
  for (const u of [ALONG, -ALONG, 0]) {
    const p = { x: x + out.x * KERB + out.y * u, y: y + out.y * KERB + out.x * u };
    if (s.props.every(q => q.id === HYDRANT_PICTURES[0] || Math.hypot(q.x - p.x, q.y - p.y) > CLEAR)) return { id: HYDRANT_PICTURES[0]!, turn: TURN[side], ...p };
  }
  return undefined;
}

// Every place for one: a straight piece of street that no bridge, track or kerb bay is on, on a side with
// neither a door nor a drive, with a building on one side of it or the other.
export function spotsOf(view: Pick<CityView, 'cols' | 'sites'>, scenery: Streets): Map<number, Dir[]> {
  const { cols } = view, land = new Set<number>(), shut = new Map<number, Dir[]>(), out = new Map<number, Dir[]>();
  const close = (cell: number, side: Dir) => shut.set(cell, [...shut.get(cell) ?? [], side]), across = { N: 'S', S: 'N', E: 'W', W: 'E' } as const;
  for (const s of view.sites) {
    for (let y = s.rect.y; y < s.rect.y + s.rect.h; y++) for (let x = s.rect.x; x < s.rect.x + s.rect.w; x++) land.add(y * cols + x);
    close(s.door, across[s.front]);
    // Nor where a station's cars swing in and out.
    if (hasYard(s.design)) { const by = s.front === 'N' || s.front === 'S' ? 1 : cols; for (let k = -5; k <= 5; k++) close(s.door + k * by, across[s.front]); }
    if (s.design in STALLS) close(gateOf(s.design, { x: s.rect.x * CELL, y: s.rect.y * CELL, w: s.rect.w * CELL, h: s.rect.h * CELL }, TURN_OF[s.front], cols), across[s.front]);
  }
  const off = new Set([...scenery.railCells, ...scenery.flyovers.flatMap(f => f.cells)]);
  for (const s of scenery.streets) {
    const cell = s.cy * cols + s.cx;
    if (off.has(cell) || !PLAIN.has(s.piece.id) || s.links.size !== 2 || s.upgrade || s.join || s.wet) continue;
    const both: Dir[] = s.links.has('E') ? ['N', 'S'] : ['W', 'E'];
    if (!both.some(d => land.has(beside(cell, d, cols)))) continue;
    const sides = both.filter(d => !shut.get(cell)?.includes(d) && placeOf(s, d));
    // At the foot of a building rather than of the grass.
    if (sides.length) out.set(cell, sides.sort((a, b) => Number(land.has(beside(cell, b, cols))) - Number(land.has(beside(cell, a, cols)))));
  }
  return out;
}

// Draw them. One whose street has changed since is left out.
export function layHydrants(view: Pick<CityView, 'cols' | 'sites' | 'hydrants'>, scenery: Streets): void {
  if (!view.hydrants?.length) return;
  const spots = spotsOf(view, scenery), at = new Map(scenery.streets.map(s => [s.cy * view.cols + s.cx, s]));
  for (const h of view.hydrants) if (spots.get(h.cell)?.includes(h.side)) { const s = at.get(h.cell)!; s.props = [...s.props, placeOf(s, h.side)!]; }
}
