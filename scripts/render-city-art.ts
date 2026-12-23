// Pictures of every building in the new cities, from all four sides, as WebP.
//   node scripts/render-city-art.ts [name ...]     no names: all of them
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cityModels } from './render/cityModels.ts';
import { BOWLS } from '../shared/city/stands.ts';
import { open } from './render/browser.ts';
import type { Job, Rendered } from './render/scene.ts';

export type Picture = Pick<Rendered, 'width' | 'height' | 'originX' | 'originY' | 'windows' | 'seen'>;
const root = fileURLToPath(new URL('../', import.meta.url)), dir = root + 'assets/rendered/city/art/';
const QUALITY = 0.9, PAGES = 4;

fs.mkdirSync(dir, { recursive: true });
const only = process.argv.slice(2), file = dir + 'manifest.json';
const jobs = Object.keys(cityModels).filter(n => !only.length || only.includes(n)).flatMap(name => [0, 1, 2, 3].map(turn => ({ id: name + '-' + turn, pieces: cityModels[name]!, turn, panes: true, ...(BOWLS[name] ? { stadium: name } : {}) })));
const manifest: Record<string, Picture> = only.length ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
const session = await open(root);
let bytes = 0;
try {
  await Promise.all(Array.from({ length: PAGES }, async () => {
    const page = await session.browser.newPage();
    await page.goto(session.url('scripts/render/index.html'));
    await page.waitForFunction(() => 'renderReady' in window);
    for (const f of ['scale', 'districts', 'cityBuildings', 'stationModels', 'signalModels', 'starterModels', 'towerModels', 'oldStationModels']) await page.evaluate(async url => { await import(url); }, '/scripts/render/' + f + '.ts');
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { webp, ...info } = await page.evaluate(async ([job, quality]) => {
        const { png, ...r } = await (window as unknown as { renderJob(j: Job): Promise<Rendered> }).renderJob(job);
        const image = new Image();
        image.src = png;
        await image.decode();
        const c = document.createElement('canvas');
        c.width = r.width; c.height = r.height;
        c.getContext('2d')!.drawImage(image, 0, 0);
        return { webp: c.toDataURL('image/webp', quality), width: r.width, height: r.height, originX: r.originX, originY: r.originY, windows: r.windows, ...(r.seen ? { seen: r.seen } : {}) };
      }, [job, QUALITY] as const);
      const data = Buffer.from(webp.split(',')[1]!, 'base64');
      bytes += data.length;
      fs.writeFileSync(dir + job.id + '.webp', data);
      manifest[job.id] = info;
    }
  }));
  fs.writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a < b ? -1 : 1))));
  console.log(Object.keys(manifest).length, 'pictures,', (bytes / 1048576).toFixed(1), 'MB written');
} finally { await Promise.race([session.close(), new Promise(r => setTimeout(r, 3000))]); } // closing can hang
process.exit(0);
