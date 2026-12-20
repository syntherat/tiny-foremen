// Draw the town's characters (shared/cast.ts) as sheets of frames, straight into the page's art:
//
//   client/public/art/kenney/people/<character>.png   every move, 8 ways round, with its face
//   client/public/art/kenney/people/cast.json         a frame's size, the feet, the tops of the heads
//
//   node scripts/render-cast.ts
//
// It needs assets/kenney_mini-characters and a Chrome, as scripts/render-models.ts does; with
// python3 and Pillow the sheets are shrunk to 256 colours.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { allFrames, BUILDER, CAST, CAST_MOVES, CELL, COLUMNS, type CastInfo, type CastMove } from '../shared/cast.ts';
import { open } from './render/browser.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const KIT = path.join(ROOT, 'assets', 'kenney_mini-characters');
const OUT = path.join(ROOT, 'client', 'public', 'art', 'kenney', 'people');
const SIZE = 1.75; // people are drawn this much bigger than true size next to the buildings, or you'd hardly see them

if (!fs.existsSync(KIT)) {
  console.error('assets/kenney_mini-characters is missing: download the kits first (docs/art.md, "The modern kits")');
  process.exit(1);
}

const session = await open(ROOT);
try {
  const page = await session.browser.newPage();
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.goto(session.url('scripts/render/index.html'));
  await page.waitForFunction(() => (window as unknown as { renderReady?: boolean }).renderReady === true, null, { timeout: 60_000 });

  fs.mkdirSync(OUT, { recursive: true });
  fs.copyFileSync(path.join(KIT, 'License.txt'), path.join(OUT, 'License.txt'));
  const heads: CastInfo['heads'] = {};
  const files: string[] = [];
  for (const id of [...CAST, BUILDER]) {
    const frames = allFrames().map(({ name, dir, n }) => {
      const { anim, move, face, frames: count }: CastMove = CAST_MOVES[name];
      // eighth 0 faces S (dir 4), and they count the other way round
      return { piece: { kit: 'people', model: `character-${id}`, anim, move, face, t: n / count, size: SIZE }, eighth: (4 - dir + 8) % 8 };
    });
    const got = await page.evaluate(
      (job) => (window as unknown as { renderSheet(j: unknown): Promise<{ png: string; heads: [number, number][] }> }).renderSheet(job),
      { frames, columns: COLUMNS, ...CELL },
    );
    const file = path.join(OUT, `${id}.png`);
    fs.writeFileSync(file, Buffer.from(got.png.split(',')[1]!, 'base64'));
    files.push(file);
    heads[id] = got.heads;
    console.log(id);
  }
  const info: CastInfo = { ...CELL, heads };
  fs.writeFileSync(path.join(OUT, 'cast.json'), JSON.stringify(info) + '\n');
  try {
    execFileSync('python3', [path.join(ROOT, 'scripts', 'render', 'shrink.py'), ...files]);
  } catch {
    console.warn('no python3 with Pillow: the sheets stay at full size');
  }
} finally {
  await session.close();
}
