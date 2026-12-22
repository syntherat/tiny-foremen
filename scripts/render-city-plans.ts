// The city plan review sheet (step 8.6B, docs/city-planning.md): several generated worlds
// from above with their zones, green belts, open land, reserved sites, roads, rail and plots.
// Writes assets/rendered/city-plans/<seed>.png, city-plans.html and city-plans.png.
//
// Usage:  node scripts/render-city-plans.ts                  (six seeds)
//         node scripts/render-city-plans.ts --seeds 1,42
//
// Needs Google Chrome, like npm run render (scripts/render/browser.ts).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { BUILT_SHARE, NATURAL_SHARE, RULES, ZONES } from '../shared/city/cityPlan.ts';
import { ZONE_COLOUR_LIST } from './render/cityPlanLegend.ts';
import { open } from './render/browser.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = path.join(ROOT, 'assets', 'rendered');
const SEEDS = [42, 777, 5150, 99991, 271828, 1];

const { values: args } = parseArgs({ options: { seeds: { type: 'string' } } });
const seeds = args.seeds ? args.seeds.split(',').map(Number) : SEEDS;
const label = (z: string) => z.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, (c) => c.toUpperCase());

const session = await open(ROOT);
try {
  const page = await session.browser.newPage();
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.goto(session.url('scripts/render/cityPlans.html'));
  await page.waitForFunction(() => (window as unknown as { planReady?: boolean }).planReady === true, null, { timeout: 60_000 });
  fs.mkdirSync(path.join(OUT, 'city-plans'), { recursive: true });
  const figures: string[] = [];
  for (const seed of seeds) {
    const got = await page.evaluate((s: number) => (window as unknown as { drawPlan(s: number): { png: string; text: string } }).drawPlan(s), seed);
    fs.writeFileSync(path.join(OUT, 'city-plans', `${seed}.png`), Buffer.from(got.png.split(',')[1]!, 'base64'));
    console.log(got.text.replace(/<[^>]+>/g, ''));
    figures.push(`<figure><img src="city-plans/${seed}.png"><figcaption>${got.text}</figcaption></figure>`);
  }
  const swatch = (c: string, t: string, extra = '') => `<span><i style="background:${c};${extra}"></i>${t}</span>`;
  const legend = [
    ...ZONES.map((z, k) => swatch(ZONE_COLOUR_LIST[k]!, label(z))),
    swatch('#4f8a4c', 'Green belt (buffer)'), swatch('#6f9e5b', 'Forest, coast, hills'), swatch('#8cc46c', 'Park'),
    swatch('#2f3138', 'Main road'), swatch('#6d7079', 'Street'), swatch('#a5845a', 'Farm lane'), swatch('#d7263d', 'Rail routes, each a loop from Central (Red, Blue, Green...)'), swatch('#8f3985', 'Airport Express'), swatch('#6b6f78', 'Rail bridge'), swatch('#5b4636', 'Freight line', 'background:repeating-linear-gradient(90deg,#5b4636 0 6px,transparent 6px 10px)'), swatch('#fff', 'Station', 'border-radius:50%;border:2px solid #111;width:12px;height:12px'), swatch('#111', 'Interchange', 'border-radius:50%;width:14px;height:14px'),
    swatch('rgba(255,255,255,.5)', 'Reserved site', 'border:2px dashed #111'),
  ].join('');
  const rules = `Industry ${RULES.industryFromDowntown}+ cells from downtown and ${RULES.industryFromHomes}+ from homes · heavy utilities ${RULES.heavyFromHomes}+ from homes · harbour ${RULES.harbourFromDowntown}+ from downtown · airport ${RULES.airportFromDowntown}+ from downtown, no homes within ${RULES.runwayEndsFromHomes} of runway ends · villages ${RULES.villageFromCity}+ from the city · hospital and university ${RULES.hospitalFromIndustry}+ from industry · ${Math.round(NATURAL_SHARE[0] * 100)} to ${Math.round(NATURAL_SHARE[1] * 100)}% of land natural`;
  const shares = ZONES.map((z) => `${label(z)} ${Math.round(BUILT_SHARE[z][0] * 100)} to ${Math.round(BUILT_SHARE[z][1] * 100)}%`).join(' · ');
  fs.writeFileSync(path.join(OUT, 'city-plans.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Tiny Foremen | City plans</title>
<style>
body{margin:0;background:#f4f5ed;color:#173e39;font:15px -apple-system,system-ui,sans-serif}
main{width:1800px;margin:auto;padding:36px 40px}
h1{font-size:46px;letter-spacing:-1.5px;margin:0 0 6px}p{margin:4px 0 0;color:#536960;line-height:1.45}
.legend{display:flex;flex-wrap:wrap;gap:8px 18px;margin:18px 0 6px}.legend span{display:flex;align-items:center;gap:6px}
.legend i{display:inline-block;width:18px;height:14px;border-radius:3px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:26px;margin-top:20px}
figure{margin:0;background:#fff;border-radius:14px;padding:12px}img{width:100%;display:block;border-radius:8px}
figcaption{font-size:13px;margin-top:8px;color:#445}
</style></head><body><main>
<h1>City plans · step 8.6B</h1>
<p>Generated worlds at the approved larger size, planned to the city structure rules: rings out from each centre (downtown, shops and flats, neighbourhoods, suburbs, outskirts, countryside), industry downwind on the outskirts, green belts between clashing uses, and land left open. Nothing here is in a real town yet.</p>
<div class="legend">${legend}</div>
<p><b>Spacing:</b> ${rules}.</p>
<p><b>Built share of each zone's land at most:</b> ${shares}.</p>
<div class="grid">${figures.join('\n')}</div></main></body></html>`);
  const sheet = await session.browser.newPage({ viewport: { width: 1880, height: 1200 } });
  await sheet.goto('file://' + path.join(OUT, 'city-plans.html'));
  await sheet.waitForLoadState('load');
  await sheet.screenshot({ path: path.join(OUT, 'city-plans.png'), fullPage: true });
  console.log('Sheet: assets/rendered/city-plans.html and city-plans.png');
} finally {
  await session.close();
}
