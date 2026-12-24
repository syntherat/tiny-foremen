// Package the exhibition as a single local HTML file, then exercise the actual file in Chrome.
import { build } from 'vite';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { open } from '../render/browser.ts';
import { models } from './models.ts';
import { KITS } from '../render/scene.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const dir = root + 'assets/rendered/showcase/';
const manifest = JSON.parse(fs.readFileSync(dir + 'manifest.json', 'utf8'));
const data = Object.fromEntries(Object.keys(manifest).map(id =>
  [id, 'data:image/png;base64,' + fs.readFileSync(dir + id + '.png').toString('base64')]));
data.worker = 'data:image/png;base64,' + fs.readFileSync(root + 'client/public/art/cast/crew.png').toString('base64');
const crew = JSON.parse(fs.readFileSync(root + 'client/public/art/cast/crew.json', 'utf8'));
// The live quarter turn (turn.ts) loads the same 3D models: embed every file it asks for.
const files: Record<string, string> = {};
const embed = (path: string, type: string) => {
  if (!files[path]) files[path] = 'data:' + type + ';base64,' + fs.readFileSync(root + path.slice(1)).toString('base64');
};
for (const pieces of Object.values(models)) for (const piece of pieces) {
  if (piece.kit === 'made') continue;
  const folder = '/assets/' + KITS[piece.kit].folder + '/Models/';
  const glb = folder + 'GLB format/' + piece.model + '.glb';
  embed(glb, 'model/gltf-binary');
  const bytes = fs.readFileSync(root + glb.slice(1));
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
  for (const image of json.images ?? []) if (image.uri) embed(folder + 'GLB format/' + decodeURI(image.uri), 'image/png');
  if (piece.skin) embed(folder + 'Textures/' + piece.skin + '.png', 'image/png');
}
const bundle = await build({
  root, configFile: false, logLevel: 'error',
  build: { write: false, lib: { entry: 'scripts/showcase/viewer.ts', name: 'Showcase', formats: ['iife'] } },
});
if (!Array.isArray(bundle)) throw Error('Expected a single library');
const code = bundle[0]!.output[0].code;
const html = fs.readFileSync(root + 'scripts/showcase/index.html', 'utf8').replace(
  '<script type="module" src="./viewer.ts"></script>',
  () => '<script>window.preview=' + JSON.stringify({ manifest, data, files, crew }) + '</script><script>' + code.replaceAll('</script', '<\\/script') + '</script>');
fs.writeFileSync(dir + 'city.html', html);
const session = await open(root);
try {
  const page = await session.browser.newPage({ viewport: { width: 1600, height: 960 } });
  await page.goto(session.url('scripts/showcase/index.html'));
  await page.waitForSelector('body[data-frame]', { state: 'attached' });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error') console.error(e.text()); });
  await page.goto(pathToFileURL(dir + 'city.html').href);
  async function capture(name: string, fn?: () => Promise<unknown>) {
    const before = fn ? await page.getAttribute('body', 'data-frame') : null;
    await fn?.();
    await page.waitForFunction(last => document.body.dataset.frame && document.body.dataset.frame !== last, before, { timeout: 10000 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.screenshot({ path: dir + name + '.png' });
    console.log(name);
  }
  await capture('downtown');
  await capture('night', () => page.keyboard.press('n'));
  await capture('day', () => page.keyboard.press('n'));
  for (let i = 1; i <= 4; i++) await capture('angle' + i, () => page.keyboard.press('e'));
  await capture('street', () => page.keyboard.press('v'));
  await capture('plan', () => page.keyboard.press('v'));
  await capture('city', () => page.keyboard.press('v'));
  await capture('overview', () => page.click('#reset'));
  for (const index of [1, 2, 3, 4, 5, 6, 7]) await capture('district' + index, () => page.selectOption('#place', { index }));
  await capture('walk', async () => {
    const frame = Number(await page.getAttribute('body', 'data-frame'));
    await page.click('#walk');
    await page.waitForFunction(n => Number(document.body.dataset.frame) > n + 5, frame);
  });
  await page.click('#walk');
  await capture('inspect', () => page.selectOption('#design', { label: 'Skybridge twins' }));
  const result = await page.evaluate(async () => {
    const menu = document.querySelector<HTMLSelectElement>('#design')!;
    const times = [];
    for (const option of Array.from(menu.options).slice(1)) {
      const last = document.body.dataset.frame;
      const start = performance.now();
      menu.value = option.value;
      menu.dispatchEvent(new Event('change'));
      while (document.body.dataset.frame === last) {
        if (performance.now() - start > 5000) throw Error('Timeout showing ' + option.text);
        await new Promise(requestAnimationFrame);
      }
      if (document.getElementById('name')?.textContent !== option.text) throw Error('Wrong design ' + option.text);
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    return { count: times.length, medianMs: times[Math.floor(times.length / 2)], maxMs: times.at(-1) };
  });
  console.log(result);
  if (errors.length || result.count !== 81) throw Error(JSON.stringify(errors));
} finally {
  await session.close();
}
