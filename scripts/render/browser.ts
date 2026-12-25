// A headless Chrome looking at the project through Vite, for the render scripts
// (scripts/render-models.ts, scripts/render-plans.ts). Vite serves the project's root, so
// a page can import TypeScript from shared/ and read models from assets/.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { createServer, type ViteDevServer } from 'vite';

export type Session = { browser: Browser; server: ViteDevServer; url: (page: string) => string; close: () => Promise<void> };

// Google Chrome if it's there, else the newest Chrome for Testing that Playwright downloaded.
export async function launch(): Promise<Browser> {
  const args = ['--use-gl=angle', '--enable-unsafe-swiftshader', '--disable-audio-output']; // whatever happens to this computer's sound
  try {
    return await chromium.launch({ channel: 'chrome', args });
  } catch (cause) {
    const cache = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
    const shells = fs.existsSync(cache) ? fs.readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort() : [];
    const newest = shells.at(-1);
    if (!newest) throw new Error('no Chrome found, or it does not start: install Google Chrome', { cause });
    const dir = path.join(cache, newest);
    const sub = fs.readdirSync(dir).find((d) => d.startsWith('chrome-headless-shell'));
    return chromium.launch({ executablePath: path.join(dir, sub!, 'chrome-headless-shell'), args });
  }
}

export async function open(root: string): Promise<Session> {
  const server = await createServer({
    configFile: false,
    root,
    publicDir: false,
    logLevel: 'warn',
    server: { port: 0, host: '127.0.0.1' },
  });
  await server.listen();
  const address = server.httpServer!.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const browser = await launch();
  return {
    browser,
    server,
    url: (page) => `http://127.0.0.1:${port}/${page}`,
    close: async () => {
      await browser.close();
      await server.close();
    },
  };
}
