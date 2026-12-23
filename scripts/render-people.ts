// Draw the twelve characters' sheets (docs/characters.md), straight into the page's art, then pictures of them for review.
//
//   client/public/art/cast/<name>.{png,json}   every move, and where each frame is (shared/city/people.ts)
//   assets/rendered/cast/{moves,turns}.png      for review (git-ignored)
//
// Usage: node scripts/render-people.ts [--review] [name ...]   (--review: only the review pictures)
//
// It needs a Chrome, as scripts/render-models.ts does; with python3 and Pillow the sheets are shrunk to 256 colours.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PEOPLE, type Sheet } from '../shared/city/people.ts';
import { open } from './render/browser.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), OUT = ROOT + 'client/public/art/cast/', REVIEW = ROOT + 'assets/rendered/cast/';
const asked = process.argv.slice(2).filter(a => a !== '--review'), names = PEOPLE.filter(n => !asked.length || asked.includes(n));
const session = await open(ROOT);
try {
  const newPage = async (path: string) => {
    const page = await session.browser.newPage({ viewport: { width: 1700, height: 1000 } });
    page.on('pageerror', (e) => { console.error('page:', e.message); process.exitCode = 1; });
    await page.goto(session.url(path));
    await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 60_000 });
    return page;
  };
  if (!process.argv.includes('--review')) {
    fs.mkdirSync(OUT, { recursive: true });
    const todo = [...names];
    await Promise.all([0, 1, 2].map(async () => {
      const page = await newPage('scripts/render/castSheet.html');
      for (let name = todo.shift(); name; name = todo.shift()) {
        const { picture, sheet, size } = await page.evaluate((n) => (window as unknown as { drawSheet(n: string): { picture: string; sheet: Sheet; size: [number, number] } }).drawSheet(n), name);
        const bytes = Buffer.from(picture.split(',')[1]!, 'base64');
        fs.writeFileSync(`${OUT}${name}.png`, bytes);
        fs.writeFileSync(`${OUT}${name}.json`, JSON.stringify(sheet) + '\n');
        console.log(`${name}: ${sheet.frames.length} frames, ${size.join(' x ')}, ${Math.round(bytes.length / 1024)} kB`);
      }
    }));
    try { execFileSync('python3', [ROOT + 'scripts/render/shrink.py', ...names.map(n => `${OUT}${n}.png`)]); } catch { console.warn('no python3 with Pillow: the sheets stay at full size'); }
    console.log(`all: ${Math.round(names.reduce((n, name) => n + fs.statSync(`${OUT}${name}.png`).size, 0) / 1024)} kB`);
  }
  fs.mkdirSync(REVIEW, { recursive: true });
  const page = await newPage('scripts/render/castReview.html');
  for (const id of ['moves', 'turns']) await page.locator('#' + id).screenshot({ path: `${REVIEW}${id}.png` });
  console.log('review pictures in assets/rendered/cast');
} finally { await session.close(); }
