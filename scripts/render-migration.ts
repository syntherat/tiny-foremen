// Render generated fixtures only. There is deliberately no path or import option.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { small, developed, crowded } from './migration/fixtures.ts';
import { trial } from './migration/trial.ts';
import { page } from './migration/review.ts';

const out = new URL('../assets/rendered/migration/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const tab = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  for (const town of [small(), developed(), crowded()]) {
    const review = trial(town);
    console.log(review.overlay.losses, review.overlay.districts);
    const file = new URL(town.name + '.html', out);
    fs.writeFileSync(file, page(review));
    await tab.goto(file.href);
    const rows = tab.locator('tr[data-from]');
    for (const [i, f] of review.overlay.folders.entries()) {
      await rows.nth(i).focus();
      const count = await tab.locator('.pin[visibility=visible]').count();
      if (count !== (f.target === null ? 1 : 2)) throw Error('Missing map marker for ' + f.id);
    }
    await tab.goto('about:blank');
    await tab.goto(file.href);
    await tab.screenshot({ fullPage: true, path: fileURLToPath(new URL(town.name + '.png', out)) });
    console.log(town.name, review.overlay.folders.length, 'folders checked');
  }
} finally { await browser.close(); }
