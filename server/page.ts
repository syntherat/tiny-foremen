// Serves the browser page. From the source, Vite does it, and reloads the page when
// client files change. In the npm package the page is already built (scripts/build.ts),
// so its files are sent as they are, and Vite isn't needed.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type Serve = (req: http.IncomingMessage, res: http.ServerResponse) => void;

const CLIENT_DIR = fileURLToPath(new URL('../client', import.meta.url));
const IS_BUILT = import.meta.url.endsWith('.js');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.glb': 'model/gltf-binary', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

export async function pageServer(server: http.Server): Promise<Serve> {
  if (IS_BUILT) return serveFiles(CLIENT_DIR);
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false,
    root: CLIENT_DIR,
    appType: 'spa',
    server: { middlewareMode: true, hmr: { server } },
  });
  return (req, res) => vite.middlewares(req, res, () => res.writeHead(404).end());
}

// The files in a folder, and nothing outside it.
export function serveFiles(dir: string): Serve {
  return (req, res) => {
    const file = fileFor(dir, req.url ?? '/');
    if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(404).end();
      return;
    }
    // no-cache: after an update, the browser asks again instead of showing the old page
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') res.end();
    else fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  };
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
