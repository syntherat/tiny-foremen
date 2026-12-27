// `tiny-foremen demo`: a finished city with a pretend crew at work, for whoever wants to look first (docs/installation.md#the-demo).
//
// It needs no project and no Claude Code. All of it is in a folder of its own that goes when it stops, on a port of its own:
// the user's settings, chats and cities are neither read nor changed.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { openStore, storeFile } from '../server/city/persistence/store.ts';
import { allWorlds, moveWorld } from '../server/city/persistence/worlds.ts';
import { folderName } from '../server/folders.ts';
import { openPage } from '../server/openPage.ts';
import { Registry } from '../server/registry.ts';
import { readKey, withKey } from '../server/terminal/key.ts';
import { saveTown } from '../server/town/saved.ts';
import type { TownMap } from '../shared/town.ts';
import { play } from './demoCrew.ts';

const PORT = 4040; //      not 4000: a browser keeps a page's key by its port, and the user's own page needs its own
const DAY = '2026-05-06T10:00'; // a clear spring morning in this city, on a working day: in snow, rain or the night a first look shows less
const PATIENCE = 60e3; // ms until the server is there
const SAVED = new URL('../demo/', import.meta.url); // the city (scripts/pack-demo.ts)
const HERE = import.meta.url, SERVER = fileURLToPath(new URL('../server/main' + HERE.slice(HERE.lastIndexOf('.')), HERE)); // .ts from the source, .js in the package

const unpack = (name: string) => gunzipSync(fs.readFileSync(new URL(name, SAVED)));
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

// The invented project and its saved city, into an empty folder.
export function layDemo(dir: string): { project: string; saves: string; files: string[] } {
  const town = JSON.parse(unpack('town.json.gz').toString()) as TownMap, root = fs.realpathSync.native(dir), saves = path.join(root, 'saves');
  const folder = path.join(root, town.name), files = town.buildings.flatMap(b => b.desks.map(d => d.file));
  for (const f of files) { fs.mkdirSync(path.dirname(path.join(folder, f)), { recursive: true }); fs.writeFileSync(path.join(folder, f), '// Corner Shop, an invented project\n'); }
  const project = folderName(folder);
  fs.mkdirSync(saves);
  fs.writeFileSync(storeFile(saves), unpack('city.db.gz'));
  const db = openStore(storeFile(saves));
  try { moveWorld(db, allWorlds(db)[0]!.id, project); } finally { db.close(); }
  saveTown({ ...town, project }, saves);
  const list = new Registry(saves);
  list.set(project, 'started');
  list.call(project, 'Corner Shop');
  return { project, saves, files };
}

// This port, or any free one if somebody has it.
const portFrom = (wanted: number) => new Promise<number>((done, fail) => {
  const s = net.createServer();
  s.once('error', err => { if (wanted) portFrom(0).then(done, fail); else fail(err); });
  s.listen(wanted, '127.0.0.1', () => { const { port } = s.address() as net.AddressInfo; s.close(() => done(port)); });
});

export async function demo(): Promise<void> {
  console.log('Tiny Foremen demo: an invented web shop, with a pretend crew at work.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiny-foremen-demo-')), { project, saves, files } = layDemo(dir);
  const port = await portFrom(Number(process.env.PORT ?? PORT)), base = `http://127.0.0.1:${port}`;
  // Its own home too: the server looks there for past work and chats.
  const { CLAUDE_CONFIG_DIR: _, ...env } = process.env;
  const server = spawn(process.execPath, [SERVER, project], { env: { ...env, HOME: dir, USERPROFILE: dir, TINY_FOREMEN_DIR: saves, TINY_FOREMEN_DEMO: '1', PORT: String(port) }, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
  let complaints = '', leaving = false;
  server.stderr!.on('data', d => { complaints = (complaints + d).slice(-4000); });
  const gone = new Promise<void>(done => { server.once('exit', () => done()); server.once('error', err => { complaints += err.message; done(); }); });
  const stop = async (code: number) => {
    if (leaving) return;
    leaving = true;
    server.kill();
    await Promise.race([gone, wait(4000)]);
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch { /* the computer clears this folder by itself */ }
    process.exit(code);
  };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => void stop(0));
  void gone.then(() => { if (!leaving) { console.error(`The demo stopped by itself.\n${complaints}`); void stop(1); } });

  const query = `?project=${encodeURIComponent(project)}`;
  for (const end = Date.now() + PATIENCE; ; await wait(150)) {
    if (await fetch(`${base}/api/city${query}`).then(r => r.status === 200, () => false)) break;
    if (Date.now() > end) { console.error(`The demo did not start.\n${complaints}`); return stop(1); }
  }
  void play({
    files, wait,
    hook: body => fetch(`${base}/hooks/claude`, { method: 'POST', body: JSON.stringify({ cwd: project, ...body }) }).then(() => {}, () => {}),
    write: (file, text) => { fs.mkdirSync(path.dirname(path.join(project, file)), { recursive: true }); fs.writeFileSync(path.join(project, file), text); },
    at: file => path.join(project, file),
    // Somebody opened the page: from then on it is in the list of cities as used.
    seen: async () => { while (!leaving && !await fetch(`${base}/api/chart`).then(async r => ((await r.json()) as { islands: { used: number }[] }).islands.some(i => i.used > 0), () => false)) await wait(500); },
    over: () => leaving,
  });
  const page = withKey(`${base}/${query}&date=${DAY}`, readKey(saves));
  console.log(`  ${page}\n\nIt touches nothing of yours, and is gone when you stop it (Ctrl+C).\nA city of your own: run  npx tiny-foremen  in your project's folder.`);
  if (!process.env.NO_OPEN) openPage(page);
}
