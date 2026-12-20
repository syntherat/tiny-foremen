// Draw modern worlds and their master plans from above, to check them by eye
// (see docs/world.md, "Modern worlds"). For each seed it writes
// assets/rendered/plans/<seed>.png, and a page of them all, plans.html.
//
// Usage:  npm run plans                 (eight seeds)
//         node scripts/render-plans.ts --seeds 1,42,777
//         node scripts/render-plans.ts --project /path/to/a/project   (that project's seed)
//
// Like npm run render, it needs Google Chrome (scripts/render/browser.ts).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { seedOf } from '../shared/terrain.ts';
import { open } from './render/browser.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = path.join(ROOT, 'assets', 'rendered', 'plans');
const SEEDS = [1, 42, 777, 5150, 99991, 123456, 271828, 314159];

const { values: args } = parseArgs({ options: { seeds: { type: 'string' }, project: { type: 'string' } } });
const seeds = args.project ? [seedOf(path.resolve(args.project))] : args.seeds ? args.seeds.split(',').map(Number) : SEEDS;

const session = await open(ROOT);
try {
  const page = await session.browser.newPage();
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.goto(session.url('scripts/render/plans.html'));
  await page.waitForFunction(() => (window as unknown as { planReady?: boolean }).planReady === true, null, { timeout: 60_000 });
  fs.mkdirSync(OUT, { recursive: true });
  const shown: string[] = [];
  for (const seed of seeds) {
    const got = await page.evaluate((s: number) => (window as unknown as { drawPlan(s: number): { png: string; text: string } }).drawPlan(s), seed);
    fs.writeFileSync(path.join(OUT, `${seed}.png`), Buffer.from(got.png.split(',')[1]!, 'base64'));
    console.log(got.text);
    shown.push(`<figure><img src="plans/${seed}.png"></figure>`);
  }
  fs.writeFileSync(path.join(ROOT, 'assets', 'rendered', 'plans.html'), `<!doctype html><html><head><meta charset="utf-8"><title>Tiny Foremen: master plans</title>
<style>body{margin:0;padding:20px;background:#e9ece6;font:13px -apple-system,system-ui,sans-serif}figure{margin:0 0 20px}img{max-width:100%;display:block}</style></head>
<body><h1>Master plans</h1><p>Districts by character: farmland (yellow), village (light green), suburb (green), city (grey), industrial (purple).
Roads: main (dark), streets (grey), farm lanes (brown), bridge sites (orange), the outside road (red). Plots: boxes, their thick side on the street.
The harbour's site: blue dashes. The white ring: where the town starts.</p>${shown.join('\n')}</body></html>`);
} finally {
  await session.close();
}
