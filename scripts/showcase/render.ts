// Separate preview assets. Never writes the production art manifest.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { open } from '../render/browser.ts';
import type { Job, Rendered } from '../render/scene.ts';
import { models } from './models.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const dir = root + 'assets/rendered/showcase';
fs.mkdirSync(dir, { recursive: true });
const session = await open(root);
try {
  const page = await session.browser.newPage();
  await page.goto(session.url('scripts/render/index.html'));
  await page.waitForFunction(() => 'renderReady' in window);
  for (const file of ['scale', 'districts']) await page.evaluate(async url => { await import(url); }, '/scripts/render/' + file + '.ts');
  const only = process.argv.slice(2); // names, to draw just those again
  const manifest: Record<string, Omit<Rendered, 'png'>> = only.length ? JSON.parse(fs.readFileSync(dir + '/manifest.json', 'utf8')) : {};
  for (const [name, pieces] of Object.entries(models)) {
    if (only.length && !only.includes(name)) continue;
    for (let turn = 0; turn < 4; turn++) {
      const id = name + '-' + turn;
      const { png, ...info } = await page.evaluate(async job =>
        (window as unknown as { renderJob(j: Job): Promise<Rendered> }).renderJob(job), { id, pieces, turn });
      fs.writeFileSync(dir + '/' + id + '.png', Buffer.from(png.split(',')[1]!, 'base64'));
      manifest[id] = info;
    }
    console.log(name);
  }
  fs.writeFileSync(dir + '/manifest.json', JSON.stringify(manifest));
} finally {
  await session.close();
}
