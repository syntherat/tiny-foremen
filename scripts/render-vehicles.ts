// Measure every vehicle of the cities (shared/vehicles.ts) from its 3D model: how long and wide it is in each of its
// paints, and where its lamps are, into client/public/art/kenney/vehicles/vehicles.json. Run it after changing a vehicle.
//
// Usage: node scripts/render-vehicles.ts     It needs a Chrome, as scripts/render-models.ts does.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { VEHICLES, type VehicleSheet } from '../shared/vehicles.ts';
import { open } from './render/browser.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), OUT = ROOT + 'client/public/art/kenney/vehicles/';
const session = await open(ROOT);
try {
  const page = await session.browser.newPage();
  page.on('pageerror', (e) => { console.error('page:', e.message); process.exitCode = 1; });
  await page.goto(session.url('scripts/render/index.html'));
  await page.waitForFunction(() => (window as unknown as { renderReady?: boolean }).renderReady === true);
  const rows = await page.evaluate((kinds) => (window as unknown as { vehicleSizes(k: unknown): Promise<VehicleSheet> }).vehicleSizes(kinds), VEHICLES);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(OUT + 'vehicles.json', `{\n${Object.entries(rows).map(([id, r]) => `${JSON.stringify(id)}:${JSON.stringify(r)}`).join(',\n')}\n}\n`);
  console.log(`${Object.keys(rows).length} vehicles`);
} finally { await session.close(); }
