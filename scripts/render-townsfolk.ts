// Draw the townspeople, the building crew and the porters (docs/characters.md): their sheets, straight into the page's art,
// then a review sheet of everybody.
//
//   client/public/art/cast/{townspeople,crew,guests,porters,fans,players,ballplayers,gridders,band,crowd}.{png,json}   every move, and where each frame is (shared/city/folk.ts)
//   assets/rendered/cast/townspeople.png                   for review (git-ignored)
//
// Usage: node scripts/render-townsfolk.ts [sheet ...] [--review]   (--review: only the review sheet)
//
// It needs a Chrome, as scripts/render-people.ts does; with python3 and Pillow the sheets are shrunk to about half.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FolkSheet } from '../shared/city/folk.ts';
import { open } from './render/browser.ts';

const asked = process.argv.slice(2).filter(a => !a.startsWith('-')), SHEETS = asked.length ? asked : ['townspeople', 'crew', 'guests', 'porters', 'fans', 'players', 'ballplayers', 'gridders', 'band', 'crowd']; // or only these
const ROOT = fileURLToPath(new URL('../', import.meta.url)), OUT = ROOT + 'client/public/art/cast/', session = await open(ROOT);
const newPage = async (path: string) => {
  const page = await session.browser.newPage({ viewport: { width: 1900, height: 1000 } });
  page.on('pageerror', e => { console.error('page:', e.message); process.exitCode = 1; });
  await page.goto(session.url(path));
  await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 60_000 });
  return page;
};
try {
  if (!process.argv.includes('--review')) {
    await Promise.all(SHEETS.map(async what => {
      const { picture, sheet, size } = await (await newPage('scripts/render/folkSheet.html')).evaluate(w => (window as unknown as { drawFolk(w: string): { picture: string; sheet: FolkSheet; size: [number, number] } }).drawFolk(w), what), file = OUT + what;
      fs.writeFileSync(file + '.png', Buffer.from(picture.split(',')[1]!, 'base64'));
      fs.writeFileSync(file + '.json', JSON.stringify(sheet) + '\n');
      try { execFileSync('python3', [ROOT + 'scripts/render/shrink.py', '--fine', file + '.png']); } catch { console.warn('no python3 with Pillow: the sheets stay at full size'); }
      console.log(`${what}: ${sheet.frames.length} frames, ${size.join(' x ')}, ${Math.round(fs.statSync(file + '.png').size / 1024)} kB`);
    }));
  }
  await (await newPage('scripts/render/townsfolk.html')).locator('canvas').screenshot({ path: ROOT + 'assets/rendered/cast/townspeople.png' });
  console.log('assets/rendered/cast/townspeople.png');
} finally { await session.close(); }
