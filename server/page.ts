// Serves the browser page. From the source, Vite does it, and reloads the page when
// client files change. In the npm package the page is already built (scripts/build.ts),
// so its files are sent as they are, and Vite isn't needed. The user's phone always gets
// a built page (packedPage.ts): from the source it would be far too much to send.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { isLocalHost } from './localHost.ts';
import { PackedPage } from './packedPage.ts';
import { wantsPacked } from './send.ts';

type Serve = (req: http.IncomingMessage, res: http.ServerResponse) => void;
export type PageServer = { serve: Serve; forPhone: () => void }; // forPhone: one is expected, so get its page ready

const CLIENT_DIR = fileURLToPath(new URL('../client', import.meta.url));
const IS_BUILT = import.meta.url.endsWith('.js');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.glb': 'model/gltf-binary', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

export async function pageServer(server: http.Server): Promise<PageServer> {
  if (IS_BUILT) return { serve: serveFiles([CLIENT_DIR]), forPhone: () => {} };
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false,
    root: CLIENT_DIR,
    appType: 'spa',
    // The art is thousands of files. On Windows, watching each holds the server up for seconds: there, new art needs a restart.
    server: { middlewareMode: true, hmr: { server }, watch: process.platform === 'win32' ? { ignored: ['**/public/art/**'] } : undefined },
  });
  const fromSource: Serve = (req, res) => vite.middlewares(req, res, () => res.writeHead(404).end());
  const packed = new PackedPage(), files = serveFiles([packed.dir, path.join(CLIENT_DIR, 'public')]);
  let there = false; // the packed page
  return {
    forPhone: () => void packed.ready(),
    serve: async (req, res) => {
      if (isLocalHost(req.headers.host)) { fromSource(req, res); return; }
      // The page itself asks for the newest; its parts are there then.
      if (!there || new URL(req.url ?? '/', 'http://localhost').pathname === '/') there = await packed.ready();
      if (there) { files(req, res); return; }
      req.headers.host = `127.0.0.1:${req.socket.localPort}`; // Vite answers only this computer's names; who asks was checked (main.ts)
      fromSource(req, res);
    },
  };
}

const PACKS = new Set(['.html', '.js', '.css', '.json', '.glb', '.txt', '.md']); // the pictures are packed already
const STAYS = 'private, max-age=31536000, immutable'; // a year
const gzip = promisify(zlib.gzip);

// The files in these folders, the first that has it, and nothing outside them.
export function serveFiles(dirs: string[]): Serve {
  const kept = new Map<string, { at: number; packed: Buffer }>();
  return async (req, res) => {
    // Under a version, or with one in its name: it never changes there, so a browser need not ask again.
    const asked = req.url ?? '/', url = asked.replace(/^\/art\/~\w+\//, '/art/'), stays = url !== asked || /^\/assets\//.test(url);
    if (url.startsWith('/art/many?')) { await many(dirs, url, res); return; }
    const file = dirs.map(d => fileFor(d, url)).find(f => f);
    if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(404).end();
      return;
    }
    // no-cache: after an update, the browser asks again instead of showing the old page
    const kind = path.extname(file), head = { 'Content-Type': TYPES[kind] ?? 'application/octet-stream', 'Cache-Control': stays ? STAYS : 'no-cache' };
    if (PACKS.has(kind) && req.method === 'GET' && wantsPacked(req)) {
      try {
        const at = fs.statSync(file).mtimeMs, was = kept.get(file), packed = was?.at === at ? was.packed : await gzip(await fs.promises.readFile(file));
        kept.set(file, { at, packed });
        res.writeHead(200, { ...head, 'Content-Encoding': 'gzip' }).end(packed);
      } catch { res.destroy(); }
      return;
    }
    res.writeHead(200, head);
    if (req.method === 'HEAD') res.end();
    else fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  };
}

const MOST = 500; // in one bundle

// Several pictures in one answer, one behind the other; the header says how long each is (client/artBundles.ts).
async function many(dirs: string[], url: string, res: http.ServerResponse): Promise<void> {
  const files = url.slice(url.indexOf('?') + 1).split(',').map(name => dirs.map(d => fileFor(d, `/art/${name}`)).find(f => f));
  if (files.length > MOST || files.some(f => !f)) { res.writeHead(404).end(); return; }
  try {
    const parts = await Promise.all(files.map(f => fs.promises.readFile(f!)));
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Art-Sizes': parts.map(p => p.length).join(','), 'Cache-Control': STAYS }).end(Buffer.concat(parts));
  } catch { res.destroy(); }
}

export function fileFor(dir: string, url: string): string | undefined {
  let name: string;
  try {
    name = decodeURIComponent(url.split('?')[0]!);
  } catch {
    return undefined;
  }
  if (name.includes('\0')) return undefined;
  const file = path.join(dir, name === '/' ? 'index.html' : name);
  if (!file.startsWith(dir + path.sep)) return undefined;
  return fs.statSync(file, { throwIfNoEntry: false })?.isFile() ? file : undefined;
}
