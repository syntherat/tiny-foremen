// Review-only sheets. No gallery manifest, plan or town is loaded.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { open } from './render/browser.ts';
import { compact } from '../shared/city/compact.ts';
import { SHARP, type Job, type Rendered } from './render/scene.ts';

const out = new URL('../assets/rendered/compact/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
const session = await open(fileURLToPath(new URL('..', import.meta.url)));
try {
  const page = await session.browser.newPage();
  await page.goto(session.url('scripts/render/index.html'));
  await page.waitForFunction(() => 'renderReady' in window);
  await page.evaluate(async url => { await import(url); }, '/scripts/render/compactModels.ts');
  const sheet = await session.browser.newPage({ viewport: { width: 1440, height: 900 } });
  let html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Compact buildings | Tiny Foremen</title>
<style>
body{margin:0;background:#f6f6ee;color:#173e39;font:20px system-ui}
main{padding:40px 52px;width:1336px;margin:auto}
header,h2,div{display:flex;justify-content:space-between;align-items:end}
header,h2{border-top:2px solid #264940;padding-top:14px;font:600 17px ui-monospace,monospace;letter-spacing:1.6px;text-transform:uppercase}
strong{color:#ae4925}h1{font-size:48px;letter-spacing:-1.8px;margin:22px 0}
h2{margin:28px 0 10px}span{font-size:15px;color:#59726a}
div{background:repeating-linear-gradient(transparent 0 47px,#3958470c 47px 48px)}
figure{margin:0;text-align:center;width:33.33%}img{display:block;margin:auto;filter:drop-shadow(0 5px 4px #27452a24)}
figcaption{margin-top:15px;font-weight:650}small{display:block;margin-top:6px;color:#536960;font-size:17px;font-weight:450}
</style>`;
  for (const [id, title, turn] of [['front', 'Street entrances', 0], ['rear', 'Rear elevations', 2]] as const) {
    html += `<main id="${id}"><header>Tiny Foremen / 8.6D <strong>Approved / 0${turn ? 2 : 1}</strong></header><h1>${title}</h1>`;
    for (const [family, row] of compact) {
      html += `<h2>${family}<span>Frontage × depth in road cells · 2×</span></h2><div>`;
      for (const [key, name, w, d] of row) {
        const model = 'compact-' + key;
        const { png, width } = await page.evaluate(async job =>
          (window as unknown as { renderJob(j: Job): Promise<Rendered> }).renderJob(job),
        { id: model, turn, pieces: [{ kit: 'made' as const, model }] });
        html += `<figure><img alt="${name}" width="${width * 2 / SHARP}" src="${png}">
          <figcaption>${name}<small>${w} × ${d}</small></figcaption></figure>`;
      }
      html += '</div>';
    }
    html += '</main>';
  }
  fs.writeFileSync(new URL('index.html', out), html + '</html>');
  await sheet.goto(new URL('index.html', out).href);
  for (const id of ['front', 'rear']) {
    const main = sheet.locator('#' + id);
    if (await main.locator('img').count() !== 9) throw Error('Incomplete sheet');
    await main.screenshot({ path: fileURLToPath(new URL(id + '.png', out)) });
  }
} finally {
  await session.close();
}
