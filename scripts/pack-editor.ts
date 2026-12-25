// The extension as the files the stores take, into vsix/: one for each kind of computer, as the part that runs terminals is
// made for each (docs/releasing.md). Any computer can make all of them: the parts for the others come from npm, as package-lock.json has them.
//
// Usage:  npm run pack:editor                  all of them
//         npm run pack:editor -- darwin-arm64  only this one
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VSCE = '@vscode/vsce@4.1.1';
const TARGETS = ['darwin-arm64', 'darwin-x64', 'linux-x64', 'linux-arm64', 'win32-x64', 'win32-arm64'];
const ROOT = fileURLToPath(new URL('..', import.meta.url)), at = (...parts: string[]) => path.join(ROOT, ...parts), OUT = at('vsix');
const PTY = path.join(at('editor', 'dist'), 'app', 'node_modules', '@lydell');

const asked = process.argv.slice(2), targets = asked.length ? asked : TARGETS;
for (const t of targets) if (!TARGETS.includes(t)) throw new Error(`no such kind of computer: ${t} (${TARGETS.join(', ')})`);

const run = (command: string, args: string[], cwd: string) => execFileSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });

execFileSync(process.execPath, [at('scripts', 'build-editor.ts')], { stdio: 'inherit' });
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT);
const { version } = JSON.parse(fs.readFileSync(at('package.json'), 'utf8')) as { version: string };
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'tiny-foremen-pack-'));
try {
  for (const target of targets) {
    const [system, chip] = target.split('-') as [string, string], own = path.join(temp, target), part = `node-pty-${target}`;
    fs.mkdirSync(own);
    for (const file of ['package.json', 'package-lock.json']) fs.copyFileSync(at(file), path.join(own, file));
    run('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', `--os=${system}`, `--cpu=${chip}`], own);
    for (const there of fs.readdirSync(PTY)) if (there.startsWith('node-pty-')) fs.rmSync(path.join(PTY, there), { recursive: true });
    fs.cpSync(path.join(own, 'node_modules', '@lydell', part), path.join(PTY, part), { recursive: true, filter: f => !f.endsWith('.map') });
    run('npx', ['--yes', VSCE, 'package', '--no-dependencies', '--target', target, '--out', `../../vsix/tiny-foremen-${version}-${target}.vsix`], at('editor', 'dist')); // from there: Windows' shell would take a folder with a space in its name for two
  }
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
console.log(`packed ${targets.length} into vsix/`);
