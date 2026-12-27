// Build what goes to npm into dist/:
//
//   dist/cli, dist/server, dist/shared   the command and the server, as plain JavaScript
//   dist/client                          the page, bundled by Vite (with three.js in it) and the art
//   dist/hooks                           the hooks the command offers to add
//   dist/demo                            the city of `tiny-foremen demo`
//   dist/package.json                    its version
//   dist/licenses                        the licence of what's bundled into the page
//
// Working on the code doesn't need this: `npm start` runs the TypeScript directly.
//
// Usage:  npm run build     (npm pack and npm publish run it too)

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { version } from '../server/packedPage.ts';
import { packPage } from './pack-page.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = path.join(ROOT, 'dist');
const at = (...parts: string[]) => path.join(ROOT, ...parts);

fs.rmSync(DIST, { recursive: true, force: true });

execFileSync(process.execPath, [at('node_modules/typescript/bin/tsc'), '-p', at('tsconfig.build.json')], { stdio: 'inherit' });

await packPage(path.join(DIST, 'client'), version([at('client', 'public')]), true);

// Says that these are modules, wherever they are put, and which version they are (server/version.ts).
const { version: release } = JSON.parse(fs.readFileSync(at('package.json'), 'utf8')) as { version: string };
fs.writeFileSync(path.join(DIST, 'package.json'), JSON.stringify({ type: 'module', version: release }) + '\n');
fs.cpSync(at('hooks'), path.join(DIST, 'hooks'), { recursive: true });
fs.cpSync(at('demo'), path.join(DIST, 'demo'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'licenses'));
fs.copyFileSync(at('node_modules/three/LICENSE'), path.join(DIST, 'licenses', 'three.txt'));
fs.copyFileSync(at('node_modules/@xterm/xterm/LICENSE'), path.join(DIST, 'licenses', 'xterm.txt'));
console.log('built dist/');
