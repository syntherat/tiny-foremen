#!/usr/bin/env node
// The `tiny-foremen` command.
//
//   tiny-foremen [path]   start the server for a project (default: this folder), offer to
//                        add any missing Claude Code hooks, and open the page
//   tiny-foremen hooks    only add the missing hooks (asks first, keeps a backup)
//   tiny-foremen fresh [path]   forget a project's saved town: the next start lays it out afresh
//   tiny-foremen backup  copy every saved town (and the city database, if there is one) into
//                        ~/.claude/tiny-foremen/backups/, checked, without changing them
//   tiny-foremen city     move every saved world to the new city plan: backed up, checked, all or
//                        nothing (asks first). The page keeps showing today's towns for now
//   tiny-foremen city undo   set the new cities aside again; the towns are as they were
//   tiny-foremen city people   let the new cities build homes, shops and schools as work earns them
//   tiny-foremen city people undo   take those buildings away again
//   tiny-foremen city bays     give the new cities parking and loading bays at the kerb
//   tiny-foremen city bays undo     take those away again
//   tiny-foremen city goods    give the new cities the farms and industry their people need
//   tiny-foremen city goods undo    take them away again
//   tiny-foremen city services    give the new cities power, water, recycling, police, fire stations and hydrants
//   tiny-foremen city services undo    take them away again
//   tiny-foremen city money    keep the new cities' savings: every edit adds to them
//   tiny-foremen city money undo    forget them again
//   tiny-foremen city railway   lay every new city's railway again, round its buildings: backed up,
//                        checked, all or nothing (asks first). Takes a few minutes
//   tiny-foremen city railway undo   put the cities back as they were before that
//   tiny-foremen restore <backup folder>   put a backup of the saved towns back
//
// PORT=5000 tiny-foremen  uses another port (and points the hooks there).
// NO_OPEN=1 tiny-foremen  doesn't open the browser.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { DIR, forgetTown, loadTown } from '../server/town/saved.ts';
import { backupSaves, backupStore, restoreSaves } from '../server/city/persistence/backup.ts';
import { backupDir, openStore, storeFile } from '../server/city/persistence/store.ts';
import { setBays } from '../server/city/bays.ts';
import { setGoods, setServices } from '../server/city/industry.ts';
import { setMoney } from '../server/city/money.ts';
import { setPeople } from '../server/city/people.ts';
import { switchRailway, undoRailway } from '../server/city/railway/switch.ts';
import { switchWorlds, undoSwitch } from '../server/city/switch.ts';
import { mergeHooks, missingHooks, ourHooks, type Settings } from './hooks.ts';

const PORT = Number(process.env.PORT ?? 4000);
const PAGE = `http://127.0.0.1:${PORT}`;
const HOOK_URL = `${PAGE}/hooks/claude`;
const SETTINGS = path.join(os.homedir(), '.claude', 'settings.json');
const BACKUP = `${SETTINGS}.bak-tinyforemen`;
const TEMPLATE = fileURLToPath(new URL('../hooks/claude-settings.json', import.meta.url));

const [first, ...rest] = process.argv.slice(2).filter((a) => a !== '--yes'); // --yes: no question asked
if (first === 'hooks') {
  await offerHooks({ always: true });
} else if (first === 'fresh' && rest.length <= 1) {
  await fresh(path.resolve(rest[0] ?? process.cwd()));
} else if (first === 'backup' && rest.length === 0) {
  backup();
} else if (first === 'city' && (rest.length === 0 || (rest.length === 1 && rest[0] === 'undo'))) {
  await city(rest[0] === 'undo');
} else if (first === 'city' && rest[0] === 'people' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await people(rest[1] !== 'undo');
} else if (first === 'city' && rest[0] === 'bays' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await bays(rest[1] !== 'undo');
} else if (first === 'city' && rest[0] === 'goods' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await goods(rest[1] !== 'undo');
} else if (first === 'city' && rest[0] === 'services' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await services(rest[1] !== 'undo');
} else if (first === 'city' && rest[0] === 'money' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await money(rest[1] !== 'undo');
} else if (first === 'city' && rest[0] === 'railway' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await railway(rest[1] === 'undo');
} else if (first === 'restore' && rest.length === 1) {
  await restore(path.resolve(rest[0]!));
} else if (first === '-h' || first === '--help' || rest.length > 0) {
  console.log('usage: tiny-foremen [path]   or   tiny-foremen hooks   or   tiny-foremen fresh [path]   or   tiny-foremen backup   or   tiny-foremen city [undo]   or   tiny-foremen city people [undo]   or   tiny-foremen city bays [undo]   or   tiny-foremen city goods [undo]   or   tiny-foremen city services [undo]   or   tiny-foremen city money [undo]   or   tiny-foremen city railway [undo]   or   tiny-foremen restore <backup folder>');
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
  process.argv = [process.argv[0]!, process.argv[1]!, project];
  await import('../server/main.ts');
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

// Safe while the server runs: towns are saved whole (swapped in), and only read here.
function backup(): void {
  const { folder, manifest } = backupSaves(DIR);
  console.log(`Backed up ${manifest.files.length} saved files to ${folder}`);
  if (fs.existsSync(storeFile())) {
    const db = openStore();
    try {
      console.log(`Backed up the city database to ${backupStore(db, backupDir())}`);
    } finally {
      db.close();
    }
  }
}

// These change what is saved, so never while the server runs, and only on a typed yes.
async function stoppedAndSure(question: string): Promise<boolean> {
  if (await running()) console.error(`Tiny Foremen is running on ${PAGE}. Stop it first, then run this again.`);
  else if (process.argv.includes('--yes') || await ask(question)) return true;
  process.exitCode = 1;
  return false;
}

async function ask(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(`${question} [y/N] `);
  prompt.close();
  return /^y(es)?$/i.test(answer.trim());
}

async function city(undo: boolean): Promise<void> {
  if (!await stoppedAndSure(undo ? 'Set the new cities aside?' : 'Move every saved world to the new city plan? A checked backup is made first. It takes a few minutes.')) return;
  if (undo) {
    console.log(`Undone. The new cities were kept in ${undoSwitch(DIR)}`);
    return;
  }
  const { backup, worlds, refused } = switchWorlds(DIR);
  console.log(`Backup, checked against the originals: ${backup}`);
  for (const w of worlds) console.log(`  ${w.name}: ${w.folders} folders, ${w.own} with a building of their own${w.changes ? `, ${w.changes} changes since it was saved` : ''}${w.folderGone ? ' (its project folder is missing)' : ''}`);
  for (const r of refused) console.log(`  left alone: ${r.file} (${r.why})`);
  // Their railways are laid round their buildings at once, so no city ever has a track through one.
  try {
    if (worlds.length) await switchRailway(DIR, { running, told: line => console.log(`  ${line}`) });
  } catch (err) {
    console.error(`The railways were not laid round the buildings (${(err as Error).message}). To try again: tiny-foremen city railway`);
    process.exitCode = 1;
  }
  console.log('Done. To go back: tiny-foremen city undo');
}

async function people(on: boolean): Promise<void> {
  if (!await stoppedAndSure(on ? 'Let every new city build homes, shops and schools as work earns them?' : 'Take the supporting buildings out of every new city?')) return;
  const { backup, worlds } = setPeople(DIR, on);
  console.log(`City database backed up to ${backup}`);
  for (const w of worlds) console.log(`  ${w.name}: ${w.count} supporting buildings ${on ? 'built' : 'taken away'}`);
  console.log(on ? 'On. To go back: tiny-foremen city people undo' : 'Off.');
}

async function bays(on: boolean): Promise<void> {
  if (!await stoppedAndSure(on ? 'Give every new city parking and loading bays at the kerb?' : 'Take the kerb bays out of every new city?')) return;
  const { backup, worlds } = setBays(DIR, on, project => loadTown(project));
  console.log(`City database backed up to ${backup}`);
  for (const w of worlds) console.log(`  ${w.name}: ${w.parking} parking and ${w.loading} loading bays ${on ? 'made' : 'taken away'}`);
  console.log(on ? 'On. To go back: tiny-foremen city bays undo' : 'Off.');
}

async function goods(on: boolean): Promise<void> {
  if (!await stoppedAndSure(on ? 'Give every new city the farms, food plants, warehouses and factories its people need?' : 'Take those farms and that industry, and what was built for people since, out of every new city?')) return;
  const { backup, worlds } = setGoods(DIR, on, project => loadTown(project));
  console.log(`The city database is copied to ${backup}`);
  for (const w of worlds) console.log(`  ${w.name}: ${w.count} buildings ${on ? `built, ${w.given} of them given` : 'taken away'}`);
  console.log(on ? 'On. To go back: tiny-foremen city goods undo' : 'Off.');
}

async function services(on: boolean): Promise<void> {
  if (!await stoppedAndSure(on ? 'Give every new city the works, police and fire stations and hydrants its people need?' : 'Take those works, stations and hydrants, and what was built for people since, out of every new city?')) return;
  const { backup, worlds } = setServices(DIR, on, project => loadTown(project));
  console.log(`The city database is copied to ${backup}`);
  for (const w of worlds) console.log(`  ${w.name}: ${w.count} buildings ${on ? `built, ${w.given} of them given` : 'taken away'}, ${w.hydrants} hydrants ${on ? 'put up' : 'taken away'}`);
  console.log(on ? 'On. To go back: tiny-foremen city services undo' : 'Off.');
}

async function money(on: boolean): Promise<void> {
  if (!await stoppedAndSure(on ? 'Start keeping the savings of every new city?' : 'Forget the savings of every new city?')) return;
  const { backup, worlds } = setMoney(DIR, on, project => loadTown(project));
  console.log(`The city database is copied to ${backup}`);
  for (const w of worlds) console.log(`  ${w.name}: ${w.savings.toLocaleString('en-US')} coins ${on ? 'to start with' : 'forgotten'}`);
  console.log(on ? 'On. To go back: tiny-foremen city money undo' : 'Off.');
}

async function railway(undo: boolean): Promise<void> {
  if (!await stoppedAndSure(undo ? 'Put every city back as it was before its new railway?' : 'Lay every new city\'s railway again, round its buildings? A checked backup is made first. It takes a few minutes.')) return;
  try {
    if (undo) {
      const { aside, worlds, later } = await undoRailway(DIR, { running });
      console.log(`Undone: ${worlds.join(', ')}. What it replaced was kept in ${aside}`);
      console.log('Work done since comes back into each city when its town is next opened.');
      if (later.length) console.log(`Started since, and planned again when next opened: ${later.join(', ')}`);
      return;
    }
    const { saves, before, worlds, already, refused } = await switchRailway(DIR, { running, told: line => console.log(`  ${line}`) });
    console.log(`Backups, checked against the originals: ${saves}\n  and ${before}`);
    for (const w of worlds) console.log(`  ${w.name}: ${w.crossings[0]} level crossings to ${w.crossings[1]}, ${w.flyovers} flyovers, ${w.moved} stations moved`);
    for (const name of already) console.log(`  ${name}: had its new railway already`);
    for (const r of refused) console.log(`  left alone: ${r.name} (${r.why})`);
    console.log('Done. To go back: tiny-foremen city railway undo');
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 1;
  }
}

async function restore(folder: string): Promise<void> {
  if (!await stoppedAndSure(`Put the saved towns back from ${folder}?`)) return;
  console.log(`Restored. What it replaced was backed up to ${restoreSaves(folder, DIR)}`);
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
