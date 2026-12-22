// Review pages for step 8.7: people, demand and supporting buildings in generated towns only.
//   TINY_FOREMEN_DIR=<throwaway> node scripts/render-population.ts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { rebuild } from '../server/city/rebuild/rebuild.ts';
import { EDITS_EACH } from '../server/city/support.ts';
import { crowded, developed, small, vale, busy } from './migration/fixtures.ts';
import { capacity, n, populationPage } from './migration/populationPage.ts';
import { style } from './migration/rehearsalPage.ts';

const out = fileURLToPath(new URL('../assets/rendered/population/', import.meta.url)), docs = fileURLToPath(new URL('../docs/images/population/', import.meta.url));
for (const d of [out, docs]) fs.mkdirSync(d, { recursive: true });
const towns = [small(), developed(), vale(), crowded(), busy()], names = towns.map(t => t.name), rows: string[] = [];
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const tab = await browser.newPage({ viewport: { width: 1400, height: 1000 } }), errors: string[] = [];
  tab.on('pageerror', e => errors.push(e.message));
  for (const town of towns) {
    const total = town.work!.total;
    const { html, stages } = populationPage({ name: town.name, ...rebuild(town), folders: new Set(town.buildings.map(b => b.folder)), total }, names,
      `${n(total)} edits in all. Pick how much work has been done. Folder buildings are shown at their final level.`);
    fs.writeFileSync(out + town.name + '.html', html);
    await tab.goto('file://' + out + town.name + '.html');
    for (const [i, s] of stages.entries()) {
      await tab.locator('[data-go]').nth(i).click();
      assert.equal(await tab.locator('.s:visible').count(), s.built.length);
    }
    await tab.screenshot({ path: docs + town.name.toLowerCase() + '.png', fullPage: true });
    for (const s of stages) rows.push(`| ${town.name} | ${n(s.edits)} | ${n(Math.floor(s.edits / EDITS_EACH))} | ${n(s.built.length)} | ${n(s.people.residents)} | ${n(s.people.jobs)} | ${n(s.people.commuters)} |`);
  }
  fs.writeFileSync(out + 'index.html', `<!doctype html><html lang="en"><meta charset="utf-8"><title>Capacity</title>${style}<nav><b>Population, test cities</b>${names.map(x => `<a href="${x}.html">${x}</a>`).join('')}</nav>
<h1>People in each building</h1><p>From the smallest design at level 0 to the largest at level 4. Half of the way up is size, half is level.</p>${capacity}</html>`);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
console.log(rows.join('\n'));
