// Put what the new cities need where the app serves it from (docs/art.md):
//
//   client/public/art/city     the building pictures of scripts/render-city-art.ts, and manifest.json
//   client/public/art/models   the 3D models those pictures were made from, for the live quarter turn
//
// Usage:  node scripts/city-app-art.ts     after scripts/render-city-art.ts, or when a design uses a new model
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './render/scale.ts';
import './render/districts.ts';
import './render/cityBuildings.ts';
import './render/stationModels.ts';
import './render/signalModels.ts';
import './render/starterModels.ts';
import './render/towerModels.ts';
import './render/oldStationModels.ts';
import { cityModels } from './render/cityModels.ts';
import { KITS, type Kit } from './render/scene.ts';

const root = fileURLToPath(new URL('../', import.meta.url)), from = root + 'assets/rendered/city/art/', out = root + 'client/public/art/';
const manifest = JSON.parse(fs.readFileSync(from + 'manifest.json', 'utf8')) as Record<string, unknown>, wanted = new Map<string, string>();
for (const id of Object.keys(manifest)) wanted.set(`city/${id}.webp`, `${from}${id}.webp`);

const add = (kit: Kit, model: string, skin?: string) => {
  if (kit === 'made') return; // made in code
  const base = `${KITS[kit].folder}/Models/`, glb = `GLB format/${model}.glb`, bytes = fs.readFileSync(`${root}assets/${base}${glb}`);
  wanted.set(`models/${base}${glb}`, `${root}assets/${base}${glb}`);
  const { images = [] } = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8')) as { images?: { uri?: string }[] };
  for (const { uri } of images) if (uri) wanted.set(`models/${base}GLB format/${decodeURI(uri)}`, `${root}assets/${base}GLB format/${decodeURI(uri)}`);
  if (skin) wanted.set(`models/${base}Textures/${skin}.png`, `${root}assets/${base}Textures/${skin}.png`);
};
for (const pieces of Object.values(cityModels)) for (const p of pieces) add(p.kit, p.model, p.skin);
// Streets, yards, cars and boats are drawn from the town's own pictures: a model for each of those.
for (const kit of ['roads', 'suburban', 'commercial', 'industrial', 'cars', 'ships'] as const) {
  const origins = JSON.parse(fs.readFileSync(`${out}kenney/${kit}/origins.json`, 'utf8')) as Record<string, unknown>;
  for (const model of new Set(Object.keys(origins).map(k => k.slice(kit.length + 1).replace(/-[th]\d$/, '')))) if (fs.existsSync(`${root}assets/${KITS[kit].folder}/Models/GLB format/${model}.glb`)) add(kit, model);
}

const missing = [...wanted.values(), from + 'roofs.json'].filter(file => !fs.existsSync(file));
if (missing.length) throw new Error(`Nothing copied, these are missing: ${missing.slice(0, 5).join(', ')}`); // the app may be showing the old ones
for (const part of ['city', 'models']) fs.rmSync(out + part, { recursive: true, force: true }); // only ever made here
let size = 0;
for (const [to, file] of wanted) {
  fs.mkdirSync(path.dirname(out + to), { recursive: true });
  fs.copyFileSync(file, out + to);
  size += fs.statSync(file).size;
}
fs.writeFileSync(out + 'city/manifest.json', JSON.stringify(manifest));
fs.copyFileSync(from + 'roofs.json', out + 'city/roofs.json'); // scripts/render-roofs.ts
console.log(`${wanted.size} files, ${(size / 1048576).toFixed(1)} MB, in client/public/art/{city,models}`);
