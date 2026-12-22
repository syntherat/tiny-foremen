// Build one self-contained, offline review page from the fictional workload.
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { testCity } from './testCity.ts';
import { catalogue } from '../shared/city/catalogue.ts';
import { CELL, OPEN } from '../shared/city/cityPlan.ts';
import { gallery } from './render/gallery.ts';
import { open } from './render/browser.ts';
import type { Job, Rendered } from './render/scene.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = root + 'assets/rendered/test-city/';
fs.mkdirSync(out, { recursive: true });
const { city, buildings, missing, terrain } = testCity();
const p = city.plan;
const entries = gallery.flatMap(([, , rows]) => rows.flatMap(row => row.options));
const models = new Map(catalogue.map((d, i) => [d.id, entries[i]!.pieces]));
const session = await open(root);
try {
  const page = await session.browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(session.url('scripts/render/index.html'));
  await page.waitForFunction(() => 'renderReady' in window);
  await page.evaluate(async url => { await import(url); }, '/scripts/render/cityBuildings.ts');
  const sprites: Record<string, Rendered> = {};
  sprites.tree = await page.evaluate(async job =>
    (window as unknown as { renderJob(j: Job): Promise<Rendered> }).renderJob(job),
  { id: 'tree', pieces: [{ kit: 'suburban' as const, model: 'tree-large' }] });
  const sites = [];
  for (const [id, { design, lot, rect, extra, door }] of city.sites) {
    const turn = { S: 0, E: 1, N: 2, W: 3 }[lot.front];
    const key = design.id + '-' + turn;
    sprites[key] ??= await page.evaluate(async job =>
      (window as unknown as { renderJob(j: Job): Promise<Rendered> }).renderJob(job),
    { id: key, pieces: models.get(design.id)!, turn });
    const b = buildings.find(b => b.request.id === id || b.children.includes(id))!;
    const first = b.original;
    const originalKey = first.design.id + '-' + turn;
    if (id === b.request.id && originalKey !== key) {
      sprites[originalKey] ??= await page.evaluate(async job =>
        (window as unknown as { renderJob(j: Job): Promise<Rendered> }).renderJob(job),
      { id: originalKey, pieces: models.get(first.design.id)!, turn });
    }
    const original = id === b.request.id && b.history.length > 1 ?
      { design: first.design, rect: first.rect, key: originalKey, extra: first.extra } : undefined;
    const folder = 'folder' in b.request ? b.request.folder : undefined;
    const history = b.history.map(m => ({ ...m, name: catalogue.find(d => d.id === m.model)!.name }));
    sites.push({ id, original, design, zone: lot.zone, rect, extra, door, key, history, folder, owner: b.request.id,
      fallback: city.fallbacks.has(id), shared: [...city.shared].filter(([, host]) => host === id).map(([path]) => path) });
  }
  const land = Array.from(p.open, (v, i) => {
    const x = (i % p.cols) * CELL + 1, y = Math.floor(i / p.cols) * CELL + 1;
    return terrain.isWater(x, y) ? 0 : v === OPEN.natural ? 1 : v === OPEN.buffer || v === OPEN.park ? 2 : v === OPEN.reserved ? 3 : 4;
  });
  const data = { sites, sprites, land, roads: [...p.road], lines: p.lines.map(l => l.curve), cols: p.cols, rows: p.rows, missing, seed: p.seed };
  const html = fs.readFileSync(root + 'scripts/render/testCity.html', 'utf8').replace('/*CITY*/{}', () => JSON.stringify(data));
  fs.writeFileSync(out + 'index.html', html);
  console.log(sites.length, 'sites, pending:', missing);
  await page.setViewportSize({ width: 1500, height: 950 });
  await page.goto(pathToFileURL(out + 'index.html').href);
  await page.waitForSelector('body[data-ready]');
  for (const [shot, value] of [['centre', 'Project root'], ['industry', 'data'], ['farms', 'Barn 1'], ['education', 'University 1']] as const) {
    await page.selectOption('select', value);
    await page.screenshot({ path: out + shot + '.png' });
  }
  await page.selectOption('select', 'Project root');
  await page.click('#compare');
  if (await page.locator('h2').textContent() !== 'Clock hall') throw Error('Wrong original design');
  await page.screenshot({ path: out + 'original.png' });
  await page.click('#compare');
  await page.selectOption('select', 'assets');
  await page.screenshot({ path: out + 'fallback.png' });
  await page.click('#all');
  await page.screenshot({ path: out + 'overview.png' });
  for (const site of sites) {
    await page.selectOption('select', site.id);
    if (await page.locator('h2').textContent() !== site.design.name) throw Error(site.id);
  }
  if (errors.length) throw Error(errors.join('\n'));
  console.log('Inspected', sites.length, 'sites');
} finally {
  await session.close();
}
