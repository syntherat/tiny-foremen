// Copy how big each piece of the kits is on the ground (from `npm run render`, see docs/art.md, "The modern kits") into
// client/public/art/kenney/<kit>/origins.json, with each kit's licence: the page lays out plots with it.
//
//   node scripts/copy-rendered.ts
//
// Only the pieces listed below: the trucks, and all that the cities' plots use (shared/modernLooks.ts). Run it again after
// changing the list, or after rendering them again.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { allModernPictures } from '../shared/modernLooks.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FROM = path.join(ROOT, 'assets', 'rendered');
const OUT = path.join(ROOT, 'client', 'public', 'art', 'kenney');

// [kit folder in assets/ ('' for pieces made by scripts/render/made.ts), folder in
// client/public/art/kenney/, pieces (each in 4 turns)]
const buildings = allModernPictures();
const ofKit = (prefix: string) => buildings.filter((id) => id.startsWith(`${prefix}-`));
const KITS: [string, string, string[]][] = [
  ['kenney_car-kit', 'cars', [...new Set(['cars-van', 'cars-delivery', 'cars-delivery-flat', ...ofKit('cars')])]], // the outside road's trucks, the farms' tractor
  ['kenney_city-kit-suburban', 'suburban', ofKit('suburban')],
  ['kenney_city-kit-commercial', 'commercial', ofKit('commercial')],
  ['kenney_city-kit-industrial', 'industrial', ofKit('industrial')],
  ['', 'made', ofKit('made')],
  ['kenney_city-kit-roads', 'roads', ofKit('roads')],
];
const TURNS = ['', '-t1', '-t2', '-t3'];

type Origin = { width: number; height: number; originX: number; originY: number; base?: number[] };
const meta = JSON.parse(fs.readFileSync(path.join(FROM, 'parts.json'), 'utf8')) as Record<string, Origin>;
for (const [kit, folder, names] of KITS) {
  const out = path.join(OUT, folder);
  fs.mkdirSync(out, { recursive: true });
  if (kit) fs.copyFileSync(path.join(ROOT, 'assets', kit, 'License.txt'), path.join(out, 'License.txt'));
  const origins: Record<string, Origin> = {};
  for (const name of names) {
    for (const turn of TURNS) {
      const id = `${name}${turn}`;
      if (!meta[id]) throw new Error(`${id} is not rendered: run npm run render first`);
      const { width, height, originX, originY, base } = meta[id];
      origins[id] = { width, height, originX, originY, ...(base ? { base } : {}) };
    }
  }
  fs.writeFileSync(path.join(out, 'origins.json'), `{\n${Object.entries(origins).map(([id, o]) => `${JSON.stringify(id)}:${JSON.stringify(o)}`).join(',\n')}\n}\n`);
  console.log(`${folder}: ${names.length * TURNS.length} footprints`);
}
