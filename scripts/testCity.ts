// A fictional workload, isolated from repositories, town files and persistence.
import { modernWorld } from '../shared/worldShape.ts';
import { Terrain } from '../shared/terrain.ts';
import { cityPlan, CITY_GROW } from '../shared/city/cityPlan.ts';
import { original117 } from '../shared/city/catalogue.ts';
import { Placement, type Request } from '../shared/city/placement.ts';
import { develop, start, type Building } from '../shared/city/development.ts';
import type { DevelopmentLevel } from '../shared/city/designRules.ts';

export function testCity(seed = 88) {
  const mw = modernWorld(seed, CITY_GROW);
  const terrain = new Terrain(mw.world, mw.width, mw.height);
  const plan = cityPlan(mw.world, terrain);
  const city = new Placement(plan, { dominant: 'traditional', complement: 'contemporary' }, original117);
  const buildings: Building[] = [], missing: string[] = [];
  const add = (r: Request) => {
    const b = start(city, r);
    if (b) buildings.push(b);
    else missing.push(r.id);
    return b;
  };
  const folders: [string, number, number][] = [
    ['', 8, 125], ['src', 48, 310], ['tests', 32, 46], ['docs', 27, 17], ['scripts', 11, 10],
    ['data', 15, 135], ['config', 6, 0], ['client', 42, 52], ['server', 81, 13],
    ['shared', 14, 0], ['assets', 28, 0],
  ];
  for (const [path, files] of folders) add({ id: path || 'Project root', folder: { path, files }, level: 0 });
  for (const [path, , edits] of folders) {
    const b = buildings.find(b => 'folder' in b.request && b.request.folder.path === path);
    if (b) develop(city, b, edits);
  }
  const sample: [string, number, DevelopmentLevel][] = [
    ['Hospital', 1, 2], ['University', 1, 3], ['Stadium', 1, 3], ['Skyscraper', 1, 3],
    ['Factory', 2, 2], ['Warehouse', 2, 1], ['Industrial campus', 1, 3],
    ['Church', 1, 1], ['Motel', 1, 1], ['Shop', 5, 1], ['Restaurant', 3, 1],
    ['School', 3, 1], ['Hotel', 1, 2], ['Police station', 1, 1], ['Fire station', 1, 1],
    ['Barn', 4, 1], ['Silo', 3, 2], ['Greenhouse', 3, 1], ['Farmhouse', 5, 1],
    ['Apartments', 12, 2], ['Villa', 14, 2], ['House', 56, 0],
  ];
  for (const [kind, count, level] of sample) {
    for (let i = 1; i <= count; i++) add({ id: kind + ' ' + i, kind, level });
  }
  return { city, buildings, missing, terrain };
}
