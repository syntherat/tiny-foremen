// Ferry routes: the walk to the shore, the sailing, and the walk on. No docks or road edits yet.
import { CELL, OPEN, type CityPlan } from '../../../shared/city/cityPlan.ts';
import { neighbours } from '../../../shared/city/planGrid.ts';
import { walks } from '../../../shared/city/selection.ts';
import { cells } from '../../../shared/city/siteFit.ts';
import type { Terrain } from '../../../shared/terrain.ts';

export { neighbours };
export type Crossing = { island: number; from: number; to: number; approach: number[]; water: number[]; exit: number[] };

// blocked: tiles a route must keep off (a harbour, buildings).
export function crossings(p: CityPlan, t: Terrain, home: number, blocked?: (tile: number, cell: number) => boolean) {
  if (!p.ferried.length) return [];
  const width = t.width, n = width*t.height;
  const tileCell = (i: number) => Math.floor(i/width/CELL)*p.cols + Math.floor(i%width/CELL);
  const dry = new Uint8Array(n), wet = new Uint8Array(n);
  const plots = new Set(p.plots.flatMap(l => cells(l.rect, p.cols)));
  for (let y=0; y<p.rows*CELL; y++) for (let x=0; x<p.cols*CELL; x++) {
    const i = y*width+x, j = tileCell(i);
    if (p.rail[j] || p.open[j] === OPEN.reserved || blocked?.(i,j)) continue;
    if (t.isWater(x,y)) {
      if (!p.road[j]) wet[i] = 1;
    } else if (!t.isHill(x,y) && !plots.has(j)) dry[i] = 1;
  }
  const local = walks(p, home);
  // Search the largest street component first. Smaller fragments are considered
  // only if no verified beach connects the larger network to home.
  const size = new Int32Array(p.road.length);
  p.road.forEach((r,i) => {
    if (!r || size[i] || !p.ferried.includes(p.isle[i]!)) return;
    const component = [i];
    size[i] = -1;
    for (let k=0;k<component.length;k++) for (const j of neighbours(component[k]!,p.cols,p.road.length)) {
      if (!p.road[j] || size[j]) continue;
      size[j] = -1;
      component.push(j);
    }
    for (const j of component) size[j] = component.length;
  });
  const parent = new Int32Array(n).fill(-1), queue: number[] = [];
  const seeds = new Map<number,number[]>();
  p.road.forEach((r,j) => {
    if (!r || (local[j]! < 0 && !size[j])) return;
    const i = (Math.floor(j/p.cols)*CELL+1)*width + j%p.cols*CELL+1;
    if (!dry[i]) return;
    const priority = local[j]! >= 0 ? Infinity : size[j]!;
    if (!seeds.has(priority)) seeds.set(priority,[]);
    seeds.get(priority)!.push(i);
  });
  const shore = new Map<number,number>();
  for (const priority of [...seeds.keys()].sort((a,b) => b-a)) {
    queue.length = 0;
    for (const i of seeds.get(priority)!) if (parent[i] === -1) {
      parent[i] = i;
      queue.push(i);
    }
    for (let k=0;k<queue.length;k++) {
      const i = queue[k]!;
      for (const j of neighbours(i,width,n)) {
        if (wet[j] && !shore.has(j)) shore.set(j,i);
        if (!dry[j] || parent[j] !== -1 || p.isle[tileCell(j)] !== p.isle[tileCell(i)]) continue;
        parent[j] = i;
        queue.push(j);
      }
    }
  }
  function trace(i: number) {
    const path = [i];
    while (parent[i] !== i) { i = parent[i]!; path.push(i); }
    return path;
  }
  const landing = new Map<number,number[]>();
  queue.length = 0;
  for (const [i,j] of shore) {
    const path = trace(j);
    landing.set(i,path);
    if (local[tileCell(path.at(-1)!)]! >= 0) { parent[i] = i; queue.push(i); }
  }
  const found = new Map<number,Crossing>();
  for (let k=0;k<queue.length;k++) {
    const i = queue[k]!, exit = landing.get(i);
    if (exit) {
      const to = tileCell(exit.at(-1)!), island = p.isle[to]!;
      if (p.ferried.includes(island) && (!found.has(island) || size[to]! > size[found.get(island)!.to]!)) {
        const water = trace(i).reverse(), approach = landing.get(water[0]!)!.slice().reverse();
        found.set(island,{ island, from: tileCell(approach[0]!), to, approach, water, exit });
      }
    }
    for (const j of neighbours(i,width,n)) if (wet[j] && parent[j] === -1) {
      parent[j] = i;
      queue.push(j);
    }
  }
  return [...found.values()];
}

// Road distances in cells, including only the ferry paths actually found.
export function travel(p: CityPlan, start: number, links: Crossing[]) {
  const d = walks(p,start);
  // Two passes allow a trip from an island via home to an earlier island.
  for (const link of [...links, ...links]) {
    const cost = Math.ceil((link.approach.length + link.water.length + link.exit.length - 1)/CELL);
    for (const [a,b] of [[link.from,link.to],[link.to,link.from]] as const) {
      if (d[a]! < 0 || d[b]! >= 0) continue;
      walks(p,b).forEach((v,i) => { if (v >= 0) d[i] = d[a]! + cost + v; });
    }
  }
  return d;
}
