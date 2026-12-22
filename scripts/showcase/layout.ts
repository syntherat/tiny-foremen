import { catalogue, type Design } from '../../shared/city/catalogue.ts';
import { pieceFor } from '../../shared/modernRoads.ts';
import type { Dir } from '../../shared/masterPlan.ts';

// A curated exhibition, independent of the real town planner. Each row faces its nearest street.
// Numbers reference the gallery in reading order, starting at zero.
export const exhibition = catalogue.slice(0, 81);
const blocks = [
  [[3,4,5],[0,1,2,3,0]], [[42,0,3],[43,4]], [[47],[]], [[54,57],[55,75]], [[62],[]],
  [[0,1,2,0,1,2],[4,3,5]], [[45,48],[75]], [[13,12],[15,14]], [[59],[57,51]], [[60,57],[58]],
  [[44,3],[]], [[9,10,11],[6,7,8]], [[18,12],[15,16]], [[19,17],[20]], [[61],[]],
  [[39,49],[52,51]], [[41],[6,36]], [[30,32,9],[12,11,10]], [[50,72],[75]], [[56,57],[48]],
  [[27],[]], [[25,72],[66]], [[63,36],[64,37]], [[34],[69]], [[29],[]],
  [[28,0],[6,0]], [[21,22],[23,75]], [[67,78],[26]], [[35],[6,0]], [[24,36],[75]],
  [[77],[75,0]], [[71],[]], [[65,36],[6]], [[70],[75]], [[68],[]],
  [[46],[75]], [[53],[48]], [[40],[7]], [[33],[6]], [[3,4],[10,11]],
  [[73,38],[30,8]], [[76],[79,7]], [[31,80],[6,7]], [[74],[36,8]], [[9,10,11],[4,5,3]],
];
export const columns = 5, width = columns * 10, depth = blocks.length / columns * 8;
export type Site = { x: number; z: number; name: string; turn: number; design?: Design };
export type Block = { x: number; z: number; sites: Site[] };
const random = (i: number) => Math.abs(Math.sin(i * 137.3) * 43758.5) % 1;

export function exhibit(): Block[] {
  return blocks.map((rows, i) => {
    const x = i % columns * 10, z = Math.floor(i / columns) * 8;
    const sites: Site[] = [];
    for (const [side, indices] of rows.entries()) {
      const designs = indices.map(n => exhibition[n]!);
      const space = 9 - designs.reduce((n, d) => n + d.width, 0);
      if (space < 0) throw Error('Oversized block ' + i);
      const gap = space / (designs.length + 1);
      let left = x + 0.5;
      for (const design of designs) {
        const { name, width: w, depth: d } = design;
        sites.push({ name, design, turn: side ? 0 : 2, x: left + gap + w / 2, z: z + (side ? 7.5 - d / 2 : 0.5 + d / 2) });
        left += w + gap;
      }
    }
    for (let a = 1; a <= 9; a++) for (let b = 1; b <= 7; b++) {
      const salt = 100 * i + a * 8 + b;
      if (random(salt) > 0.52 || sites.some(s => s.design && Math.abs(s.x - x - a) < s.design.width / 2 + 0.21
        && Math.abs(s.z - z - b) < s.design.depth / 2 + 0.21)) continue;
      sites.push({ x: x + a, z: z + b, turn: 0, name: random(salt + 47) > 0.48 ? 'tree' : 'shrub' });
    }
    for (let a = 0; a <= (x + 10 === width ? 10 : 9); a++) for (let b = 0; b <= (z + 8 === depth ? 8 : 7); b++) {
      const u = x + a, v = z + b;
      if (u % 10 && v % 8) continue;
      const links = new Set<Dir>();
      if (!(u % 10)) {
        if (v > 0) links.add('N');
        if (v < depth) links.add('S');
      }
      if (!(v % 8)) {
        if (u > 0) links.add('W');
        if (u < width) links.add('E');
      }
      const { id, turn } = pieceFor(links);
      const name = id.slice('roads-road-'.length) + (links.size > 2 ? '-path' : '');
      sites.push({ name, turn, x: u, z: v });
      if (name !== 'straight') continue;
      const offset = (n: number) => ({ x: u + (a % 10 ? 0 : n), z: v + (a % 10 ? n : 0) });
      const r = random(u * 82 + v);
      if (r < 0.28) sites.push({ name: r < 0.065 ? 'van' : 'sedan', turn: a % 10 ? 1 : 2, ...offset(0.17) });
      if ((a + b) % 4 === 2) sites.push({ name: 'lamp', turn: a % 10 ? 2 : 1, ...offset(-0.42) });
      if (r > 0.71) sites.push({ name: 'worker', turn, ...offset(0.42) });
    }
    return { x, z, sites };
  });
}
