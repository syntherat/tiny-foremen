// Pack the still city (client/city) with generated test cities into one page that opens offline:
//   node scripts/render-city-view.ts      needs node scripts/render-city-art.ts first
// Or with a rehearsed copy of the saves (scripts/rehearse-railway.ts), each city new and as it was.
// That page has real names in it, so it stays in this git-ignored folder:
//   node scripts/render-city-view.ts --ages      a test city at every age: assets/rendered/city/growing-city.html
// Laying the railways takes minutes; `--again` draws the cities of the last run (only the drawing changed).
//   node scripts/render-city-view.ts <copy>      assets/rendered/rehearsal-railway/index.html
import { build } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { deserialize, serialize } from 'node:v8';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { copyOf, readCopy } from './migration/copies.ts';
import { bridged, crowded, small } from './migration/fixtures.ts';
import type { CityPlan } from '../shared/city/cityPlan.ts';
import type { City } from '../server/city/rebuild/rebuild.ts';
import type { TownMap } from '../shared/town.ts';
import { viewOf } from '../server/city/view.ts';
import { demoOf, type Step } from './render/cityDemo.ts';
import { cityModels } from './render/cityModels.ts';
import { KITS, type Kit, type Piece } from './render/scene.ts';
import { kindOf, pieceIds, sceneryOf, type Scenery } from '../shared/city/scenery.ts';
import { signalPiece } from '../shared/city/signals.ts';
import { TOWN_STEPS } from '../shared/work.ts';
import { pack, type CityView } from '../shared/city/view.ts';
import { pictureKey } from '../shared/modernLooks.ts';

const BOAT = 'ships-boat-tow-b'; // client/city/boats.ts, which needs a browser
import { Terrain } from '../shared/terrain.ts';

const root = fileURLToPath(new URL('../', import.meta.url)), art = root + 'assets/rendered/city/art/', ages = process.argv.includes('--ages'), again = process.argv.includes('--again'), named = process.argv.slice(2).find(a => !a.startsWith('--')), copy = named ? copyOf(named) : undefined;
const out = root + (copy ? 'assets/rendered/rehearsal-railway/index.html' : ages ? 'assets/rendered/city/growing-city.html' : 'assets/rendered/city/still-city.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
const files: Record<string, string> = {};
const embed = (name: string, from: string, must = true) => {
  if (files[name]) return;
  if (!must && !fs.existsSync(from)) return;
  files[name] = fs.readFileSync(from).toString('base64');
};
const manifest = JSON.parse(fs.readFileSync(art + 'manifest.json', 'utf8')), used: typeof manifest = {};

const models = (pieces: Piece[]) => {
  for (const { kit, model, skin } of pieces) {
    if (kit === 'made') continue;
    if (skin) embed(`/assets/${KITS[kit].folder}/Models/Textures/${skin}.png`, `${root}assets/${KITS[kit].folder}/Models/Textures/${skin}.png`);
    const folder = '/assets/' + KITS[kit].folder + '/Models/GLB format/', glb = folder + model + '.glb', from = root + glb.slice(1);
    embed(glb, from);
    const bytes = fs.readFileSync(from), json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
    for (const image of json.images ?? []) if (image.uri) embed(folder + decodeURI(image.uri), root + (folder + decodeURI(image.uri)).slice(1));
  }
};

function gather(view: CityView, scenery: Scenery) {
  for (const id of new Set([...view.sites.map(s => s.design), ...scenery.stations.map(s => s.id), ...scenery.signals.map(s => signalPiece(s).id), ...scenery.landings.map(l => l.id)])) {
    if (!cityModels[id]) continue; // a yard or structure from the older town
    models(cityModels[id]);
    for (let turn = 0; turn < 4; turn++) {
      const key = id + '-' + turn;
      used[key] = manifest[key];
      embed('city/' + key + '.webp', art + key + '.webp');
    }
  }
  for (const id of pieceIds(view, scenery)) {
    models([{ kit: kindOf(id) as Kit, model: id.slice(kindOf(id).length + 1) }]);
    for (let turn = 0; turn < 4; turn++) embed('art/' + pictureKey(id, turn) + '.png', `${root}client/public/art/${pictureKey(id, turn)}.png`, false);
    embed(`art/kenney/${kindOf(id)}/origins.json`, `${root}client/public/art/kenney/${kindOf(id)}/origins.json`, false);
  }
}

// A step's view, without the grids: those never change.
const light = ({ view, ...s }: Step) => ({ ...s, ...(view ? { view: Object.fromEntries(Object.entries(view).filter(([, x]) => !ArrayBuffer.isView(x))) } : {}) });
type Shown = { title: string; town: TownMap; plan: CityPlan; city: City };
const tests = [['Knollwick, islands and a harbour', bridged], ['Quarry, a crowded city', crowded], ['Pine, a small town', small]] as const;
// Each test city with its railway laid round it, all at once: that takes about a minute.
// A copy to compare with: a `before` folder inside it, towns and all, or just the database from before.
const earlier = !copy ? [] : fs.existsSync(path.join(copy, 'before', 'city.db')) ? readCopy(path.join(copy, 'before')) : readCopy(copy, 'city-before.db');
const kept = out.replace('.html', '.bin');
const shown: Shown[] = !copy && again ? deserialize(fs.readFileSync(kept)) : copy
  ? readCopy(copy).flatMap((w, i) => [{ ...w, title: w.name + ', new' }, { ...earlier[i]!, title: w.name + ', before' }])
  : (await Promise.all((ages ? tests.slice(0, 2) : tests).map(([title, make]) => new Promise<Shown[]>((resolve, reject) => {
    new Worker(new URL('./render/relaidCity.ts', import.meta.url), { workerData: { name: make.name, ...(ages ? { ages: [...TOWN_STEPS] } : {}) } }).once('message', (made: (Omit<Shown, 'title'> & { age?: number })[]) => resolve(made.map(m => ({ ...m, title: ages ? `${title.split(',')[0]}, ${m.age} edits` : title })))).once('error', reject);
  })))).flat();
if (!copy) fs.writeFileSync(kept, serialize(shown));
const cities = shown.map(({ title, town, plan, city }) => {
  const demo = copy || ages ? { view: viewOf(plan, city, town), steps: [] } : demoOf(town, plan, city), { view } = demo, terrain = new Terrain(view.world, view.width, view.height), scenery = sceneryOf(view, terrain);
  // Everything it shows, and all that goes up in its demo.
  for (const v of [view, ...demo.steps.flatMap(s => s.view ?? [])]) gather(v, v === view ? scenery : sceneryOf(v, terrain));
  const spot = (s: { rect: { x: number; y: number; w: number; h: number } }) => [s.rect.x + s.rect.w / 2, s.rect.y + s.rect.h / 2] as const;
  const places: [string, number, number][] = [];
  const hall = view.sites.find(s => s.folders?.[0]?.path === '');
  if (hall) places.push(['City hall', ...spot(hall)]);
  for (const s of view.stations) places.push([s.name, ...spot(s)]);
  if (view.harbour) places.push(['Harbour', view.harbour.landing.x / 3, view.harbour.landing.y / 3]);
  scenery.bridges.forEach((b, i) => { const p = b.line[Math.floor(b.line.length / 2)]!; places.push([`Bridge ${i + 1}`, p.x / 3, p.y / 3]); });
  scenery.landings.forEach((l, i) => { if (i % 2 === 0) places.push([`Ferry ${i / 2 + 1}`, l.x / 3, l.y / 3]); });
  scenery.flyovers.forEach((f, i) => { const p = f.line[f.line.length >> 1]!; places.push([`Flyover ${i + 1}`, p.x / 3, p.y / 3]); });
  for (const s of view.sites) if (s.use === 'yard' || s.use === 'depot') places.push([s.name || s.id, ...spot(s)]);
  console.log(title, view.sites.length, 'sites,', scenery.streets.length, 'street pieces');
  return { title, view: pack(view), places, steps: demo.steps.map(light) };
});
for (const f of fs.readdirSync(root + 'client/public/art/kenney/nature')) if (f.endsWith('.png')) embed('art/kenney/nature/' + f, root + 'client/public/art/kenney/nature/' + f);

for (const f of fs.readdirSync(root + 'client/public/art/kenney/people')) if (!f.endsWith('.txt')) embed('art/kenney/people/' + f, root + 'client/public/art/kenney/people/' + f);
for (let half = 0; half < 4; half++) embed(`art/${pictureKey(BOAT, 0)}-h${half}.png`, `${root}client/public/art/${pictureKey(BOAT, 0)}-h${half}.png`);

const code = async (entry: string) => {
  const made = await build({ root, configFile: false, logLevel: 'error', build: { write: false, lib: { entry, name: 'City', formats: ['iife'] } } });
  if (!Array.isArray(made)) throw Error('Expected one library');
  return made[0]!.output[0].code;
};
const [page, worker] = await Promise.all([code('scripts/render/cityView.ts'), code('client/city/worker.ts')]);
const safe = (s: string) => s.replaceAll('</script', '<\\/script');
fs.writeFileSync(out, fs.readFileSync(root + 'scripts/render/cityView.html', 'utf8').replace('/*LABELS*/', () => fs.readFileSync(root + 'client/city/city.css', 'utf8')).replace('<!--CODE-->', () =>
  `<script>window.preview=${safe(JSON.stringify({ cities, manifest: used, files, worker }))}</script><script>${safe(page)}</script>`));
console.log(Object.keys(files).length, 'files,', (fs.statSync(out).size / 1048576).toFixed(1), 'MB', out);
process.exit(0);
