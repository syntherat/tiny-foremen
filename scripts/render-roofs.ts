// Where snow can lie on every building of the new cities, from all four sides (docs/weather.md). The pictures
// themselves are not touched.
//   node scripts/render-roofs.ts [name ...]     after scripts/render-city-art.ts; no names: all of them
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cityModels } from './render/cityModels.ts';
import { DOCK_LOOKS, GARDENS, lookOfStructure, YARD_LOOKS } from '../shared/modernLooks.ts';
import { open } from './render/browser.ts';
import type { Job, Rendered } from './render/scene.ts';
import { SECTIONS } from './render/sheet.ts';

const root = fileURLToPath(new URL('../', import.meta.url)), app = root + 'client/public/art/city/', dir = root + 'assets/rendered/city/art/', PAGES = 4;
const known = JSON.parse(fs.readFileSync(app + 'manifest.json', 'utf8')) as Record<string, { width: number; height: number }>;
const only = process.argv.slice(2), wanted = new Set(only), old = `${app}roofs.json`;
const roofs: Record<string, string> = only.length ? JSON.parse(fs.readFileSync(old, 'utf8')) : {};
const jobs: Job[] = Object.keys(cityModels).filter(n => !only.length || wanted.has(n)).flatMap(name => [0, 1, 2, 3].map(turn => ({ id: name + '-' + turn, pieces: cityModels[name]!, turn, roofs: true }))).filter(j => known[j.id]);
// And on what the older town had: gardens, playgrounds, fountains, yards, docks. Their pictures are of render-models.ts.
const looks = [...GARDENS, ...Object.values(YARD_LOOKS), ...Object.values(DOCK_LOOKS), ...(['waterTower', 'windTurbine', 'playground', 'modernFountain', 'monument', 'radioMast', 'tankFarm', 'stadium', 'tvTower', 'botanicGarden'] as const).map(lookOfStructure)];
const props = new Set(looks.flatMap(l => [l.main, ...l.extras]).map(p => p.id).filter(id => !/car-tractor|cars-|ships-/.test(id)));
for (const s of SECTIONS) for (const { job } of s.items) {
  const name = job.id.replace(/-t\d$/, '');
  if (!props.has(name) || (only.length && !wanted.has(name)) || jobs.some(j => j.id === job.id)) continue;
  const file = `${root}client/public/art/kenney/${name.slice(0, name.indexOf('-'))}/origins.json`, had = fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8'))[job.id];
  if (had) { known[job.id] = had; jobs.push({ ...job, roofs: name.includes('tree') ? 'steep' : 'low' }); }
}
const session = await open(root), odd: string[] = [];
try {
  await Promise.all(Array.from({ length: PAGES }, async () => {
    const page = await session.browser.newPage();
    await page.goto(session.url('scripts/render/index.html'));
    await page.waitForFunction(() => 'renderReady' in window);
    for (const f of ['scale', 'districts', 'cityBuildings', 'stationModels', 'signalModels', 'starterModels', 'towerModels', 'oldStationModels']) await page.evaluate(async url => { await import(url); }, '/scripts/render/' + f + '.ts');
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { roof, width, height } = await page.evaluate(job => (window as unknown as { renderJob(j: Job): Promise<Rendered> }).renderJob(job), job), had = known[job.id]!;
      if (width !== had.width || height !== had.height) { odd.push(job.id); continue; } // its picture is of another model
      if (roof) roofs[job.id] = roof; else delete roofs[job.id];
    }
  }));
  const text = JSON.stringify(Object.fromEntries(Object.entries(roofs).sort(([a], [b]) => a < b ? -1 : 1)));
  for (const to of [app, dir]) if (fs.existsSync(to)) fs.writeFileSync(to + 'roofs.json', text);
  console.log(Object.keys(roofs).length, 'roofs,', (text.length / 1048576).toFixed(1), 'MB', odd.length ? `; left out, other size than their picture: ${odd.join(' ')}` : '');
} finally { await Promise.race([session.close(), new Promise(r => setTimeout(r, 3000))]); } // closing can hang
process.exit(0);
