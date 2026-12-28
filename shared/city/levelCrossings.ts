// Where the railway crosses streets on the level, and how each place is built (docs/city-view.md):
//   paved    a smooth panel across the road, with a white line on each side where traffic stops
//   dirt     timber boards, no markings
//   beside   the track only runs along the street's edge, or past it: just track, no way over it
import type { Dir } from '../masterPlan.ts';
import type { Point } from '../town.ts';
import { CELL } from './planGrid.ts';
import { HALF_ROAD } from './roadSurface.ts';
import type { Scenery } from './scenery.ts';
import type { CityView } from './view.ts';

export type LevelCell = { cell: number; kind: 'paved' | 'dirt' | 'beside'; alongX?: boolean }; // alongX: a straight street, and which way it runs
export type StopLine = { cell: number; from: Point; to: Point }; // in tiles, across the lane that comes up to the track

const HALF = [0.5, 1.03]; //   tiles from the middle of the bed to its edge: one track, two
const BACK = 0.55; //          the line is this far from the bed
const LANE = [0.12, 1.12]; //  tiles from the middle of the street: the lane's edges
const ROOM = 2.4; //           with less than this before the next track, nobody stops in between
const FAR = 7; //              tiles: a line further away than this isn't this crossing's

// Is there a track's bed within `more` tiles of a point?
export function bedsOf(track: Scenery['track']): (q: Point, more: number) => boolean {
  const near = new Map<string, { p: Point; half: number }[]>();
  for (const { points, double } of track) for (const p of points) {
    const key = Math.floor(p.x / CELL) + ',' + Math.floor(p.y / CELL), one = { p, half: HALF[double ? 1 : 0]! }, list = near.get(key);
    if (list) list.push(one); else near.set(key, [one]);
  }
  return (q, more) => {
    const x = Math.floor(q.x / CELL), y = Math.floor(q.y / CELL);
    for (let j = y - 1; j <= y + 1; j++) for (let i = x - 1; i <= x + 1; i++) if (near.get(i + ',' + j)?.some(({ p, half }) => Math.hypot(p.x - q.x, p.y - q.y) < half + more)) return true;
    return false;
  };
}

export function levelCrossings(v: Pick<CityView, 'cols' | 'crossings'>, s: Pick<Scenery, 'streets' | 'railCells' | 'track'>): { cells: LevelCell[]; stops: StopLine[] } {
  const beside = new Set(v.crossings.filter(c => c.verdict === 'fence').flatMap(c => c.cells)), streets = new Map(s.streets.map(x => [x.cy * v.cols + x.cx, x]));
  const straight = (i: number): boolean | undefined => {
    const links = streets.get(i)?.links, has = (a: Dir, b: Dir) => links?.size === 2 && links.has(a) && links.has(b);
    return has('E', 'W') ? true : has('N', 'S') ? false : undefined;
  };
  const middleOf = (i: number): Point => ({ x: i % v.cols * CELL + 1.5, y: Math.floor(i / v.cols) * CELL + 1.5 });
  // At a dead end, a bend or a corner, track that stays clear of the middle only clips the edge.
  const clips = (i: number) => { const m = middleOf(i); return straight(i) === undefined && !s.track.some(r => r.points.some(p => Math.hypot(p.x - m.x, p.y - m.y) < 1.5)); };
  // On a straight street, track whose gravel stays off the road: it only comes past, over the cell's edge.
  const blocked = bedsOf(s.track);
  const passes = (i: number, alongX: boolean) => {
    const m = middleOf(i);
    for (let t = -1.5; t < 1.55; t += 0.1) for (let off = -HALF_ROAD; off <= HALF_ROAD + 0.01; off += HALF_ROAD / 4) if (blocked(alongX ? { x: m.x + t, y: m.y + off } : { x: m.x + off, y: m.y + t }, 0)) return false;
    return true;
  };
  const cells = s.railCells.map((cell): LevelCell => {
    const alongX = straight(cell), kind = beside.has(cell) || (alongX === undefined ? clips(cell) : passes(cell, alongX)) ? 'beside' : streets.get(cell)?.piece.id.startsWith('roads-') ? 'paved' : 'dirt';
    return { cell, kind, ...(alongX === undefined ? {} : { alongX }) };
  });

  const stops = new Map<string, StopLine>();
  for (const { cell, kind, alongX } of cells) {
    if (kind !== 'paved' || alongX === undefined) continue;
    const middle = middleOf(cell);
    for (const way of [-1, 1]) {
      // Away from the track along the street; traffic keeps right, so whoever comes back is on the lane to its right.
      const right = alongX ? way : -way, lane = (t: number, off: number): Point => alongX ? { x: middle.x + way * t, y: middle.y - right * off } : { x: middle.x - right * off, y: middle.y + way * t };
      const clear = (t: number) => LANE.every(off => !blocked(lane(t, off), BACK));
      let t = -1.4;
      while (t < 1.5 && clear(t)) t += 0.1; // the track, in this cell
      if (t >= 1.5) continue;
      while (t < FAR && !clear(t)) t += 0.1;
      const at = lane(t, 0.6), i = Math.floor(at.y / CELL) * v.cols + Math.floor(at.x / CELL);
      if (t >= FAR || straight(i) !== alongX || !streets.get(i)!.piece.id.startsWith('roads-')) continue;
      if ([0.6, 1.2, 1.8, ROOM].some(more => blocked(lane(t + more, 0.6), 0))) continue;
      stops.set(`${i}:${way}`, { cell: i, from: lane(t, LANE[0]!), to: lane(t, LANE[1]!) });
    }
  }
  return { cells, stops: [...stops.values()] };
}
