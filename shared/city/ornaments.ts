// Where Christmas is put up in a city (docs/christmas.md): on its lamp posts, over its streets, at its doors and on its
// squares. Worked out from the city as it is, the same for everybody; nothing is built or saved, no street is closed.
import { noise } from '../noise.ts';
import type { Terrain } from '../terrain.ts';
import type { Point } from '../town.ts';
import { DOORWAYS } from './doorways.ts';
import { CELL } from './planGrid.ts';
import { LANDMARK, standsAt } from './festiveWorks.ts';
import { COMES, turnOf } from './season.ts';
import type { Scenery } from './scenery.ts';
import { TURN_OF } from './turned.ts';
import type { CityView, ViewSite } from './view.ts';

// x, y: in tiles. turn: quarter turns, as street pieces have them. site: whose it is, not there while that is built. when: its turn as Christmas comes (turnOf in season.ts). door: it stands at its front.
export type Ornament = { model: string; x: number; y: number; turn: number; site?: string; door?: true; when?: number };

// The heart of a city, and how far its farthest building is from there, in tiles.
export function heartOf({ sites }: Pick<CityView, 'sites'>): { x: number; y: number; reach: number } {
  const at = sites.map(s => ({ x: (s.rect.x + s.rect.w / 2) * CELL, y: (s.rect.y + s.rect.h / 2) * CELL })), x = at.reduce((n, p) => n + p.x / at.length, 0), y = at.reduce((n, p) => n + p.y / at.length, 0);
  return { x, y, reach: Math.max(CELL, ...at.map(p => Math.hypot(p.x - x, p.y - y))) };
}

const EVERY = 4, CLOSE = 5; //  street cells from one arch to the next along a street, and at least between any two
const POST = 0.47 * CELL; //    from the middle of the street to an arch's posts
const WILD = 0.14; //           of the free land along the streets has a fir with lights
const HOMES = new Set(['House', 'Villa', 'Farmhouse', 'Apartments']);
const FRONT = { S: [0, 1], E: [1, 0], N: [0, -1], W: [-1, 0] } as const;

export function ornamentsOf(view: CityView, { streets, bare, railCells, flyovers }: Pick<Scenery, 'streets' | 'bare' | 'railCells' | 'flyovers'>, land: Pick<Terrain, 'isWater' | 'isHill'>): Ornament[] {
  const out: Ornament[] = [], { sites, cols, rows, width } = view, seed = view.world.seed;
  const middle = (s: ViewSite): Point => ({ x: (s.rect.x + s.rect.w / 2) * CELL, y: (s.rect.y + s.rect.h / 2) * CELL });
  const heart = heartOf(view), away = (p: Point) => Math.hypot(p.x - heart.x, p.y - heart.y);

  // Every lamp post, and an arch of light over every few cells of a straight street.
  const over = new Set([...railCells, ...flyovers.flatMap(f => f.cells)]), arches = new Set<number>();
  for (const s of streets) {
    for (const p of s.props) if (p.id.startsWith('roads-light')) out.push({ model: 'xmas-lamp', x: p.x, y: p.y, turn: p.turn });
    const cell = s.cy * cols + s.cx, along = s.piece.turn % 2 ? s.cy : s.cx, line = s.piece.turn % 2 ? s.cx : s.cy;
    if (s.piece.id !== 'roads-road-straight' || s.upgrade || s.wet || s.props.length || over.has(cell) || (along + Math.floor(noise(line, 3, seed) * EVERY)) % EVERY) continue;
    let near = false;
    for (let dy = 1 - CLOSE; dy < CLOSE; dy++) for (let dx = 1 - CLOSE; dx < CLOSE; dx++) if (Math.abs(dx) + Math.abs(dy) < CLOSE && arches.has(cell + dy * cols + dx) && (dx || dy) && !(s.piece.turn % 2 ? dx === 0 && Math.abs(dy) >= EVERY : dy === 0 && Math.abs(dx) >= EVERY)) near = true;
    if (near) continue;
    arches.add(cell);
    const x = (s.cx + 0.5) * CELL, y = (s.cy + 0.5) * CELL, across = s.piece.turn % 2 ? 0 : 1; // it spans x at turn 0
    out.push({ model: 'xmas-arch-span', x, y, turn: across });
    for (const d of [-POST, POST]) out.push({ model: 'xmas-arch-post', x: x + (across ? 0 : d), y: y + (across ? d : 0), turn: across });
  }

  // The city's tree on the square nearest to its middle, a smaller one on every other.
  const squares = sites.filter(s => s.kind === 'Monument').sort((a, b) => away(middle(a)) - away(middle(b)));
  squares.forEach((s, i) => {
    const c = middle(s), [fx, fy] = FRONT[s.front];
    out.push({ model: i ? 'xmas-tree-town' : 'xmas-tree-grand', ...c, turn: 0, site: s.id });
    for (const d of [-1, 1]) out.push({ model: d > 0 ? 'xmas-snowman' : 'xmas-canes', x: c.x + fx * 2.3 + fy * d * 2.2, y: c.y + fy * 2.3 + fx * d * 2.2, turn: TURN_OF[s.front], site: s.id });
  });

  // Free land beside a street: firs with lights here and there, and the city's tree if it has no square.
  const taken = new Uint8Array(cols * rows), road = new Set([...streets.map(s => s.cy * cols + s.cx), ...railCells]); // those that lead out of the city too
  for (const s of sites) for (let y = s.rect.y; y < s.rect.y + s.rect.h; y++) for (let x = s.rect.x; x < s.rect.x + s.rect.w; x++) taken[y * cols + x] = 1;
  const free = (i: number) => {
    if (i < 0 || i >= taken.length || taken[i] || road.has(i)) return false;
    for (let k = 0; k < 9; k++) { const x = i % cols * CELL + k % 3, y = Math.floor(i / cols) * CELL + Math.floor(k / 3); if (bare[y * width + x] || land.isWater(x, y) || land.isHill(x, y)) return false; }
    return true;
  };
  const beside = [...new Set([...road].flatMap(i => [i - 1, i + 1, i - cols, i + cols]))].filter(free).map(i => ({ i, x: (i % cols + 0.5) * CELL, y: (Math.floor(i / cols) + 0.5) * CELL }));
  const main = squares.length ? undefined : beside.reduce<typeof beside[number] | undefined>((a, b) => !a || away(b) < away(a) ? b : a, undefined);
  for (const p of beside) {
    if (p === main) out.push({ model: sites.length > 60 ? 'xmas-tree-grand' : 'xmas-tree-town', x: p.x, y: p.y, turn: 0 });
    else if (noise(p.i, 1, seed) < WILD) out.push({ model: noise(p.i, 2, seed) < 0.75 ? 'xmas-fir' : 'xmas-snowman', x: p.x + noise(p.i, 4, seed) - 0.5, y: p.y + noise(p.i, 5, seed) - 0.5, turn: Math.floor(noise(p.i, 6, seed) * 4) });
  }

  // At the doors: little firs, candy canes, gifts, and a snowman in some front gardens.
  for (const s of sites) {
    const doors = (DOORWAYS[s.design] ?? []).filter(d => d !== 0), c = middle(s), [fx, fy] = FRONT[s.front], luck = noise(s.rect.x, s.rect.y, seed + 9), turn = TURN_OF[s.front];
    const half = (fx ? s.rect.w : s.rect.h) * CELL / 2, wide = (fx ? s.rect.h : s.rect.w) * CELL / 2;
    const at = (model: string, right: number, front: number) => { if (Math.abs(right) < wide - 0.15 && front < half - 0.1) out.push({ model, x: c.x + fy * right + fx * front, y: c.y - fx * right + fy * front, turn, site: s.id, door: true }); };
    if (HOMES.has(s.kind) && doors[0]) {
      const [right, front] = doors[0], side = luck * 10 % 1 < 0.5 ? -1 : 1;
      if (luck < 0.4) for (const d of [-1, 1]) at('xmas-pot', right + d * 0.62, front + 0.3); else if (luck < 0.6) for (const d of [-1, 1]) at('xmas-canes', right + d * 0.6, front + 0.35); else at('xmas-pot', right - side * 0.62, front + 0.3);
      if (luck > 0.45) at('xmas-snowman', right + side * 1.05, front + 0.6); else at('xmas-gifts', right + side * 1.1, front + 0.35);
    } else for (const [right, front] of doors.slice(0, 5)) for (const d of [-1, 1]) at('xmas-pot', right + d * 0.7, front + 0.32);
    if (['Fountain', 'Garden', 'Playground'].includes(s.kind)) { at('xmas-snowman', 0.8 - wide, half - 0.75); at('xmas-gifts', wide - 0.8, half - 0.75); }
  }
  // What belongs together comes together: the parts of an arch, what stands at one door. The city's tree is first.
  for (const o of out) o.when = /grand/.test(o.model) ? 0 : turnOf(away(o) / heart.reach, noise(Math.floor(o.x / CELL), Math.floor(o.y / CELL), seed + 12));
  // Round a tree that is built, only once it stands.
  const stand = new Map(out.flatMap(o => o.site && LANDMARK.test(o.model) ? [[o.site, standsAt(o.model, o.when!) / COMES] as const] : []));
  for (const o of out) if (o.site && !LANDMARK.test(o.model) && stand.has(o.site)) o.when = stand.get(o.site)! + 0.002;
  return out;
}
