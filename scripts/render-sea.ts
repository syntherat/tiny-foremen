// Draw the review sheets of the ferries, ships and road bridges (docs/sea.md): assets/rendered/sea/, git-ignored.
//
// Usage: node scripts/render-sea.ts      It needs a Chrome, as scripts/render-people.ts does.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { open } from './render/browser.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), OUT = ROOT + 'assets/rendered/sea/', session = await open(ROOT);
try {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, query] of [['ships', ''], ['bridges', '?bridges']] as const) {
    const page = await session.browser.newPage({ viewport: { width: 2000, height: 1660 } });
    page.on('pageerror', e => { console.error('page:', e.message); process.exitCode = 1; });
    await page.goto(session.url('scripts/render/seaSheet.html') + query);
    await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 25_000 });
    await page.locator('canvas').screenshot({ path: `${OUT}${name}.png` });
    await page.close();
    console.log(`assets/rendered/sea/${name}.png`);
  }
} finally { await session.close(); }
