// Reproduce the original four comparison sheets with their historical labels.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { additions } from '../shared/city/designs.ts';
import { open } from './render/browser.ts';
import { SHARP, type Job, type Rendered } from './render/scene.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = path.join(root, 'assets/rendered');
fs.mkdirSync(out, { recursive: true });
const session = await open(root);
try {
  const page = await session.browser.newPage();
  await page.goto(session.url('scripts/render/index.html'));
  await page.waitForFunction(() => 'renderReady' in window);
  await page.evaluate(async url => { await import(url); }, '/scripts/render/cityBuildings.ts');
  const sheet = await session.browser.newPage({ viewport: { width: 1600, height: 900 } });
  const pages: string[] = [];
  for (const [id, title, rows] of additions) {
    let html = `<main id="${id}"><header>Tiny Foremen &nbsp; / &nbsp; 08.6C
      <strong>Proposed designs &nbsp; / &nbsp; 0${pages.length + 1}</strong></header><h1>${title}</h1>`;
    for (const [key, kind, zoom, ...variants] of rows) {
      html += `<section>${kind}<span>Plots in road cells &nbsp; · &nbsp; ${zoom}×</span></section><div>`;
      for (const [name, w, d, i] of variants) {
        const model = key + i;
        const { png, width } = await page.evaluate(async job =>
          (window as unknown as { renderJob(j: Job): Promise<Rendered> }).renderJob(job),
        { id: model, pieces: [{ kit: 'made' as const, model }] });
        html += `<figure><img alt="${name}" width="${width * zoom / SHARP}" src="${png}">
          <figcaption>${name}<small>${w} × ${d}</small></figcaption></figure>`;
      }
      html += '</div>';
    }
    pages.push(html + '</main>');
  }
  const gallery = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Tiny Foremen | Proposals</title>
<style>
body{margin:0;background:#f4f5ed;color:#173e39;font:20px -apple-system,system-ui,sans-serif}
main{padding:36px 48px 48px;width:1504px;margin:auto}
header,section,div{display:flex;justify-content:space-between;align-items:end}
header,section{border-top:2px solid #264940;padding-top:14px;font:600 16px ui-monospace,monospace;letter-spacing:1.8px;text-transform:uppercase}
strong{color:#b44b26}h1{font-size:49px;letter-spacing:-2px;margin:26px 0 0}
section{margin:26px 0 18px}span{font-size:14px;color:#59726a}
div{background:repeating-linear-gradient(transparent 0 47px,#3958470c 47px 48px)}
figure{margin:0;text-align:center;width:33.33%}img{display:block;margin:auto;filter:drop-shadow(0 6px 4px #27452a22)}
figcaption{margin-top:20px;font-weight:650}small{display:block;margin-top:6px;color:#536960;font-size:16px;font-weight:450}
</style>${pages.join('')}</html>`;
  fs.writeFileSync(path.join(out, 'proposed.html'), gallery);
  await sheet.setContent(gallery);
  for (const [id] of additions) {
    await sheet.locator('#' + id).screenshot({ path: path.join(out, 'proposed-' + id + '.png') });
  }
} finally {
  await session.close();
}
