// Build what goes to npm into dist/:
//
//   dist/cli, dist/server, dist/shared   the command and the server, as plain JavaScript
//   dist/client                          the page, bundled by Vite (with Phaser in it) and the art
//   dist/hooks                           the hooks the command offers to add
//   dist/licenses                        the licence of what's bundled into the page
//
// Working on the code doesn't need this: `npm start` runs the TypeScript directly.
//
// Usage:  npm run build     (npm pack and npm publish run it too)

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = path.join(ROOT, 'dist');
const at = (...parts: string[]) => path.join(ROOT, ...parts);

fs.rmSync(DIST, { recursive: true, force: true });

execFileSync(process.execPath, [at('node_modules/typescript/bin/tsc'), '-p', at('tsconfig.build.json')], { stdio: 'inherit' });

await build({
  configFile: false,
  root: at('client'),
  logLevel: 'warn',
  build: { outDir: path.join(DIST, 'client'), emptyOutDir: false, target: 'es2023', chunkSizeWarningLimit: 3000 }, // Phaser is big
});

fs.cpSync(at('hooks'), path.join(DIST, 'hooks'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'licenses'));
fs.copyFileSync(at('node_modules/phaser/LICENSE.md'), path.join(DIST, 'licenses', 'phaser.md'));
fs.copyFileSync(at('node_modules/@xterm/xterm/LICENSE'), path.join(DIST, 'licenses', 'xterm.txt'));
console.log('built dist/');
