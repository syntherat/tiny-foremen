#!/usr/bin/env node
// The `tiny-foremen` command.
//
//   tiny-foremen [path]   start the server for a project (default: this folder), offer to
//                        add any missing Claude Code hooks, and open the page
//   tiny-foremen hooks    only add the missing hooks (asks first, keeps a backup)
//   tiny-foremen fresh [path]   forget a project's saved town: the next start lays it out afresh
//
// PORT=5000 tiny-foremen  uses another port (and points the hooks there).
// NO_OPEN=1 tiny-foremen  doesn't open the browser.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { forgetTown } from '../server/town/saved.ts';
import { mergeHooks, missingHooks, ourHooks, type Settings } from './hooks.ts';

const PORT = Number(process.env.PORT ?? 4000);
const PAGE = `http://127.0.0.1:${PORT}`;
const HOOK_URL = `${PAGE}/hooks/claude`;
const SETTINGS = path.join(os.homedir(), '.claude', 'settings.json');
const BACKUP = `${SETTINGS}.bak-tinyforemen`;
const TEMPLATE = fileURLToPath(new URL('../hooks/claude-settings.json', import.meta.url));
const SERVER = fileURLToPath(new URL('../server/main.ts', import.meta.url));

const [first, ...rest] = process.argv.slice(2);
if (first === 'hooks') {
  await offerHooks({ always: true });
} else if (first === 'fresh' && rest.length <= 1) {
  await fresh(path.resolve(rest[0] ?? process.cwd()));
} else if (first === '-h' || first === '--help' || rest.length > 0) {
  console.log('usage: tiny-foremen [path]   or   tiny-foremen hooks   or   tiny-foremen fresh [path]');
} else {
  await start(path.resolve(first ?? process.cwd()));
}

async function start(project: string): Promise<void> {
  if (!fs.statSync(project, { throwIfNoEntry: false })?.isDirectory()) {
    console.error(`not a folder: ${project}`);
    process.exit(1);
  }
  if (await running()) {
    // One server shows every project: start this one there, and open its town.
    console.log(`Tiny Foremen is already running on ${PAGE}.`);
    const answer = await fetch(`${PAGE}/api/projects`, { method: 'POST', body: JSON.stringify({ folder: project }) });
    if (!answer.ok) console.warn('It could not start this project. If it is an older version, stop it and run this again.');
    openPage(`${PAGE}/?project=${encodeURIComponent(project)}`);
    return;
  }
  await offerHooks({ always: false });
  // The server reads the project from its command line, as `npm start -- path` gives it.
  process.argv = [process.argv[0]!, SERVER, project];
  await import(SERVER);
  if (await waitUntilRunning()) openPage(PAGE);
}

// Not while the server runs: it holds the town, and would save it again.
async function fresh(project: string): Promise<void> {
  if (await running()) {
    console.error(`Tiny Foremen is running on ${PAGE}. Stop it first, then run this again.`);
    process.exit(1);
  }
  console.log(forgetTown(project)
    ? `Forgot the town of ${project}. It will be laid out afresh next time.`
    : `No saved town for ${project}.`);
}

// Adds what's missing from the user's settings, if they say yes. Without `always`,
// says nothing when all is there and doesn't ask when nobody can answer.
async function offerHooks({ always }: { always: boolean }): Promise<void> {
  let settings: Settings = {};
  try {
    if (fs.existsSync(SETTINGS)) settings = JSON.parse(fs.readFileSync(SETTINGS, 'utf8')) as Settings;
  } catch (err) {
    console.warn(`can't read ${SETTINGS} (${(err as Error).message}); leaving it alone.`);
    return;
  }
  const ours = ourHooks(JSON.parse(fs.readFileSync(TEMPLATE, 'utf8')) as Settings, HOOK_URL);
  const missing = missingHooks(settings, ours);
  if (missing.length === 0) {
    if (always) console.log(`All Tiny Foremen hooks are in ${SETTINGS}.`);
    return;
  }

  console.log(`Claude Code hooks missing from ${SETTINGS}:`);
  for (const line of missing) console.log(`  ${line}`);
  if (!process.stdin.isTTY) {
    console.log('Run `tiny-foremen hooks` to add them.');
    return;
  }
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question('Add them? Your other hooks stay, and a backup is kept. [y/N] ');
  prompt.close();
  if (!/^y(es)?$/i.test(answer.trim())) {
    console.log('Left as is. Run `tiny-foremen hooks` any time.');
    return;
  }

  fs.mkdirSync(path.dirname(SETTINGS), { recursive: true });
  if (fs.existsSync(SETTINGS)) fs.copyFileSync(SETTINGS, BACKUP);
  fs.writeFileSync(SETTINGS, `${JSON.stringify(mergeHooks(settings, ours), null, 2)}\n`);
  console.log(`Added.${fs.existsSync(BACKUP) ? ` Backup: ${BACKUP}.` : ''} New Claude Code sessions will show up.`);
}

async function running(): Promise<boolean> {
  try {
    return (await fetch(`${PAGE}/health`, { signal: AbortSignal.timeout(500) })).ok;
  } catch {
    return false;
  }
}

async function waitUntilRunning(): Promise<boolean> {
  for (let i = 0; i < 40; i++) {
    if (await running()) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

function openPage(page: string): void {
  if (process.env.NO_OPEN) return;
  const [command, args] =
    process.platform === 'darwin' ? ['open', [page]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', page]]
    : ['xdg-open', [page]];
  spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => console.log(`Open ${page}`)).unref();
}
