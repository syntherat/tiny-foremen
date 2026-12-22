// Kerb parking and loading bays (docs/bays.md): where they may go, and how a street with them looks.
//
//   a stretch   straight paved street cells in a row, nothing joining, crossing or bridging them
//   its bays    all on one side, never on its first or last cell: there the middle line slants over
//
// The saved city says which cells have one (server/city/bays.ts); this only draws those.
import { noise } from '../noise.ts';
import type { Dir } from '../masterPlan.ts';
import type { Prop, Street } from '../modernRoads.ts';
import { CELL } from './planGrid.ts';

export type Bay = { cell: number; side: Dir; use: 'parking' | 'loading'; for: string[] }; // for: the sites it serves
export const SPACES = { parking: 2, loading: 4 } as const; // how many buildings share one

const CARS = ['cars-sedan', 'cars-suv', 'cars-hatchback-sports', 'cars-van'], TRUCKS = ['cars-delivery', 'cars-truck'];
const POSTS = { parking: 'made-bay-sign-park', loading: 'made-bay-sign-load', meter: 'made-bay-meter', tree: 'made-bay-tree' };
export const BAY_PICTURES = [...[1, 2, 3].flatMap(l => [`made-bay-${l}-park`, `made-bay-${l}-load`]), 'made-bay-before', 'made-bay-between', 'made-bay-after', ...Object.values(POSTS), ...CARS, ...TRUCKS];

const STEP: Record<Dir, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const TURN: Record<Dir, number> = { N: 0, W: 1, S: 2, E: 3 }; // the pictures have their bay to the north
const FULL = { parking: 0.6, loading: 0.4 }; // how many spaces have somebody in them

export const beside = (cell: number, side: Dir, cols: number) => cell + STEP[side][0] + STEP[side][1] * cols;

// Every stretch, its cells from west to east or north to south.
export function stretches(streets: Street[], cols: number, blocked: (cell: number) => boolean): { cells: number[]; sides: [Dir, Dir] }[] {
  const plain = new Map(streets.filter(s => s.surface === 'asphalt' && s.piece.id === 'roads-road-straight' && s.links.size === 2 && !s.upgrade && !s.join && !s.wet && !blocked(s.cy * cols + s.cx)).map(s => [s.cy * cols + s.cx, s.links.has('E')]));
  const out: { cells: number[]; sides: [Dir, Dir] }[] = [];
  for (const [first, alongX] of plain) {
    const step = alongX ? 1 : cols;
    if (plain.get(first - step) === alongX) continue;
    const cells = [first];
    while (plain.get(cells.at(-1)! + step) === alongX) cells.push(cells.at(-1)! + step);
    if (cells.length > 2) out.push({ cells, sides: alongX ? ['N', 'S'] : ['W', 'E'] });
  }
  return out;
}

// Draw the saved bays on their streets. One whose street has changed since is left out.
export function layBays(bays: Bay[], streets: Street[], cols: number, blocked: (cell: number) => boolean): void {
  if (!bays.length) return;
  const at = new Map(streets.map(s => [s.cy * cols + s.cx, s])), saved = new Map(bays.map(b => [b.cell, b]));
  for (const { cells, sides } of stretches(streets, cols, blocked)) {
    const inner = cells.slice(1, -1), side = inner.map(i => saved.get(i)?.side).find(s => s && sides.includes(s));
    if (!side) continue;
    const has = new Set(inner.filter(i => saved.get(i)?.side === side)), turn = TURN[side], order = side === 'N' || side === 'E' ? cells : cells.toReversed();
    order.forEach((i, n) => {
      const s = at.get(i)!, bay = has.has(i) ? saved.get(i)! : undefined, before = has.has(order[n + 1]!), after = has.has(order[n - 1]!);
      if (!bay && !before && !after) return;
      const level = Math.min(3, Math.max(1, s.level));
      s.piece = { id: bay ? `made-bay-${level}-${bay.use === 'loading' ? 'load' : 'park'}` : `made-bay-${before && after ? 'between' : before ? 'before' : 'after'}`, turn };
      if (bay) s.props = [...s.props.map(p => across(p, s, side)), ...standing(bay, s, level, turn)];
    });
  }
}

// A lamp on the bay's pavement stands on the other one.
function across(p: Prop, s: Street, side: Dir): Prop {
  const x = s.cx * CELL + CELL / 2, y = s.cy * CELL + CELL / 2, [dx, dy] = STEP[side];
  if ((p.x - x) * dx + (p.y - y) * dy <= 0) return p;
  return { ...p, turn: (p.turn + 2) % 4, x: dx ? 2 * x - p.x : p.x, y: dy ? 2 * y - p.y : p.y };
}

// What stands in a bay: its sign, meters and tree, and who is parked there.
function standing(bay: Bay, s: Street, level: number, turn: number): Prop[] {
  const out: Prop[] = [];
  // u, v: road cells from the street's middle, with the bay to the north.
  const add = (id: string, u: number, v: number, own = 0) => {
    for (let k = 0; k < turn; k++) [u, v] = [v, -u];
    out.push({ id, turn: (own + turn) % 4, x: (s.cx + 0.5 + u) * CELL, y: (s.cy + 0.5 + v) * CELL });
  };
  const luck = (n: number) => noise(bay.cell, n, 331), pick = (list: string[], n: number) => list[Math.floor(luck(n) * list.length)]!;
  if (bay.use === 'loading') {
    add(POSTS.loading, 0.4, -0.49);
    if (luck(0) < FULL.loading) add(pick(TRUCKS, 1), 0, -0.37, 3);
    return out;
  }
  if (level >= 2) add(POSTS.parking, 0, -0.49);
  if (level >= 3) { add(POSTS.meter, -0.24, -0.49); add(POSTS.meter, 0.24, -0.49); add(POSTS.tree, 0.465, -0.4); }
  for (const [n, u] of [[2, -0.215], [4, 0.215]] as const) if (luck(n) < FULL.parking) add(pick(CARS, n + 1), u, -0.37, 3); // facing the way that lane goes
  return out;
}
