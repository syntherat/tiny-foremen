// Tiny Foremen server.
//
//   Claude Code --POST /hooks/claude--> this server --> console + browsers
//   Browser     --GET  /api/city-----> a project's city; ?look=1 without opening it
//   Browser     --GET  /api/events---> live stream for one project: what its agents do, when its city
//                                      looks different, and the started projects with their workers
//   Browser     --GET  /api/chart----> every project, started or not
//   Browser     --POST /api/projects-> start a project, or put it back
//   Browser     --POST /api/pulled---> whether an address of a pulled commit is the user's (town/pulled.ts)
//   Browser     --/api/phone--------> let the user's phone in over Tailscale (phone.ts)
//   Browser     --/api/terminals, /terminal--> Claude Code in a terminal on the page (terminal/door.ts)
//   A script    --GET  /api/map------> a project's files and work (scripts/demo.ts)
//   Anyone here --GET  /health-------> its version, and how many agents run in its terminals
//   Browser     --GET  /-------------> the page (page.ts)
//
// Only projects the user started have a city (registry.ts); hooks from any other
// folder are ignored. A started project is opened (its files scanned and watched)
// when a page shows it or a session works in it, and closed when it goes quiet.
//
// The /api/ paths about a project take ?project=<folder>; without it they mean the
// first project: the one the server was started for.
//
// Usage:  npm start -- /path/to/project     (defaults to the current folder)

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { claudeToWorldEvent } from './adapters/claude.ts';
import { broadcastCity, broadcastProjects, broadcastTerminals, cityMessage, isShown, projectOf, projectsMessage } from './stream.ts';
import { Project } from './project.ts';
import { Registry } from './registry.ts';
import { CityKeeper } from './city/keeper.ts';
import { Phone } from './phone.ts';
import { pageServer } from './page.ts';
import { sendJson, sendText } from './send.ts';
import { folderName } from './folders.ts';
import { takeOldNames } from './oldNames.ts';
import { Door } from './terminal/door.ts';
import { PlanLimits } from './terminal/limits.ts';
import { Terminals } from './terminal/terminals.ts';
import { loadTown } from './town/saved.ts';
import { workedIn } from './unexplored.ts';
import { VERSION } from './version.ts';
import { Chats } from './chats/chats.ts';
import type { Chart, ProjectState } from '../shared/chart.ts';
import type { ProjectInfo, TownMap } from '../shared/town.ts';
import type { WorldEvent } from '../shared/events.ts';
import type { Health } from '../shared/version.ts';

const HOST = '127.0.0.1'; // local only: hook payloads include your code and commands
const PORT = Number(process.env.PORT ?? 4000);
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const FIRST = folderName(path.resolve(process.argv[2] ?? process.cwd()));

const CLOSE_QUIET_EVERY_MS = 60_000;

takeOldNames();
const registry = new Registry();
registry.set(FIRST, 'started');

const cities = new CityKeeper(undefined, broadcastCity);

// The started projects that are open now, by folder.
const open = new Map<string, Project>();
let lastSent = ''; // the projects list pages were last told
openProject(FIRST);

// A started project, opened if it isn't.
function openProject(folder: string): Project {
  let project = open.get(folder);
  if (!project) {
    project = new Project(folder, sendProjectsIfChanged, (town, files) => cities.follow(town, files));
    open.set(folder, project);
    console.log(`opened ${folder}`);
  }
  return project;
}

function closeProject(folder: string): void {
  open.get(folder)?.close();
  open.delete(folder);
  cities.forget(folder);
}

// No page shows it and nobody works there: stop watching its files.
setInterval(() => {
  for (const [folder, project] of open) if (project.isQuiet && !isShown(folder)) closeProject(folder);
  sendProjectsIfChanged(); // workers gone quiet for too long are dropped (roster.ts)
}, CLOSE_QUIET_EVERY_MS).unref();

function projectList(): ProjectInfo[] {
  return registry.folders().map((folder) => {
    const info = open.get(folder)?.info() ?? { folder, name: path.basename(folder), workers: 0, asking: 0 }, city = registry.cityOf(folder);
    return city ? { ...info, city } : info;
  });
}

// ---------- all projects, for the plan drawer ----------

function chart(): Chart {
  const worked = workedIn(), started = registry.folders();
  const islands = projectList().map((info) => ({ ...info, used: Math.max(registry.visitedAt(info.folder), worked.find((w) => w.folder === info.folder)?.used ?? 0) }));
  // A folder inside a started project is part of that one: its sessions show there.
  const fog = worked.filter((w) => projectOf(started, w.folder) === null)
    .map((w) => ({ ...w, name: path.basename(w.folder), hidden: registry.isHidden(w.folder) }));
  return { islands, fog };
}

const STATES: ProjectState[] = ['started', 'fog', 'hidden'];

// Start a project (its world is built when it's opened), or put it back in the fog.
function setState(folder: unknown, state: unknown): string | null {
  if (typeof folder !== 'string' || !path.isAbsolute(folder)) return 'not a folder';
  if (!STATES.includes(state as ProjectState)) return 'no such state';
  const resolved = folderName(path.resolve(folder));
  if (state === 'started') {
    if (!fs.statSync(resolved, { throwIfNoEntry: false })?.isDirectory()) return 'not a folder';
  } else closeProject(resolved);
  registry.set(resolved, state as ProjectState);
  sendProjectsIfChanged();
  return null;
}

// The user names a city: every page of it shows that at once.
function callCity(asked: unknown, name: unknown): string | null {
  const folder = typeof asked === 'string' ? registry.named(asked) : '';
  if (!registry.has(folder)) return 'it is not started yet';
  if (typeof name !== 'string') return 'not a name';
  registry.call(folder, name);
  sendProjectsIfChanged();
  return null;
}

// Pages from other sites may not start projects here: a browser says where a POST comes from.
function isOurs(req: http.IncomingMessage): boolean {
  const { origin, host } = req.headers;
  return !origin || origin === `http://${host}`;
}

// Tell every page the projects and their worker counts, when either changed.
function sendProjectsIfChanged(): void {
  const list = projectList();
  const json = JSON.stringify(list);
  if (json === lastSent) return;
  lastSent = json;
  broadcastProjects(list);
}

// The project a request asks for (?project=), else the first. Undefined if it isn't started.
function requested(url: URL): Project | undefined {
  const folder = url.searchParams.get('project') || (registry.has(FIRST) ? FIRST : registry.folders()[0]);
  return folder && registry.has(folder) ? openProject(folder) : undefined;
}

// The first folder we see for a session is its project, even if Claude `cd`s later.
const projectBySession = new Map<string, string>();

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => {
      body += chunk;
      if (body.length > MAX_BODY_BYTES) reject(new Error('body too large'));
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function logEvent(e: WorldEvent): void {
  const who = e.agentId === 'main' ? 'main' : `${e.agentType}#${e.agentId.slice(-6)}`;
  const what = e.file ?? e.command ?? '';
  console.log(`${new Date(e.time).toLocaleTimeString()}  ${who.padEnd(20)} ${e.kind.padEnd(6)} ${what}`);
}

// A live hook: to the started project its session's folder is in, if any.
function handleClaudeHook(raw: Record<string, unknown>): void {
  const sessionId = typeof raw.session_id === 'string' ? raw.session_id : '';
  if (sessionId && !projectBySession.has(sessionId) && typeof raw.cwd === 'string') {
    projectBySession.set(sessionId, raw.cwd);
  }

  const event = claudeToWorldEvent(raw, projectBySession.get(sessionId));
  if (!event) return;
  if (event.kind === 'leave' && event.agentId === 'main') projectBySession.delete(sessionId);

  const folder = projectOf(registry.folders(), event.project);
  if (!folder) return; // never started: no town, nothing to show
  logEvent(event);
  openProject(folder).receive(event);
}

// A city's view, or 202 while its first plan is being made, or 404 if it has none.
async function sendCity(res: http.ServerResponse, folder: string, town?: TownMap): Promise<void> {
  const city = registry.has(folder) ? await cities.look(folder, town) : undefined;
  if (city === 'planning') sendJson(res, 202, { planning: true });
  else if (!city) sendJson(res, 404, { error: 'no new city there' });
  else await sendText(res, 200, 'application/json', `{"folder":${JSON.stringify(folder)},"called":${JSON.stringify(registry.cityOf(folder) ?? '')},"version":${city.version},"view":${city.view}}`);
}

// The requests about one town.
const TOWN_ROUTES = new Set([
  'GET /api/events', 'GET /api/map', 'GET /api/city',
]);

async function townRequest(route: string, project: Project, req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  if (route === 'GET /api/events') {
    registry.visit(project.folder);
    project.openStream(req, res, [projectsMessage(projectList()), cityMessage(cities.versionOf(project.folder))]);
    return;
  }
  if (route === 'GET /api/map') {
    sendJson(res, 200, project.map);
    return;
  }
  await sendCity(res, project.folder);
}

// Claude Code does not send SessionStart to an address, only to a command: for sessions started here the server says it.
const began = (folder: string, id: string): void => {
  if (open.get(folder)?.has(id)) return;
  handleClaudeHook({ session_id: id, cwd: folder, hook_event_name: 'SessionStart' });
  projectBySession.delete(id); // its own first hook says where it is: behind a link that is another name, and its files go by that one
};
const ended = (folder: string, id: string): void => { handleClaudeHook({ session_id: id, cwd: folder, hook_event_name: 'SessionEnd' }); };

async function terminalRequest(route: string, url: URL, req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const folder = url.searchParams.get('project') ?? '';
  if (!registry.has(folder)) return sendJson(res, 404, { error: 'it is not started yet' });
  if (route === 'GET /api/terminals') return sendJson(res, 200, door.state(req, folder));
  if (!isOurs(req)) return sendJson(res, 403, { error: 'not from this page' });
  if (route === 'POST /api/terminals/key') {
    door.openLink(req.headers.host!, folder);
    return sendJson(res, 200, { ok: true });
  }
  if (!door.holdsKey(req)) return sendJson(res, 403, { error: 'this page has no key' });
  try {
    if (route === 'POST /api/terminals') {
      const { chat, copy = false, elsewhere } = JSON.parse(await readBody(req) || '{}') as { chat?: unknown; copy?: unknown; elsewhere?: unknown }; // elsewhere: in an editor's terminal (docs/editor.md)
      const begin = (old?: Parameters<Terminals['start']>[1]) => {
        if (elsewhere === true) return sendJson(res, 200, terminals.recipe(folder, old)); // the editor says when it runs
        const id = terminals.start(folder, old);
        began(folder, id);
        sendJson(res, 200, { id });
      };
      if (chat === undefined) return begin();
      const id = String(chat), old = await chats.where({ folder, started: registry.folders() }, id);
      if (!old) throw new Error('the folder of this chat is gone');
      // Two at once would write into the same conversation.
      if (copy !== true && open.get(folder)?.has(id) && !terminals.list(folder).some(t => t.id === id)) throw new Error('this chat is still open somewhere else');
      return begin({ id, ...old, copy: copy === true });
    }
    if (route === 'POST /api/terminals/began' || route === 'POST /api/terminals/ended') { // one in an editor's terminal
      const { id } = JSON.parse(await readBody(req)) as { id?: unknown };
      if (typeof id !== 'string' || !id) throw new Error('which one?');
      if (route.endsWith('began')) began(folder, id); else ended(folder, id);
      return sendJson(res, 200, { ok: true });
    }
    if (route === 'POST /api/terminals/close') {
      terminals.close(String((JSON.parse(await readBody(req)) as { id?: unknown }).id));
      return sendJson(res, 200, { ok: true });
    }
    sendJson(res, 404, { error: 'no such request' });
  } catch (err) {
    sendJson(res, 400, { error: (err as Error).message });
  }
}

// Conversations can hold anything: only for a page with the key, like the terminals.
async function chatRequest(route: string, url: URL, req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const folder = url.searchParams.get('project') ?? '', of = { folder, started: registry.folders() }, before = Number(url.searchParams.get('before') ?? NaN);
  if (!registry.has(folder)) return sendJson(res, 404, { error: 'it is not started yet' });
  if (!door.holdsKey(req)) return sendJson(res, 403, { error: 'this page has no key' });
  try {
    if (route === 'GET /api/chats') return sendJson(res, 200, await chats.list(of, (url.searchParams.get('find') ?? '').slice(0, 200), url.searchParams.has('all')));
    if (route === 'GET /api/chats/read') {
      const part = await chats.read(of, url.searchParams.get('id') ?? '', Number.isFinite(before) ? before : undefined);
      return part ? sendJson(res, 200, part) : sendJson(res, 404, { error: 'no such chat' });
    }
    sendJson(res, 404, { error: 'no such request' });
  } catch (err) {
    sendJson(res, 500, { error: (err as Error).message });
  }
}

const chats = new Chats(), phone = new Phone(PORT);
const NOT_FOR_PHONES = /^\/(hooks\/|api\/phone|api\/terminals\/key)/; // only this computer's own

const server = http.createServer(async (req, res) => {
  const who = phone.who(req), url = URL.parse(req.url ?? '/', 'http://localhost'); // none: "//", say
  if (!who || !url || (who === 'phone' && NOT_FOR_PHONES.test(url.pathname))) {
    sendJson(res, 403, { error: 'open this page at 127.0.0.1 or localhost' });
    return;
  }

  const route = `${req.method} ${url.pathname}`, asked = url.searchParams.get('project');
  if (asked) url.searchParams.set('project', registry.named(asked));

  if (route === 'GET /health') {
    sendJson(res, 200, { ok: true, version: VERSION, agents: terminals.running } satisfies Health);
    return;
  }

  if (route === 'GET /api/projects') {
    sendJson(res, 200, projectList());
    return;
  }

  if (route === 'GET /api/chart') {
    sendJson(res, 200, chart());
    return;
  }

  if (route === 'POST /api/projects' || route === 'POST /api/projects/name') {
    try {
      if (!isOurs(req)) throw new Error('not from this page');
      const { folder, state = 'started', name } = JSON.parse(await readBody(req)) as { folder?: unknown; state?: unknown; name?: unknown };
      const error = route.endsWith('/name') ? callCity(folder, name) : setState(folder, state);
      sendJson(res, error ? 400 : 200, error ? { error } : { ok: true });
    } catch (err) {
      sendJson(res, 400, { error: (err as Error).message });
    }
    return;
  }

  if (route === 'POST /api/pulled') {
    try {
      const project = requested(url);
      if (!isOurs(req) || !project) throw new Error('not from this page');
      const { who, me } = JSON.parse(await readBody(req)) as { who?: unknown; me?: unknown };
      await project.answer(String(who), me === true);
      sendJson(res, 200, { ok: true });
    } catch (err) {
      sendJson(res, 400, { error: (err as Error).message });
    }
    return;
  }

  // For the plan drawer: a city as it was last saved, without opening its project.
  if (route === 'GET /api/city' && url.searchParams.has('look')) {
    const folder = url.searchParams.get('project') ?? '', town = registry.has(folder) && !open.has(folder) ? loadTown(folder) : undefined;
    await sendCity(res, folder, town);
    return;
  }

  if (url.pathname.startsWith('/api/chats')) {
    await chatRequest(route, url, req, res);
    return;
  }

  if (url.pathname === '/api/phone') {
    const folder = url.searchParams.get('project') ?? '';
    if (!isOurs(req) || !door.holdsKey(req)) sendJson(res, 403, { error: 'this page has no key' }); // the answer has the phone's
    else if (req.method === 'GET') sendJson(res, 200, await phone.state(folder));
    else {
      try { sendJson(res, 200, await phone.turn((JSON.parse(await readBody(req)) as { on?: unknown }).on === true, folder)); if (phone.key) page.forPhone(); } catch (err) { sendJson(res, 400, { error: (err as Error).message }); }
    }
    return;
  }

  if (url.pathname.startsWith('/api/terminals')) {
    await terminalRequest(route, url, req, res);
    return;
  }

  if (TOWN_ROUTES.has(route)) {
    const project = requested(url);
    if (project) await townRequest(route, project, req, res);
    else sendJson(res, 404, { error: 'it is not started yet, choose it on the map to start it' });
    return;
  }

  if (route === 'POST /hooks/claude') {
    try {
      const hook = JSON.parse(await readBody(req)) as Record<string, unknown>;
      if (isOurs(req)) handleClaudeHook(hook); // Claude Code is no website, and says none
    } catch (err) {
      console.warn('bad hook payload:', (err as Error).message);
    }
    // Always answer 204 (2xx, empty body): Claude Code treats that as
    // "success, no decision", so we never block or change what Claude does.
    res.writeHead(204).end();
    return;
  }

  // From the status line of a session started here (hooks/limits.mjs).
  if (route === 'POST /hooks/limits') {
    try { if (isOurs(req) && limits.take(JSON.parse(await readBody(req)))) for (const folder of open.keys()) broadcastTerminals(folder); } catch { /* not from it */ }
    res.writeHead(204).end();
    return;
  }

  page.serve(req, res); // everything else is the browser page
});

const terminals = new Terminals(broadcastTerminals, ended, PORT), limits = new PlanLimits(), door = new Door(terminals, limits, phone, server);
let leaving = false;
if (process.env.TINY_FOREMEN_DEMO) process.on('disconnect', () => process.exit()); // the command it belongs to is gone (cli/demo.ts)
process.on('exit', () => void terminals.closeAll());
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { if (!leaving) { leaving = true; void terminals.closeAll().then(() => process.exit()); } });

const page = await pageServer(server);
if (phone.key) page.forPhone();

server.keepAliveTimeout = 60e3; // not Node's 5 s: after a busy moment it would cut off a hook that is on its way
server.listen(PORT, HOST, () => {
  console.log(`Tiny Foremen on http://${HOST}:${PORT}`);
  console.log(`  first project:  ${FIRST}`);
  console.log(`  waiting for Claude Code hooks...`);
});
