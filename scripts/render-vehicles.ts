// Draw every vehicle of the new cities (shared/vehicles.ts) on one sheet, straight into the page's
// art, then a review sheet of them by where they drive, by day and at night, as the app draws them.
//
//   client/public/art/kenney/vehicles/vehicles.{png,json}   the sheet, and where each row is
//   assets/rendered/vehicles/{day,night,turning}.png        for review (git-ignored)
//
// Usage: node scripts/render-vehicles.ts [--review]   (--review: only the review pictures)
//
// It needs a Chrome, as scripts/render-models.ts does; with python3 and Pillow the sheet is shrunk to 256 colours.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { VEHICLES, type VehicleSheet } from '../shared/vehicles.ts';
import { open } from './render/browser.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), OUT = ROOT + 'client/public/art/kenney/vehicles/', REVIEW = ROOT + 'assets/rendered/vehicles/';
const session = await open(ROOT);
try {
  const page = await session.browser.newPage({ viewport: { width: 1950, height: 1000 } });
  page.on('pageerror', (e) => { console.error('page:', e.message); process.exitCode = 1; });
  if (!process.argv.includes('--review')) {
    await page.goto(session.url('scripts/render/index.html'));
    await page.waitForFunction(() => (window as unknown as { renderReady?: boolean }).renderReady === true);
    const { png, rows } = await page.evaluate((kinds) => (window as unknown as { renderVehicles(k: unknown): Promise<{ png: string; rows: VehicleSheet }> }).renderVehicles(kinds), VEHICLES);
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(OUT + 'vehicles.png', Buffer.from(png.split(',')[1]!, 'base64'));
    fs.writeFileSync(OUT + 'vehicles.json', `{\n${Object.entries(rows).map(([id, r]) => `${JSON.stringify(id)}:${JSON.stringify(r)}`).join(',\n')}\n}\n`);
    try { execFileSync('python3', [ROOT + 'scripts/render/shrink.py', OUT + 'vehicles.png']); } catch { console.warn('no python3 with Pillow: the sheet stays at full size'); }
    console.log(`${Object.keys(rows).length} vehicles, ${Math.round(fs.statSync(OUT + 'vehicles.png').size / 1024)} kB`);
  }
  fs.mkdirSync(REVIEW, { recursive: true });
  for (const [name, query] of [['day', ''], ['night', '?night'], ['turning', '?turning']] as const) {
    await page.goto(session.url('scripts/render/vehicles.html' + query));
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true);
    await page.locator('#game').screenshot({ path: `${REVIEW}${name}.png` });
  }
  console.log('review pictures in assets/rendered/vehicles');
} finally { await session.close(); }
