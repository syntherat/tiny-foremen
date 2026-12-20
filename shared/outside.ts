// The way out of a modern town (see docs/workers.md, "The outside road's trucks"): the route a truck drives
// from the depot to the edge of the map, for web research and installs.
//
//   the depot's gate -> its driveway (the depot's path) -> the streets -> the outside road
//   -> over its bridge -> past the edge of the map (BEYOND tiles), where it's out of sight
//
// The truck drives it out, waits out there while the job runs, and drives it back.

import { BEYOND } from './modernBridges.ts';
import { depotStep, type Point, type TownMap } from './town.ts';

// Tiles one step apart, from the depot's gate to past the map's edge; [] with no depot or road out.
export function truckRoute(map: TownMap): Point[] {
  const { depot, outside } = map;
  if (!depot || !outside || outside.length < 2) return [];
  const key = (p: Point) => `${p.x},${p.y}`;
  const step = depotStep(depot);
  const drive = map.paths.find((w) => key(w.points[0]!) === key(step));
  if (!drive) return [];
  const route = [depot.gate, ...drive.points];

  // Then along the roads, breadth first, to where the outside road leaves the streets.
  const road = new Set(map.roads.flatMap((w) => w.points).map(key));
  const from = route.at(-1)!, goal = key(outside[0]!);
  const back = new Map<string, string | null>([[key(from), null]]);
  const queue = [from];
  for (let head = 0; head < queue.length && !back.has(goal); head++) {
    const p = queue[head]!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const q = { x: p.x + dx, y: p.y + dy };
      if (!road.has(key(q)) || back.has(key(q))) continue;
      back.set(key(q), key(p));
      queue.push(q);
    }
  }
  if (!back.has(goal)) return [];
  const streets: Point[] = [];
  for (let k: string | null = goal; k !== null; k = back.get(k)!) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    streets.push({ x, y });
  }
  streets.reverse();
  route.push(...streets.slice(1), ...outside.slice(1));
  const dir = { x: outside[1]!.x - outside[0]!.x, y: outside[1]!.y - outside[0]!.y }, end = outside.at(-1)!;
  for (let k = 1; k <= BEYOND; k++) route.push({ x: end.x + dir.x * k, y: end.y + dir.y * k });
  return route;
}

// How far along the route the map's edge is (the truck fades out after it).
export function edgeOf(route: Point[], map: { width: number; height: number }): number {
  const i = route.findIndex((p) => p.x < 0 || p.y < 0 || p.x >= map.width || p.y >= map.height);
  return i < 0 ? route.length - 1 : i;
}
