// A standalone review sheet. Never writes the town's art or the normal parts manifest.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { styleSheets } from './render/styleSheet.ts';
import { open } from './render/browser.ts';
import { SHARP, type Piece, type Job, type Rendered } from './render/scene.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = path.join(root, 'assets/rendered');
fs.mkdirSync(out, { recursive: true });
const made = (model: string): Piece => ({ kit: 'made', model });
const house = (type: string, size: number): Piece => ({ kit: 'suburban', model: 'building-type-' + type, size });
const car = (x: number, z: number): Piece => ({ kit: 'cars', model: 'sedan', x, z, y: 0.02, turn: 1 });
const person = (x: number, z: number, factor = 0.8): Piece => ({
  kit: 'people', model: 'character-worker', anim: 'idle', x, z, y: 0.02,
  size: 1.75 * SHARP * 0.44 * factor, // cast render size and Person's display scale
});
const street: Piece = { kit: 'roads', model: 'road-straight' };
const cottage = [made('cottagePlot'), house('a', 0.72)];
const lineup: [string, string, Piece[]][] = [
  ['Street', '1 cell', [street, car(0.1, 0.15), person(-0.17, 0.44)]],
  ['House', '1 × 1', cottage],
  ['Villa', '2 × 2', [made('villaPlot'), house('t', 1.19), car(0.55, 0.85)]],
  ['Apartments', '2 × 3  /  6 floors', [made('flats'), person(0.3, 1.37)]],
  ['Office', '3 × 3  /  10 floors', [made('office')]],
  ['Skyscraper', '3 × 3  /  40 floors · 18 shown', [made('tower')]],
  ['Landmark tower', '4 × 4  /  80 floors · 30 shown', [made('landmark'), person(-0.63, 1.85), person(-0.95, 1.75)]],
  ['Film studio', '5 × 4  /  twin soundstages', [made('studio'), car(0.8, 0.92)]],
  ['Arena', '5 × 5  /  enclosed bowl', [made('arena'), person(0.31, 2.35), person(0.54, 2.34)]],
  ['Stadium', '8 × 6  /  open pitch', [made('scaleStadium')]],
];
const close: Piece[] = [made('villaPlot'), house('t', 1.19), { ...street, x: -0.5, z: 1.5 },
  { ...street, x: 0.5, z: 1.5 }, car(0.38, 1.34), person(-0.28, 1.05)];
const session = await open(root);
try {
  const page = await session.browser.newPage();
  page.on('pageerror', e => console.error(e.message));
  await page.goto(session.url('scripts/render/index.html'));
  await page.waitForFunction(() => 'renderReady' in window);
  await page.evaluate(async url => { await import(url); }, '/scripts/render/scale.ts');
  async function image(pieces: Piece[], zoom = 1) {
    const { width, png } = await page.evaluate(async job =>
      (window as unknown as { renderJob(j: Job): Promise<Rendered> }).renderJob(job),
    { id: 'study', pieces });
    return `<img alt="" width="${width * zoom / SHARP}" src="${png}">`;
  }
  const figures = [];
  for (const [label, detail, pieces] of lineup) {
    figures.push(`<figure>${await image(pieces)}<figcaption>${label}<small>${detail}</small></figcaption></figure>`);
  }
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Tiny Foremen | Building scale</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f5ed;color:#173e39;font:18px -apple-system,system-ui,sans-serif}
main{width:1820px;margin:auto;padding:42px 50px 34px}header,footer,.row,.inset,section{display:flex;align-items:center;justify-content:space-between}
header,section,footer{border-top:2px solid #264940;padding-top:14px}header,section,footer,b{font:600 16px ui-monospace,monospace;letter-spacing:1.8px;text-transform:uppercase}
h1{font-size:65px;line-height:1.02;letter-spacing:-3px;margin:38px 0 12px}
p{line-height:1.5;margin:0;color:#536960;font-size:21px}
article{position:absolute;top:80px;width:860px}
.inset{background:#e2ebdf;border-radius:18px;padding:12px 26px;width:756px;margin-top:12px}
.inset>div{width:203px}.inset p{font-size:17px;margin:10px 0 0}
.row{align-items:end;background:repeating-linear-gradient(transparent 0 47px,#3958470c 47px 48px)}
figure{margin:0;text-align:center}img{display:block;margin:auto;filter:drop-shadow(0 6px 4px #27452a22)}
figcaption{margin-top:20px;font-size:20px;font-weight:650}small{display:block;margin-top:6px;color:#536960;font-size:16px;font-weight:450}
section{margin:44px 0 12px}footer{font-size:14px;margin-top:35px;color:#536960}strong{color:#b44b26}
</style><main>
<header><span>Tiny Foremen &nbsp; / &nbsp; Modern world</span><strong>08.5 &nbsp; / &nbsp; Scale study</strong></header>
<article><h1>From house to skyline</h1><p>One scale across both rows. Plot sizes are in road cells.<br>Upper floors are compressed to keep the tallest towers in view.</p>
<div class="inset">${await image(close, 2)}<div><b>Detail · 2×</b><p>The worker is 20% smaller. The sedan and road keep their current size.</p>
<div style="display:flex;align-items:end;margin-top:15px">${await image([person(0,0,1)], 2)}${await image([person(0,0)], 2)}</div>
<div style="display:flex;justify-content:space-around;font-size:14px;margin-top:6px"><span>Current</span><span>Proposed</span></div></div></div></article>
<div class="row" style="padding-top:20px">${figures.slice(0,7).join('')}</div>
<section><span>Large sites</span><span>Studio &nbsp; / &nbsp; Sports &amp; entertainment</span></section>
<div class="row">${figures.slice(7).join('')}</div>
<footer><span>1 road cell = 3 × 3 town tiles</span><span>Option B &nbsp; / &nbsp; Compressed towers</span></footer>
</main></html>`;
  fs.writeFileSync(path.join(out, 'scale.html'), html);
  const sheet = await session.browser.newPage({ viewport: { width: 1820, height: 800 } });
  await sheet.setContent(html);
  await sheet.screenshot({ path: path.join(out, 'scale.png'), fullPage: true });
  await page.evaluate(async url => { await import(url); }, '/scripts/render/cityBuildings.ts');
  const styles = await styleSheets(image);
  const gallery = html.slice(0, html.indexOf('</style>')).replace('Building scale', 'Building styles') + `
main{width:1600px;padding:36px 48px 48px}figure{width:33.33%}section{margin:26px 0 18px}
h1{font-size:49px;margin:26px 0 0}section span{font-size:14px;letter-spacing:1px;color:#59726a}
</style>${styles.map(s => s.html).join('')}</html>`;
  fs.writeFileSync(path.join(out, 'styles.html'), gallery);
  await sheet.setViewportSize({ width: 1600, height: 900 });
  await sheet.setContent(gallery);
  for (const { id } of styles) {
    await sheet.locator('#' + id).screenshot({ path: path.join(out, 'styles-' + id + '.png') });
  }
  console.log('Scale study and style sheets in assets/rendered/');
} finally {
  await session.close();
}
