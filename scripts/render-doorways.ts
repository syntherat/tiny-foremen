// Where you can walk straight from the pavement to a wall of each building, measured on its 3D model: for whoever
// carries goods in and out (shared/city/freight.ts). Run it after a building's model changed.
//   node scripts/render-doorways.ts     writes shared/city/doorways.ts
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { open } from './render/browser.ts';

const root = fileURLToPath(new URL('../', import.meta.url)), session = await open(root);
try {
  const page = await session.browser.newPage();
  page.on('pageerror', e => { console.error('page:', e.message); process.exitCode = 1; });
  await page.goto(session.url('scripts/render/index.html'));
  await page.waitForFunction(() => 'renderReady' in window);
  for (const f of ['scale', 'districts', 'cityBuildings', 'stationModels', 'signalModels', 'starterModels', 'towerModels', 'oldStationModels', 'doorways']) await page.evaluate(async url => { await import(url); }, `/scripts/render/${f}.ts`);
  const found = await page.evaluate(() => (window as unknown as { doorways(): Promise<Record<string, ([number, number] | 0)[]>> }).doorways());
  const lines = Object.entries(found).sort(([a], [b]) => a < b ? -1 : 1).map(([id, list]) => `  ${JSON.stringify(id)}: ${JSON.stringify(list)},`);
  fs.writeFileSync(root + 'shared/city/doorways.ts', `// Made by scripts/render-doorways.ts from the 3D models: don't edit by hand.
// For each street cell along a building's front, from its left as you look at it from the street: where its wall is,
// in tiles from the middle of the building, to the right and towards the street. 0: there is no clear way in.
export const DOORWAYS: Record<string, ([right: number, front: number] | 0)[]> = {
${lines.join('\n')}
};
`);
  console.log(lines.length, 'buildings,', Object.values(found).filter(l => l.every(d => !d)).length, 'without a way in');
} finally { await Promise.race([session.close(), new Promise(r => setTimeout(r, 3000))]); }
process.exit();
