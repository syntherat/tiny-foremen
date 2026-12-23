// Review pictures of the car parks, paved ('new') and on a dirt road ('dirt'), each with its street and a few cars.
//   node scripts/render-parking-look.ts [design ...]     into assets/rendered/parking-look/
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DIRT } from '../shared/city/parking.ts';
import { PARTS } from '../shared/city/parkingParts.ts';
import { open } from './render/browser.ts';
import { SHARP, type Job, type Piece, type Rendered } from './render/scene.ts';

const out = new URL('../assets/rendered/parking-look/', import.meta.url), only = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const NAMES: [id: string, name: string, w: number, d: number, cars: [number, number, number][]][] = [
  ['lot0', 'Street lot', 3, 2, [[-0.833, -0.65, 0], [-0.167, -0.65, 0], [0.5, -0.65, 0], [-0.967, 0.65, 2], [0.633, 0.65, 2]]],
  ['parking-pocket', 'Pocket pair', 1, 1, [[0.21, -0.067, 0]]],
  ['parking-lane', 'Garden lane', 1, 2, [[-0.19, -0.223, 1], [-0.19, 0.587, 1]]],
  ['parking-solar', 'Solar court', 2, 2, [[-0.21, -0.51, 0], [0.63, -0.51, 0]]],
  ['parking-side', 'Office side bay', 2, 1, [[0.62, 0, 0]]],
  ['parking-rear', 'Workshop court', 2, 2, [[0.225, -0.53, 0]]],
  ['lot2', 'Solar car park', 7, 4, [...[-2.5, -1.833, -0.833, -0.167, 0.5, 1.5, 2.167].map((x): [number, number, number] => [x, -1.65, 0]), ...[-2.3, -1.3, -0.967, 0.967, 1.633, 2.633].map((x): [number, number, number] => [x, 1.65, 2]), ...[-2.633, -1.967, -0.633, 0.967, 2.3].map((x): [number, number, number] => [x, 0.25, 0]), ...[-1.633, -0.967, 1.3, 2.633].map((x): [number, number, number] => [x, -0.25, 2])]],
  ['lot1', 'Tree-lined lot', 5, 3, [[-1.633, 0, 2], [-0.967, 0, 2], [0.967, 0, 0], [1.967, 0, 0], [-1.833, -1.183, 0], [-1.167, -1.183, 0], [-0.5, -1.183, 0], [0.167, -1.183, 0], [0.5, -1.183, 0], [1.5, -1.183, 0], [-1.633, 1.183, 2], [-0.967, 1.183, 2], [0.633, 1.183, 2], [1.3, 1.183, 2]]],
];
const KINDS = ['car-sedan-blue', 'car-suv-white', 'car-hatchback-red', 'car-van-white', 'car-sedan-silver'];
const session = await open(fileURLToPath(new URL('..', import.meta.url)));
try {
  const page = await session.browser.newPage();
  page.on('pageerror', e => console.log(e.message)); page.on('console', m => { if (m.type() === 'error') console.log(m.text().slice(0, 300)); });
  await page.goto(session.url('scripts/render/index.html'));
  await page.waitForFunction(() => 'renderReady' in window);
  for (const f of ['scale', 'districts', 'cityBuildings']) await page.evaluate(async url => { await import(url); }, '/scripts/render/' + f + '.ts');
  // On a dirt road: the cars stand where the real ones do.
  for (const [id, name, w, d] of NAMES) if (DIRT[id] && (!only.length || only.includes(id))) for (const turn of [0, 1, 2, 3]) {
    const pieces: Piece[] = [...Array.from({ length: w }, (_, i): Piece => ({ kit: 'made', model: 'gravel-straight', x: i - (w - 1) / 2, z: d / 2 + 0.5, turn: 0 })), { kit: 'made', model: `ground-dirt-${id}` }, ...PARTS['dirt-' + id]!.map((p): Piece => ({ kit: 'made', model: p.design, x: p.x, z: p.z })),
      ...DIRT[id]!.stalls.flatMap((s, n): Piece[] => n * 5 % 8 < 4 || w === 1 && n !== 1 ? [{ kit: 'made', model: ['car-pickup-green', 'car-pickup-work-white', ...KINDS][n % 7]!, x: s.x / 3, z: s.z / 3, turn: Math.atan2(s.way.x, s.way.y) / (Math.PI / 2), y: 0.012 }] : [])];
    const { png, width, height } = await page.evaluate(async job => (window as unknown as { renderJob(j: Job): Promise<Rendered> }).renderJob(job), { id, turn, pieces });
    fs.writeFileSync(new URL(`${id}-dirt${turn || ''}.png`, out), Buffer.from(png.split(',')[1]!, 'base64'));
    if (!turn) console.log(name, 'dirt', width / SHARP, height / SHARP);
  }
  for (const [id, name, w, d, cars] of NAMES) if (!only.length || only.includes(id)) for (const turn of [0, 1, 2, 3]) {
    const street: Piece[] = Array.from({ length: w }, (_, i) => ({ kit: 'roads', model: 'road-straight', x: i - (w - 1) / 2, z: d / 2 + 0.5, turn: 0 }));
    const pieces: Piece[] = [...street, { kit: 'made', model: `ground-${id}` }, ...PARTS[id]!.map(p => ({ kit: 'made' as const, model: p.design, x: p.x, z: p.z })),
      ...cars.map(([x, z, t], i) => ({ kit: 'made' as const, model: KINDS[i % KINDS.length]!, x, z, turn: t, y: 0.012 }))];
    const { png, width, height } = await page.evaluate(async job => (window as unknown as { renderJob(j: Job): Promise<Rendered> }).renderJob(job), { id, turn, pieces });
    fs.writeFileSync(new URL(`${id}-new${turn || ''}.png`, out), Buffer.from(png.split(',')[1]!, 'base64'));
    if (!turn) console.log(name, 'paved', width / SHARP, height / SHARP);
  }
} finally { await Promise.race([session.close(), new Promise(r => setTimeout(r, 3000))]); }
process.exit(0);
