// Build the extension for VS Code and editors built on it (docs/editor.md) into editor/dist/, with the whole of Tiny Foremen
// in it, so nothing else has to be installed. Its terminal part is made for each kind of computer: this one's goes in.
//
// Usage:  npm run build:editor     and   npm run pack:editor   for the files the stores take (scripts/pack-editor.ts)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), at = (...parts: string[]) => path.join(ROOT, ...parts), OUT = at('editor', 'dist');
const PARTS = ['ws', '@xterm/headless', '@xterm/addon-serialize', '@lydell/node-pty', `@lydell/node-pty-${process.platform}-${process.arch}`]; // what the server needs (package.json)

execFileSync(process.execPath, [at('scripts', 'build.ts')], { stdio: 'inherit' });
fs.rmSync(OUT, { recursive: true, force: true });
await build({
  configFile: false, root: at('editor'), logLevel: 'warn',
  build: {
    outDir: OUT, target: 'node22', minify: false, copyPublicDir: false,
    lib: { entry: at('editor', 'extension.ts'), formats: ['cjs'], fileName: () => 'extension.cjs' },
    rollupOptions: { external: ['vscode', /^node:/, ...builtinModules] },
  },
});
fs.cpSync(at('dist'), path.join(OUT, 'app'), { recursive: true });
for (const part of PARTS) if (fs.existsSync(at('node_modules', part))) fs.cpSync(at('node_modules', part), path.join(OUT, 'app', 'node_modules', part), { recursive: true, filter: f => !f.endsWith('.map') });
// One version for everything: the project's own.
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
fs.writeFileSync(path.join(OUT, 'package.json'), JSON.stringify({ ...read(at('editor', 'package.json')), version: read(at('package.json')).version }, null, 2) + '\n');
for (const file of ['README.md', 'icon.png']) fs.copyFileSync(at('editor', file), path.join(OUT, file));
fs.copyFileSync(at('LICENSE'), path.join(OUT, 'LICENSE'));
console.log('built editor/dist/');
