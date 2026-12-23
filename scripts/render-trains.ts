// Draw the trains (docs/trains.md) straight into the page's art, then a review sheet of them.
//
//   client/public/art/trains/trains.json             where each car's frames are
//   client/public/art/trains/<age>{,-light}.png      its frames, and the light on its paint and windows
//   assets/rendered/trains/trains.png                for review (git-ignored)
//
// Usage: node scripts/render-trains.ts [--review]   (--review: only the review sheet)      It needs a Chrome, as scripts/render-people.ts does.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { TrainSheets } from '../shared/trains.ts';
import { open } from './render/browser.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), OUT = ROOT + 'assets/rendered/trains/', session = await open(ROOT);
try {
  const page = await session.browser.newPage({ viewport: { width: 2300, height: 1000 } });
  page.on('pageerror', e => { console.error('page:', e.message); process.exitCode = 1; });
  if (!process.argv.includes('--review')) {
    const ART = ROOT + 'client/public/art/trains/';
    await page.goto(session.url('scripts/render/trainSheet.html'));
    await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 90_000 });
    const { info, pictures } = await page.evaluate(() => (window as unknown as { sheets: { info: TrainSheets; pictures: { id: string; base: string; light: string }[] } }).sheets);
    fs.mkdirSync(ART, { recursive: true });
    fs.writeFileSync(ART + 'trains.json', JSON.stringify(info, (_, v: unknown) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v) + '\n');
    for (const { id, base, light } of pictures) for (const [name, png] of [[id, base], [id + '-light', light]] as const) fs.writeFileSync(`${ART}${name}.png`, Buffer.from(png.split(',')[1]!, 'base64'));
    try { execFileSync('python3', [ROOT + 'scripts/render/shrink.py', ...pictures.flatMap(({ id }) => [`${ART}${id}.png`, `${ART}${id}-light.png`])]); } catch { console.warn('no python3 with Pillow: the sheets stay at full size'); }
    for (const f of fs.readdirSync(ART)) console.log(f, Math.round(fs.statSync(ART + f).size / 1024) + ' kB');
  }
  await page.goto(session.url('scripts/render/trains.html'));
  await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 60_000 });
  fs.mkdirSync(OUT, { recursive: true });
  await page.locator('canvas').screenshot({ path: OUT + 'trains.png' });
  console.log('assets/rendered/trains/trains.png');
} finally { await session.close(); }
