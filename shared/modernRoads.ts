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
// linked when a road steps from one straight into the other.
//
// Streets upgrade with their district's level (step 8, streetsOf): gravel at 0 (pieces made in the kit's
// shapes, scripts/render/made.ts), then the kit's asphalt; stop lines and a stop sign at junctions from 1,
// zebra crossings and street lights now and then from 2, lights all along and traffic lights at crossroads
// from 3. At 4, saved upgrades can widen streets or replace crossroads (server/town/avenues.ts).
// Farm lanes stop at 1, village streets at 2. Where gravel meets asphalt there's a join piece
// (gravel one side, asphalt the other), never a hard cut.

import { cellOf, ROAD, type Character, type Dir, type MasterPlan } from './masterPlan.ts';
import type { Point, RoadUpgrade, TownMap, Way } from './town.ts';

export const ROAD_PIECES = ['roads-road-straight', 'roads-road-bend', 'roads-road-intersection', 'roads-road-crossroad', 'roads-road-end-round'];

// The pictures the streets can use besides those (all turned four ways): the junctions' markings, gravel, and
// what stands on the pavements.
export const AVENUE_PICTURES = [
  'made-avenue', 'made-avenue-merge', 'made-avenue-split', 'made-mini-roundabout',
  'roads-road-roundabout', 'roads-road-slant-high', 'roads-bridge-pillar-wide',
];

export const STREET_PICTURES = [
  ...AVENUE_PICTURES,
  'roads-road-crossroad-line', 'roads-road-intersection-line', 'roads-road-crossroad-path', 'roads-road-intersection-path',
  ...['straight', 'bend', 'intersection', 'crossroad', 'end-round', 'join'].map((s) => `made-gravel-${s}`),
  'roads-road-sign-stop', 'roads-light-square', 'roads-light-curved', 'roads-traffic-light',
];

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

// ---------- streets that upgrade (step 8) ----------

export type Surface = 'gravel' | 'asphalt';
export type Prop = { id: string; turn: number; x: number; y: number }; // a picture standing at a tile (fractions allowed)
export type Street = {
  cx: number; cy: number; //  the cell
  links: Set<Dir>;
  level: number; //           its district's, up to its character's top (STREET_TOP)
  upgrade?: RoadUpgrade;
  surface: Surface;
  join?: Dir; //              a join piece: the side its asphalt is on (gravel on the other)
  wet: boolean; //            over water: the bridge's, drawn by client/modernBridges.ts (asphalt)
  piece: { id: string; turn: number };
  props: Prop[];
};

// How far a district's streets go, by its character.
export const STREET_TOP: Record<Character, number> = { farmland: 1, village: 2, suburb: 4, city: 4, industrial: 4 };
const TILES = 3; // a cell is 3 by 3 tiles (CELL in masterPlan.ts)

// Every street cell of the town with its surface, piece and props. `wet`: open water at a tile (a bridge's
// cells). `least`: streets better than their district's, by cell. `levels`: the districts' levels to draw at (the page holds a district's back until its crew comes).
export function streetsOf(map: TownMap, plan: MasterPlan, wet: (x: number, y: number) => boolean, levels = map.levels?.districts ?? {}, least?: ReadonlyMap<string, number>): Map<string, Street> {
  const outside = new Set(plan.outside.map((c) => `${c.x},${c.y}`));
  const streets = new Map<string, Street>();
  const levelAt = (cx: number, cy: number): number => {
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < plan.cols && y < plan.rows;
    // a road cell between districts takes the first district next to it
    for (const [dx, dy] of [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
      if (!inside(cx + dx, cy + dy)) continue;
      const d = plan.district[(cy + dy) * plan.cols + cx + dx]!;
      if (d >= 0) return Math.min(levels[d] ?? 0, STREET_TOP[plan.districts[d]!.character]);
    }
    return 0;
  };
  for (const [key, links] of roadCells(map.roads)) {
    const [cx, cy] = key.split(',').map(Number) as [number, number];
    const isWet = wet(cx * TILES + 1, cy * TILES + 1);
    let level = levelAt(cx, cy);
    // The outside road and the bridges are built paved: the trucks come in on them.
    if (outside.has(key) || isWet) level = Math.max(1, level);
    level = Math.max(level, least?.get(key) ?? 0);
    streets.set(key, { cx, cy, links, level, surface: level >= 1 ? 'asphalt' : 'gravel', wet: isWet, piece: { id: '', turn: 0 }, props: [] });
  }
  joinUp(streets);
  for (const [key, s] of streets) {
    const upgrade = map.streetUpgrades?.[key];
    if (upgrade && s.level === 4 && !s.wet && !s.join) s.upgrade = upgrade;
    s.piece = streetPiece(s);
    s.props = s.surface === 'asphalt' && !s.join && !s.wet ? propsOf(s, plan.road[s.cy * plan.cols + s.cx] === ROAD.main) : [];
  }
  return streets;
}

// Where gravel meets asphalt, a join piece: on the gravel cell if it runs straight on into gravel, else on
// the asphalt one if that runs straight on into asphalt; where neither can take it, the gravel cell is paved
// (and the joins worked out again), so there's never a hard cut.
function joinUp(streets: Map<string, Street>): void {
  const at = (s: Street, d: Dir) => streets.get(`${s.cx + STEP[d].x},${s.cy + STEP[d].y}`);
  const straight = (s: Street, d: Dir) => s.links.size === 2 && s.links.has(d) && s.links.has(OPPOSITE[d]);
  const order = [...streets.values()].sort((a, b) => a.cy - b.cy || a.cx - b.cx);
  for (let pass = 0; pass < 1000; pass++) {
    for (const s of order) delete s.join;
    let paved = false;
    for (const g of order) {
      if (g.surface !== 'gravel') continue;
      for (const d of DIRS) {
        const n = g.links.has(d) ? at(g, d) : undefined;
        if (!n || n.surface !== 'asphalt') continue;
        if (g.join === d || n.join === d) continue; // already joined
        const beyondG = at(g, OPPOSITE[d]), beyondN = at(n, d);
        if (!g.join && straight(g, d) && beyondG?.surface === 'gravel') g.join = d;
        else if (!n.join && !n.wet && straight(n, d) && beyondN?.surface === 'asphalt') n.join = d;
        else {
          g.surface = 'asphalt';
          g.level = Math.max(1, g.level);
          paved = true;
          break;
        }
      }
      if (paved) break;
    }
    if (!paved) return;
  }
}

const SHAPES: Record<string, string> = {
  'roads-road-straight': 'straight', 'roads-road-bend': 'bend', 'roads-road-intersection': 'intersection',
  'roads-road-crossroad': 'crossroad', 'roads-road-end-round': 'end-round',
};

// The picture of a street cell: gravel or the kit's, junctions marked by level, or the join.
export function streetPiece(s: Street): { id: string; turn: number } {
  if (s.upgrade) {
    const { kind, turn } = s.upgrade;
    switch (kind) {
      case 'avenue': return { id: 'made-avenue', turn };
      case 'merge': return { id: 'made-avenue-merge', turn };
      case 'split': return { id: 'made-avenue-split', turn };
      case 'mini': return { id: 'made-mini-roundabout', turn };
      case 'roundabout': return { id: 'roads-road-roundabout', turn };
      case 'ramp': return { id: 'roads-road-slant-high', turn };
      case 'flyover': return { id: 'roads-road-straight', turn: 1 - turn };
      case 'divided': case 'arm': return { id: 'roads-road-straight', turn };
    }
  }
  if (s.join) return { id: 'made-gravel-join', turn: TURN_TOWARDS[s.join] };
  const { id, turn } = pieceFor(s.links);
  const shape = SHAPES[id]!;
  if (s.surface === 'gravel') return { id: `made-gravel-${shape}`, turn };
  if ((shape === 'crossroad' && s.links.size === 4) || shape === 'intersection') {
    if (s.level >= 2) return { id: `${id}-path`, turn }; // zebra crossings
    if (s.level >= 1) return { id: `${id}-line`, turn }; // stop lines
  }
  return { id, turn };
}
// The join's turn with its asphalt on this side (at turn 0 it's E; each turn moves a side S -> E -> N -> W).
const TURN_TOWARDS: Record<Dir, number> = { E: 0, N: 1, W: 2, S: 3 };

// Signs and lights on a paved street cell, by its level. Places are tiles; a cell's middle is +1.5.
function propsOf(s: Street, main: boolean): Prop[] {
  const x0 = s.cx * TILES, y0 = s.cy * TILES, mid = TILES / 2;
  const at = (u: number, v: number) => ({ x: x0 + mid + u * TILES, y: y0 + mid + v * TILES }); // u, v: road units from the middle
  const props: Prop[] = [];
  if (s.upgrade && !['avenue', 'merge', 'divided'].includes(s.upgrade.kind)) return [];
  const n = s.links.size;
  if (n >= 3) {
    // The corner with no road off it on either side, for the sign or light: one each side of a crossroads.
    const corners: [number, number, Dir, Dir][] = [[0.43, 0.43, 'S', 'E'], [-0.43, -0.43, 'N', 'W'], [0.43, -0.43, 'N', 'E'], [-0.43, 0.43, 'S', 'W']];
    if (s.level >= 3 && n === 4) {
      for (const [u, v] of corners.slice(0, 2)) props.push({ id: 'roads-traffic-light', turn: u > 0 ? 0 : 2, ...at(u, v) });
    } else if (s.level >= 1) {
      const [u, v] = corners.find(([, , a, b]) => !(s.links.has(a) && s.links.has(b))) ?? corners[0]!;
      props.push({ id: 'roads-road-sign-stop', turn: 1, ...at(u, v) }); // its red face to the viewer
    }
    return props;
  }
  // Street lights on straight stretches and bends: now and then from level 2, all along from 3 (and on main roads).
  const every = s.level >= 3 || (main && s.level >= 2) ? 1 : s.level >= 2 ? 2 : 0;
  if (n !== 2 || every === 0 || (s.cx + s.cy) % every !== 0) return props;
  const alongX = s.links.has('E') || s.links.has('W');
  const side = (s.cx + s.cy) % 4 < 2 ? 1 : -1; // which pavement, alternating down the street
  if (s.upgrade?.kind === 'divided') {
    return [-1, 1].map(side => ({ id: 'roads-light-curved',
      turn: LIGHT_TURN[alongX ? (side > 0 ? 'N' : 'S') : (side > 0 ? 'W' : 'E')],
      ...at(alongX ? 0 : side * 0.95, alongX ? side * 0.95 : 0) }));
  }
  const id = main ? 'roads-light-curved' : 'roads-light-square';
  if (s.links.has('N') !== s.links.has('S')) {
    // a bend: on its outer corner
    const u = s.links.has('E') ? -0.43 : 0.43, v = s.links.has('S') ? -0.43 : 0.43;
    props.push({ id, turn: LIGHT_TURN[u > 0 ? 'W' : 'E'], ...at(u, v) });
  } else if (alongX) props.push({ id, turn: LIGHT_TURN[side > 0 ? 'N' : 'S'], ...at(0, side * 0.45) });
  else props.push({ id, turn: LIGHT_TURN[side > 0 ? 'W' : 'E'], ...at(side * 0.45, 0) });
  return props;
}
// A light's turn to lean over the road towards this side. (Checked against the pictures.)
const LIGHT_TURN: Record<Dir, number> = { N: 0, W: 1, S: 2, E: 3 };
