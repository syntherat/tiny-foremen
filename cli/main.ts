#!/usr/bin/env node
// The `tiny-foremen` command.
//
//   tiny-foremen [path]   start the server for a project (default: this folder), offer to
//                        add any missing Claude Code hooks, and open the page
//   tiny-foremen demo     a finished city with a pretend crew, to look at first: no project or Claude Code needed (demo.ts)
//   tiny-foremen hooks    only add the missing hooks (asks first, keeps a backup)
//   tiny-foremen fresh [path]   forget a project's saved town: the next start lays it out afresh
//   tiny-foremen backup  copy every saved town (and the city database, if there is one) into
//                        ~/.claude/tiny-foremen/backups/, checked, without changing them
//   tiny-foremen city people   let the cities build homes, shops and schools as work earns them
//   tiny-foremen city people undo   take those buildings away again
//   tiny-foremen city bays     give the cities parking and loading bays at the kerb
//   tiny-foremen city bays undo     take those away again
//   tiny-foremen city goods    give the cities the farms and industry their people need
//   tiny-foremen city goods undo    take them away again
//   tiny-foremen city services    give the cities power, water, recycling, police, fire stations and hydrants
//   tiny-foremen city services undo    take them away again
//   tiny-foremen city airport    keep land for an airport in every city, and build it where it is earned
//   tiny-foremen city airport undo    take it away again
//   tiny-foremen city bridges    let every city build road bridges between its islands
//   tiny-foremen city bridges undo    take them out again
//   tiny-foremen city land    let new homes, gardens and works go by the air and the land value
//   tiny-foremen city land undo    choose places as before; what was built stays
//   tiny-foremen city stadium    make the round stadiums bigger, where there is empty land for it
//   tiny-foremen city stadium undo    make those small again
//   tiny-foremen city rebuild [path]    plan a project's city again from the start; its work stays
//   tiny-foremen city rebuild undo [path]    put the city back as it was before that
//   tiny-foremen city money    keep the cities' savings: every edit adds to them
//   tiny-foremen city money undo    forget them again
//   tiny-foremen city railway   lay every city's railway again, round its buildings: backed up,
//                        checked, all or nothing (asks first). Takes a few minutes
//   tiny-foremen city railway undo   put the cities back as they were before that
//   tiny-foremen restore <backup folder>   put a backup of the saved towns back
//
// PORT=5000 tiny-foremen  uses another port (and points the hooks there).
// NO_OPEN=1 tiny-foremen  doesn't open the browser.
// NO_UPDATE_CHECK=1 tiny-foremen  doesn't ask npm for a newer version.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { folderName } from '../server/folders.ts';
import { takeOldNames } from '../server/oldNames.ts';
import { openPage } from '../server/openPage.ts';
import { readKey, withKey } from '../server/terminal/key.ts';
import { DIR, forgetTown, loadTown } from '../server/town/saved.ts';
import { backupSaves, backupStore, restoreSaves } from '../server/city/persistence/backup.ts';
import { backupDir, openStore, storeFile } from '../server/city/persistence/store.ts';
import { setBays } from '../server/city/bays.ts';
import { LEVEL_NAMES } from '../shared/city/airport.ts';
import { setAirports } from '../server/city/airport.ts';
import { setGoods, setServices } from '../server/city/industry.ts';
import { setMoney } from '../server/city/money.ts';
import { setByLand } from '../server/city/byLand.ts';
import { setRoadBridges } from '../server/city/roadBridges.ts';
import { forgetCity, undoForget } from '../server/city/afresh.ts';
import { setStadiums } from '../server/city/stadiums.ts';
import { setPeople } from '../server/city/people.ts';
import { switchRailway, undoRailway } from '../server/city/railway/switch.ts';
import { VERSION } from '../server/version.ts';
import { behind, type Health } from '../shared/version.ts';
import { fromNpm, newer } from './newer.ts';
import { mergeHooks, missingHooks, ourHooks, type Settings } from './hooks.ts';

const PORT = Number(process.env.PORT ?? 4000);
const PAGE = `http://127.0.0.1:${PORT}`;
const HOOK_URL = `${PAGE}/hooks/claude`;
const SETTINGS = path.join(os.homedir(), '.claude', 'settings.json');
const BACKUP = `${SETTINGS}.bak-tinyforemen`;
const TEMPLATE = fileURLToPath(new URL('../hooks/claude-settings.json', import.meta.url));

const [first, ...rest] = process.argv.slice(2).filter((a) => a !== '--yes'); // --yes: no question asked
if (first === 'demo' && rest.length === 0) {
  const { demo } = await import('./demo.ts');
  await demo();
} else if (first === 'hooks') {
  await offerHooks({ always: true });
} else if (first === 'fresh' && rest.length <= 1) {
  await fresh(folderName(path.resolve(rest[0] ?? process.cwd())));
} else if (first === 'backup' && rest.length === 0) {
  backup();
} else if (first === 'city' && rest[0] === 'people' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await people(rest[1] !== 'undo');
} else if (first === 'city' && rest[0] === 'bays' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await bays(rest[1] !== 'undo');
} else if (first === 'city' && rest[0] === 'goods' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await goods(rest[1] !== 'undo');
} else if (first === 'city' && rest[0] === 'services' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await services(rest[1] !== 'undo');
} else if (first === 'city' && rest[0] === 'airport' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await airport(rest[1] !== 'undo');
} else if (first === 'city' && rest[0] === 'bridges' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await bridges(rest[1] !== 'undo');
} else if (first === 'city' && rest[0] === 'land' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await land(rest[1] !== 'undo');
} else if (first === 'city' && rest[0] === 'stadium' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await stadium(rest[1] !== 'undo');
} else if (first === 'city' && rest[0] === 'rebuild' && rest.length <= (rest[1] === 'undo' ? 3 : 2)) {
  const undo = rest[1] === 'undo';
  await rebuildCity(folderName(path.resolve(rest[undo ? 2 : 1] ?? process.cwd())), undo);
} else if (first === 'city' && rest[0] === 'money' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await money(rest[1] !== 'undo');
} else if (first === 'city' && rest[0] === 'railway' && (rest.length === 1 || (rest.length === 2 && rest[1] === 'undo'))) {
  await railway(rest[1] === 'undo');
} else if (first === 'restore' && rest.length === 1) {
  await restore(path.resolve(rest[0]!));
} else if (first === '-h' || first === '--help' || rest.length > 0) {
  console.log('usage: tiny-foremen [path]   or   tiny-foremen demo   or   tiny-foremen hooks   or   tiny-foremen fresh [path]   or   tiny-foremen backup   or   tiny-foremen city people [undo]   or   tiny-foremen city bays [undo]   or   tiny-foremen city goods [undo]   or   tiny-foremen city services [undo]   or   tiny-foremen city airport [undo]   or   tiny-foremen city bridges [undo]   or   tiny-foremen city land [undo]   or   tiny-foremen city stadium [undo]   or   tiny-foremen city rebuild [undo] [path]   or   tiny-foremen city money [undo]   or   tiny-foremen city railway [undo]   or   tiny-foremen restore <backup folder>');
} else {
  await start(folderName(path.resolve(first ?? process.cwd())));
}

async function start(project: string): Promise<void> {
  if (!fs.statSync(project, { throwIfNoEntry: false })?.isDirectory()) {
    console.error(`not a folder: ${project}`);
    process.exit(1);
  }
  const there = await health();
  if (there) {
    // One server shows every project: start this one there, and open its town.
    console.log(`Tiny Foremen is already running on ${PAGE}.`);
    if (behind(there, VERSION)) console.log(`It is an older version (${there.version ?? 'before 0.2.0'}, this is ${VERSION}): stop it and run this again for the new one.`);
    const answer = await fetch(`${PAGE}/api/projects`, { method: 'POST', body: JSON.stringify({ folder: project }) });
    if (!answer.ok) console.warn('It could not start this project. If it is an older version, stop it and run this again.');
    if (!process.env.NO_OPEN) openPage(withKey(`${PAGE}/?project=${encodeURIComponent(project)}`, readKey()));
    return;
  }
  if (fromNpm(fileURLToPath(import.meta.url)) && !process.env.NO_UPDATE_CHECK) void newer(VERSION).then(v => { if (v) console.log(`Tiny Foremen ${v} is out (this is ${VERSION}). To update: npm install -g tiny-foremen@latest`); });
  await offerHooks({ always: false });
  // The server reads the project from its command line, as `npm start -- path` gives it.
  process.argv = [process.argv[0]!, process.argv[1]!, project];
  await import('../server/main.ts');
  if (await waitUntilRunning() && !process.env.NO_OPEN) openPage(withKey(`${PAGE}/`, readKey()));
}

// Not while the server runs: it holds the town, and would save it again.
async function fresh(project: string): Promise<void> {
  if (await running()) {
    console.error(`Tiny Foremen is running on ${PAGE}. Stop it first, then run this again.`);
    process.exit(1);
  }
  takeOldNames();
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

async function people(on: boolean): Promise<void> {
  if (!await stoppedAndSure(on ? 'Let every city build homes, shops and schools as work earns them?' : 'Take the supporting buildings out of every city?')) return;
  const { backup, worlds } = setPeople(DIR, on);
  console.log(`City database backed up to ${backup}`);
  for (const w of worlds) console.log(`  ${w.name}: ${w.count} supporting buildings ${on ? 'built' : 'taken away'}`);
  console.log(on ? 'On. To go back: tiny-foremen city people undo' : 'Off.');
}

async function bays(on: boolean): Promise<void> {
  if (!await stoppedAndSure(on ? 'Give every city parking and loading bays at the kerb?' : 'Take the kerb bays out of every city?')) return;
  const { backup, worlds } = setBays(DIR, on, project => loadTown(project));
  console.log(`City database backed up to ${backup}`);
  for (const w of worlds) console.log(`  ${w.name}: ${w.parking} parking and ${w.loading} loading bays ${on ? 'made' : 'taken away'}`);
  console.log(on ? 'On. To go back: tiny-foremen city bays undo' : 'Off.');
}

async function goods(on: boolean): Promise<void> {
  if (!await stoppedAndSure(on ? 'Give every city the farms, food plants, warehouses and factories its people need?' : 'Take those farms and that industry, and what was built for people since, out of every city?')) return;
  const { backup, worlds } = setGoods(DIR, on, project => loadTown(project));
  console.log(`The city database is copied to ${backup}`);
  for (const w of worlds) console.log(`  ${w.name}: ${w.count} buildings ${on ? `built, ${w.given} of them given` : 'taken away'}`);
  console.log(on ? 'On. To go back: tiny-foremen city goods undo' : 'Off.');
}

async function services(on: boolean): Promise<void> {
  if (!await stoppedAndSure(on ? 'Give every city the works, police and fire stations and hydrants its people need?' : 'Take those works, stations and hydrants, and what was built for people since, out of every city?')) return;
  const { backup, worlds } = setServices(DIR, on, project => loadTown(project));
  console.log(`The city database is copied to ${backup}`);
  for (const w of worlds) console.log(`  ${w.name}: ${w.count} buildings ${on ? `built, ${w.given} of them given` : 'taken away'}, ${w.hydrants} hydrants ${on ? 'put up' : 'taken away'}`);
  console.log(on ? 'On. To go back: tiny-foremen city services undo' : 'Off.');
}

async function airport(on: boolean): Promise<void> {
  if (!await stoppedAndSure(on ? 'Keep land for an airport in every city, on a coast moved out for it, and build it where the work has earned one? Nothing that stands moves.' : 'Take the airports and their land out of every city?')) return;
  const { backup, worlds } = setAirports(DIR, on);
  console.log(`The city database is copied to ${backup}`);
  for (const w of worlds) console.log(`  ${w.name}: ${!on ? 'taken away' : !w.land ? 'no room for one' : w.level ? LEVEL_NAMES[w.level - 1] : 'its land is kept, for when it is earned'}`);
  console.log(on ? 'On. To go back: tiny-foremen city airport undo' : 'Off.');
}

async function bridges(on: boolean): Promise<void> {
  if (!await stoppedAndSure(on ? 'Let every city build road bridges between its islands as its work earns them, those it has earned already at once? Nothing that stands moves.' : 'Take the road bridges between the islands out of every city?')) return;
  const { backup, worlds } = setRoadBridges(DIR, on, project => loadTown(project));
  console.log(`The city database is copied to ${backup}`);
  for (const w of worlds) console.log(`  ${w.name}: ${w.bridges} road bridges ${on ? 'built' : 'taken away'}`);
  console.log(on ? 'On. To go back: tiny-foremen city bridges undo' : 'Off.');
}

async function land(on: boolean): Promise<void> {
  if (!await stoppedAndSure(on ? 'Let the new homes, gardens and works of every city go by the air and the land value? Nothing that stands changes.' : 'Choose their places as before? What was built stays.')) return;
  const { backup, worlds } = setByLand(DIR, on);
  console.log(`The city database is copied to ${backup}`);
  for (const name of worlds) console.log(`  ${name}: ${on ? 'on' : 'off'}`);
  console.log(on ? 'On. To go back: tiny-foremen city land undo' : 'Off.');
}

async function stadium(on: boolean): Promise<void> {
  if (!await stoppedAndSure(on ? 'Make the round stadium of every city bigger, where there is empty land for it? Nothing else moves.' : 'Make those stadiums small again?')) return;
  const { backup, worlds } = setStadiums(DIR, on, project => loadTown(project));
  console.log(`The city database is copied to ${backup}`);
  for (const w of worlds) console.log(`  ${w.name}: ${w.done ? on ? 'bigger' : 'small again' : 'no room, left as it is'}`);
  console.log(on ? 'Done. To go back: tiny-foremen city stadium undo' : 'Done.');
}

async function rebuildCity(project: string, undo: boolean): Promise<void> {
  const name = path.basename(project);
  if (!await stoppedAndSure(undo ? `Put the city of ${name} back as it was before it was rebuilt?` : `Plan the city of ${name} again from the start? Its buildings and streets will stand in other places. A copy is kept.`)) return;
  takeOldNames();
  try {
    const copy = (undo ? undoForget : forgetCity)(DIR, project);
    console.log(undo ? `Done, from ${copy}` : `Done. The city database is copied to ${copy}\nThe next time ${name} is opened its city is planned again, which takes a minute or two.\nTo go back: tiny-foremen city rebuild undo ${project}`);
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 1;
  }
}

async function money(on: boolean): Promise<void> {
  if (!await stoppedAndSure(on ? 'Start keeping the savings of every city?' : 'Forget the savings of every city?')) return;
  const { backup, worlds } = setMoney(DIR, on, project => loadTown(project));
  console.log(`The city database is copied to ${backup}`);
  for (const w of worlds) console.log(`  ${w.name}: ${w.savings.toLocaleString('en-US')} coins ${on ? 'to start with' : 'forgotten'}`);
  console.log(on ? 'On. To go back: tiny-foremen city money undo' : 'Off.');
}

async function railway(undo: boolean): Promise<void> {
  if (!await stoppedAndSure(undo ? 'Put every city back as it was before its new railway?' : 'Lay every city\'s railway again, round its buildings? A checked backup is made first. It takes a few minutes.')) return;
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
  const sure = always && process.argv.includes('--yes'); // an editor asked already (docs/editor.md)
  if (!sure && !process.stdin.isTTY) {
    console.log('Run `tiny-foremen hooks` to add them.');
    return;
  }
  if (!sure && !await ask('Add them? Your other hooks stay, and a backup is kept.')) {
    console.log('Left as is. Run `tiny-foremen hooks` any time.');
    return;
  }

  fs.mkdirSync(path.dirname(SETTINGS), { recursive: true });
  if (fs.existsSync(SETTINGS)) fs.copyFileSync(SETTINGS, BACKUP);
  fs.writeFileSync(SETTINGS, `${JSON.stringify(mergeHooks(settings, ours), null, 2)}\n`);
  console.log(`Added.${fs.existsSync(BACKUP) ? ` Backup: ${BACKUP}.` : ''} New Claude Code sessions will show up.`);
}

async function health(): Promise<Health | undefined> {
  try {
    const res = await fetch(`${PAGE}/health`, { signal: AbortSignal.timeout(30e3) }); // that nobody is there is told at once: this waits for one that is busy
    return res.ok ? await res.json() as Health : undefined;
  } catch {
    return undefined;
  }
}
async function running(): Promise<boolean> { return !!await health(); }

async function waitUntilRunning(): Promise<boolean> {
  for (let i = 0; i < 40; i++) {
    if (await running()) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}
