// Put the 3D models of the cities where the app serves them from: client/public/art/models (docs/art.md).
//
// Usage:  node scripts/city-app-art.ts     when a design uses a new model; the kits have to be in assets/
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

const root = fileURLToPath(new URL('../', import.meta.url)), out = root + 'client/public/art/';
const wanted = new Map<string, string>();

const add = (kit: Kit, model: string, skin?: string) => {
  if (kit === 'made') return; // made in code
  const base = `${KITS[kit].folder}/Models/`, glb = `GLB format/${model}.glb`, bytes = fs.readFileSync(`${root}assets/${base}${glb}`);
  wanted.set(`models/${base}${glb}`, `${root}assets/${base}${glb}`);
  const { images = [] } = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8')) as { images?: { uri?: string }[] };
  for (const { uri } of images) if (uri) wanted.set(`models/${base}GLB format/${decodeURI(uri)}`, `${root}assets/${base}GLB format/${decodeURI(uri)}`);
  if (skin) wanted.set(`models/${base}Textures/${skin}.png`, `${root}assets/${base}Textures/${skin}.png`);
};
for (const pieces of Object.values(cityModels)) for (const p of pieces) add(p.kit, p.model, p.skin);
// And those of streets, yards and cars.
for (const kit of ['roads', 'suburban', 'commercial', 'industrial', 'cars'] as const) {
  const origins = JSON.parse(fs.readFileSync(`${out}kenney/${kit}/origins.json`, 'utf8')) as Record<string, unknown>;
  for (const model of new Set(Object.keys(origins).map(k => k.slice(kit.length + 1).replace(/-[th]\d$/, '')))) if (fs.existsSync(`${root}assets/${KITS[kit].folder}/Models/GLB format/${model}.glb`)) add(kit, model);
}

const missing = [...wanted.values()].filter(file => !fs.existsSync(file));
if (missing.length) throw new Error(`Nothing copied, these are missing: ${missing.slice(0, 5).join(', ')}`); // the app may be showing the old ones
fs.rmSync(out + 'models', { recursive: true, force: true }); // only ever made here
let size = 0;
for (const [to, file] of wanted) {
  fs.mkdirSync(path.dirname(out + to), { recursive: true });
  fs.copyFileSync(file, out + to);
  size += fs.statSync(file).size;
}
console.log(`${wanted.size} files, ${(size / 1048576).toFixed(1)} MB, in client/public/art/models`);
