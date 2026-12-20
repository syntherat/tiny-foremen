// A modern town's streets (see docs/town.md, "Modern streets"): drawn with Kenney City Kit road pieces, one per
// road cell (CELL by CELL tiles), picked by which neighbouring cells the streets run on to.
//
//   links   N E S W (shared/masterPlan.ts: N is -y)
//   one     a dead end, rounded
//   two     straight on, or a bend
//   three   a T junction
//   four    a crossroads
//
// What the town has built is in map.roads, as chains of tiles through cell middles; two cells are
// linked when a road steps from one straight into the other. Pavements, lights and roundabouts
// come later, with the road upgrades.

import { cellOf, type Dir } from './masterPlan.ts';
import type { Point, Way } from './town.ts';

export const ROAD_PIECES = ['roads-road-straight', 'roads-road-bend', 'roads-road-intersection', 'roads-road-crossroad', 'roads-road-end-round'];

const DIRS: Dir[] = ['N', 'E', 'S', 'W'];
const STEP: Record<Dir, Point> = { N: { x: 0, y: -1 }, E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 } };

// Each road cell ("x,y" of the cell) and the sides its street goes out of.
export function roadCells(roads: Way[]): Map<string, Set<Dir>> {
  const cells = new Map<string, Set<Dir>>();
  const add = (c: Point) => {
    const key = `${c.x},${c.y}`;
    if (!cells.has(key)) cells.set(key, new Set());
    return cells.get(key)!;
  };
  for (const way of roads) {
    let last: Point | undefined;
    for (const p of way.points) {
      const c = cellOf(p);
      add(c);
      if (last && (last.x !== c.x || last.y !== c.y)) {
        const d = DIRS.find((dir) => STEP[dir].x === c.x - last!.x && STEP[dir].y === c.y - last!.y);
        if (d) {
          add(last).add(d);
          add(c).add(OPPOSITE[d]);
        }
      }
      last = c;
    }
  }
  return cells;
}

const OPPOSITE: Record<Dir, Dir> = { N: 'S', S: 'N', E: 'W', W: 'E' };

// The piece and its turn (quarter turns, as the pictures are rendered) for a cell with these links.
// A piece's own links at turn 0 are in BASE; each turn moves them one side round: S -> E -> N -> W.
// (Read from the rendered pictures: on screen N is the diamond's upper-right edge, E lower-right,
// S lower-left, W upper-left.)
const BASE: Record<string, Dir[]> = {
  'roads-road-straight': ['E', 'W'],
  'roads-road-bend': ['S', 'W'],
  'roads-road-intersection': ['W', 'S', 'E'],
  'roads-road-crossroad': ['N', 'E', 'S', 'W'],
  'roads-road-end-round': ['E'],
};
const TURNED: Record<Dir, Dir> = { S: 'E', E: 'N', N: 'W', W: 'S' };

export function pieceFor(links: Set<Dir>): { id: string; turn: number } {
  const want = DIRS.filter((d) => links.has(d)).join('');
  const n = links.size;
  const id = n >= 4 ? ROAD_PIECES[3]! : n === 3 ? ROAD_PIECES[2]! : n === 2 ? (links.has('N') === links.has('S') ? ROAD_PIECES[0]! : ROAD_PIECES[1]!) : ROAD_PIECES[4]!;
  if (n === 0) return { id: ROAD_PIECES[3]!, turn: 0 }; // a lone cell: a plain square of road
  for (let turn = 0; turn < 4; turn++) {
    let sides = BASE[id]!;
    for (let k = 0; k < turn; k++) sides = sides.map((d) => TURNED[d]);
    if (DIRS.filter((d) => sides.includes(d)).join('') === want) return { id, turn };
  }
  return { id, turn: 0 };
}
