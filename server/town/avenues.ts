// Level 4 upgrades are earned once. Rank crossings by the main branches and
// destinations they serve, with variation fixed by the world and the site.
import { CELL, cellMiddle, cellOf, planOf, ROAD, type MasterPlan } from '../../shared/masterPlan.ts';
import { streetsOf, type Street } from '../../shared/modernRoads.ts';
import { noise } from '../../shared/noise.ts';
import { terrainOf } from '../../shared/terrain.ts';
import { yardsOf, type Point, type RoadUpgrade, type TownMap, type Way } from '../../shared/town.ts';

const key = (x: number, y: number) => `${x},${y}`;
const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const cellKey = (p: Point) => key(cellOf(p).x, cellOf(p).y);

function crossings(map: TownMap, plan: MasterPlan, streets: Map<string, Street>) {
  const destinations = map.paths.flatMap(w => w.points.length ? [cellOf(w.points.at(-1)!)] : []);
  const main = (x: number, y: number) => plan.road[y * plan.cols + x] === ROAD.main;
  const sites = [];
  for (const s of streets.values()) {
    const { cx: x, cy: y } = s;
    if (s.level < 4 || s.wet || s.links.size !== 4 || !main(x, y)) continue;
    const branches = sides.filter(([dx, dy]) => main(x + dx, y + dy)).length;
    if (branches < 2) continue;
    const served = destinations.filter(p => Math.abs(p.x - x) + Math.abs(p.y - y) <= 5).length;
    const score = branches + Math.min(12, served) / 6 + noise(x, y, map.world.seed);
    if (score >= 3) sites.push({ x, y, score });
  }
  return sites.sort((a, b) => b.score - a.score || a.y - b.y || a.x - b.x);
}

// Keep future plots and streets free too. Extra carriageways and the outer
// corners of a roundabout can only occupy unused, dry land.
function openGround(map: TownMap, plan: MasterPlan, streets: Map<string, Street>) {
  const terrain = terrainOf(map);
  const reserved = new Set(streets.keys());
  const plots = [...plan.plots.map(p => p.rect), ...map.buildings.map(b => b.rect), ...map.structures.map(s => s.rect),
    ...yardsOf(map).map(y => y.rect), ...map.cleared];
  if (map.depot) plots.push(map.depot.rect);
  if (plan.harbour) plots.push(plan.harbour.rect);
  for (const r of plots) {
    for (let y = Math.floor(r.y / CELL); y * CELL < r.y + r.h; y++) {
      for (let x = Math.floor(r.x / CELL); x * CELL < r.x + r.w; x++) reserved.add(key(x, y));
    }
  }
  for (const w of map.paths) for (const p of w.points) reserved.add(cellKey(p));
  return (x: number, y: number) => {
    if (reserved.has(key(x, y)) || x < 0 || y < 0 || x >= plan.cols || y >= plan.rows || plan.road[y * plan.cols + x]) return false;
    for (let i = x * CELL; i < (x + 1) * CELL; i++) for (let j = y * CELL; j < (y + 1) * CELL; j++) {
      if (terrain.isWater(i, j) || terrain.isHill(i, j)) return false;
    }
    return true;
  };
}

const axes = [[1, 0], [0, 1]] as const;
const along = (x: number, y: number, dx: number, dy: number, n: number) => key(x + n * dx, y + n * dy);

// Only called on opening, growth or a district level change. Never replace a
// choice because a different site has since become busier.
export function withAvenues(map: TownMap, master?: MasterPlan): TownMap {
  if (!map.world.modern || !Object.values(map.levels?.districts ?? {}).includes(4)) return map;
  const terrain = terrainOf(map);
  const plan = master ?? planOf(map, terrain);
  const wet = (x: number, y: number) => terrain.isWater(x, y);
  let streets = streetsOf(map, plan, wet);
  const upgrades = { ...map.streetUpgrades };
  const access = new Set(map.roads.filter(w => w.connector !== undefined).flatMap(w => w.points.map(cellKey)));
  const paths = new Set(map.paths.flatMap(w => w.points.map(cellKey)));
  const outside = new Set(plan.outside.map(c => key(c.x, c.y)));
  const open = openGround(map, plan, streets);
  const district = (x: number, y: number) => plan.district[y * plan.cols + x];
  const road = (x: number, y: number) => plan.road[y * plan.cols + x];
  const available = (k: string) => {
    const s = streets.get(k);
    return s && !upgrades[k] && !s.wet && !s.join && s.level === 4;
  };
  // Leave future side streets free to connect without removing an upgrade.
  const straight = (k: string, dx: number, dy: number) => {
    const s = streets.get(k);
    return available(k) && s && s.links.size === 2 && s.links.has(dx ? 'E' : 'N') && s.links.has(dx ? 'W' : 'S')
      && !road(s.cx - dy, s.cy - dx) && !road(s.cx + dy, s.cy + dx);
  };
  const special = (x: number, y: number) => {
    for (let i = x - 3; i <= x + 3; i++) for (let j = y - 3; j <= y + 3; j++) {
      const kind = upgrades[key(i, j)]?.kind;
      if (kind === 'mini' || kind === 'roundabout' || kind === 'flyover') return true;
    }
    return false;
  };

  for (const { x, y, score } of crossings(map, plan, streets)) {
    const centre = key(x, y);
    if (district(x, y)! < 0 || !available(centre) || special(x, y) || outside.has(centre)) continue;
    const arms = sides.map(([dx, dy]) => key(x + dx, y + dy));
    if (arms.some(k => !streets.has(k) || streets.get(k)!.wet || streets.get(k)!.surface !== 'asphalt')) continue;
    // Separate the busiest through routes. A short cross street ending at
    // the junction isn't a through route.
    if (score >= 3.6 && !access.has(centre) && !paths.has(centre) && arms.every(k => streets.get(k)!.links.size >= 2)) {
      for (const [dx, dy] of axes) {
        const ramps = [-1, 1].map(n => along(x, y, dx, dy, n));
        if (![-1, 1].every(n => district(x + n * dx, y + n * dy) === district(x, y))) continue;
        if (!ramps.every(k => straight(k, dx, dy) && !paths.has(k) && !access.has(k) && !outside.has(k))) continue;
        if (![-1, 1].every(n => road(x + dx * n, y + dy * n) === ROAD.main)) continue;
        const link = connection(x, y, dx, dy, plan, streets, upgrades, wet);
        if (!link) continue;
        if (link.points.length) {
          for (const p of link.points) access.add(cellKey(p));
          map = { ...map, roads: [...map.roads, link] };
          streets = streetsOf(map, plan, wet);
        }
        upgrades[centre] = { kind: 'flyover', turn: dy };
        upgrades[ramps[0]!] = { kind: 'ramp', turn: dx ? 0 : 3 };
        upgrades[ramps[1]!] = { kind: 'ramp', turn: dx ? 2 : 1 };
        break;
      }
    }
    if (upgrades[centre]) continue;
    const full = sides.every(([dx, dy]) => district(x + dx, y + dy) === district(x, y) && straight(key(x + dx, y + dy), dx, dy))
      && [-1, 1].every(i => [-1, 1].every(j => open(x + i, y + j)));
    upgrades[centre] = { kind: full ? 'roundabout' : 'mini', turn: 0 };
    if (full) for (const k of arms) upgrades[k] = { kind: 'arm', turn: 0 };
  }

  // Maximal uninterrupted runs. The outer cells always return to ordinary
  // asphalt. Inside them, use paired kit roads wherever both verges are free.
  for (const [dx, dy] of axes) {
    const eligible = (x: number, y: number) => road(x, y) === ROAD.main && straight(key(x, y), dx, dy);
    for (const { cx: x, cy: y } of streets.values()) {
      const id = district(x, y)!;
      if (id < 0 || !eligible(x, y) || (district(x - dx, y - dy) === id && eligible(x - dx, y - dy))) continue;
      const run: string[] = [], free: boolean[] = [];
      for (let i = x, j = y; district(i, j) === id && eligible(i, j); i += dx, j += dy) {
        run.push(key(i, j));
        free.push(open(i + dy, j + dx) && open(i - dy, j - dx) && !paths.has(key(i, j)));
      }
      if (run.length < 3) continue;
      const forward = dx ? 0 : 3, back = dx ? 2 : 1;
      run.forEach((k, i) => {
        upgrades[k] = i === 0 || i === run.length - 1
          ? { kind: 'merge', turn: i === 0 ? forward : back } : { kind: 'avenue', turn: dy };
      });
      for (let i = 1; i < run.length - 1; i++) {
        if (!free[i]) continue;
        const start = i;
        while (i + 1 < run.length - 1 && free[i + 1]) i++;
        if (i - start < 2) continue;
        upgrades[run[start]!] = { kind: 'split', turn: forward };
        upgrades[run[i]!] = { kind: 'split', turn: back };
        for (let j = start + 1; j < i; j++) upgrades[run[j]!] = { kind: 'divided', turn: dy };
      }
    }
  }
  return Object.keys(upgrades).length === Object.keys(map.streetUpgrades ?? {}).length ? map : { ...map, streetUpgrades: upgrades };
}

// A short route from beyond either ramp to the lower street, avoiding the
// crossing itself. Only finish missing links on dry streets in the same district.
function connection(x: number, y: number, dx: number, dy: number, plan: MasterPlan, streets: Map<string, Street>,
  upgrades: Record<string, RoadUpgrade>, wet: (x: number, y: number) => boolean): Way | undefined {
  const district = plan.district[y * plan.cols + x]!;
  const seen = new Set([-1, 0, 1].map(n => along(x, y, dx, dy, n)));
  const queue = [-1, 1].map(n => [{ x: x + 2 * n * dx, y: y + 2 * n * dy }]);
  for (const path of queue) {
    const p = path.at(-1)!, k = key(p.x, p.y), index = p.y * plan.cols + p.x;
    const middle = cellMiddle(p);
    if (p.x < 0 || p.y < 0 || p.x >= plan.cols || p.y >= plan.rows) continue;
    if (seen.has(k) || upgrades[k] || !plan.road[index] || plan.district[index] !== district || wet(middle.x, middle.y)) continue;
    seen.add(k);
    if (Math.abs(p.x - x) === dy && Math.abs(p.y - y) === dx) {
      const points = [cellMiddle(path[0]!)];
      let missing = false;
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1]!, b = path[i]!;
        const dir = a.x < b.x ? 'E' : a.x > b.x ? 'W' : a.y < b.y ? 'S' : 'N';
        if (!streets.get(key(a.x, a.y))?.links.has(dir)) missing = true;
        for (let j = 0; j < CELL; j++) {
          const last = points.at(-1)!;
          const next = { x: last.x + b.x - a.x, y: last.y + b.y - a.y };
          if (wet(next.x, next.y)) return undefined;
          points.push(next);
        }
      }
      return { points: missing ? points : [], connector: district };
    }
    if (path.length < 10) for (const [u, v] of sides) queue.push([...path, { x: p.x + u, y: p.y + v }]);
  }
}
