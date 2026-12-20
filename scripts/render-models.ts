// Render Kenney's 3D kits into isometric pictures, and lay them out on one sheet.
//
// The kits are downloaded by hand into assets/ (see docs/art.md, "The modern kits"). This
// serves scripts/render/ with Vite, opens it in a headless Chrome, draws every job of the
// sheet (scripts/render/sheet.ts) and writes:
//
//   assets/rendered/parts/<id>.png   each picture, with a clear background
//   assets/rendered/parts.json       each picture's size and where its ground origin is
//   assets/rendered/sheet.html       the parts sheet, by section, side by side
//   assets/rendered/sheet.png        the same, as one picture
//
// Usage:  npm run render            (or: node scripts/render-models.ts --only roads)
//
// It needs Google Chrome, or a Chrome for Testing that Playwright has downloaded (scripts/render/browser.ts).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { open } from './render/browser.ts';
import { SHARP, TILES_PER_UNIT, type Job, type Rendered } from './render/scene.ts';
import { SECTIONS } from './render/sheet.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = path.join(ROOT, 'assets', 'rendered');
const PARTS = path.join(OUT, 'parts');
const SCALE_SHOWN = 1.5; // the sheet shows pictures this much bigger than the town would

const { values: args } = parseArgs({ options: { only: { type: 'string' } } });
const sections = SECTIONS.filter((s) => !args.only || s.key === args.only);

for (const kit of ['kenney_city-kit-roads', 'kenney_car-kit', 'kenney_mini-characters']) {
  if (!fs.existsSync(path.join(ROOT, 'assets', kit))) {
    console.error(`assets/${kit} is missing: download the kits first (docs/art.md, "The modern kits")`);
    process.exit(1);
  }
}

const session = await open(ROOT);
const { browser } = session;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.goto(session.url('scripts/render/index.html'));
  await page.waitForFunction(() => (window as unknown as { renderReady?: boolean }).renderReady === true, null, { timeout: 60_000 });

  fs.mkdirSync(PARTS, { recursive: true });
  const metaFile = path.join(OUT, 'parts.json');
  const meta: Record<string, Omit<Rendered, 'png' | 'id'>> = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};

  let done = 0;
  const total = sections.reduce((n, s) => n + s.items.length, 0);
  for (const section of sections) {
    for (const item of section.items) {
      const got = await page.evaluate((job: Job) => (window as unknown as { renderJob(j: Job): Promise<Rendered> }).renderJob(job), item.job);
      fs.writeFileSync(path.join(PARTS, `${got.id}.png`), Buffer.from(got.png.split(',')[1]!, 'base64'));
      meta[got.id] = { width: got.width, height: got.height, originX: got.originX, originY: got.originY, base: got.base, windows: got.windows };
      done++;
      if (done % 25 === 0) console.log(`${done} of ${total}`);
    }
  }
  fs.writeFileSync(metaFile, JSON.stringify(meta, null, 1));

  // The sheet: every section, its pictures side by side at the town's size (1 / SHARP), labelled.
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Tiny Foremen: parts sheet</title><style>
body{margin:0;padding:24px 32px;background:#e9ece6;font:13px/1.4 -apple-system,system-ui,sans-serif;color:#223}
h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 2px}p.note{margin:0 0 10px;color:#556;max-width:900px}
.row{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end}
figure{margin:0;padding:8px;background:#fff;border-radius:6px;display:flex;flex-direction:column;align-items:center;gap:4px}
figure.big{background:#d9e4cf}figcaption{font-size:11px;color:#445;max-width:220px;text-align:center}
img{image-rendering:auto;display:block}
</style></head><body><h1>Tiny Foremen: parts sheet</h1>
<p class="note">Kenney's 3D kits (CC0) drawn in the town's isometric view, in proportion to each other. Shown at ${SCALE_SHOWN}x the town's normal size so details can be seen. A road tile here is ${TILES_PER_UNIT} by ${TILES_PER_UNIT} town tiles.</p>
${SECTIONS.map((s) => `<h2>${esc(s.title)}</h2><p class="note">${esc(s.note)}</p><div class="row">${s.items
    .map((i) => {
      const m = meta[i.job.id];
      if (!m) return '';
      const w = Math.round((m.width / SHARP) * SCALE_SHOWN);
      return `<figure class="${i.big ? 'big' : ''}"><img src="parts/${i.job.id}.png" width="${w}"><figcaption>${esc(i.label)}</figcaption></figure>`;
    })
    .join('')}</div>`).join('\n')}
</body></html>`;
  fs.writeFileSync(path.join(OUT, 'sheet.html'), html);

  const sheet = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await sheet.goto(session.url('assets/rendered/sheet.html'));
  await sheet.waitForLoadState('networkidle');
  await sheet.screenshot({ path: path.join(OUT, 'sheet.png'), fullPage: true });
  console.log(`rendered ${done} pictures; sheet at assets/rendered/sheet.html and sheet.png`);
} finally {
  await session.close();
}
