// Write down how long every car of the trains is (docs/trains.md), then draw a review sheet of them.
//
//   client/public/art/trains/trains.json   the different cars of each train, and in which order they come
//   assets/rendered/trains/trains.png      for review (git-ignored)
//
// Usage: node scripts/render-trains.ts      It needs a Chrome, as scripts/render-people.ts does.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { TrainSheets } from '../shared/trains.ts';
import { open } from './render/browser.ts';
import { TILES_PER_UNIT } from './render/scene.ts';
import { GAP, TRAINS } from './render/trainModels.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), OUT = ROOT + 'assets/rendered/trains/', rounded = (n: number) => Math.round(n * TILES_PER_UNIT * 1000) / 1000;
const sheets: TrainSheets = Object.fromEntries(TRAINS.map(t => {
  const kinds = [...new Set(t.cars.map(c => c.kind))];
  return [t.name.toLowerCase().replaceAll(' ', '-'), { gap: rounded(GAP), rows: kinds.map(k => ({ long: rounded(t.cars.find(c => c.kind === k)!.long) })), cars: t.cars.map(c => ({ row: kinds.indexOf(c.kind), ...(c.back ? { back: true } : {}) })) }];
}));
fs.writeFileSync(ROOT + 'client/public/art/trains/trains.json', JSON.stringify(sheets) + '\n');
const session = await open(ROOT);
try {
  const page = await session.browser.newPage({ viewport: { width: 2300, height: 1000 } });
  page.on('pageerror', e => { console.error('page:', e.message); process.exitCode = 1; });
  await page.goto(session.url('scripts/render/trains.html'));
  await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 60_000 });
  fs.mkdirSync(OUT, { recursive: true });
  await page.locator('canvas').screenshot({ path: OUT + 'trains.png' });
  console.log('assets/rendered/trains/trains.png');
} finally { await session.close(); }
