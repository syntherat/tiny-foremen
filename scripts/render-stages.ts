// The stage of a concert, the stalls and what else stands at an event (docs/events.md), each from all four sides, and
// for each stadium what its near stand hides of its pitch. The band and the crowd are painted between them.
//   node scripts/render-stages.ts        client/public/art/stages/*.webp and stages.json
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONCERTS } from '../shared/city/concert.ts';
import { BOWLS } from '../shared/city/stands.ts';
import { open } from './render/browser.ts';
import { cityModels } from './render/cityModels.ts';
import { sheetName, STAGE_SIZE } from '../shared/city/stagePieces.ts';
import type { Job, Piece, Rendered } from './render/scene.ts';

const root = fileURLToPath(new URL('../', import.meta.url)), out = root + 'client/public/art/stages/', WIDE = 1024;
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const made = (model: string, more: Partial<Piece> = {}): Piece => ({ kit: 'made', model, ...more });
const MODELS = [...['deck', 'fore', 'rear', 'roof', 'gear', 'desk'].map(n => 'concert-' + n), ...['fruit', 'greens', 'flowers', 'bread', 'pots', 'grill', 'drinks', 'sweets'].map(n => 'stall-' + n), 'fair-table', 'fair-loos', 'fair-tree', 'fair-lights', 'fair-lights-across'];
type Task = { id: string; jobs: [Job, Job?]; air?: readonly [number, number, number, number] };
const tasks: Task[] = [0, 1, 2, 3].flatMap(turn => [
  ...MODELS.map((m): Task => ({ id: `${m}@${turn}`, jobs: [{ id: m, turn, pieces: [made(m, { size: m.startsWith('concert') ? STAGE_SIZE : 1 })] }] })),
  // The air over the pitch, as a block: all of it, less what is seen of it past the stands.
  ...CONCERTS.map((d): Task => { const { w, d: deep, up } = BOWLS[d]!.pitch, job = { id: d, turn, pieces: [made('air')], hides: cityModels[d]! }; return { id: `front-${d}@${turn}`, air: [w + 0.1, 1.7, deep + 0.1, up], jobs: [job, { ...job, seeThrough: true }] }; }),
]);
type Cut = { id: string; url: string; w: number; h: number; ox: number; oy: number };
const session = await open(root), cuts: Cut[] = [];
try {
  const pages = await Promise.all(Array.from({ length: 4 }, async () => {
    const page = await session.browser.newPage();
    page.on('pageerror', e => { console.error('page:', e.message); process.exitCode = 1; });
    await page.goto(session.url('scripts/render/index.html'));
    await page.waitForFunction(() => 'renderReady' in window);
    for (const f of ['scale', 'districts', 'cityBuildings']) await page.evaluate(async url => { await import(url); }, '/scripts/render/' + f + '.ts');
    for (let task = tasks.shift(); task; task = tasks.shift()) {
      cuts.push(await page.evaluate(async ({ id, jobs, air }: Task) => {
        if (air) { const { MADE, box } = await import('/scripts/render/made.ts' as string); MADE['air'] = () => box(air[0], air[1], air[2], 0xffffff, 0, air[3], 0, 0); }
        const draw = async (j: Job) => { const r = await (window as unknown as { renderJob(j: Job): Promise<Rendered> }).renderJob(j), image = new Image(); image.src = r.png; await image.decode(); return { image, r }; };
        const { image, r } = await draw(jobs[0]), c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
        const pen = c.getContext('2d', { willReadFrequently: true })!; pen.drawImage(image, 0, 0);
        if (jobs[1]) { pen.globalCompositeOperation = 'source-out'; pen.drawImage((await draw(jobs[1])).image, 0, 0); }
        const { data } = pen.getImageData(0, 0, c.width, c.height);
        let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (data[(y * c.width + x) * 4 + 3]! > 3) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = y; }
        const w = Math.max(1, x1 - x0 + 1), h = Math.max(1, y1 - y0 + 1), small = document.createElement('canvas'); small.width = w; small.height = h;
        if (x1 >= 0) small.getContext('2d')!.drawImage(c, -x0, -y0);
        return { id, url: small.toDataURL(), w, h, ox: x0 - r.originX, oy: y0 - r.originY };
      }, task));
    }
    return page;
  }));
  // One picture for each side, packed on shelves, the highest first.
  const sheets = new Map<string, Cut[]>(), where: Record<string, readonly number[]> = {};
  for (const c of cuts.sort((a, b) => b.h - a.h || (a.id < b.id ? -1 : 1))) { const [model, turn] = c.id.split('@'), name = sheetName(model!, Number(turn)); sheets.set(name, [...sheets.get(name) ?? [], c]); }
  for (const [name, list] of sheets) {
    let x = 0, y = 0, high = 0, wide = 0;
    const at = list.map(({ w, h }) => { if (x && x + w > WIDE) { x = 0; y += high + 2; high = 0; } const spot = [x, y] as const; x += w + 2; wide = Math.max(wide, x); high = Math.max(high, h); return spot; });
    const url = await pages[0]!.evaluate(async ({ list, at, wide, high }: { list: Cut[]; at: (readonly [number, number])[]; wide: number; high: number }) => {
      const c = document.createElement('canvas'); c.width = wide; c.height = high;
      for (const [i, { url }] of list.entries()) { const image = new Image(); image.src = url; await image.decode(); c.getContext('2d')!.drawImage(image, at[i]![0], at[i]![1]); }
      return c.toDataURL('image/webp', 0.92);
    }, { list, at, wide, high: y + high });
    fs.writeFileSync(`${out}${name}.webp`, Buffer.from(url.split(',')[1]!, 'base64'));
    list.forEach(({ id, w, h, ox, oy }, i) => { where[id] = [...at[i]!, w, h, ox, oy]; });
  }
  fs.writeFileSync(out + 'stages.json', JSON.stringify(Object.fromEntries(Object.entries(where).sort(([a], [b]) => a < b ? -1 : 1))) + '\n');
  console.log(cuts.length, 'pieces on', sheets.size, 'sheets');
} finally { await Promise.race([session.close(), new Promise(r => setTimeout(r, 3000))]); }
process.exit(process.exitCode ?? 0);
