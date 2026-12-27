// Opens a made-up city in two real pages, one of them turned a quarter, lets it grow, and fails if a page throws,
// stands still, shows an empty picture, shows a building finished before its crew has built it, or loses the rain or a building. The unit tests can't see any of that: it needs a browser that draws in 3D.
//
// Usage:  npm run check:page      (about a minute; needs a Chrome, as scripts/render/browser.ts finds it)
//
// Everything is in a throwaway folder: your own cities and the server on port 4000 are never touched.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser } from 'playwright-core';
import type { CityView } from '../shared/city/view.ts';
import type { Work } from '../client/city/growth.ts';
import { withLevels } from '../shared/work.ts';
import { setPeople } from '../server/city/people.ts';
import { switchWorlds } from '../server/city/switch.ts';
import { buildModernTown } from '../server/town/planned.ts';
import { saveTown } from '../server/town/saved.ts';
import { launch } from './render/browser.ts';

const FOLDERS = ['', 'src', 'src/shop', 'src/maps', 'src/ui', 'server', 'server/jobs', 'docs', 'tests', 'data'];
const FILES = FOLDERS.flatMap(f => ['a.ts', 'b.ts', 'c.ts'].map(n => path.posix.join(f, n)));
const EDITS = 40; //          enough for its people to need something new
const PATIENCE = 90_000; //   ms for any one step: CI draws without a graphics card

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foremen-page-')), project = path.join(dir, 'Orchard'), saves = path.join(dir, 'saves');
for (const f of FILES) { fs.mkdirSync(path.dirname(path.join(project, f)), { recursive: true }); fs.writeFileSync(path.join(project, f), '\n'); }

// Always the same city, whatever the folder is called.
saveTown(withLevels({ ...buildModernTown('/fixtures/Page', FILES), project }, { folders: { src: 60, server: 45 }, total: 105, trips: 0 }), saves);
switchWorlds(saves);
setPeople(saves, true);

const port = await new Promise<number>(done => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as net.AddressInfo; s.close(() => done(port)); }); });
const here = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [fileURLToPath(new URL('../server/main.ts', import.meta.url)), project], { env: { ...process.env, PORT: String(port), TINY_FOREMEN_DIR: saves }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
for (const out of [server.stdout, server.stderr]) out.on('data', d => { log += d; });

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const hook = (event: string, more: object = {}) => fetch(here + '/hooks/claude', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session_id: 'check', cwd: project, hook_event_name: event, ...more }) });
async function edits(): Promise<void> {
  for (let i = 0; i < EDITS; i++) for (const event of ['PreToolUse', 'PostToolUse']) await hook(event, { tool_name: 'Edit', tool_input: { file_path: path.join(project, FILES[i * 7 % FILES.length]!) } });
}

// The 3D city's insides (client/three/scene.ts), which only a check may look at.
type Inside = {
  isReady: boolean; growing3: boolean; last: number; city: CityView; canvas: HTMLCanvasElement; draw(): void; rotate(by: number): Promise<void>;
  up: { crews: Map<string, unknown>; growth: { works: Map<string, Work>; progress(w: Work, time: number): number } }; stands: { has(id: string): boolean; kept(id: string): boolean };
  slots: { ids: (string | undefined)[] }[]; weather: { drops: { visible: boolean } };
};
declare global { interface Window { city: Inside; early: { pictures: number; begun: Set<string>; seen: Set<string> } } }

// One page, turned so many quarters. What it gives back watches the city grow in it.
async function watch(browser: Browser, name: string, turns: number): Promise<() => Promise<void>> {
  const page = await (await browser.newContext({ viewport: { width: 900, height: 600 } })).newPage(), errors: string[] = [];
  page.on('pageerror', e => errors.push(e.stack ?? e.message));
  // A picture that is missing counts too; only the tab's icon, which browsers ask for by themselves, does not.
  page.on('console', m => { if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(`${m.text()} ${m.location().url}`); });
  const fine = () => assert.deepEqual(errors, [], `no errors in the page (${name})`);
  // Until this is so in the page; an error there ends it at once.
  const until = async (what: string, is: () => boolean) => {
    for (const end = Date.now() + PATIENCE; !await page.evaluate(is);) { fine(); assert.ok(Date.now() < end, `in time: ${what} (${name})`); await wait(200); }
    console.log(`ok  ${what} (${name})`);
  };
  const whole = async (what: string) => {
    const { colours, rain, lost } = await page.evaluate(() => {
      const { city } = window, small = Object.assign(document.createElement('canvas'), { width: 90, height: 60 }), pen = small.getContext('2d')!;
      city.draw(); pen.drawImage(city.canvas, 0, 0, 90, 60); // at once: the browser empties the canvas after each picture
      const { data } = pen.getImageData(0, 0, 90, 60), seen = new Set<number>();
      for (let i = 0; i < data.length; i += 4) seen.add(data[i]! >> 4 << 8 | data[i + 1]! >> 4 << 4 | data[i + 2]! >> 4);
      return { colours: seen.size, rain: city.weather.drops.visible, lost: city.city.sites.filter(s => !city.stands.has(s.id)).map(s => s.id) };
    });
    fine();
    assert.ok(colours > 20, `the city is drawn: ${colours} colours (${name})`);
    assert.ok(rain, `it rains over the city (${name})`);
    assert.deepEqual(lost, [], `every building stands (${name})`);
    const frame = () => page.evaluate(() => window.city.last), before = await frame();
    await wait(1000);
    assert.ok(await frame() > before, `the page still moves (${name})`);
    fine();
    console.log(`ok  ${what}, ${colours} colours (${name})`);
  };

  // Rain, by day: so there is something in the sky, and light to see the city by.
  await page.goto(`${here}/?weather=rain&hour=13&weekend=0&project=${encodeURIComponent(project)}`, { timeout: PATIENCE });
  await until('the city opens', () => !!window.city?.isReady && !!document.getElementById('blueprint')?.hidden);
  if (turns) await page.evaluate(n => window.city.rotate(n), turns);
  await whole('all well before it grows');
  // After every picture: is a building in it as finished that its crew has only just begun?
  await page.evaluate(() => {
    const { city } = window, early = window.early = { pictures: 0, begun: new Set<string>(), seen: new Set<string>() }, draw = city.draw.bind(city);
    city.draw = (...a: []) => {
      draw(...a); early.pictures++;
      const there = new Set(city.slots.flatMap(s => s.ids)), { works } = city.up.growth;
      for (const w of works.values()) {
        if (w.cells || w.air || !there.has(w.id) || (w.was || w.station?.was) && !there.has('was:' + w.id)) continue; // before the new city stands, this is the old one
        early.begun.add(w.id);
        if (city.up.growth.progress(w, performance.now()) < 0.9 && city.stands.kept(w.id)) early.seen.add(w.id);
      }
    };
  });
  const count = () => page.evaluate(() => window.city.city.sites.length), before = await count();
  return async () => {
    await until('builders come', () => window.city.up.crews.size > 0);
    await until('they finish', () => !window.city.growing3 && !window.city.up.growth.works.size);
    const { pictures, begun, seen } = await page.evaluate(() => ({ pictures: window.early.pictures, begun: [...window.early.begun], seen: [...window.early.seen] }));
    assert.ok(begun.length, `building sites were seen (${name})`);
    assert.deepEqual(seen, [], `no building is there before it is built (${name})`);
    console.log(`ok  no building shows before it is built: ${begun.length} sites, ${pictures} pictures (${name})`);
    const after = await count();
    assert.ok(after > before, `the city has more buildings (${before}, then ${after})`);
    await whole(`all well after it grew from ${before} to ${after}`);
  };
}

let browser: Browser | undefined;
try {
  for (let i = 0; !await fetch(here + '/health').then(r => r.ok, () => false); i++) { assert.ok(i < 100, 'the server starts'); await wait(100); }
  browser = await launch();
  const pages = await Promise.all([watch(browser, 'as it opens', 0), watch(browser, 'turned', 1)]);
  await edits();
  await Promise.all(pages.map(grown => grown()));
  console.log('The page is fine.');
} catch (err) {
  console.error(log.split('\n').filter(l => !/ (edit|done) /.test(l)).slice(-15).join('\n'));
  console.error(err);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
