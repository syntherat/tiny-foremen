// Copy the rendered pictures the town uses (from `npm run render`, see docs/art.md, "The modern
// kits") into client/public/art/kenney/, with each kit's licence, the pictures' ground origins
// and footprints (origins.json), and their windows (windows.json, for the lights at night).
//
//   node scripts/copy-rendered.ts
//
// Only the pictures listed below are copied: the trucks, and every picture a modern town's
// buildings use (shared/modernLooks.ts). Run it again after changing the list, or after
// rendering them again. With python3 and Pillow, the copies are shrunk to 256 colours
// (scripts/render/shrink.py), about 7 times smaller; without, they're copied as they are.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { allModernPictures } from '../shared/modernLooks.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FROM = path.join(ROOT, 'assets', 'rendered');
const OUT = path.join(ROOT, 'client', 'public', 'art', 'kenney');

// [kit folder in assets/ ('' for pieces made by scripts/render/made.ts), folder in
// client/public/art/kenney/, rendered pictures (each in 4 turns)]
const buildings = allModernPictures();
const ofKit = (prefix: string) => buildings.filter((id) => id.startsWith(`${prefix}-`));
const KITS: [string, string, string[]][] = [
  ['kenney_car-kit', 'cars', [...new Set(['cars-van', 'cars-delivery', 'cars-delivery-flat', ...ofKit('cars')])]], // the outside road's trucks, the farms' tractor
  ['kenney_city-kit-suburban', 'suburban', ofKit('suburban')],
  ['kenney_city-kit-commercial', 'commercial', ofKit('commercial')],
  ['kenney_city-kit-industrial', 'industrial', ofKit('industrial')],
  ['', 'made', ofKit('made')],
  ['kenney_city-kit-roads', 'roads', ofKit('roads')],
  ['kenney_watercraft-kit', 'ships', ofKit('ships')], // a modern harbour's ships
];
const shrinks = (() => {
  try {
    execFileSync('python3', ['-c', 'import PIL'], { stdio: 'ignore' });
    return true;
  } catch {
    console.warn('no python3 with Pillow: copying the pictures at full size');
    return false;
  }
})();
const TURNS = ['', '-t1', '-t2', '-t3'];
const HALVES = ['-h0', '-h1', '-h2', '-h3']; // ships: the eighths between the turns, for sailing any way

type Origin = { width: number; height: number; originX: number; originY: number; base?: number[] };
const meta = JSON.parse(fs.readFileSync(path.join(FROM, 'parts.json'), 'utf8')) as Record<string, Origin & { windows?: number[][] }>;
for (const [kit, folder, names] of KITS) {
  const out = path.join(OUT, folder);
  fs.mkdirSync(out, { recursive: true });
  if (kit) fs.copyFileSync(path.join(ROOT, 'assets', kit, 'License.txt'), path.join(out, 'License.txt'));
  const copied: string[] = [];
  const origins: Record<string, Origin> = {};
  const windows: string[] = []; // a line each, so the file stays small and its changes readable
  for (const name of names) {
    for (const turn of folder === 'ships' ? [...TURNS, ...HALVES] : TURNS) {
      const id = `${name}${turn}`;
      if (!meta[id]) throw new Error(`${id} is not rendered: run npm run render first`);
      fs.copyFileSync(path.join(FROM, 'parts', `${id}.png`), path.join(out, `${id}.png`));
      copied.push(path.join(out, `${id}.png`));
      const { windows: panes = [], ...origin } = meta[id];
      origins[id] = origin;
      if (panes.length > 0) windows.push(`${JSON.stringify(id)}:${JSON.stringify(panes)}`);
    }
  }
  if (shrinks) execFileSync('python3', [path.join(ROOT, 'scripts', 'render', 'shrink.py'), ...copied]);
  fs.writeFileSync(path.join(out, 'origins.json'), `{\n${Object.entries(origins).map(([id, o]) => `${JSON.stringify(id)}:${JSON.stringify(o)}`).join(',\n')}\n}\n`);
  if (windows.length > 0) fs.writeFileSync(path.join(out, 'windows.json'), `{\n${windows.join(',\n')}\n}\n`);
  console.log(`${folder}: ${names.length * TURNS.length} pictures`);
}
